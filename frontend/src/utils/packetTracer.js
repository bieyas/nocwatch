/**
 * End-to-End Internet Packet & Failover Tracer Engine
 * - Finds shortest active path from Internet/Upstream Cloud (or BGP Gateway) to target node
 * - Uses natural link-speed / media weights (Fiber/10G < Fiber/1G < Metro-E < Wireless)
 * - Automatically computes failover reroute path when simulated link/node cuts are applied
 */

function getEdgeWeight(edge) {
  const media = edge.data?.mediaType || 'copper';
  if (media === 'wireless') return 35;
  const speed = Math.max(
    Number(edge.data?.sourcePortMetrics?.ifSpeed || 0),
    Number(edge.data?.targetPortMetrics?.ifSpeed || 0),
    Number(edge.data?.committedMbps || 0) * 1_000_000
  );
  if (media === 'metro-e') return 14;
  if (speed >= 10_000_000_000) return 8;
  if (speed >= 1_000_000_000) return 10;
  if (speed > 0 && speed <= 100_000_000) return 22;
  return 12;
}

export function identifyUpstreamRoots(nodes = []) {
  const internetClouds = nodes.filter((n) => n.type === 'internetCloud');
  if (internetClouds.length > 0) {
    return { roots: internetClouds, sourceType: 'internetCloud' };
  }

  const bgpRouters = nodes.filter(
    (n) => n.type === 'deviceNode' && Array.isArray(n.data?.bgpPeers) && n.data.bgpPeers.length > 0
  );
  if (bgpRouters.length > 0) {
    return { roots: bgpRouters, sourceType: 'bgpGateway' };
  }

  const coreFallback = nodes.filter((n) => {
    if (n.type !== 'deviceNode') return false;
    const name = (n.data?.sysName || n.data?.hostname || '').toLowerCase();
    const hw = (n.data?.hardware || '').toLowerCase();
    return hw.includes('ccr') || name.includes('core') || name.includes('border') || name.includes('dist aufa');
  });
  return { roots: coreFallback, sourceType: 'coreFallback' };
}

function findShortestPath({
  rootIds,
  targetNodeId,
  nodesMap,
  physicalEdges,
  blockedEdgeIds = new Set(),
  blockedNodeIds = new Set()
}) {
  if (blockedNodeIds.has(targetNodeId)) return null;

  const adj = new Map();
  for (const e of physicalEdges) {
    if (blockedEdgeIds.has(e.id)) continue;
    if (blockedNodeIds.has(e.source) || blockedNodeIds.has(e.target)) continue;
    if (e.data?.healthStatus === 'offline' || e.data?.healthStatus === 'admin_down') continue;

    const srcNode = nodesMap.get(e.source);
    const tgtNode = nodesMap.get(e.target);
    if (srcNode?.type === 'deviceNode' && srcNode.data?.status !== 'up') continue;
    if (tgtNode?.type === 'deviceNode' && tgtNode.data?.status !== 'up') continue;

    const weight = getEdgeWeight(e);
    if (!adj.has(e.source)) adj.set(e.source, []);
    if (!adj.has(e.target)) adj.set(e.target, []);
    adj.get(e.source).push({ neighbor: e.target, edge: e, weight });
    adj.get(e.target).push({ neighbor: e.source, edge: e, weight });
  }

  const dist = new Map();
  const prev = new Map(); // nodeId -> { parentId, edge }
  const visited = new Set();
  const queue = [];

  for (const rid of rootIds) {
    if (blockedNodeIds.has(rid)) continue;
    dist.set(rid, 0);
    queue.push(rid);
  }

  while (queue.length > 0) {
    queue.sort((a, b) => (dist.get(a) ?? Infinity) - (dist.get(b) ?? Infinity));
    const u = queue.shift();
    if (visited.has(u)) continue;
    visited.add(u);
    if (u === targetNodeId) break;

    const uDist = dist.get(u) ?? Infinity;
    for (const { neighbor, edge, weight } of adj.get(u) || []) {
      if (visited.has(neighbor)) continue;
      const alt = uDist + weight;
      if (alt < (dist.get(neighbor) ?? Infinity)) {
        dist.set(neighbor, alt);
        prev.set(neighbor, { parentId: u, edge });
        queue.push(neighbor);
      }
    }
  }

  if (!dist.has(targetNodeId)) return null;

  const hops = [];
  const edgeIds = [];
  const nodeIds = [];
  let cur = targetNodeId;
  while (cur) {
    const step = prev.get(cur);
    const node = nodesMap.get(cur);
    hops.unshift({
      nodeId: cur,
      node,
      edgeFromPrev: step?.edge || null
    });
    nodeIds.unshift(cur);
    if (step?.edge) edgeIds.unshift(step.edge.id);
    cur = step?.parentId || null;
  }

  return {
    nodeIds,
    edgeIds,
    hops,
    totalCost: dist.get(targetNodeId)
  };
}

export function tracePacketPath({
  targetNodeId,
  nodes = [],
  edges = [],
  simulatedDownEdgeIds = new Set(),
  simulatedDownNodeIds = new Set()
}) {
  if (!targetNodeId) return null;
  const nodesMap = new Map(nodes.map((n) => [n.id, n]));
  const targetNode = nodesMap.get(targetNodeId);
  if (!targetNode) return null;

  const physicalEdges = edges.filter(
    (e) => !e.data?.hidden && e.data?.isPhysicalLink !== false
  );
  const { roots, sourceType } = identifyUpstreamRoots(nodes);
  const rootIds = roots.map((r) => r.id);

  const primaryPath = findShortestPath({
    rootIds,
    targetNodeId,
    nodesMap,
    physicalEdges
  });

  const hasSimulatedCuts =
    simulatedDownEdgeIds.size > 0 || simulatedDownNodeIds.size > 0;

  const failoverPath = hasSimulatedCuts
    ? findShortestPath({
        rootIds,
        targetNodeId,
        nodesMap,
        physicalEdges,
        blockedEdgeIds: simulatedDownEdgeIds,
        blockedNodeIds: simulatedDownNodeIds
      })
    : null;

  const isRerouted =
    hasSimulatedCuts &&
    Boolean(failoverPath) &&
    JSON.stringify(primaryPath?.edgeIds || []) !== JSON.stringify(failoverPath?.edgeIds || []);

  const isBlackout = hasSimulatedCuts ? !failoverPath : !primaryPath;

  return {
    targetNodeId,
    targetNode,
    sourceType,
    roots,
    primaryPath,
    failoverPath,
    hasSimulatedCuts,
    isRerouted,
    isBlackout
  };
}
