import dotenv from 'dotenv';
import path from 'path';
import { fileURLToPath } from 'url';

import fs from 'fs/promises';
import { recordTopologyTransitions } from './incidentLog.js';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);
const ENV_PATH = path.resolve(__dirname, '../../.env');
dotenv.config({ path: ENV_PATH });

let currentUrl = (process.env.LIBRENMS_URL || 'https://librenms.fastkho.online').replace(/\/+$/, '');
let currentToken = process.env.LIBRENMS_TOKEN || '';

// In-Memory Cache & Single-Flight State
const CACHE_TTL_MS = 20000;        // 20s fresh TTL
const POLL_INTERVAL_MS = 25000;    // 25s background poller
const TRANSCEIVER_TTL_MS = 900000; // 15m transceiver hardware metadata cache

let cachedTopology = null;
let cacheTimestamp = 0;
let lastFetchDurationMs = 0;
let lastFetchError = null;
let inFlightFetch = null;
let pollerTimer = null;

const transceiverCache = new Map(); // port_id -> { vendor, model, serial, wavelength }
let transceiverLastFetched = 0;
let transceiverRefreshing = false;
const portBaselineMap = new Map(); // port_id -> { emaUtilPct, lastUtilPct, suddenSpike }
const portGraphMetaCache = new Map(); // cleanPortId -> { deviceId, ifName }

// FDB Cache (39k+ rows, cached 90s with single-flight protection)
const FDB_CACHE_TTL_MS = 90000;
let cachedFdbEntries = null;
let fdbCacheTimestamp = 0;
let fdbLastError = null;
let inFlightFdbFetch = null;

export function getLibreConfig() {
  const maskedToken = currentToken ? `${currentToken.slice(0, 6)}••••••••${currentToken.slice(-4)}` : '';
  return {
    url: currentUrl,
    tokenMasked: maskedToken,
    hasToken: Boolean(currentToken)
  };
}

export async function testConnection(testUrl, testToken) {
  const base = (testUrl || currentUrl).replace(/\/+$/, '') + '/api/v0';
  const token = testToken !== undefined ? testToken : currentToken;

  const start = Date.now();
  try {
    const res = await fetch(`${base}/devices`, {
      headers: { 'X-Auth-Token': token },
      signal: AbortSignal.timeout(10000)
    });

    const latencyMs = Date.now() - start;

    if (!res.ok) {
      if (res.status === 401) {
        return { success: false, error: 'Token API tidak valid (401 Unauthorized)', latencyMs };
      }
      return { success: false, error: `HTTP ${res.status} ${res.statusText}`, latencyMs };
    }

    const data = await res.json();
    const count = data.devices ? data.devices.length : 0;
    return {
      success: true,
      deviceCount: count,
      latencyMs,
      message: `Berhasil terhubung! Terdeteksi ${count} perangkat.`
    };
  } catch (err) {
    return {
      success: false,
      error: err.name === 'TimeoutError' ? 'Koneksi timeout (server tidak merespon)' : err.message,
      latencyMs: Date.now() - start
    };
  }
}

export async function updateLibreConfig(newUrl, newToken) {
  const trimmedUrl = (newUrl || '').trim().replace(/\/+$/, '');
  const trimmedToken = (newToken || '').trim();

  // Test connection first
  const testRes = await testConnection(trimmedUrl, trimmedToken || currentToken);
  if (!testRes.success) {
    throw new Error(testRes.error || 'Gagal memverifikasi koneksi ke server LibreNMS');
  }

  currentUrl = trimmedUrl;
  if (trimmedToken) {
    currentToken = trimmedToken;
  }

  // Invalidate topology & transceiver cache when configuration changes
  cachedTopology = null;
  cacheTimestamp = 0;
  lastFetchError = null;
  transceiverCache.clear();
  transceiverLastFetched = 0;

  // Update .env file permanently
  try {
    const envContent = `PORT=${process.env.PORT || 3001}\nLIBRENMS_URL=${currentUrl}\nLIBRENMS_TOKEN=${currentToken}\n`;
    await fs.writeFile(ENV_PATH, envContent, 'utf-8');
  } catch (err) {
    console.error('Failed to update .env:', err.message);
  }

  return {
    success: true,
    url: currentUrl,
    deviceCount: testRes.deviceCount
  };
}

/**
 * Fetch helper with LibreNMS authorization header and timeout protection
 */
async function apiGet(endpoint, timeoutMs = 15000) {
  const url = `${currentUrl}/api/v0${endpoint}`;
  const res = await fetch(url, {
    headers: {
      'X-Auth-Token': currentToken
    },
    signal: AbortSignal.timeout(timeoutMs)
  });

  if (!res.ok) {
    if (res.status === 404) return null; // e.g. /links returns 404 if no links
    throw new Error(`LibreNMS API error: ${res.status} ${res.statusText} on ${endpoint}`);
  }

  return await res.json();
}

/**
 * Check if an interface name is physical
 */
function isPhysicalPort(ifName = '', ifType = '') {
  const lower = ifName.toLowerCase();
  if (lower.startsWith('ether') || 
      lower.startsWith('sfp') || 
      lower.startsWith('qsfp') || 
      lower.startsWith('combo') ||
      lower.startsWith('ge') || 
      lower.startsWith('xg') ||
      lower.startsWith('eth') ||
      lower.startsWith('port') ||
      lower.startsWith('pon') ||
      lower.startsWith('gpon') ||
      lower.startsWith('epon')) {
    return true;
  }
  // Check common physical types
  if (ifType === 'ethernetCsmacd' || ifType === 'gigabitEthernet' || ifType === 'optical') {
    return true;
  }
  return false;
}

/**
 * Get all devices from LibreNMS
 */
export async function getDevices() {
  const data = await apiGet('/devices', 25000);
  return (data && data.devices) ? data.devices : [];
}

/**
 * Map a raw LibreNMS port row into normalized port object
 */
function mapPortRow(p) {
  const ifSpeed = Number(p.ifSpeed || 0);
  let inRate = Number(p.ifInOctets_rate || 0);
  let outRate = Number(p.ifOutOctets_rate || 0);
  let inPps = Number(p.ifInUcastPkts_rate || 0);
  let outPps = Number(p.ifOutUcastPkts_rate || 0);
  const rawUtilPct = ifSpeed > 0 ? (Math.max(inRate, outRate) * 8 * 100) / ifSpeed : 0;

  // Guard against LibreNMS 32-bit SNMP counter-wrap / reboot spikes (e.g. >120% of interface speed)
  const isCounterGlitch = ifSpeed > 0 && rawUtilPct > 120;
  if (isCounterGlitch) {
    inRate = 0;
    outRate = 0;
    inPps = 0;
    outPps = 0;
  }

  const totalPps = inPps + outPps;
  const avgPktBytes = totalPps >= 1000 ? Math.round((inRate + outRate) / totalPps) : null;
  const curUtilPct = isCounterGlitch ? 0 : rawUtilPct;

  const pidKey = String(p.port_id);
  const prevBase = portBaselineMap.get(pidKey);
  let suddenSpike = false;
  let ppsSpike = false;
  let baselineUtilPct = Number(curUtilPct.toFixed(1));

  if (prevBase) {
    baselineUtilPct = Number(prevBase.emaUtilPct.toFixed(1));
    if (!isCounterGlitch && curUtilPct >= 70 && curUtilPct - prevBase.emaUtilPct >= 40) {
      suddenSpike = true;
    }
    if (!isCounterGlitch && totalPps >= 25000 && prevBase.emaPps > 0 && totalPps >= prevBase.emaPps * 2.5) {
      ppsSpike = true;
    }
    const nextEma = suddenSpike || isCounterGlitch ? prevBase.emaUtilPct : prevBase.emaUtilPct * 0.7 + curUtilPct * 0.3;
    const nextEmaPps = ppsSpike || isCounterGlitch ? prevBase.emaPps : prevBase.emaPps * 0.7 + totalPps * 0.3;
    portBaselineMap.set(pidKey, { emaUtilPct: nextEma, emaPps: nextEmaPps, lastUtilPct: curUtilPct, suddenSpike });
  } else {
    portBaselineMap.set(pidKey, { emaUtilPct: curUtilPct, emaPps: totalPps, lastUtilPct: curUtilPct, suddenSpike: false });
  }

  return {
    port_id: p.port_id,
    device_id: p.device_id,
    ifIndex: p.ifIndex,
    ifName: p.ifName || p.ifDescr || `port-${p.port_id}`,
    ifDescr: p.ifDescr || '',
    ifAlias: p.ifAlias || '',
    ifType: p.ifType || '',
    ifSpeed,
    ifDuplex: p.ifDuplex || null,
    ifOperStatus: p.ifOperStatus || 'unknown',
    ifAdminStatus: p.ifAdminStatus || 'up',
    ifPhysAddress: p.ifPhysAddress || '',
    ifInErrors: Number(p.ifInErrors || 0),
    ifOutErrors: Number(p.ifOutErrors || 0),
    ifInErrors_rate: Number(p.ifInErrors_rate || 0),
    ifOutErrors_rate: Number(p.ifOutErrors_rate || 0),
    ifInOctets_rate: inRate,
    ifOutOctets_rate: outRate,
    ifInUcastPkts_rate: inPps,
    ifOutUcastPkts_rate: outPps,
    totalPps,
    avgPktBytes,
    ppsSpike,
    suddenSpike,
    baselineUtilPct,
    isPhysical: isPhysicalPort(p.ifName || p.ifDescr, p.ifType)
  };
}

/**
 * Get all ports for a specific device
 */
export async function getDevicePorts(deviceId) {
  const columns = 'port_id,device_id,ifIndex,ifName,ifDescr,ifAlias,ifType,ifOperStatus,ifAdminStatus,ifSpeed,ifDuplex,ifPhysAddress,ifInErrors,ifOutErrors,ifInErrors_rate,ifOutErrors_rate,ifInOctets_rate,ifOutOctets_rate,ifInUcastPkts_rate,ifOutUcastPkts_rate';
  const data = await apiGet(`/devices/${deviceId}/ports?columns=${columns}`);
  if (!data || !data.ports) return [];
  return data.ports.map(mapPortRow);
}

/**
 * Batch fetch ALL ports across all devices in 1 HTTP request
 */
export async function getAllPortsBatch() {
  const columns = 'port_id,device_id,ifIndex,ifName,ifDescr,ifAlias,ifType,ifOperStatus,ifAdminStatus,ifSpeed,ifDuplex,ifPhysAddress,ifInErrors,ifOutErrors,ifInErrors_rate,ifOutErrors_rate,ifInOctets_rate,ifOutOctets_rate,ifInUcastPkts_rate,ifOutUcastPkts_rate';
  const data = await apiGet(`/ports?columns=${columns}`, 30000);
  if (!data || !data.ports) return [];
  return data.ports.map(mapPortRow);
}

/**
 * Batch fetch ALL LLDP/MNDP links in 1 HTTP request
 */
export async function getAllLinksBatch() {
  const data = await apiGet('/resources/links', 25000);
  return (data && data.links) ? data.links : [];
}

/**
 * Batch fetch ALL sensors (dBm, temperature, voltage, fanspeed, power, state) in 1 HTTP request
 */
export async function getAllSensorsBatch() {
  const data = await apiGet('/resources/sensors', 20000);
  return (data && Array.isArray(data.sensors)) ? data.sensors : [];
}

/**
 * Backward-compatible helper for dBm sensors
 */
export async function getAllDbmSensorsBatch() {
  const all = await getAllSensorsBatch();
  return all.filter(s => s.sensor_class === 'dbm');
}

let alertsCache = null;
let alertsCacheTs = 0;
const ALERTS_TTL_MS = 30000;

/**
 * Fetch active LibreNMS alerts (/api/v0/alerts?state=1) with 30s cache
 */
export async function getActiveAlertsBatch({ forceRefresh = false } = {}) {
  if (!forceRefresh && alertsCache && Date.now() - alertsCacheTs < ALERTS_TTL_MS) {
    return alertsCache;
  }
  const data = await apiGet('/alerts?state=1', 12000).catch(() => null);
  const rows = Array.isArray(data?.alerts) ? data.alerts : [];
  alertsCache = rows;
  alertsCacheTs = Date.now();
  return rows;
}

/**
 * Evaluate a LibreNMS sensor row against vendor-provided thresholds.
 */
function evaluateSensorStatus(s) {
  const cur = s.sensor_current != null ? Number(s.sensor_current) : null;
  if (cur == null || Number.isNaN(cur)) return 'normal';

  const cls = String(s.sensor_class || '').toLowerCase();
  const hi = s.sensor_limit != null ? Number(s.sensor_limit) : null;
  const hiWarn = s.sensor_limit_warn != null ? Number(s.sensor_limit_warn) : null;
  const lo = s.sensor_limit_low != null ? Number(s.sensor_limit_low) : null;
  const loWarn = s.sensor_limit_low_warn != null ? Number(s.sensor_limit_low_warn) : null;

  if (cls === 'state') {
    if (/rxloss/i.test(String(s.sensor_type || s.sensor_descr || '')) && cur >= 1) {
      return 'critical';
    }
    return 'normal';
  }

  if (cls === 'fanspeed') {
    // Some Mikrotik CRS switches report fan1-speed=0 when idle/passive; only alert if sensor_alert=1 and lo>0 and hi>0
    if (hi != null && hi > 0 && cur > hi) return 'warning';
    if (lo != null && lo > 0 && cur > 0 && cur < lo) return 'warning';
    return 'normal';
  }

  if (hi != null && hi > 0 && cur >= hi) return 'critical';
  if (lo != null && lo > 0 && cur <= lo) return 'critical';
  if (hiWarn != null && hiWarn > 0 && cur >= hiWarn) return 'warning';
  if (loWarn != null && loWarn > 0 && cur <= loWarn) return 'warning';

  if (cls === 'temperature') {
    if (cur >= 75) return 'critical';
    if (cur >= 65) return 'warning';
  }

  return 'normal';
}

/**
 * Batch fetch ALL BGP peers from LibreNMS (/api/v0/bgp)
 */
export async function getAllBgpPeersBatch() {
  const data = await apiGet('/bgp', 10000);
  if (!data) return [];
  return data.bgp_peers || data.bgpPeers || data.bgp || [];
}

let ipamCache = null;
let ipamCacheTs = 0;
const IPAM_TTL_MS = 60000;

/**
 * Batch fetch ALL IPv4 addresses & networks from LibreNMS (cached 60s)
 */
export async function getIpamResourcesBatch({ forceRefresh = false } = {}) {
  if (!forceRefresh && ipamCache && Date.now() - ipamCacheTs < IPAM_TTL_MS) {
    return ipamCache;
  }
  const [addrRes, netRes] = await Promise.all([
    apiGet('/resources/ip/addresses', 15000).catch(() => null),
    apiGet('/resources/ip/networks', 15000).catch(() => null)
  ]);
  const addresses = addrRes?.ip_addresses || addrRes?.addresses || [];
  const networks = netRes?.ip_networks || netRes?.networks || [];
  ipamCache = { addresses, networks, updatedAt: Date.now() };
  ipamCacheTs = Date.now();
  return ipamCache;
}

/**
 * Return cached Set of port_id strings that hold routed L3 PTP (/30 or /31) IPv4 addresses
 */
export function getCachedRoutedPortIds() {
  const routed = new Set();
  for (const addr of ipamCache?.addresses || []) {
    const plen = Number(addr.ipv4_prefixlen);
    if ((plen === 30 || plen === 31) && addr.port_id) {
      routed.add(String(addr.port_id));
    }
  }
  return routed;
}

/**
 * Refresh hardware transceiver metadata (vendor, wavelength, serial) asynchronously in background
 */
async function refreshTransceiverCacheInBackground(devices) {
  if (transceiverRefreshing) return;
  if (Date.now() - transceiverLastFetched < TRANSCEIVER_TTL_MS && transceiverCache.size > 0) return;

  transceiverRefreshing = true;
  try {
    const infraDevices = devices.filter(d => (d.os || '').toLowerCase() !== 'ping');
    // Fetch in small batches of 8 to avoid stressing LibreNMS
    for (let i = 0; i < infraDevices.length; i += 8) {
      const batch = infraDevices.slice(i, i + 8);
      const results = await Promise.all(
        batch.map(d => apiGet(`/devices/${d.device_id}/transceivers`, 8000).catch(() => null))
      );
      for (const res of results) {
        for (const t of (res?.transceivers || [])) {
          if (t.port_id) {
            transceiverCache.set(String(t.port_id), {
              vendor: t.vendor || '',
              model: t.model || '',
              serial: t.serial || '',
              wavelength: t.wavelength || 0
            });
          }
        }
      }
    }
    transceiverLastFetched = Date.now();
  } catch (err) {
    console.warn('Background transceiver refresh warning:', err.message);
  } finally {
    transceiverRefreshing = false;
  }
}

/**
 * Get links (LLDP / MNDP / CDP) for a specific device
 */
export async function getDeviceLinks(deviceId) {
  const data = await apiGet(`/devices/${deviceId}/links`);
  if (!data || !data.links) return [];
  return data.links;
}

/**
 * Get optical power (dBm) sensors and transceiver details for a device
 */
export async function getDeviceOpticalData(deviceId) {
  try {
    const [dbmHealth, transceiversRes] = await Promise.all([
      apiGet(`/devices/${deviceId}/health/dbm`).catch(() => null),
      apiGet(`/devices/${deviceId}/transceivers`).catch(() => null)
    ]);

    const opticalMap = new Map(); // key: portName or portId

    // Map transceivers if available
    const transceivers = transceiversRes?.transceivers || [];
    for (const t of transceivers) {
      if (t.port_id) {
        opticalMap.set(`id-${t.port_id}`, {
          vendor: t.vendor || '',
          model: t.model || '',
          serial: t.serial || '',
          wavelength: t.wavelength || 0,
          txPower: null,
          rxPower: null
        });
      }
    }

    // Process DBM sensors
    const graphs = dbmHealth?.graphs || [];
    if (graphs.length > 0) {
      // Fetch sensor details in parallel
      const sensorPromises = graphs.slice(0, 10).map(g => 
        apiGet(`/devices/${deviceId}/health/dbm/${g.sensor_id}`).catch(() => null)
      );

      const sensorResults = await Promise.all(sensorPromises);

      for (const res of sensorResults) {
        const item = res?.graphs?.[0];
        if (!item || item.sensor_current == null) continue;

        const descr = (item.sensor_descr || '').trim();
        const currentVal = Number(item.sensor_current);

        const isTx = descr.toLowerCase().includes('tx');
        const isRx = descr.toLowerCase().includes('rx');
        
        let portKey = descr.replace(/\s+(tx|rx|tx-power|rx-power)$/i, '').trim().toLowerCase();
        let idKey = item.entPhysicalIndex ? `id-${item.entPhysicalIndex}` : null;

        // Find existing or create
        let entry = opticalMap.get(portKey) || (idKey ? opticalMap.get(idKey) : null);
        if (!entry) {
          entry = {
            vendor: '',
            model: '',
            serial: '',
            wavelength: 0,
            txPower: null,
            rxPower: null
          };
          opticalMap.set(portKey, entry);
          if (idKey) opticalMap.set(idKey, entry);
        }

        if (isTx) entry.txPower = currentVal;
        if (isRx) entry.rxPower = currentVal;
      }
    }

    return opticalMap;
  } catch (err) {
    console.error(`Optical fetch error for device ${deviceId}:`, err.message);
    return new Map();
  }
}

/**
 * Extract VLAN ID and name from port info
 */
function extractVlanInfo(ifName = '', ifDescr = '', ifAlias = '') {
  const combined = `${ifName} ${ifDescr} ${ifAlias}`;
  const match = combined.match(/vlan[-_]?(\d+)/i) || combined.match(/\b(\d{2,4})\b/);
  if (match) {
    const vlanId = match[1];
    // Descriptive label
    let label = `VLAN ${vlanId}`;
    if (combined.toLowerCase().includes('pppoe')) label += ' (PPPoE)';
    else if (combined.toLowerCase().includes('trunk') || combined.toLowerCase().includes('ldp')) label += ' (Trunk/LDP)';
    else if (combined.toLowerCase().includes('mgmt') || combined.toLowerCase().includes('management')) label += ' (Mgmt)';
    else if (combined.toLowerCase().includes('ospf')) label += ' (OSPF)';
    return { vlanId, label };
  }
  return null;
}

/**
 * Normalizes string by stripping special chars for fuzzy matching
 */
export function normalizeStr(str = '') {
  return str.toLowerCase().replace(/[^a-z0-9]/g, '');
}

/**
 * Extracts base physical port name from MikroTik/Cisco names:
 * e.g. "bridge1/sfp-sfpplus6 gondek (d401c36817fd)" -> "sfp-sfpplus6"
 * e.g. "sfp-sfpplus6-Tembelang" -> "sfp-sfpplus6"
 * e.g. "sfp4 - Putra-lati" -> "sfp4"
 * e.g. "bridgeLocal/combo1 (2cc81bf015ad)" -> "combo1"
 */
export function extractBasePort(name = '') {
  if (!name) return '';
  let clean = name.replace(/\s*\([a-f0-9:.-]+\)\s*/gi, '').trim();
  if (clean.includes('/')) {
    clean = clean.split('/').pop().trim();
  }
  const match = clean.match(/(?:^|[^a-z0-9])(sfp-sfpplus\d+|qsfp-plus\d+|qsfp\d+|sfp\d+|ether\d+|combo\d+|ge\d+|xg\d+|pon\d+)/i);
  if (match) {
    return match[1].toLowerCase();
  }
  return clean.toLowerCase();
}

/**
 * Check if a port label/name represents a physical port
 */
export function isPhysicalPortName(name = '') {
  if (!name) return false;
  const l = name.toLowerCase();
  if (l.includes('vlan') && !l.includes('sfp') && !l.includes('ether')) return false;
  if (l.startsWith('lo') || l.startsWith('bridge') || l.startsWith('bond')) return false;
  return l.startsWith('ether') || l.startsWith('sfp') || l.startsWith('combo') || l.startsWith('pon') || l.startsWith('ge') || l.startsWith('xg');
}

/**
 * Resolve remote device by hostname or sysName with network-aware heuristics
 */
export function resolveDevice(remoteHostname, fullDevices, deviceByName, deviceByNorm) {
  if (!remoteHostname) return null;
  const lower = remoteHostname.toLowerCase().trim();
  const norm = normalizeStr(lower);

  if (deviceByName.has(lower)) return deviceByName.get(lower);
  if (deviceByNorm.has(norm)) return deviceByNorm.get(norm);

  // Network-specific MikroTik sysName mapping:
  if (lower.includes('309') && (lower.includes('crs') || lower.includes('kuwek') || lower.includes('taras') || lower.includes('sw'))) {
    return fullDevices.find(d => (d.sysName || '').includes('309')) || null;
  }
  if (lower.includes('taras-2') || lower.includes('taras 2')) {
    return fullDevices.find(d => (d.sysName || '').includes('taras-2')) || null;
  }
  if (lower.includes('bilqis') && (lower.includes('317') || lower.includes('switchbilqis') || lower.includes('crs'))) {
    return fullDevices.find(d => (d.sysName || '').includes('bilqis')) || null;
  }
  if (lower.includes('pgri')) {
    return fullDevices.find(d => (d.sysName || '').includes('pgri')) || null;
  }
  if (lower.includes('tembelang')) {
    return fullDevices.find(d => (d.sysName || '').includes('tembelang')) || null;
  }
  if (lower.includes('rejoagung')) {
    return fullDevices.find(d => (d.sysName || '').includes('rejoagung')) || null;
  }

  // Substring match on normalized name
  for (const d of fullDevices) {
    const dNorm = normalizeStr(d.sysName || d.hostname);
    if (dNorm && dNorm.length >= 5 && (norm.includes(dNorm) || dNorm.includes(norm))) {
      return d;
    }
  }

  return null;
}

/**
 * Match port on device by name, descr, alias, or base physical port
 */
export function findPortOnDevice(device, portIdentifier) {
  if (!device || !portIdentifier) return null;
  const lower = portIdentifier.toLowerCase().trim();
  const baseTarget = extractBasePort(portIdentifier);

  // 1. Direct match on ifName, ifDescr, or ifAlias
  let found = device.ports.find(p => 
    p.ifName.toLowerCase() === lower ||
    p.ifDescr.toLowerCase() === lower ||
    p.ifAlias.toLowerCase() === lower
  );
  if (found) return found;

  // 2. Base port match (e.g. sfp-sfpplus6 matching sfp-sfpplus6-Tembelang)
  if (isPhysicalPortName(baseTarget)) {
    found = device.ports.find(p => extractBasePort(p.ifName) === baseTarget);
    if (found) return found;
  }

  // 3. Port alias includes target or target includes alias
  const norm = normalizeStr(portIdentifier);
  if (norm.length >= 3) {
    found = device.ports.find(p => {
      const pNorm = normalizeStr(p.ifName);
      const aNorm = normalizeStr(p.ifAlias || '');
      return pNorm === norm || (norm.length >= 4 && pNorm.includes(norm)) || (aNorm.length >= 4 && aNorm.includes(norm));
    });
    if (found) return found;
  }

  return null;
}

/**
 * Build Device & Port Lookup Map and Resolve All Links
 */
export function resolveTopologyEdges(fullDevices) {
  const deviceById = new Map();
  const deviceByName = new Map();
  const deviceByNorm = new Map();
  const portById = new Map();

  for (const dev of fullDevices) {
    deviceById.set(dev.device_id, dev);
    const host = (dev.hostname || '').toLowerCase();
    const sysName = (dev.sysName || '').toLowerCase();
    if (host) {
      deviceByName.set(host, dev);
      deviceByNorm.set(normalizeStr(host), dev);
    }
    if (sysName) {
      deviceByName.set(sysName, dev);
      deviceByNorm.set(normalizeStr(sysName), dev);
    }

    for (const port of dev.ports) {
      portById.set(port.port_id, port);
    }
  }

  const candidateEdges = [];

  // A. RECOVER CRITICAL PHYSICAL LINKS FROM RECIPROCAL PORT ALIASES & DESCRIPTIONS
  for (let i = 0; i < fullDevices.length; i++) {
    for (let j = i + 1; j < fullDevices.length; j++) {
      const devA = fullDevices[i];
      const devB = fullDevices[j];
      const nameA = (devA.sysName || '').toLowerCase();
      const nameB = (devB.sysName || '').toLowerCase();

      for (const pA of devA.ports) {
        if (!pA.isPhysical) continue;
        const textA = `${pA.ifName} ${pA.ifAlias} ${pA.ifDescr}`.toLowerCase();

        for (const pB of devB.ports) {
          if (!pB.isPhysical) continue;
          const textB = `${pB.ifName} ${pB.ifAlias} ${pB.ifDescr}`.toLowerCase();

          let matched = false;
          // CRS-309 Taras <-> CRS-305 Tembelang
          if (nameA.includes('309') && textA.includes('tembelang') && nameB.includes('tembelang') && textB.includes('309')) matched = true;
          // CRS-309 Taras <-> CRS-AUFA-TARAS-2
          if (nameA.includes('309') && (textA.includes('310') || textA.includes('taras')) && nameB.includes('taras-2') && (textB.includes('309') || textB.includes('taras'))) matched = true;
          // CRS-309 Taras <-> CRS317 Bilqis
          if (nameA.includes('309') && textA.includes('bilqis') && nameB.includes('bilqis') && (textB.includes('bonding2216') || textB.includes('taras') || textB.includes('bilqis'))) {
            if ((textA.includes('bilqis-2') || textA.includes('sfpplus4')) && textB.includes('4bonding')) matched = true;
            else if ((textA.includes('bilqis') || textA.includes('sfpplus5')) && textB.includes('3bonding')) matched = true;
          }
          // Ploso <-> Rejoagung
          if (nameA.includes('ploso') && (textA.includes('rejoagung') || textA.includes('plp')) && nameB.includes('rejoagung') && (textB.includes('plp') || textB.includes('ploso'))) matched = true;
          // Tembelang <-> Rejoagung
          if (nameA.includes('tembelang') && (textA.includes('rejoagung') || textA.includes('sentul')) && nameB.includes('rejoagung') && (textB.includes('tembelang') || textB.includes('sentul'))) matched = true;
          // Sentono <-> Rejoagung
          if (nameA.includes('sentono') && textA.includes('rejoagung') && nameB.includes('rejoagung') && textB.includes('sentono')) matched = true;
          // NOC <-> CSS aufa 1
          if (nameA.includes('noc') && (textA.includes('uplink') || textA.includes('noc')) && nameB.includes('css aufa 1') && (textB.includes('noc') || textB.includes('uplink'))) matched = true;
          // Sembung <-> Bilqis
          if (nameA.includes('sembung') && (textA.includes('sfp1') || textA.includes('bilqis')) && nameB.includes('bilqis') && (textB.includes('aufa') && textB.includes('11'))) matched = true;

          if (matched) {
            candidateEdges.push({
              id: `edge-alias-${devA.device_id}-${pA.port_id}-${devB.device_id}-${pB.port_id}`,
              source: `dev-${devA.device_id}`,
              sourceHandle: `port-${pA.port_id}`,
              sourceLabel: pA.ifName,
              target: `dev-${devB.device_id}`,
              targetHandle: `port-${pB.port_id}`,
              targetLabel: pB.ifName,
              protocol: 'alias-verified',
              active: true,
              score: 100,
              isPhysicalLink: true
            });
          }
        }
      }
    }
  }

  // B. RESOLVE LLDP / MNDP LINKS FROM LIBRENMS
  for (const dev of fullDevices) {
    const localDevId = `dev-${dev.device_id}`;
    
    // Count neighbor density per local port
    const portNeighborCount = new Map();
    for (const l of dev.links) {
      portNeighborCount.set(l.local_port_id, (portNeighborCount.get(l.local_port_id) || 0) + 1);
    }

    for (const link of dev.links) {
      const localPort = portById.get(link.local_port_id);
      const localPortId = `port-${link.local_port_id}`;

      // Resolve remote device
      let remoteDev = null;
      if (link.remote_device_id && link.remote_device_id > 0 && deviceById.has(link.remote_device_id)) {
        remoteDev = deviceById.get(link.remote_device_id);
      } else if (link.remote_hostname) {
        remoteDev = resolveDevice(link.remote_hostname, fullDevices, deviceByName, deviceByNorm);
      }

      if (!remoteDev || remoteDev.device_id === dev.device_id) continue;

      const remoteDevId = `dev-${remoteDev.device_id}`;

      // Resolve remote port
      let targetPort = null;
      if (link.remote_port_id && portById.has(link.remote_port_id)) {
        targetPort = portById.get(link.remote_port_id);
      } else if (link.remote_port) {
        targetPort = findPortOnDevice(remoteDev, link.remote_port);
      }

      const targetPortId = targetPort ? `port-${targetPort.port_id}` : null;
      const targetPortName = targetPort ? targetPort.ifName : (link.remote_port || 'port');

      const isSrcPhys = isPhysicalPortName(localPort?.ifName || '');
      const isTgtPhys = isPhysicalPortName(targetPortName);
      const isBothPhys = isSrcPhys && isTgtPhys;

      // Assign link confidence score
      let score = 50;
      const neighborCount = portNeighborCount.get(link.local_port_id) || 1;
      if (neighborCount > 10) {
        // MNDP broadcast storm (e.g. noc-new ether1 having 257 neighbors)
        score = 5;
      } else if (neighborCount > 2) {
        score = 20;
      } else if (isBothPhys) {
        score = 75;
      }

      candidateEdges.push({
        id: `edge-${link.id || Math.random().toString(36).substring(2, 9)}`,
        source: localDevId,
        sourceHandle: localPortId,
        sourceLabel: localPort ? localPort.ifName : 'port',
        target: remoteDevId,
        targetHandle: targetPortId,
        targetLabel: targetPortName,
        protocol: link.protocol,
        active: link.active === 1,
        score,
        isPhysicalLink: isBothPhys && score >= 20
      });
    }
  }

  // Sort all candidates by confidence score (descending)
  candidateEdges.sort((a, b) => b.score - a.score);

  // Deduplicate bidirectional edges
  const resolvedEdges = [];
  const edgeKeySet = new Set();

  for (const edge of candidateEdges) {
    const sortedEndpoints = [
      `${edge.source}:${edge.sourceHandle}`,
      `${edge.target}:${edge.targetHandle || 'unknown'}`
    ].sort().join(' <-> ');

    if (edgeKeySet.has(sortedEndpoints)) continue;
    edgeKeySet.add(sortedEndpoints);

    resolvedEdges.push(edge);
  }

  return resolvedEdges;
}

/**
 * Execute 4-batch LibreNMS fetch, assemble full topology graph, and update cache
 */
async function fetchAndAssembleTopology() {
  const start = Date.now();

  // 5 Batch Requests instead of 350+ N+1 requests!
  const [rawDevices, allPorts, allLinks, allSensors, allBgpPeers] = await Promise.all([
    getDevices(),
    getAllPortsBatch(),
    getAllLinksBatch(),
    getAllSensorsBatch().catch(() => []),
    getAllBgpPeersBatch().catch(() => [])
  ]);

  // Kick off non-blocking background transceiver metadata refresh (15m TTL)
  refreshTransceiverCacheInBackground(rawDevices);

  // Index ports, links, and all sensors by device_id
  const portsByDev = new Map();
  for (const port of allPorts) {
    if (!portsByDev.has(port.device_id)) portsByDev.set(port.device_id, []);
    portsByDev.get(port.device_id).push(port);
  }

  const linksByDev = new Map();
  for (const link of allLinks) {
    if (!linksByDev.has(link.local_device_id)) linksByDev.set(link.local_device_id, []);
    linksByDev.get(link.local_device_id).push(link);
  }

  const sensorsByDev = new Map();
  for (const sensor of allSensors) {
    if (!sensorsByDev.has(sensor.device_id)) sensorsByDev.set(sensor.device_id, []);
    sensorsByDev.get(sensor.device_id).push(sensor);
  }

  const bgpByDev = new Map();
  for (const peer of allBgpPeers) {
    const devId = peer.device_id;
    if (!devId) continue;
    if (!bgpByDev.has(devId)) bgpByDev.set(devId, []);
    bgpByDev.get(devId).push({
      bgpLocalAs: peer.bgpLocalAs || null,
      bgpPeerIdentifier: peer.bgpPeerIdentifier || '',
      bgpPeerRemoteAs: peer.bgpPeerRemoteAs || null,
      astext: peer.astext || '',
      bgpPeerState: (peer.bgpPeerState || 'unknown').toLowerCase(),
      bgpPeerAdminStatus: (peer.bgpPeerAdminStatus || 'start').toLowerCase(),
      bgpPeerFsmEstablishedTime: Number(peer.bgpPeerFsmEstablishedTime || 0)
    });
  }

  const fullDevices = rawDevices.map((dev) => {
    const ports = portsByDev.get(dev.device_id) || [];
    const links = linksByDev.get(dev.device_id) || [];
    const devSensors = sensorsByDev.get(dev.device_id) || [];
    const bgpPeers = bgpByDev.get(dev.device_id) || [];

    // Build quick optical lookup by ifIndex AND by normalized port name
    const opticalByIfIndex = new Map();
    const opticalByName = new Map();

    const getOrCreateOpt = (map, key) => {
      if (!map.has(key)) {
        map.set(key, {
          txPower: null,
          rxPower: null,
          prevTxPower: null,
          prevRxPower: null,
          temperature: null,
          voltage: null,
          rxLoss: false,
          lastupdate: null
        });
      }
      return map.get(key);
    };

    const boardTemps = [];
    const boardVolts = [];
    const fanAlerts = [];
    const rxLossPorts = [];
    let powerWatts = null;

    for (const s of devSensors) {
      if (s.sensor_current == null) continue;
      const cls = String(s.sensor_class || '').toLowerCase();
      const descr = (s.sensor_descr || '').trim();
      const lowerDescr = descr.toLowerCase();
      const lowerIndex = (s.sensor_index || '').toLowerCase();
      const currentVal = Number(s.sensor_current);
      const prevVal = s.sensor_prev != null ? Number(s.sensor_prev) : null;
      const status = evaluateSensorStatus(s);
      const ifIdxKey = s.entPhysicalIndex != null ? String(s.entPhysicalIndex) : null;

      if (cls === 'dbm') {
        const isTx = /\btx\b|tx[-_\s]?power|opticaltxpower/i.test(lowerDescr) || /opticaltxpower|txpower/i.test(lowerIndex);
        const isRx = /\brx\b|rx[-_\s]?power|opticalrxpower/i.test(lowerDescr) || /opticalrxpower|rxpower/i.test(lowerIndex);
        const portNameKey = descr.replace(/\s+(tx|rx|tx-power|rx-power)$/i, '').trim().toLowerCase();
        const applyVals = (entry) => {
          if (isTx) {
            entry.txPower = currentVal;
            entry.prevTxPower = prevVal;
          }
          if (isRx) {
            entry.rxPower = currentVal;
            entry.prevRxPower = prevVal;
          }
          if (s.lastupdate) entry.lastupdate = s.lastupdate;
        };
        if (ifIdxKey) applyVals(getOrCreateOpt(opticalByIfIndex, ifIdxKey));
        if (portNameKey) applyVals(getOrCreateOpt(opticalByName, portNameKey));
      } else if (cls === 'temperature') {
        const isBoardTemp = /cpu|board|processor|system|ambient|chassis/i.test(lowerDescr);
        if (isBoardTemp || !ifIdxKey) {
          boardTemps.push({
            descr,
            value: currentVal,
            limit: s.sensor_limit != null ? Number(s.sensor_limit) : null,
            status
          });
        } else {
          const portKey = descr.replace(/\s+(temp|temperature)$/i, '').trim().toLowerCase();
          if (ifIdxKey) getOrCreateOpt(opticalByIfIndex, ifIdxKey).temperature = currentVal;
          if (portKey) getOrCreateOpt(opticalByName, portKey).temperature = currentVal;
        }
      } else if (cls === 'voltage') {
        const isSfpVcc = (ifIdxKey && currentVal > 0 && currentVal < 5.5) || /sfp|qsfp|optical|vcc/i.test(lowerDescr);
        if (isSfpVcc) {
          const portKey = descr.replace(/\s+(volt|voltage|vcc)$/i, '').trim().toLowerCase();
          if (ifIdxKey) getOrCreateOpt(opticalByIfIndex, ifIdxKey).voltage = currentVal;
          if (portKey) getOrCreateOpt(opticalByName, portKey).voltage = currentVal;
        } else {
          boardVolts.push({
            descr,
            value: currentVal,
            low: s.sensor_limit_low != null ? Number(s.sensor_limit_low) : null,
            high: s.sensor_limit != null ? Number(s.sensor_limit) : null,
            status
          });
        }
      } else if (cls === 'power' && /power-consumption|total|psu/i.test(lowerDescr)) {
        powerWatts = currentVal;
      } else if (cls === 'fanspeed' && status !== 'normal') {
        fanAlerts.push({ descr, value: currentVal, status });
      } else if (cls === 'state' && /rxloss/i.test(String(s.sensor_type || lowerDescr))) {
        const isLoss = currentVal >= 1;
        const portKey = descr.replace(/\s+rx(\s+loss)?$/i, '').trim().toLowerCase();
        if (ifIdxKey) getOrCreateOpt(opticalByIfIndex, ifIdxKey).rxLoss = isLoss;
        if (portKey) getOrCreateOpt(opticalByName, portKey).rxLoss = isLoss;
        if (isLoss) rxLossPorts.push(portKey || descr);
      }
    }

    const rankTier = { normal: 0, warning: 1, critical: 2 };
    const topTemp = [...boardTemps].sort((a, b) => b.value - a.value)[0] || null;
    const worstTemp = [...boardTemps].sort((a, b) => rankTier[b.status] - rankTier[a.status] || b.value - a.value)[0] || null;
    const worstVolt = [...boardVolts].sort((a, b) => rankTier[b.status] - rankTier[a.status] || a.value - b.value)[0] || null;
    const psuVolt = boardVolts.find((v) => /psu1/i.test(v.descr)) || boardVolts[0] || null;

    let hardwareHealthTier = 'normal';
    for (const st of [worstTemp?.status, worstVolt?.status, ...fanAlerts.map((f) => f.status), rxLossPorts.length > 0 ? 'critical' : 'normal']) {
      if (st && (rankTier[st] ?? 0) > rankTier[hardwareHealthTier]) {
        hardwareHealthTier = st;
      }
    }

    const hardwareHealth =
      boardTemps.length > 0 || boardVolts.length > 0 || powerWatts != null || fanAlerts.length > 0 || rxLossPorts.length > 0
        ? {
            healthTier: hardwareHealthTier,
            maxTemp: topTemp ? Number(topTemp.value.toFixed(1)) : null,
            tempLimit: topTemp?.limit ?? null,
            tempStatus: worstTemp?.status || 'normal',
            tempDescr: topTemp?.descr || '',
            psuVoltage: psuVolt ? Number(psuVolt.value.toFixed(2)) : null,
            voltageStatus: worstVolt?.status || 'normal',
            voltageDescr: worstVolt?.descr || '',
            powerWatts: powerWatts != null ? Number(powerWatts.toFixed(1)) : null,
            fanAlerts,
            rxLossPorts,
            tempCount: boardTemps.length,
            voltageCount: boardVolts.length
          }
        : null;

    const deviceVlanSet = new Set();

    const enrichedPorts = ports.map((port) => {
      const portNameLower = (port.ifName || '').toLowerCase();
      const byIfIdx = port.ifIndex != null ? opticalByIfIndex.get(String(port.ifIndex)) : null;
      const byName = opticalByName.get(portNameLower);
      const sensorOpt = byIfIdx || byName || null;
      const hwMeta = transceiverCache.get(String(port.port_id)) || null;

      // Check VLAN info
      const isVlan = port.ifType === 'l2vlan' || portNameLower.includes('vlan');
      let vlanInfo = null;
      if (isVlan) {
        vlanInfo = extractVlanInfo(port.ifName, port.ifDescr, port.ifAlias);
        if (vlanInfo) {
          deviceVlanSet.add(vlanInfo.vlanId);
        }
      }

      const updatedPort = {
        ...port,
        isVlan,
        vlanId: vlanInfo?.vlanId || null,
        vlanLabel: vlanInfo?.label || null
      };

      if (sensorOpt || hwMeta) {
        const txPower = sensorOpt?.txPower ?? null;
        const rxPower = sensorOpt?.rxPower ?? null;
        const rxLoss = Boolean(sensorOpt?.rxLoss);
        let opticalStatus = 'good';
        if (rxLoss) {
          opticalStatus = 'critical';
        } else if (rxPower != null && rxPower !== 0) {
          if (rxPower < -24) opticalStatus = 'critical';
          else if (rxPower < -20) opticalStatus = 'warning';
        }

        updatedPort.optical = {
          vendor: hwMeta?.vendor || '',
          model: hwMeta?.model || '',
          serial: hwMeta?.serial || '',
          wavelength: hwMeta?.wavelength || 0,
          txPower,
          rxPower,
          prevTxPower: sensorOpt?.prevTxPower ?? null,
          prevRxPower: sensorOpt?.prevRxPower ?? null,
          temperature: sensorOpt?.temperature != null ? Number(sensorOpt.temperature.toFixed(1)) : null,
          voltage: sensorOpt?.voltage != null ? Number(sensorOpt.voltage.toFixed(2)) : null,
          rxLoss,
          lastupdate: sensorOpt?.lastupdate || null,
          opticalStatus
        };
      }

      return updatedPort;
    });

    return {
      ...dev,
      ports: enrichedPorts,
      links,
      bgpPeers,
      hardwareHealth,
      vlans: Array.from(deviceVlanSet)
    };
  });

  // Deduplicate and resolve links
  const resolvedEdges = resolveTopologyEdges(fullDevices);
  const fetchDurationMs = Date.now() - start;

  const result = {
    devices: fullDevices,
    edges: resolvedEdges
  };

  cachedTopology = result;
  cacheTimestamp = Date.now();
  lastFetchDurationMs = fetchDurationMs;
  lastFetchError = null;

  recordTopologyTransitions(fullDevices).catch((err) => {
    console.warn('Incident log error:', err.message);
  });

  return result;
}

/**
 * Refresh topology cache with single-flight lock to prevent duplicate LibreNMS queries
 */
async function refreshTopologyCache() {
  if (inFlightFetch) {
    return await inFlightFetch;
  }

  inFlightFetch = fetchAndAssembleTopology()
    .catch((err) => {
      lastFetchError = err.message || 'LibreNMS fetch failed';
      throw err;
    })
    .finally(() => {
      inFlightFetch = null;
    });

  return await inFlightFetch;
}

/**
 * Fetch full topology graph with In-Memory Cache & Stale-While-Revalidate resilience
 */
export async function getTopologyData({ forceRefresh = false } = {}) {
  const now = Date.now();
  const cacheAgeMs = cacheTimestamp ? now - cacheTimestamp : Infinity;

  // Serve fresh cache immediately
  if (!forceRefresh && cachedTopology && cacheAgeMs < CACHE_TTL_MS) {
    return {
      ...cachedTopology,
      cacheMeta: {
        cached: true,
        stale: false,
        updatedAt: cacheTimestamp,
        ageMs: cacheAgeMs,
        fetchDurationMs: lastFetchDurationMs,
        lastError: lastFetchError
      }
    };
  }

  try {
    const fresh = await refreshTopologyCache();
    return {
      ...fresh,
      cacheMeta: {
        cached: false,
        stale: false,
        updatedAt: cacheTimestamp,
        ageMs: 0,
        fetchDurationMs: lastFetchDurationMs,
        lastError: null
      }
    };
  } catch (err) {
    console.error('LibreNMS batch fetch error:', err.message);
    // Graceful Stale-Fallback: if LibreNMS is temporarily down, return last known good state
    if (cachedTopology) {
      return {
        ...cachedTopology,
        cacheMeta: {
          cached: true,
          stale: true,
          updatedAt: cacheTimestamp,
          ageMs: Date.now() - cacheTimestamp,
          fetchDurationMs: lastFetchDurationMs,
          lastError: err.message
        }
      };
    }
    throw err;
  }
}

/**
 * Start background telemetry poller so cache stays warm and UI stays instant
 */
export function startBackgroundPoller() {
  if (pollerTimer) return;

  // Warm up cache immediately after startup without blocking server boot
  refreshTopologyCache().catch(err => {
    console.warn('Initial topology cache warm-up failed:', err.message);
  });

  pollerTimer = setInterval(() => {
    refreshTopologyCache().catch(err => {
      console.warn('Background topology poll failed:', err.message);
    });
  }, POLL_INTERVAL_MS);

  if (typeof pollerTimer.unref === 'function') {
    pollerTimer.unref();
  }
}

export function stopBackgroundPoller() {
  if (pollerTimer) {
    clearInterval(pollerTimer);
    pollerTimer = null;
  }
}

/**
 * Fetch port_bits RRD traffic graph image from LibreNMS for a given numeric port_id
 */
export async function fetchPortGraphImage(portId, range = '24h') {
  if (!currentToken) {
    throw new Error('LIBRENMS_TOKEN belum dikonfigurasi');
  }

  const cleanPortId = String(portId || '').replace(/^port-/, '').trim();
  if (!/^\d+$/.test(cleanPortId)) {
    throw new Error('portId tidak valid');
  }

  const rangeMap = {
    '6h': '-6h',
    '24h': '-24h',
    '7d': '-7d',
    '30d': '-30d'
  };
  const from = rangeMap[range] || '-24h';

  const params = new URLSearchParams({
    from,
    to: 'now',
    width: '640',
    height: '220',
    legend: 'yes'
  });

  // Resolve device_id + ifName (LibreNMS v0 port_bits route is /devices/:id/ports/:ifName/port_bits)
  let meta = portGraphMetaCache.get(cleanPortId);
  if (!meta) {
    const portRes = await fetch(`${currentUrl}/api/v0/ports/${cleanPortId}`, {
      headers: { 'X-Auth-Token': currentToken },
      signal: AbortSignal.timeout(10000)
    });
    if (!portRes.ok) {
      throw new Error(`LibreNMS port lookup error ${portRes.status}: ${portRes.statusText}`);
    }
    const portJson = await portRes.json();
    const portObj = Array.isArray(portJson?.port) ? portJson.port[0] : portJson?.port;
    const deviceId = portObj?.device_id;
    const ifName = portObj?.ifName || portObj?.ifDescr;
    if (!deviceId || !ifName) {
      throw new Error(`Port ${cleanPortId} tidak memiliki device_id atau ifName di LibreNMS`);
    }
    meta = { deviceId, ifName };
    portGraphMetaCache.set(cleanPortId, meta);
  }

  const url = `${currentUrl}/api/v0/devices/${meta.deviceId}/ports/${encodeURIComponent(meta.ifName)}/port_bits?${params.toString()}`;
  const res = await fetch(url, {
    headers: {
      'X-Auth-Token': currentToken
    },
    signal: AbortSignal.timeout(15000)
  });

  if (!res.ok) {
    throw new Error(`LibreNMS graph error ${res.status}: ${res.statusText}`);
  }

  const contentType = res.headers.get('content-type') || 'image/png';
  const arrayBuf = await res.arrayBuffer();
  return {
    contentType,
    buffer: Buffer.from(arrayBuf)
  };
}

/**
 * Fetch LibreNMS FDB table (/api/v0/resources/fdb) with 90s in-memory cache & single-flight lock.
 */
export async function getFdbResources({ forceRefresh = false } = {}) {
  const now = Date.now();
  const ageMs = fdbCacheTimestamp ? now - fdbCacheTimestamp : Infinity;

  if (!forceRefresh && cachedFdbEntries && ageMs < FDB_CACHE_TTL_MS) {
    return {
      entries: cachedFdbEntries,
      cacheMeta: {
        cached: true,
        stale: false,
        updatedAt: fdbCacheTimestamp,
        ageMs,
        count: cachedFdbEntries.length,
        lastError: fdbLastError
      }
    };
  }

  try {
    if (!inFlightFdbFetch) {
      inFlightFdbFetch = apiGet('/resources/fdb', 40000)
        .then((data) => {
          const rows = Array.isArray(data?.ports_fdb) ? data.ports_fdb : [];
          cachedFdbEntries = rows;
          fdbCacheTimestamp = Date.now();
          fdbLastError = null;
          return rows;
        })
        .catch((err) => {
          fdbLastError = err.message || 'LibreNMS FDB fetch failed';
          throw err;
        })
        .finally(() => {
          inFlightFdbFetch = null;
        });
    }

    const fresh = await inFlightFdbFetch;
    return {
      entries: fresh,
      cacheMeta: {
        cached: false,
        stale: false,
        updatedAt: fdbCacheTimestamp,
        ageMs: 0,
        count: fresh.length,
        lastError: null
      }
    };
  } catch (err) {
    if (cachedFdbEntries) {
      return {
        entries: cachedFdbEntries,
        cacheMeta: {
          cached: true,
          stale: true,
          updatedAt: fdbCacheTimestamp,
          ageMs: Date.now() - fdbCacheTimestamp,
          count: cachedFdbEntries.length,
          lastError: fdbLastError
        }
      };
    }
    throw err;
  }
}
