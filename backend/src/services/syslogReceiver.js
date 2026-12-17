import dgram from 'dgram';
import fs from 'fs';
import path from 'path';
import { fileURLToPath } from 'url';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);
const DATA_DIR = path.resolve(__dirname, '../../data');
const LOG_FILE = path.join(DATA_DIR, 'syslog-events.ndjson');

const MAX_MEMORY_EVENTS = 2000;
const MAX_DISK_LINES = 5000;
const RETENTION_DAYS = 30;

const SEVERITY_NAMES = [
  'emergency',
  'alert',
  'critical',
  'error',
  'warning',
  'notice',
  'info',
  'debug'
];

let server = null;
let listening = false;
let listenError = null;
let lastReceivedAt = null;
let events = []; // newest first in memory

function normalizeMac(raw) {
  if (!raw) return null;
  const hex = String(raw).replace(/[^a-fA-F0-9]/g, '').toLowerCase();
  if (hex.length !== 12) return null;
  return hex.match(/.{2}/g).join(':');
}

/**
 * Parse RFC3164 / MikroTik BSD-Syslog message and extract loop-protect metadata.
 */
export function parseSyslogPacket(rawText, remoteIp) {
  let msg = String(rawText || '').trim();
  let severity = 6;
  let facility = 1;

  const priMatch = msg.match(/^<(\d{1,3})>(.*)$/s);
  if (priMatch) {
    const pri = Number(priMatch[1]);
    facility = Math.floor(pri / 8);
    severity = pri % 8;
    msg = priMatch[2].trim();
  }

  // Strip optional BSD timestamp (e.g. "Dec  5 00:35:00 ")
  let hostTag = null;
  const bsdMatch = msg.match(/^[A-Z][a-z]{2}\s+\d{1,2}\s+\d{2}:\d{2}:\d{2}\s+(\S+)\s+(.*)$/s);
  if (bsdMatch) {
    hostTag = bsdMatch[1].replace(/:$/, '');
    msg = bsdMatch[2].trim();
  }

  // Extract MikroTik topics prefix if present (e.g. "interface,warning " or "loop-protect: ")
  let topics = [];
  const topicMatch = msg.match(/^([a-z0-9_,-]+):\s+(.*)$/i);
  if (topicMatch) {
    topics = topicMatch[1].split(',').map((t) => t.trim().toLowerCase()).filter(Boolean);
    msg = topicMatch[2].trim();
  }

  const lower = msg.toLowerCase();
  let category = 'system';
  let parsed = null;

  // Detect RouterOS v7 "bridge RX looped packet" messages
  // Example: "sfp-sfpplus5-Bilqis: bridge RX looped packet - MAC f4:1e:57:e1:07:ee -> 01:00:0c:cc:cc:cc VID 1 ETHERTYPE 0x88a8"
  const rxLoopedMatch = msg.match(
    /^(\S+?):\s+bridge\s+RX\s+looped\s+packet\s*-\s*MAC\s+([0-9a-fA-F:.-]{12,17})\s*->\s*([0-9a-fA-F:.-]{12,17})(?:\s+VID\s+(\d+))?(?:\s+ETHERTYPE\s+(0x[0-9a-fA-F]+))?/i
  );

  // Detect MikroTik loop-protect / own-address loop messages
  // Example: "VLAN-ULUM-1501 received loop protect packet originated from 00:0A:F7:39:90:12 (VLAN-BERKAH-776)"
  const loopOriginMatch = msg.match(
    /^(\S+)\s+received\s+loop\s+protect\s+packet\s+originated\s+from\s+([0-9a-fA-F:.-]{12,17})(?:\s*\(([^)]+)\))?/i
  );
  if (rxLoopedMatch) {
    category = 'loop_protect';
    parsed = {
      rxInterface: rxLoopedMatch[1],
      originMac: normalizeMac(rxLoopedMatch[2]),
      originInterface: null,
      destMac: normalizeMac(rxLoopedMatch[3]),
      vlanId: rxLoopedMatch[4] ? Number(rxLoopedMatch[4]) : null,
      ethertype: rxLoopedMatch[5] || null
    };
  } else if (loopOriginMatch) {
    category = 'loop_protect';
    parsed = {
      rxInterface: loopOriginMatch[1],
      originMac: normalizeMac(loopOriginMatch[2]),
      originInterface: loopOriginMatch[3] || null
    };
  } else if (
    lower.includes('loop protect') ||
    lower.includes('own address') ||
    lower.includes('loop detected') ||
    lower.includes('rx looped packet')
  ) {
    category = 'loop_protect';
    const macMatch = msg.match(/([0-9a-fA-F]{2}(?:[:-][0-9a-fA-F]{2}){5})/);
    const ifaceMatch = msg.match(/^([A-Za-z0-9_.:-]+?):?\s+/);
    parsed = {
      rxInterface: ifaceMatch ? ifaceMatch[1] : null,
      originMac: macMatch ? normalizeMac(macMatch[1]) : null,
      originInterface: null
    };
  } else if (
    topics.includes('interface') ||
    lower.includes('link up') ||
    lower.includes('link down')
  ) {
    category = 'interface';
  } else if (
    topics.includes('bridge') ||
    topics.includes('stp') ||
    lower.includes('bpdu') ||
    lower.includes('rstp')
  ) {
    category = 'bridge_stp';
  }

  return {
    id: `${Date.now()}-${Math.random().toString(36).slice(2, 8)}`,
    timestamp: new Date().toISOString(),
    sourceIp: String(remoteIp || '').replace(/^::ffff:/, ''),
    hostTag,
    facility,
    severity,
    severityName: SEVERITY_NAMES[severity] || 'info',
    topics,
    category,
    parsed,
    message: msg
  };
}

function loadPersistedEvents() {
  try {
    if (!fs.existsSync(LOG_FILE)) return;
    const raw = fs.readFileSync(LOG_FILE, 'utf8');
    const cutoffMs = Date.now() - RETENTION_DAYS * 86400 * 1000;
    const lines = raw.split('\n').filter(Boolean);
    const valid = [];

    for (const line of lines) {
      try {
        const obj = JSON.parse(line);
        const ts = Date.parse(obj.timestamp || '');
        if (!Number.isNaN(ts) && ts >= cutoffMs) {
          valid.push(obj);
        }
      } catch {
        // skip malformed line
      }
    }

    const trimmed = valid.slice(-MAX_DISK_LINES);
    if (trimmed.length !== lines.length) {
      fs.writeFileSync(LOG_FILE, trimmed.map((e) => JSON.stringify(e)).join('\n') + (trimmed.length ? '\n' : ''), 'utf8');
    }

    events = trimmed.slice(-MAX_MEMORY_EVENTS).reverse();
    if (events.length > 0) {
      lastReceivedAt = events[0].timestamp;
    }
  } catch (err) {
    console.warn('[Syslog] Gagal memuat log tersimpan:', err.message);
  }
}

function persistEvent(entry) {
  try {
    if (!fs.existsSync(DATA_DIR)) {
      fs.mkdirSync(DATA_DIR, { recursive: true });
    }
    fs.appendFileSync(LOG_FILE, JSON.stringify(entry) + '\n', 'utf8');
  } catch (err) {
    console.warn('[Syslog] Gagal menulis syslog ke disk:', err.message);
  }
}

export function startSyslogReceiver() {
  if (process.env.SYSLOG_ENABLED === 'false') {
    console.log('[Syslog] Receiver dinonaktifkan via SYSLOG_ENABLED=false');
    return;
  }
  if (server) return;

  loadPersistedEvents();

  const port = Number(process.env.SYSLOG_PORT || 5514);
  const host = process.env.SYSLOG_HOST || '0.0.0.0';

  server = dgram.createSocket('udp4');

  server.on('message', (buf, rinfo) => {
    const entry = parseSyslogPacket(buf.toString('utf8'), rinfo.address);
    lastReceivedAt = entry.timestamp;
    events.unshift(entry);
    if (events.length > MAX_MEMORY_EVENTS) {
      events.length = MAX_MEMORY_EVENTS;
    }
    persistEvent(entry);
  });

  server.on('listening', () => {
    listening = true;
    listenError = null;
    const addr = server.address();
    console.log(`[Syslog] UDP Receiver aktif di ${addr.address}:${addr.port}`);
  });

  server.on('error', (err) => {
    listening = false;
    listenError = err.message;
    console.warn(`[Syslog] UDP Receiver error (${port}):`, err.message);
  });

  server.bind(port, host);
}

export function stopSyslogReceiver() {
  if (server) {
    try {
      server.close();
    } catch {
      // ignore close error
    }
    server = null;
    listening = false;
  }
}

export function getSyslogStatus() {
  return {
    enabled: process.env.SYSLOG_ENABLED !== 'false',
    listening,
    port: Number(process.env.SYSLOG_PORT || 5514),
    listenError,
    totalStored: events.length,
    loopProtectCount: events.filter((e) => e.category === 'loop_protect').length,
    lastReceivedAt
  };
}

export function querySyslogEvents({ category, sourceIp, mac, search, limit = 100 } = {}) {
  const maxLimit = Math.min(500, Math.max(1, Number(limit) || 100));
  const normMac = mac ? normalizeMac(mac) : null;
  const q = search ? String(search).trim().toLowerCase() : null;

  const filtered = [];
  for (const e of events) {
    if (category && e.category !== category) continue;
    if (sourceIp && e.sourceIp !== sourceIp) continue;
    if (normMac && e.parsed?.originMac !== normMac && !e.message.toLowerCase().includes(normMac)) {
      continue;
    }
    if (q) {
      const hay = `${e.sourceIp} ${e.hostTag || ''} ${e.message}`.toLowerCase();
      if (!hay.includes(q)) continue;
    }
    filtered.push(e);
    if (filtered.length >= maxLimit) break;
  }
  return filtered;
}

/**
 * Clear stored syslog events (all, or filtered by category e.g. 'loop_protect').
 */
export function clearSyslogEvents({ category } = {}) {
  const before = events.length;
  const cleanCat = category ? String(category).trim() : '';

  if (cleanCat) {
    events = events.filter((e) => e.category !== cleanCat);
  } else {
    events = [];
  }

  lastReceivedAt = events.length > 0 ? events[0].timestamp : null;

  try {
    fs.mkdirSync(DATA_DIR, { recursive: true });
    const chronological = [...events].reverse();
    const content = chronological.length
      ? chronological.map((e) => JSON.stringify(e)).join('\n') + '\n'
      : '';
    fs.writeFileSync(LOG_FILE, content, 'utf8');
  } catch (err) {
    console.warn('[Syslog] Gagal menulis ulang file log saat clear:', err.message);
  }

  return {
    removedCount: Math.max(0, before - events.length),
    remainingCount: events.length
  };
}
