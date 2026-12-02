import fs from 'fs/promises';
import path from 'path';
import { fileURLToPath } from 'url';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);
const INCIDENTS_PATH = path.resolve(__dirname, '../../data/incidents.json');

const RETENTION_MS = 24 * 60 * 60 * 1000; // 24 hours
const MAX_EVENTS = 500;

const prevDeviceStatus = new Map(); // devId -> 'up' | 'down'
const prevPortStatus = new Map();   // portId -> 'up' | 'down'

async function readIncidentsFile() {
  try {
    const raw = await fs.readFile(INCIDENTS_PATH, 'utf-8');
    if (!raw || !raw.trim()) return [];
    const parsed = JSON.parse(raw);
    return Array.isArray(parsed) ? parsed : [];
  } catch (err) {
    if (err.code === 'ENOENT') return [];
    console.error('Failed reading incidents.json:', err.message);
    return [];
  }
}

async function writeIncidentsFile(events) {
  try {
    await fs.mkdir(path.dirname(INCIDENTS_PATH), { recursive: true });
    const tmp = `${INCIDENTS_PATH}.tmp`;
    await fs.writeFile(tmp, JSON.stringify(events, null, 2), 'utf-8');
    await fs.rename(tmp, INCIDENTS_PATH);
  } catch (err) {
    console.error('Failed writing incidents.json:', err.message);
  }
}

/**
 * Compare current devices & physical ports with previous poll snapshot
 * and persist any UP <-> DOWN state transitions to incidents.json (24h retention).
 */
export async function recordTopologyTransitions(devices = []) {
  const now = Date.now();
  const newEvents = [];

  for (const dev of devices) {
    const devId = `dev-${dev.device_id}`;
    const devName = dev.sysName || dev.hostname || devId;
    const isProbe = (dev.os || '').toLowerCase() === 'ping';
    const curDevStatus = dev.status === 1 ? 'up' : 'down';

    if (!isProbe) {
      const prev = prevDeviceStatus.get(devId);
      if (prev && prev !== curDevStatus) {
        newEvents.push({
          id: `inc-dev-${dev.device_id}-${now}`,
          timestamp: now,
          kind: 'device',
          targetId: devId,
          devId,
          devName,
          portName: null,
          fromStatus: prev,
          toStatus: curDevStatus
        });
      }
      prevDeviceStatus.set(devId, curDevStatus);
    }

    for (const p of dev.ports || []) {
      if (!p.isPhysical) continue;
      if ((p.ifAdminStatus || '').toLowerCase() === 'down') continue;

      const pid = String(p.port_id);
      const curPortStatus = (p.ifOperStatus || '').toLowerCase() === 'up' ? 'up' : 'down';
      const prevP = prevPortStatus.get(pid);
      if (prevP && prevP !== curPortStatus) {
        newEvents.push({
          id: `inc-port-${pid}-${now}`,
          timestamp: now,
          kind: 'port',
          targetId: pid,
          devId,
          devName,
          portName: p.ifName || pid,
          fromStatus: prevP,
          toStatus: curPortStatus
        });
      }
      prevPortStatus.set(pid, curPortStatus);
    }
  }

  if (newEvents.length === 0) return;

  const existing = await readIncidentsFile();
  const cutoff = now - RETENTION_MS;
  const merged = [...newEvents, ...existing]
    .filter((e) => e.timestamp >= cutoff)
    .slice(0, MAX_EVENTS);

  await writeIncidentsFile(merged);
}

/**
 * Return 24h incident timeline and flapping summary (>= 3 transitions in 24h)
 */
export async function getIncidentSummary() {
  const cutoff = Date.now() - RETENTION_MS;
  const all = (await readIncidentsFile())
    .filter((e) => e.timestamp >= cutoff)
    .sort((a, b) => b.timestamp - a.timestamp);

  const counter = new Map();
  for (const ev of all) {
    const key = `${ev.kind}:${ev.targetId}`;
    const entry = counter.get(key) || {
      key,
      kind: ev.kind,
      targetId: ev.targetId,
      devId: ev.devId,
      devName: ev.devName,
      portName: ev.portName,
      transitionCount: 0,
      lastChangedAt: ev.timestamp,
      latestStatus: ev.toStatus
    };
    entry.transitionCount += 1;
    if (ev.timestamp > entry.lastChangedAt) {
      entry.lastChangedAt = ev.timestamp;
      entry.latestStatus = ev.toStatus;
    }
    counter.set(key, entry);
  }

  const flapping = Array.from(counter.values())
    .filter((item) => item.transitionCount >= 3)
    .sort((a, b) => b.transitionCount - a.transitionCount || b.lastChangedAt - a.lastChangedAt);

  return {
    events: all,
    flapping,
    totalEvents24h: all.length,
    flappingCount: flapping.length
  };
}
