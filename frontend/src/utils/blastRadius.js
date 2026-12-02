/**
 * Enterprise What-If Blast Radius Engine
 * - Supports single node, single cable, Metro-E partner (SRLG), or multi-target maintenance sets
 * - Respects live link/device health (offline/admin_down links cannot serve as backup paths)
 * - Classifies impacted nodes into:
 *    1) 'blackout' (zero live paths to Core or dependency parent down)
 *    2) 'degraded_redundancy' (still alive via backup path, but lost redundancy / SPOF)
 * - Quantifies impacted OLTs, Routers/Switches, VLANs, and live traffic (bps)
 */

function identifyCoreIds(nodes) {
  return new Set(
    nodes
      .filter((n) => {
        if (n.type !== 'deviceNode') return false;
        const name = (n.data?.sysName || n.data?.hostname || '').toLowerCase();
        const hw = (n.data?.hardware || '').toLowerCase();
        return (
          hw.includes('ccr') ||
          hw.includes('x86') ||
          name.includes('core') ||
          name.includes('border') ||
          name.includes('gateway') ||
          (n.data?.dependencyParentIds || []).length === 0
        );
      })
      .map((n) => n.id)
  );
}

function buildLiveAdjacency(physicalEdges, nodesMap, removedNodeIds, removedEdgeIds) {
  const adj = new Map();
  for (const e of physicalEdges) {
    if (removedEdgeIds.has(e.id)) continue;
    if (removedNodeIds.has(e.source) || removedNodeIds.has(e.target)) continue;
    if (e.data?.healthStatus === 'offline' || e.data?.healthStatus === 'admin_down') continue;

    const srcNode = nodesMap.get(e.source);
    const tgtNode = nodesMap.get(e.target);
    if (srcNode?.type === 'deviceNode' && srcNode.data?.status !== 'up') continue;
    if (tgtNode?.type === 'deviceNode' && tgtNode.data?.status !== 'up') continue;

    if (!adj.has(e.source)) adj.set(e.source, []);
    if (!adj.has(e.target)) adj.set(e.target, []);
    adj.get(e.source).push({ neighbor: e.target, edgeId: e.id });
    adj.get(e.target).push({ neighbor: e.source, edgeId: e.id });
  }
  return adj;
}

function findReachableFromCores(adj, coreIds, excludedNodes = new Set()) {
  const reachable = new Set();
  const queue = [];
  for (const cid of coreIds) {
    if (!excludedNodes.has(cid)) {
      reachable.add(cid);
      queue.push(cid);
    }
  }
  while (queue.length > 0) {
    const cur = queue.shift();
    for (const { neighbor } of adj.get(cur) || []) {
      if (!reachable.has(neighbor)) {
        reachable.add(neighbor);
        queue.push(neighbor);
      }
    }
  }
  return reachable;
}

/**
 * Check if a surviving node still has >= 2 edge-disjoint or neighbor-diverse paths to Core
 */
function countActiveUplinkNeighbors(nodeId, adj, coreIds) {
  if (coreIds.has(nodeId)) return 2;
  const neighbors = adj.get(nodeId) || [];
  const uniqueNeighbors = new Set(neighbors.map((n) => n.neighbor));
  return uniqueNeighbors.size;
}

export function computeBlastRadius({
  targets = [],
  kind,
  targetId,
  nodes = [],
  edges = [],
  verifiedOnly = false
}) {
  const activeTargets =
    targets.length > 0
      ? targets
      : kind && targetId
      ? [{ kind, id: targetId }]
      : [];

  if (activeTargets.length === 0) return null;

  const explicitEdgeIds = new Set(activeTargets.filter((t) => t.kind === 'edge').map((t) => t.id));
  const physicalEdges = edges.filter((e) => {
    if (e.data?.isPhysicalLink === false) return false;
    if (e.data?.hidden) return false;
    if (verifiedOnly && !explicitEdgeIds.has(e.id)) {
      return Boolean(e.data?.isManual || e.data?.verifiedPhysical || e.data?.mediaType === 'metro-e');
    }
    return true;
  });
  const nodeMap = new Map(nodes.map((n) => [n.id, n]));
  const coreIds = identifyCoreIds(nodes);

  const removedNodeIds = new Set();
  const removedEdgeIds = new Set();
  const targetLabels = [];

  for (const t of activeTargets) {
    if (t.kind === 'node') {
      removedNodeIds.add(t.id);
      const n = nodeMap.get(t.id);
      targetLabels.push(n?.data?.sysName || n?.data?.label || t.id);
    } else if (t.kind === 'edge') {
      removedEdgeIds.add(t.id);
      const e = physicalEdges.find((ed) => ed.id === t.id);
      const sName = nodeMap.get(e?.source)?.data?.sysName || e?.source || '';
      const tName = nodeMap.get(e?.target)?.data?.sysName || e?.target || '';
      targetLabels.push(e?.data?.label || `${sName} ↔ ${tName}`);
    } else if (t.kind === 'metro-provider') {
      const providerLower = String(t.id).toLowerCase();
      targetLabels.push(`Mitra Metro-E: ${t.id}`);
      nodes.forEach((n) => {
        if (
          (n.type === 'metroCloud' &&
            (n.data?.provider || n.data?.label || '').toLowerCase().includes(providerLower)) ||
          (n.data?.deviceRole === 'metro-e' &&
            (n.data?.sysName || n.data?.hostname || '').toLowerCase().includes(providerLower))
        ) {
          removedNodeIds.add(n.id);
        }
      });
      physicalEdges.forEach((e) => {
        if (
          e.data?.mediaType === 'metro-e' &&
          (e.data?.metroProvider || '').toLowerCase().includes(providerLower)
        ) {
          removedEdgeIds.add(e.id);
        }
      });
    }
  }

  // Baseline live state BEFORE maintenance
  const baselineAdj = buildLiveAdjacency(physicalEdges, nodeMap, new Set(), new Set());
  const baselineReachable = findReachableFromCores(baselineAdj, coreIds);

  // Post-maintenance state
  const afterAdj = buildLiveAdjacency(physicalEdges, nodeMap, removedNodeIds, removedEdgeIds);
  const afterReachable = findReachableFromCores(afterAdj, coreIds, removedNodeIds);

  const blackoutNodeIds = new Set(removedNodeIds);

  // 1. Recursive dependency_parent_id propagation
  const depQueue = [...removedNodeIds];
  while (depQueue.length > 0) {
    const cur = depQueue.shift();
    for (const n of nodes) {
      if (blackoutNodeIds.has(n.id)) continue;
      if ((n.data?.dependencyParentIds || []).includes(cur)) {
        blackoutNodeIds.add(n.id);
        depQueue.push(n.id);
      }
    }
  }

  // 2. Graph reachability loss (was reachable before, now unreachable)
  for (const n of nodes) {
    if (removedNodeIds.has(n.id)) continue;
    if (baselineReachable.has(n.id) && !afterReachable.has(n.id)) {
      blackoutNodeIds.add(n.id);
    }
  }

  // 3. Redundancy degradation check (survives, but dropped from >=2 uplinks to 1 uplink)
  const degradedRedundancyIds = new Set();
  for (const n of nodes) {
    if (blackoutNodeIds.has(n.id)) continue;
    if (!afterReachable.has(n.id)) continue;
    const beforeUplinks = countActiveUplinkNeighbors(n.id, baselineAdj, coreIds);
    const afterUplinks = countActiveUplinkNeighbors(n.id, afterAdj, coreIds);
    if (beforeUplinks >= 2 && afterUplinks === 1) {
      degradedRedundancyIds.add(n.id);
    }
  }

  // 4. Affected edges & live traffic quantification
  const affectedEdgeIds = new Set(removedEdgeIds);
  let impactedTrafficBps = 0;
  const impactedVlanSet = new Set();

  for (const e of physicalEdges) {
    const isDirectCut =
      removedEdgeIds.has(e.id) ||
      removedNodeIds.has(e.source) ||
      removedNodeIds.has(e.target);
    const touchesBlackout =
      blackoutNodeIds.has(e.source) || blackoutNodeIds.has(e.target);

    if (isDirectCut || touchesBlackout) {
      affectedEdgeIds.add(e.id);
      if (isDirectCut && e.data?.traffic?.peakBps) {
        impactedTrafficBps += Number(e.data.traffic.peakBps || 0);
      }
      (e.data?.vlans || []).forEach((v) => impactedVlanSet.add(v));
    }
  }

  const affectedNodeIds = new Set([...blackoutNodeIds, ...degradedRedundancyIds]);

  const blackoutNodes = Array.from(blackoutNodeIds)
    .filter((id) => !removedNodeIds.has(id))
    .map((id) => nodeMap.get(id))
    .filter(Boolean);

  const degradedRedundancyNodes = Array.from(degradedRedundancyIds)
    .map((id) => nodeMap.get(id))
    .filter(Boolean);

  blackoutNodes.forEach((n) => {
    (n.data?.ports || []).forEach((p) => {
      if (p.vlanId) impactedVlanSet.add(p.vlanId);
    });
  });

  const impactedOltCount = blackoutNodes.filter(
    (n) => n.data?.deviceRole === 'olt' || n.data?.isOLT
  ).length;

  // Risk score calculation
  let riskLevel = 'RENDAH';
  if (impactedOltCount > 0 || blackoutNodes.length >= 3 || impactedTrafficBps >= 1e9) {
    riskLevel = 'KRITIS';
  } else if (blackoutNodes.length > 0 || degradedRedundancyNodes.length >= 2) {
    riskLevel = 'TINGGI';
  } else if (degradedRedundancyNodes.length > 0 || affectedEdgeIds.size > 0) {
    riskLevel = 'SEDANG';
  }

  return {
    targets: activeTargets,
    kind: activeTargets.length === 1 ? activeTargets[0].kind : 'multi',
    targetId: activeTargets.length === 1 ? activeTargets[0].id : 'multi',
    label: targetLabels.join(' + '),
    riskLevel,
    removedNodeIds,
    removedEdgeIds,
    blackoutNodeIds,
    degradedRedundancyIds,
    affectedNodeIds,
    affectedEdgeIds,
    blackoutNodes,
    degradedRedundancyNodes,
    affectedNodes: blackoutNodes,
    impactedOltCount,
    impactedTrafficBps,
    impactedVlans: Array.from(impactedVlanSet).sort((a, b) => Number(a) - Number(b))
  };
}
