/**
 * Ring & Suspect Loop Detection Engine
 * Combines graph cycle analysis (L2/L3 rings & parallel links)
 * with live port utilization and error telemetry from LibreNMS.
 */

function getEdgeMaxUtil(edge) {
  return Number(edge?.data?.traffic?.utilizationPct || 0);
}

function getEdgeErrorRate(edge) {
  const sErr =
    Number(edge?.data?.sourcePortMetrics?.ifInErrors_rate || 0) +
    Number(edge?.data?.sourcePortMetrics?.ifOutErrors_rate || 0);
  const tErr =
    Number(edge?.data?.targetPortMetrics?.ifInErrors_rate || 0) +
    Number(edge?.data?.targetPortMetrics?.ifOutErrors_rate || 0);
  return sErr + tErr;
}

function isLayer2Device(node) {
  const role = node?.data?.deviceRole || '';
  return role === 'switch' || role === 'olt' || node?.type === 'mediaConverter';
}

export function detectRingsAndLoops({ nodes = [], edges = [] }) {
  const nodeMap = new Map(nodes.map((n) => [n.id, n]));
  const activeEdges = edges.filter(
    (e) =>
      !e.data?.hidden &&
      e.data?.healthStatus !== 'offline' &&
      e.data?.healthStatus !== 'admin_down' &&
      nodeMap.has(e.source) &&
      nodeMap.has(e.target) &&
      e.source !== e.target
  );

  // 1. Detect parallel active links between the exact same pair of nodes (potential L2 loop if unaggregated)
  const pairGroups = new Map();
  for (const edge of activeEdges) {
    const key = edge.source < edge.target ? `${edge.source}__${edge.target}` : `${edge.target}__${edge.source}`;
    if (!pairGroups.has(key)) pairGroups.set(key, []);
    pairGroups.get(key).push(edge);
  }

  const rings = [];
  const seenSignatures = new Set();

  for (const [pairKey, groupEdges] of pairGroups.entries()) {
    if (groupEdges.length < 2) continue;
    const [aId, bId] = pairKey.split('__');
    const nodeA = nodeMap.get(aId);
    const nodeB = nodeMap.get(bId);
    if (!nodeA || !nodeB) continue;

    const l2Involved = isLayer2Device(nodeA) || isLayer2Device(nodeB);
    const maxUtil = Math.max(...groupEdges.map(getEdgeMaxUtil));
    const totalErr = groupEdges.reduce((acc, e) => acc + getEdgeErrorRate(e), 0);
    const vlanCounts = new Map();
    for (const e of groupEdges) {
      for (const v of e.data?.vlans || []) {
        vlanCounts.set(v, (vlanCounts.get(v) || 0) + 1);
      }
    }
    const sharedVlans = Array.from(vlanCounts.entries())
      .filter(([, c]) => c >= 2)
      .map(([v]) => v);

    const hasStorm = maxUtil >= 75 || totalErr > 0;
    const isSuspect = hasStorm || (l2Involved && sharedVlans.length > 0);

    const sig = groupEdges.map((e) => e.id).sort().join('|');
    seenSignatures.add(sig);

    rings.push({
      id: `parallel-${pairKey}`,
      type: isSuspect ? 'suspect_loop' : 'redundant_ring',
      nodeIds: [aId, bId],
      edgeIds: groupEdges.map((e) => e.id),
      nodeNames: [
        nodeA.data?.sysName || nodeA.data?.label || aId,
        nodeB.data?.sysName || nodeB.data?.label || bId,
      ],
      sharedVlans,
      maxUtil,
      reason: hasStorm
        ? `Jalur ganda aktif dengan beban tinggi (${maxUtil.toFixed(1)}%)${totalErr > 0 ? ' + error port' : ''}`
        : sharedVlans.length > 0 && l2Involved
        ? `Jalur ganda L2 membawa VLAN sama (${sharedVlans.slice(0, 4).join(', ')}) — pastikan LACP/RSTP aktif`
        : `${groupEdges.length} link paralel aktif (Redundant / LACP)`,
    });
  }

  // 2. Build adjacency list (one representative edge per pair for clean cycle DFS)
  const adj = new Map();
  for (const [pairKey, groupEdges] of pairGroups.entries()) {
    const [u, v] = pairKey.split('__');
    const repEdge = groupEdges[0];
    if (!adj.has(u)) adj.set(u, []);
    if (!adj.has(v)) adj.set(v, []);
    adj.get(u).push({ neighbor: v, edge: repEdge });
    adj.get(v).push({ neighbor: u, edge: repEdge });
  }

  // Bounded DFS to find simple cycles of length 3..8 (avoids combinatorial explosion on large meshes)
  const MAX_CYCLE_LEN = 8;
  const MAX_RINGS = 25;
  const nodeIds = Array.from(adj.keys()).sort();

  for (const startId of nodeIds) {
    if (rings.length >= MAX_RINGS) break;

    const dfs = (curId, pathNodes, pathEdges) => {
      if (rings.length >= MAX_RINGS) return;
      const neighbors = adj.get(curId) || [];
      for (const { neighbor, edge } of neighbors) {
        if (neighbor === startId && pathNodes.length >= 3) {
          const sig = pathEdges.map((e) => e.id).sort().join('|');
          if (!seenSignatures.has(sig)) {
            seenSignatures.add(sig);
            const ringEdges = [...pathEdges, edge];
            const ringNodes = pathNodes.map((id) => nodeMap.get(id)).filter(Boolean);
            const l2Count = ringNodes.filter(isLayer2Device).length;
            const maxUtil = Math.max(...ringEdges.map(getEdgeMaxUtil));
            const highUtilEdges = ringEdges.filter((e) => getEdgeMaxUtil(e) >= 75).length;
            const totalErr = ringEdges.reduce((acc, e) => acc + getEdgeErrorRate(e), 0);

            // Shared VLANs across all or >=2 edges in the ring
            const vlanEdgeFreq = new Map();
            for (const re of ringEdges) {
              for (const v of new Set(re.data?.vlans || [])) {
                vlanEdgeFreq.set(v, (vlanEdgeFreq.get(v) || 0) + 1);
              }
            }
            const sharedVlans = Array.from(vlanEdgeFreq.entries())
              .filter(([, cnt]) => cnt >= ringEdges.length)
              .map(([v]) => v);

            const hasStorm = highUtilEdges >= 2 || (maxUtil >= 80 && totalErr > 0);
            const isSuspect = hasStorm || (l2Count >= 2 && sharedVlans.length > 0);

            rings.push({
              id: `ring-${rings.length + 1}`,
              type: isSuspect ? 'suspect_loop' : 'redundant_ring',
              nodeIds: [...pathNodes],
              edgeIds: ringEdges.map((e) => e.id),
              nodeNames: ringNodes.map((n) => n.data?.sysName || n.data?.label || n.id),
              sharedVlans,
              maxUtil,
              reason: hasStorm
                ? `Ring aktif dengan ${highUtilEdges} link beban tinggi (Peak ${maxUtil.toFixed(1)}%) — indikasi potensi loop/storm`
                : isSuspect
                ? `Ring melibatkan ${l2Count} perangkat L2 dengan VLAN sama (${sharedVlans.slice(0, 4).join(', ')}) — cek STP/RSTP`
                : `Topologi Ring ${pathNodes.length} node normal (Redundant Path)`,
            });
          }
          continue;
        }

        // Canonical ordering (neighbor > startId) prevents duplicate cycle traversals
        if (
          neighbor > startId &&
          !pathNodes.includes(neighbor) &&
          pathNodes.length < MAX_CYCLE_LEN
        ) {
          dfs(neighbor, [...pathNodes, neighbor], [...pathEdges, edge]);
        }
      }
    };

    const firstNeighbors = adj.get(startId) || [];
    for (const { neighbor, edge } of firstNeighbors) {
      if (neighbor > startId) {
        dfs(neighbor, [startId, neighbor], [edge]);
      }
    }
  }

  // 3. Port-Level Storm Suspects (catches downstream unmanaged switch loops on a single access/distribution port)
  const stormSuspects = [];
  for (const node of nodes) {
    if (node.type && node.type !== 'deviceNode') continue;
    const devName = node.data?.sysName || node.data?.hostname || node.id;
    const ports = (node.data?.ports || []).filter((p) => p.isPhysical && p.ifOperStatus === 'up');

    const hotPorts = [];
    for (const p of ports) {
      if (!p.ifSpeed || p.ifSpeed <= 0) continue;
      const inBps = Number(p.ifInOctets_rate || 0) * 8;
      const outBps = Number(p.ifOutOctets_rate || 0) * 8;
      const maxBps = Math.max(inBps, outBps);
      const utilPct = (maxBps / p.ifSpeed) * 100;
      const errRate = Number(p.ifInErrors_rate || 0) + Number(p.ifOutErrors_rate || 0);

      if (utilPct >= 85 && (errRate > 0 || (inBps / p.ifSpeed >= 0.7 && outBps / p.ifSpeed >= 0.7))) {
        stormSuspects.push({
          id: `${node.id}-${p.port_id}`,
          node,
          nodeId: node.id,
          devName,
          portName: p.ifName || p.ifDescr || 'port',
          utilPct: Number(utilPct.toFixed(1)),
          reason:
            errRate > 0
              ? `Utilisasi ${utilPct.toFixed(1)}% disertai packet error (${errRate.toFixed(1)}/s)`
              : `Lonjakan trafik simetris RX & TX tinggi (${utilPct.toFixed(1)}%) — indikasi broadcast/L2 loop`,
        });
      }
      if (utilPct >= 85) {
        hotPorts.push({ p, utilPct });
      }
    }

    if (hotPorts.length >= 2 && isLayer2Device(node)) {
      const alreadyListed = stormSuspects.some((s) => s.nodeId === node.id);
      if (!alreadyListed) {
        stormSuspects.push({
          id: `multi-${node.id}`,
          node,
          nodeId: node.id,
          devName,
          portName: hotPorts.map((h) => h.p.ifName).slice(0, 3).join(', '),
          utilPct: Number(Math.max(...hotPorts.map((h) => h.utilPct)).toFixed(1)),
          reason: `${hotPorts.length} port L2 bersamaan di atas 85% utilisasi — cek potensi loop antar port`,
        });
      }
    }
  }

  rings.sort((a, b) => {
    if (a.type !== b.type) return a.type === 'suspect_loop' ? -1 : 1;
    return b.maxUtil - a.maxUtil;
  });

  return {
    rings,
    stormSuspects,
    suspectLoopCount: rings.filter((r) => r.type === 'suspect_loop').length + stormSuspects.length,
    redundantRingCount: rings.filter((r) => r.type === 'redundant_ring').length,
  };
}
