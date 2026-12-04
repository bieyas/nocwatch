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

/**
 * Build fast lookup indexes from cached LibreNMS topology.
 */
function buildTopologyLookups(topology) {
  const devices = Array.isArray(topology?.devices) ? topology.devices : [];
  const edges = Array.isArray(topology?.edges) ? topology.edges : [];

  const deviceById = new Map();
  const deviceByKey = new Map();
  const portById = new Map();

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
      portById.set(p.port_id, {
        portId: p.port_id,
        deviceId: dev.device_id,
        ifName: p.ifName || p.ifDescr || `port-${p.port_id}`,
        ifDescr: p.ifDescr || '',
        ifAlias: p.ifAlias || '',
        ifOperStatus: p.ifOperStatus || 'unknown',
        isPhysical: Boolean(p.isPhysical)
      });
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

  return { deviceById, deviceByKey, portById, trunkByPortId };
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

  return {
    query: macQuery,
    normalizedHex: hexQuery,
    formattedMac: hexQuery.length === 12 ? formatMacColon(hexQuery) : hexQuery,
    fdbCache: fdbResult.cacheMeta,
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

    let trace = null;
    if (hex.length === 12) {
      if (!macTraceCache.has(hex)) {
        macTraceCache.set(hex, enrichFdbMatches(fdbResult.entries, hex, lookups, 25));
      }
      trace = macTraceCache.get(hex);
    }

    const likelyOrigin = trace?.summary?.likelyOrigin || null;
    let verdict = 'MAC asal tidak tercantum di pesan syslog.';
    if (originMac) {
      if (!trace || trace.summary.totalMatches === 0) {
        verdict = `MAC ${originMac} belum ditemukan di tabel FDB LibreNMS (kemungkinan sudah aged-out atau perangkat belum ter-poll).`;
      } else if (!likelyOrigin.isTrunk) {
        verdict = `Kandidat kuat pemantul: ${likelyOrigin.deviceName} port ${likelyOrigin.portName}${likelyOrigin.portAlias ? ` (${likelyOrigin.portAlias})` : ''} VLAN ${likelyOrigin.vlanId ?? '-'}.`;
      } else {
        verdict = `Terlihat di trunk ${likelyOrigin.deviceName}:${likelyOrigin.portName} -> ${likelyOrigin.lldpNeighbor?.deviceName || 'downstream'} (VLAN ${likelyOrigin.vlanId ?? '-'}).`;
      }
    }

    return {
      ...ev,
      reporter,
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
