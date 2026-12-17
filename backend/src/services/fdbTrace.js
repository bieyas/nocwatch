import { getFdbResources, getTopologyData } from './librenms.js';
import { querySyslogEvents } from './syslogReceiver.js';

/**
 * Format 12-char hex string into colon-separated lowercase MAC (aa:bb:cc:dd:ee:ff).
 */
export function formatMacColon(hex = '') {
  const clean = String(hex).replace(/[^0-9a-fA-F]/g, '').toLowerCase();
  if (clean.length !== 12) return clean;
  return clean.match(/.{1,2}/g).join(':');
}

function extractVlanNumber(name = '') {
  const m = String(name).match(/(?:vlan[-_\s]?|[-_])(\d{1,4})$/i);
  if (!m) return null;
  const n = Number(m[1]);
  return n >= 1 && n <= 4094 ? String(n) : null;
}

/**
 * Build fast lookup indexes from cached LibreNMS topology.
 */
function buildTopologyLookups(topology) {
  const devices = Array.isArray(topology?.devices) ? topology.devices : [];
  const edges = Array.isArray(topology?.edges) ? topology.edges : [];

  const deviceById = new Map();
  const deviceByKey = new Map();
  const portById = new Map();
  const macOwnerByHex = new Map();
  const vlanPeersByVid = new Map();

  for (const dev of devices) {
    const devMeta = {
      deviceId: dev.device_id,
      name: dev.sysName || dev.hostname || `device-${dev.device_id}`,
      hostname: dev.hostname || '',
      sysName: dev.sysName || '',
      os: dev.os || '',
      hardware: dev.hardware || ''
    };
    deviceById.set(dev.device_id, devMeta);

    if (dev.hostname) deviceByKey.set(String(dev.hostname).toLowerCase(), devMeta);
    if (dev.sysName) deviceByKey.set(String(dev.sysName).toLowerCase(), devMeta);

    for (const p of dev.ports || []) {
      const portName = p.ifName || p.ifDescr || `port-${p.port_id}`;
      portById.set(p.port_id, {
        portId: p.port_id,
        deviceId: dev.device_id,
        ifName: portName,
        ifDescr: p.ifDescr || '',
        ifAlias: p.ifAlias || '',
        ifOperStatus: p.ifOperStatus || 'unknown',
        isPhysical: Boolean(p.isPhysical)
      });

      const physHex = String(p.ifPhysAddress || '').replace(/[^0-9a-fA-F]/g, '').toLowerCase();
      if (physHex.length === 12) {
        if (!macOwnerByHex.has(physHex)) macOwnerByHex.set(physHex, []);
        macOwnerByHex.get(physHex).push({
          deviceId: dev.device_id,
          deviceName: devMeta.name,
          portId: p.port_id,
          portName,
          isPhysical: Boolean(p.isPhysical)
        });
      }

      const vid = p.vlanId != null ? String(p.vlanId) : extractVlanNumber(portName);
      if (vid) {
        if (!vlanPeersByVid.has(vid)) vlanPeersByVid.set(vid, []);
        vlanPeersByVid.get(vid).push({
          deviceId: dev.device_id,
          deviceName: devMeta.name,
          portName
        });
      }
    }
  }

  const trunkByPortId = new Map();
  for (const edge of edges) {
    const srcDev = deviceById.get(edge.source);
    const tgtDev = deviceById.get(edge.target);

    if (edge.sourceHandle) {
      trunkByPortId.set(edge.sourceHandle, {
        deviceId: edge.target,
        deviceName: tgtDev?.name || `device-${edge.target}`,
        portName: edge.targetLabel || 'port',
        protocol: edge.protocol || 'link'
      });
    }
    if (edge.targetHandle) {
      trunkByPortId.set(edge.targetHandle, {
        deviceId: edge.source,
        deviceName: srcDev?.name || `device-${edge.source}`,
        portName: edge.sourceLabel || 'port',
        protocol: edge.protocol || 'link'
      });
    }
  }

  return { deviceById, deviceByKey, portById, trunkByPortId, macOwnerByHex, vlanPeersByVid };
}

/**
 * Enrich matching FDB rows for a given hex query against topology lookups.
 */
function enrichFdbMatches(fdbEntries, hexQuery, lookups, limit = 100) {
  const { deviceById, portById, trunkByPortId } = lookups;
  const isExact = hexQuery.length === 12;
  const matches = [];

  for (const row of fdbEntries) {
    const rowMac = String(row.mac_address || '').replace(/[^0-9a-fA-F]/g, '').toLowerCase();
    if (!rowMac) continue;
    if (isExact ? rowMac !== hexQuery : !rowMac.includes(hexQuery)) continue;

    const dev = deviceById.get(row.device_id);
    const port = portById.get(row.port_id);
    const neighbor = trunkByPortId.get(row.port_id) || null;
    const isTrunk = Boolean(neighbor);

    matches.push({
      fdbId: row.ports_fdb_id,
      mac: formatMacColon(rowMac),
      rawMac: rowMac,
      deviceId: row.device_id,
      deviceName: dev?.name || `device-${row.device_id}`,
      hostname: dev?.hostname || '',
      os: dev?.os || '',
      portId: row.port_id,
      portName: port?.ifName || `port-${row.port_id}`,
      portAlias: port?.ifAlias || '',
      ifOperStatus: port?.ifOperStatus || 'unknown',
      vlanId: row.vlan_id ?? null,
      isTrunk,
      lldpNeighbor: neighbor,
      updatedAt: row.updated_at || row.created_at || null
    });

    if (matches.length >= limit * 4) break;
  }

  // Sort: edge/access ports first (likely reflector origin), then newest FDB timestamp
  matches.sort((a, b) => {
    if (a.isTrunk !== b.isTrunk) return a.isTrunk ? 1 : -1;
    const tA = a.updatedAt ? Date.parse(a.updatedAt) || 0 : 0;
    const tB = b.updatedAt ? Date.parse(b.updatedAt) || 0 : 0;
    return tB - tA;
  });

  const sliced = matches.slice(0, limit);
  const edgeCandidates = sliced.filter((m) => !m.isTrunk);
  const trunkSightings = sliced.filter((m) => m.isTrunk);
  const uniqueDevices = new Set(sliced.map((m) => m.deviceId)).size;

  return {
    matches: sliced,
    summary: {
      totalMatches: sliced.length,
      uniqueDevices,
      edgeCandidateCount: edgeCandidates.length,
      trunkSightingCount: trunkSightings.length,
      likelyOrigin: edgeCandidates[0] || sliced[0] || null
    }
  };
}

/**
 * Trace a MAC address (exact or partial >= 4 hex chars) across LibreNMS FDB + Topology.
 */
export async function traceMacAddress(macQuery, { forceRefresh = false, limit = 100 } = {}) {
  const hexQuery = String(macQuery || '').replace(/[^0-9a-fA-F]/g, '').toLowerCase();
  if (hexQuery.length < 4 || hexQuery.length > 12) {
    throw new Error('Format MAC tidak valid. Masukkan minimal 4 karakter hex (contoh: 00:0a:f7:39:90:12 atau 399012).');
  }

  const [fdbResult, topology] = await Promise.all([
    getFdbResources({ forceRefresh }),
    getTopologyData()
  ]);

  const lookups = buildTopologyLookups(topology);
  const { matches, summary } = enrichFdbMatches(fdbResult.entries, hexQuery, lookups, limit);
  const rawOwners = hexQuery.length === 12 ? (lookups.macOwnerByHex.get(hexQuery) || []) : [];
  const owners = [...rawOwners].sort((a, b) => Number(b.isPhysical) - Number(a.isPhysical));

  return {
    query: macQuery,
    normalizedHex: hexQuery,
    formattedMac: hexQuery.length === 12 ? formatMacColon(hexQuery) : hexQuery,
    fdbCache: fdbResult.cacheMeta,
    owners,
    summary,
    matches
  };
}

/**
 * Resolve syslog reporter metadata against topology devices.
 */
function resolveReporter(event, deviceByKey) {
  const ipKey = String(event.sourceIp || '').toLowerCase();
  const tagKey = String(event.hostTag || '').toLowerCase();
  const dev = deviceByKey.get(ipKey) || deviceByKey.get(tagKey) || null;
  return {
    deviceId: dev?.deviceId || null,
    deviceName: dev?.name || event.hostTag || event.sourceIp || 'unknown',
    sourceIp: event.sourceIp
  };
}

/**
 * Correlate MikroTik loop_protect syslog events with LibreNMS FDB to identify likely reflectors.
 */
export async function analyzeLoopReflectors({ limit = 50, forceRefresh = false } = {}) {
  const events = querySyslogEvents({ category: 'loop_protect', limit });
  const [fdbResult, topology] = await Promise.all([
    getFdbResources({ forceRefresh }),
    getTopologyData()
  ]);

  const lookups = buildTopologyLookups(topology);
  const macTraceCache = new Map();

  const correlatedEvents = events.map((ev) => {
    const reporter = resolveReporter(ev, lookups.deviceByKey);
    const originMac = ev.parsed?.originMac || null;
    const hex = originMac ? originMac.replace(/[^0-9a-fA-F]/g, '').toLowerCase() : '';
    const rxIf = ev.parsed?.rxInterface || null;
    const originIf = ev.parsed?.originInterface || null;
    const ethertype = ev.parsed?.ethertype || null;
    const evTime = ev.timestamp || ev.receivedAt || new Date().toISOString();

    let trace = null;
    if (hex.length === 12) {
      if (!macTraceCache.has(hex)) {
        macTraceCache.set(hex, enrichFdbMatches(fdbResult.entries, hex, lookups, 25));
      }
      trace = macTraceCache.get(hex);
    }

    const rawOwners = hex.length === 12 ? (lookups.macOwnerByHex.get(hex) || []) : [];
    const owners = [...rawOwners].sort((a, b) => Number(b.isPhysical) - Number(a.isPhysical));
    const primaryOwner = owners.find((o) => o.deviceId === reporter.deviceId) || owners[0] || null;
    const isSelfOrigin = Boolean(primaryOwner && reporter.deviceId && primaryOwner.deviceId === reporter.deviceId);
    const isCrossVlan = Boolean(rxIf && originIf && rxIf.toLowerCase() !== originIf.toLowerCase());
    const isQinQ = Boolean(ethertype && ethertype.toLowerCase() === '0x88a8');

    const rxVid = rxIf ? extractVlanNumber(rxIf) : null;
    const originVid = originIf ? extractVlanNumber(originIf) : null;
    const involvedPeers = [];
    for (const vid of [originVid, rxVid].filter(Boolean)) {
      for (const peer of lookups.vlanPeersByVid.get(vid) || []) {
        if (peer.deviceId !== reporter.deviceId) {
          involvedPeers.push({ vid, ...peer });
        }
      }
    }

    const likelyOrigin = trace?.summary?.likelyOrigin || null;
    let diagnosisType = 'unknown';
    let verdict = 'MAC asal tidak tercantum di pesan syslog.';

    if (isCrossVlan) {
      diagnosisType = 'cross_vlan_leak';
      const peerText = involvedPeers.length
        ? ` Perangkat terkait: ${involvedPeers.slice(0, 4).map((p) => `${p.deviceName} (VLAN ${p.vid})`).join(', ')}.`
        : '';
      verdict = `Cross-VLAN Leak di ${reporter.deviceName}: paket keluar dari ${originIf} lalu masuk kembali via ${rxIf} (cek bridge/horizon atau kebocoran VLAN di switch hilir).${peerText}`;
    } else if (isQinQ) {
      diagnosisType = 'qinq_reflection';
      verdict = `Pantulan QinQ (0x88a8) di ${reporter.deviceName}:${rxIf || '?'}${
        primaryOwner ? ` — MAC asal ${originMac} milik ${primaryOwner.deviceName}:${primaryOwner.portName}` : ''
      }. Cek LACP/RSTP & trunk QinQ pada arah ${rxIf || 'port terkait'}.`;
    } else if (originMac) {
      if (isSelfOrigin) {
        diagnosisType = 'self_origin_loop';
        verdict = `MAC ${originMac} milik ${primaryOwner.deviceName}:${primaryOwner.portName} sendiri memantul balik lewat ${
          rxIf || 'port penerima'
        }. Cek port/switch hilir pada arah ${rxIf || 'tersebut'}.`;
      } else if (!trace || trace.summary.totalMatches === 0) {
        verdict = `MAC ${originMac} belum ditemukan di tabel FDB LibreNMS (kemungkinan sudah aged-out atau perangkat belum ter-poll).`;
      } else if (!likelyOrigin.isTrunk) {
        diagnosisType = 'downstream_reflector';
        verdict = `Kandidat kuat pemantul: ${likelyOrigin.deviceName} port ${likelyOrigin.portName}${likelyOrigin.portAlias ? ` (${likelyOrigin.portAlias})` : ''} VLAN ${likelyOrigin.vlanId || 'Default'}.`;
      } else {
        diagnosisType = 'downstream_reflector';
        verdict = `Terlihat di trunk ${likelyOrigin.deviceName}:${likelyOrigin.portName} -> ${likelyOrigin.lldpNeighbor?.deviceName || 'downstream'} (VLAN ${likelyOrigin.vlanId || 'Default'}).`;
      }
    }

    return {
      ...ev,
      receivedAt: evTime,
      reporter,
      ownerInfo: primaryOwner,
      diagnosisType,
      involvedPeers: involvedPeers.slice(0, 6),
      fdbCorrelation: trace
        ? {
            totalMatches: trace.summary.totalMatches,
            edgeCandidateCount: trace.summary.edgeCandidateCount,
            likelyOrigin,
            matches: trace.matches.slice(0, 8)
          }
        : null,
      verdict
    };
  });

  // Aggregate reflector hotspots by originMac
  const hotspotMap = new Map();
  for (const ev of correlatedEvents) {
    const macKey = ev.parsed?.originMac || `unknown-${ev.id}`;
    if (!hotspotMap.has(macKey)) {
      hotspotMap.set(macKey, {
        originMac: ev.parsed?.originMac || null,
        count: 0,
        lastSeenAt: ev.receivedAt,
        firstSeenAt: ev.receivedAt,
        reporters: new Set(),
        rxInterfaces: new Set(),
        originInterfaces: new Set(),
        ownerInfo: ev.ownerInfo || null,
        diagnosisType: ev.diagnosisType,
        likelyOrigin: ev.fdbCorrelation?.likelyOrigin || null,
        verdict: ev.verdict
      });
    }
    const item = hotspotMap.get(macKey);
    item.count += 1;
    if (ev.receivedAt > item.lastSeenAt) item.lastSeenAt = ev.receivedAt;
    if (ev.receivedAt < item.firstSeenAt) item.firstSeenAt = ev.receivedAt;
    item.reporters.add(ev.reporter.deviceName);
    if (ev.parsed?.rxInterface) item.rxInterfaces.add(ev.parsed.rxInterface);
    if (ev.parsed?.originInterface) item.originInterfaces.add(ev.parsed.originInterface);
  }

  const hotspots = Array.from(hotspotMap.values())
    .map((h) => ({
      originMac: h.originMac,
      count: h.count,
      firstSeenAt: h.firstSeenAt,
      lastSeenAt: h.lastSeenAt,
      reporters: Array.from(h.reporters),
      rxInterfaces: Array.from(h.rxInterfaces),
      originInterfaces: Array.from(h.originInterfaces),
      ownerInfo: h.ownerInfo,
      diagnosisType: h.diagnosisType,
      likelyOrigin: h.likelyOrigin,
      verdict: h.verdict
    }))
    .sort((a, b) => b.count - a.count || b.lastSeenAt.localeCompare(a.lastSeenAt));

  return {
    fdbCache: fdbResult.cacheMeta,
    totalEvents: correlatedEvents.length,
    hotspots,
    events: correlatedEvents
  };
}
