import { getIpamResourcesBatch, getTopologyData } from './librenms.js';
import { readStorage } from './storage.js';

export function isValidIpv4(ip) {
  if (!ip || typeof ip !== 'string') return false;
  const parts = ip.trim().split('.');
  if (parts.length !== 4) return false;
  return parts.every((p) => {
    if (!/^\d+$/.test(p)) return false;
    const n = Number(p);
    return n >= 0 && n <= 255;
  });
}

export function ipToInt(ip) {
  const parts = ip.trim().split('.').map(Number);
  return ((parts[0] << 24) >>> 0) + ((parts[1] << 16) >>> 0) + ((parts[2] << 8) >>> 0) + (parts[3] >>> 0);
}

export function intToIp(num) {
  return [
    (num >>> 24) & 255,
    (num >>> 16) & 255,
    (num >>> 8) & 255,
    num & 255
  ].join('.');
}

export function computeNetworkCidr(ip, prefixLen) {
  const plen = Number(prefixLen);
  if (!isValidIpv4(ip) || Number.isNaN(plen) || plen < 0 || plen > 32) return null;
  const mask = plen === 0 ? 0 : (0xffffffff << (32 - plen)) >>> 0;
  const netInt = (ipToInt(ip) & mask) >>> 0;
  return `${intToIp(netInt)}/${plen}`;
}

export function parseCidr(cidr) {
  if (!cidr || typeof cidr !== 'string' || !cidr.includes('/')) return null;
  const [ipPart, plenPart] = cidr.trim().split('/');
  const prefixLen = Number(plenPart);
  if (!isValidIpv4(ipPart) || Number.isNaN(prefixLen) || prefixLen < 0 || prefixLen > 32) {
    return null;
  }
  const mask = prefixLen === 0 ? 0 : (0xffffffff << (32 - prefixLen)) >>> 0;
  const netInt = (ipToInt(ipPart) & mask) >>> 0;
  const bcastInt = (netInt | (~mask >>> 0)) >>> 0;
  const totalAddresses = prefixLen === 32 ? 1 : 2 ** (32 - prefixLen);
  const totalUsable =
    prefixLen === 32 ? 1 : prefixLen === 31 ? 2 : Math.max(1, totalAddresses - 2);

  return {
    cidr: `${intToIp(netInt)}/${prefixLen}`,
    networkIp: intToIp(netInt),
    broadcastIp: intToIp(bcastInt),
    prefixLen,
    netInt,
    bcastInt,
    totalAddresses,
    totalUsable
  };
}

export function classifySubnetCategory(cidr) {
  const parsed = parseCidr(cidr);
  if (!parsed) return 'private';
  if (parsed.prefixLen === 32 || parsed.networkIp.startsWith('127.')) return 'loopback';
  if (parsed.prefixLen === 30 || parsed.prefixLen === 31) return 'ptp';

  const first = Number(parsed.networkIp.split('.')[0]);
  const second = Number(parsed.networkIp.split('.')[1]);
  const isRfc1918 =
    first === 10 ||
    (first === 172 && second >= 16 && second <= 31) ||
    (first === 192 && second === 168);
  const isCgnat = first === 100 && second >= 64 && second <= 127;

  return isRfc1918 || isCgnat ? 'private' : 'public';
}

export async function buildIpamSnapshot({ forceRefresh = false } = {}) {
  const [{ devices }, ipamRaw, storage] = await Promise.all([
    getTopologyData({ forceRefresh }).catch(() => ({ devices: [] })),
    getIpamResourcesBatch({ forceRefresh }).catch(() => ({ addresses: [], networks: [], updatedAt: Date.now() })),
    readStorage()
  ]);

  // Index ports and devices
  const portLookup = new Map();
  for (const dev of devices) {
    const devId = `dev-${dev.device_id}`;
    const devName = dev.sysName || dev.hostname || devId;
    const devStatus = dev.status === 1 ? 'up' : 'down';
    for (const p of dev.ports || []) {
      portLookup.set(String(p.port_id), {
        deviceId: dev.device_id,
        devNodeId: devId,
        devName,
        devStatus,
        portId: p.port_id,
        ifName: p.ifName || p.ifDescr || `port-${p.port_id}`,
        ifAlias: p.ifAlias || '',
        ifOperStatus: p.ifOperStatus || 'unknown'
      });
    }
  }

  // Index LibreNMS ipv4_networks
  const networkById = new Map();
  for (const net of ipamRaw.networks || []) {
    const netId = net.ipv4_network_id ?? net.network_id;
    const cidr = net.ipv4_network || net.network;
    if (netId != null && cidr) {
      networkById.set(String(netId), cidr);
    }
  }

  const subnetMap = new Map();
  const ensureSubnet = (cidr, meta = {}) => {
    const parsed = parseCidr(cidr);
    if (!parsed) return null;
    if (!subnetMap.has(parsed.cidr)) {
      subnetMap.set(parsed.cidr, {
        cidr: parsed.cidr,
        networkIp: parsed.networkIp,
        broadcastIp: parsed.broadcastIp,
        prefixLen: parsed.prefixLen,
        netInt: parsed.netInt,
        bcastInt: parsed.bcastInt,
        totalUsable: parsed.totalUsable,
        category: meta.category || classifySubnetCategory(parsed.cidr),
        source: meta.source || 'auto',
        description: meta.description || '',
        entries: []
      });
    } else if (meta.description && !subnetMap.get(parsed.cidr).description) {
      subnetMap.get(parsed.cidr).description = meta.description;
    }
    return subnetMap.get(parsed.cidr);
  };

  // Seed custom IPAM subnets from storage.json
  const customSubnets = [];
  for (const customSub of storage.ipamSubnets || []) {
    const seeded = ensureSubnet(customSub.cidr, {
      source: 'custom',
      category: customSub.category,
      description: customSub.description || ''
    });
    if (seeded) customSubnets.push(seeded);
  }

  // Track IP -> unique devices for conflict detection
  const ipDeviceMap = new Map();

  for (const row of ipamRaw.addresses || []) {
    const ip = (row.ipv4_address || row.ip_address || '').trim();
    if (!isValidIpv4(ip)) continue;

    const ipNum = ipToInt(ip);
    const prefixLen = Number(row.ipv4_prefixlen ?? row.prefixlen ?? 32);
    const netFromId = row.ipv4_network_id != null ? networkById.get(String(row.ipv4_network_id)) : null;
    const cidr = netFromId || computeNetworkCidr(ip, prefixLen);
    if (!cidr) continue;

    const portInfo = row.port_id != null ? portLookup.get(String(row.port_id)) : null;

    const buildEntry = (targetCidr) => ({
      id: `auto-${row.ipv4_address_id || `${ip}-${row.port_id || 'x'}`}-${targetCidr}`,
      ip,
      ipInt: ipNum,
      prefixLen,
      cidr: targetCidr,
      source: 'auto',
      status: 'used',
      devNodeId: portInfo?.devNodeId || null,
      deviceId: portInfo?.deviceId || null,
      devName: portInfo?.devName || 'Unknown Device',
      devStatus: portInfo?.devStatus || 'unknown',
      portId: portInfo?.portId || row.port_id || null,
      ifName: portInfo?.ifName || '-',
      ifAlias: portInfo?.ifAlias || '',
      ifOperStatus: portInfo?.ifOperStatus || 'unknown',
      label: portInfo?.ifAlias || '',
      notes: ''
    });

    // Roll up into any matching custom supernet blocks (e.g. 160.22.31.21/32 -> 160.22.31.0/24)
    const matchingCustom = customSubnets.filter((cs) => ipNum >= cs.netInt && ipNum <= cs.bcastInt);
    for (const cs of matchingCustom) {
      cs.entries.push(buildEntry(cs.cidr));
    }

    // Add to its own auto-discovered subnet (unless it's a /32 already rolled into a custom block)
    const isCoveredHostRoute = prefixLen === 32 && matchingCustom.length > 0;
    if (!isCoveredHostRoute) {
      const subnet = ensureSubnet(cidr, { source: 'auto' });
      if (subnet && !matchingCustom.some((cs) => cs.cidr === subnet.cidr)) {
        subnet.entries.push(buildEntry(subnet.cidr));
      }
    }

    if (!ip.startsWith('127.') && ip !== '0.0.0.0') {
      if (!ipDeviceMap.has(ip)) ipDeviceMap.set(ip, []);
      ipDeviceMap.get(ip).push({
        devNodeId: portInfo?.devNodeId || null,
        devName: portInfo?.devName || 'Unknown',
        ifName: portInfo?.ifName || '-',
        cidr: matchingCustom[0]?.cidr || cidr
      });
    }
  }

  // Merge manual IPAM allocations from storage.json
  const allocations = storage.ipamAllocations || {};
  for (const [ip, alloc] of Object.entries(allocations)) {
    if (!isValidIpv4(ip) || !alloc) continue;
    const ipNum = ipToInt(ip);
    let targetSubnet = alloc.cidr ? subnetMap.get(alloc.cidr) : null;
    if (!targetSubnet) {
      for (const s of subnetMap.values()) {
        if (ipNum >= s.netInt && ipNum <= s.bcastInt) {
          targetSubnet = s;
          break;
        }
      }
    }
    if (!targetSubnet && alloc.cidr) {
      targetSubnet = ensureSubnet(alloc.cidr, { source: 'custom' });
    }
    if (!targetSubnet) continue;

    const existingAuto = targetSubnet.entries.find((e) => e.ip === ip && e.source === 'auto');
    if (existingAuto) {
      existingAuto.label = alloc.label || existingAuto.label;
      existingAuto.notes = alloc.notes || '';
      existingAuto.manualStatus = alloc.status || 'reserved';
    } else {
      targetSubnet.entries.push({
        id: `manual-${ip}`,
        ip,
        ipInt: ipNum,
        prefixLen: targetSubnet.prefixLen,
        cidr: targetSubnet.cidr,
        source: 'manual',
        status: alloc.status || 'reserved',
        devNodeId: null,
        deviceId: null,
        devName: alloc.label || 'Alokasi Manual',
        devStatus: 'up',
        portId: null,
        ifName: alloc.status === 'gateway' ? 'Gateway' : 'Manual',
        ifAlias: alloc.notes || '',
        ifOperStatus: 'up',
        label: alloc.label || '',
        notes: alloc.notes || ''
      });
    }
  }

  // Detect IP conflicts (same IP on >= 2 distinct devices)
  const conflicts = [];
  for (const [ip, usages] of ipDeviceMap.entries()) {
    const distinctDevices = new Set(usages.map((u) => u.devNodeId || u.devName));
    if (distinctDevices.size >= 2) {
      conflicts.push({ ip, usages });
    }
  }

  // Finalize subnet stats & sort
  const subnets = Array.from(subnetMap.values())
    .map((s) => {
      s.entries.sort((a, b) => a.ipInt - b.ipInt);
      const uniqueIps = new Set(s.entries.map((e) => e.ip));
      const usedCount = uniqueIps.size;
      const utilizationPct = s.totalUsable > 0
        ? Math.min(100, Number(((usedCount / s.totalUsable) * 100).toFixed(1)))
        : 0;
      return {
        cidr: s.cidr,
        networkIp: s.networkIp,
        broadcastIp: s.broadcastIp,
        prefixLen: s.prefixLen,
        totalUsable: s.totalUsable,
        usedCount,
        freeCount: Math.max(0, s.totalUsable - usedCount),
        utilizationPct,
        category: s.category,
        source: s.source,
        description: s.description,
        entries: s.entries
      };
    })
    .sort((a, b) => {
      const catOrder = { public: 0, ptp: 1, private: 2, loopback: 3 };
      const diff = (catOrder[a.category] ?? 9) - (catOrder[b.category] ?? 9);
      if (diff !== 0) return diff;
      return ipToInt(a.networkIp) - ipToInt(b.networkIp);
    });

  return {
    subnets,
    conflicts,
    stats: {
      totalSubnets: subnets.length,
      totalIpsUsed: subnets.reduce((acc, s) => acc + s.usedCount, 0),
      totalConflicts: conflicts.length,
      publicSubnets: subnets.filter((s) => s.category === 'public').length,
      ptpSubnets: subnets.filter((s) => s.category === 'ptp').length
    },
    updatedAt: ipamRaw.updatedAt || Date.now()
  };
}
