import fs from 'fs/promises';
import path from 'path';
import { fileURLToPath } from 'url';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);
const STORAGE_PATH = path.resolve(__dirname, '../../data/storage.json');
const TOPOLOGIES_INDEX_PATH = path.resolve(__dirname, '../../data/topologies.json');
const TOPOLOGIES_DIR = path.resolve(__dirname, '../../data/topologies');

const defaultData = {
  positions: {},
  manualEdges: [],
  customNodes: [],
  edgeOverrides: {},
  nodeOverrides: {},
  ipamSubnets: [],
  ipamAllocations: {}
};

const defaultTopologyMeta = {
  id: 'default',
  name: 'Topologi Utama',
  description: 'Semua perangkat LibreNMS',
  mode: 'all', // 'all' | 'custom'
  includedDeviceIds: [],
  createdAt: 0,
  updatedAt: 0
};

export function sanitizeTopoId(topoId = 'default') {
  if (!topoId || typeof topoId !== 'string') return 'default';
  const cleaned = topoId.trim().replace(/[^a-zA-Z0-9_-]/g, '');
  return cleaned || 'default';
}

function getStorageFilePath(topoId = 'default') {
  const safeId = sanitizeTopoId(topoId);
  if (safeId === 'default') return STORAGE_PATH;
  return path.join(TOPOLOGIES_DIR, `${safeId}.json`);
}

export async function listTopologies() {
  try {
    const raw = await fs.readFile(TOPOLOGIES_INDEX_PATH, 'utf-8');
    if (raw && raw.trim()) {
      const parsed = JSON.parse(raw);
      if (Array.isArray(parsed) && parsed.length > 0) {
        if (!parsed.some((t) => t.id === 'default')) {
          return [{ ...defaultTopologyMeta, createdAt: Date.now(), updatedAt: Date.now() }, ...parsed];
        }
        return parsed;
      }
    }
  } catch (err) {
    if (err.code !== 'ENOENT') {
      console.error('Failed reading topologies.json:', err.message);
    }
  }

  const initial = [{ ...defaultTopologyMeta, createdAt: Date.now(), updatedAt: Date.now() }];
  await writeTopologiesIndex(initial);
  return initial;
}

async function writeTopologiesIndex(list) {
  await fs.mkdir(path.dirname(TOPOLOGIES_INDEX_PATH), { recursive: true });
  const tmp = `${TOPOLOGIES_INDEX_PATH}.tmp`;
  await fs.writeFile(tmp, JSON.stringify(list, null, 2), 'utf-8');
  await fs.rename(tmp, TOPOLOGIES_INDEX_PATH);
}

export async function getTopologyMeta(topoId = 'default') {
  const safeId = sanitizeTopoId(topoId);
  const list = await listTopologies();
  return list.find((t) => t.id === safeId) || list.find((t) => t.id === 'default') || defaultTopologyMeta;
}

export async function createTopology({
  name,
  description = '',
  mode = 'custom',
  includedDeviceIds = [],
  copyFromId = null
}) {
  const list = await listTopologies();
  const id = `topo-${Date.now()}`;
  const now = Date.now();
  const cleanName = (name || 'Topologi Baru').trim();
  const cleanMode = mode === 'all' ? 'all' : 'custom';
  const cleanIds = Array.isArray(includedDeviceIds)
    ? Array.from(new Set(includedDeviceIds.map(String)))
    : [];

  const meta = {
    id,
    name: cleanName,
    description: String(description || ''),
    mode: cleanMode,
    includedDeviceIds: cleanIds,
    createdAt: now,
    updatedAt: now
  };

  let initialPayload = {
    positions: {},
    manualEdges: [],
    customNodes: [],
    edgeOverrides: {},
    nodeOverrides: {}
  };

  if (copyFromId) {
    const srcData = await readStorage(copyFromId);
    initialPayload = {
      positions: { ...(srcData.positions || {}) },
      manualEdges: Array.isArray(srcData.manualEdges) ? [...srcData.manualEdges] : [],
      customNodes: Array.isArray(srcData.customNodes) ? [...srcData.customNodes] : [],
      edgeOverrides: { ...(srcData.edgeOverrides || {}) },
      nodeOverrides: { ...(srcData.nodeOverrides || {}) }
    };
  }

  await writeStorage(initialPayload, id);
  const nextList = [...list, meta];
  await writeTopologiesIndex(nextList);
  return { meta, topologies: nextList };
}

export async function updateTopologyMeta(topoId, patch = {}) {
  const safeId = sanitizeTopoId(topoId);
  const list = await listTopologies();
  const idx = list.findIndex((t) => t.id === safeId);
  if (idx < 0) {
    throw new Error('Topologi tidak ditemukan');
  }

  const prev = list[idx];
  const updated = {
    ...prev,
    name: patch.name !== undefined ? String(patch.name).trim() || prev.name : prev.name,
    description: patch.description !== undefined ? String(patch.description) : prev.description,
    mode: safeId === 'default' ? 'all' : (patch.mode === 'all' || patch.mode === 'custom' ? patch.mode : prev.mode),
    includedDeviceIds: Array.isArray(patch.includedDeviceIds)
      ? Array.from(new Set(patch.includedDeviceIds.map(String)))
      : prev.includedDeviceIds,
    updatedAt: Date.now()
  };

  list[idx] = updated;
  await writeTopologiesIndex(list);
  return { meta: updated, topologies: list };
}

export async function deleteTopology(topoId) {
  const safeId = sanitizeTopoId(topoId);
  if (safeId === 'default') {
    throw new Error('Topologi Utama tidak dapat dihapus');
  }
  const list = await listTopologies();
  const nextList = list.filter((t) => t.id !== safeId);
  await writeTopologiesIndex(nextList);

  try {
    await fs.unlink(getStorageFilePath(safeId));
  } catch (err) {
    if (err.code !== 'ENOENT') console.warn('Failed deleting topology file:', err.message);
  }

  return nextList;
}

export async function readStorage(topoId = 'default') {
  const targetPath = getStorageFilePath(topoId);
  try {
    const raw = await fs.readFile(targetPath, 'utf-8');
    if (!raw || !raw.trim()) {
      return { ...defaultData };
    }
    return JSON.parse(raw);
  } catch (err) {
    if (err.code === 'ENOENT') {
      await writeStorage({ ...defaultData }, topoId);
      return { ...defaultData };
    }
    console.error('Failed reading storage file:', err.message);
    return { ...defaultData };
  }
}

const writeQueueMap = new Map(); // targetPath -> Promise chain

export async function writeStorage(data, topoId = 'default') {
  const targetPath = getStorageFilePath(topoId);
  const prev = writeQueueMap.get(targetPath) || Promise.resolve();

  const next = prev
    .catch(() => {})
    .then(async () => {
      const dir = path.dirname(targetPath);
      await fs.mkdir(dir, { recursive: true });
      const tmpPath = `${targetPath}.${process.pid}.${Date.now()}.tmp`;
      await fs.writeFile(tmpPath, JSON.stringify(data, null, 2), 'utf-8');
      await fs.rename(tmpPath, targetPath);
    });

  writeQueueMap.set(targetPath, next);
  try {
    await next;
  } catch (err) {
    console.error('Failed writing storage file:', err.message);
    throw err;
  }
}

export async function getManualEdges(topoId = 'default') {
  const current = await readStorage(topoId);
  return Array.isArray(current.manualEdges) ? current.manualEdges : [];
}

export async function upsertManualEdge(edge, topoId = 'default') {
  const current = await readStorage(topoId);
  const list = Array.isArray(current.manualEdges) ? current.manualEdges : [];
  const idx = list.findIndex(e => e.id === edge.id);
  if (idx >= 0) {
    list[idx] = edge;
  } else {
    list.push(edge);
  }
  current.manualEdges = list;
  await writeStorage(current, topoId);
  return current.manualEdges;
}

export async function deleteManualEdgeById(edgeId, topoId = 'default') {
  const current = await readStorage(topoId);
  const list = Array.isArray(current.manualEdges) ? current.manualEdges : [];
  current.manualEdges = list.filter(e => e.id !== edgeId);
  await writeStorage(current, topoId);
  return current.manualEdges;
}

export async function savePositions(positions, topoId = 'default') {
  const current = await readStorage(topoId);
  current.positions = {
    ...current.positions,
    ...positions
  };
  await writeStorage(current, topoId);
  return current.positions;
}

export async function saveManualEdges(manualEdges, topoId = 'default') {
  const current = await readStorage(topoId);
  current.manualEdges = manualEdges;
  await writeStorage(current, topoId);
  return current.manualEdges;
}

export async function saveCustomNodes(customNodes, topoId = 'default') {
  const current = await readStorage(topoId);
  current.customNodes = customNodes;
  await writeStorage(current, topoId);
  return current.customNodes;
}

export async function saveEdgeOverride(edgeId, override, topoId = 'default') {
  const current = await readStorage(topoId);
  const overrides = current.edgeOverrides && typeof current.edgeOverrides === 'object'
    ? { ...current.edgeOverrides }
    : {};

  if (!override) {
    delete overrides[edgeId];
  } else {
    const merged = {
      ...(overrides[edgeId] || {}),
      ...override
    };
    if (merged.routingStyle === null) delete merged.routingStyle;
    if (Array.isArray(merged.waypoints) && merged.waypoints.length === 0) delete merged.waypoints;
    if (merged.mediaType === null || merged.mediaType === '') delete merged.mediaType;
    if (merged.metroProvider === null || merged.metroProvider === '') delete merged.metroProvider;
    if (merged.circuitId === null || merged.circuitId === '') delete merged.circuitId;
    if (merged.committedMbps === null || merged.committedMbps === '' || merged.committedMbps === 0) delete merged.committedMbps;
    if (merged.vlanTransport === null || merged.vlanTransport === '') delete merged.vlanTransport;
    if (!merged.hidden) delete merged.hidden;
    if (!merged.verifiedPhysical) delete merged.verifiedPhysical;

    if (Object.keys(merged).length === 0) {
      delete overrides[edgeId];
    } else {
      overrides[edgeId] = merged;
    }
  }

  current.edgeOverrides = overrides;
  await writeStorage(current, topoId);
  return current.edgeOverrides;
}

export async function saveNodeOverride(nodeId, override, topoId = 'default') {
  const current = await readStorage(topoId);
  const overrides = current.nodeOverrides && typeof current.nodeOverrides === 'object'
    ? { ...current.nodeOverrides }
    : {};

  if (!override || !override.role || override.role === 'auto') {
    delete overrides[nodeId];
  } else {
    overrides[nodeId] = {
      ...(overrides[nodeId] || {}),
      role: override.role
    };
  }

  current.nodeOverrides = overrides;
  await writeStorage(current, topoId);
  return current.nodeOverrides;
}
