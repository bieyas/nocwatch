/**
 * Ring & Suspect Loop Detection Engine (v2)
 * - Separates L2 broadcast domain cycles from L3 Routed (/30-/31) rings
 * - Correlates sudden traffic baseline spikes, port errors, and flapping history
 * - Supports operator whitelist (safe rings) & generates suggested port mitigation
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

function hasEdgeSuddenSpike(edge) {
  return Boolean(edge?.data?.sourcePortMetrics?.suddenSpike || edge?.data?.targetPortMetrics?.suddenSpike);
}

function getEdgeFlapCount(edge) {
  return Math.max(
    Number(edge?.data?.sourcePortMetrics?.flapCount || 0),
    Number(edge?.data?.targetPortMetrics?.flapCount || 0)
  );
}

function isEdgeRoutedL3(edge) {
  return Boolean(edge?.data?.sourcePortMetrics?.isRoutedL3 || edge?.data?.targetPortMetrics?.isRoutedL3);
}

function isLayer2Device(node) {
  const role = node?.data?.deviceRole || '';
  return role === 'switch' || role === 'olt' || node?.type === 'mediaConverter';
}

function isPureVlanLldpDuplicate(edge) {
  if (edge?.data?.isPhysicalLink !== false || edge?.data?.isManual) return false;
  const src = String(edge?.data?.sourceLabel || '').toLowerCase();
  const tgt = String(edge?.data?.targetLabel || '').toLowerCase();
  const isVlanName = (s) => /^vlan[-_\s]?\d+/i.test(s) || /^vlan/i.test(s);
  return isVlanName(src) || isVlanName(tgt);
}

function buildMitigationForEdges(ringEdges, nodeMap) {
  let best = null;
  for (const e of ringEdges) {
    const util = getEdgeMaxUtil(e);
    const err = getEdgeErrorRate(e);
    const spike = hasEdgeSuddenSpike(e);
    const flap = getEdgeFlapCount(e);
    const score = util + err * 15 + (spike ? 40 : 0) + flap * 10;
    if (!best || score > best.score) {
      const srcName = nodeMap.get(e.source)?.data?.sysName || e.source;
      const srcPort = e.data?.sourceLabel || 'port';
      const tgtName = nodeMap.get(e.target)?.data?.sysName || e.target;
      const tgtPort = e.data?.targetLabel || 'port';
      const baseUtil = e.data?.sourcePortMetrics?.baselineUtilPct ?? e.data?.targetPortMetrics?.baselineUtilPct;
      best = {
        score,
        text: `Cek / isolasi sementara ${srcName}:${srcPort} ↔ ${tgtName}:${tgtPort} (util ${util.toFixed(1)}%${
          spike && baseUtil != null ? `, spike dari ~${baseUtil}%` : ''
        }${err > 0 ? `, error ${err.toFixed(1)}/s` : ''}${flap >= 3 ? `, flap ${flap}x` : ''})`,
      };
    }
  }
  return best?.text || null;
}

function computeConfidence({ hasSpike, totalErr, totalFlaps, highUtilCount, sharedVlansCount }) {
  let pts = 0;
  if (hasSpike) pts += 2;
  if (totalErr > 0) pts += 2;
  if (totalFlaps >= 3) pts += 1;
  if (highUtilCount >= 2) pts += 2;
  if (sharedVlansCount > 0) pts += 1;

  if (pts >= 4) return 'Tinggi';
  if (pts >= 2) return 'Sedang';
  return 'Rendah';
}

export function detectRingsAndLoops({ nodes = [], edges = [], safeRingIds = [] }) {
  const safeSet = new Set(safeRingIds);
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

  // 1. Parallel links between the same pair of nodes
  const pairGroups = new Map();
  for (const edge of activeEdges) {
    const key = edge.source < edge.target ? `${edge.source}__${edge.target}` : `${edge.target}__${edge.source}`;
    if (!pairGroups.has(key)) pairGroups.set(key, []);
    pairGroups.get(key).push(edge);
  }

  const rings = [];
  const seenSignatures = new Set();

  for (const [pairKey, rawGroupEdges] of pairGroups.entries()) {
    const hasNonVlanEdge = rawGroupEdges.some((e) => !isPureVlanLldpDuplicate(e));
    const groupEdges = hasNonVlanEdge
      ? rawGroupEdges.filter((e) => !isPureVlanLldpDuplicate(e) || getEdgeMaxUtil(e) >= 75 || hasEdgeSuddenSpike(e) || getEdgeErrorRate(e) > 0)
      : rawGroupEdges;

    if (groupEdges.length < 2) continue;
    const [aId, bId] = pairKey.split('__');
    const nodeA = nodeMap.get(aId);
    const nodeB = nodeMap.get(bId);
    if (!nodeA || !nodeB) continue;

    const ringId = `parallel-${pairKey}`;
    const isWhitelisted = safeSet.has(ringId);
    const l2Involved = isLayer2Device(nodeA) || isLayer2Device(nodeB);
    const routedL3Count = groupEdges.filter(isEdgeRoutedL3).length;
    const isRoutedBoundary = routedL3Count >= groupEdges.length;

    const maxUtil = Math.max(...groupEdges.map(getEdgeMaxUtil));
    const totalErr = groupEdges.reduce((acc, e) => acc + getEdgeErrorRate(e), 0);
    const hasSpike = groupEdges.some(hasEdgeSuddenSpike);
    const totalFlaps = groupEdges.reduce((acc, e) => acc + getEdgeFlapCount(e), 0);

    const vlanCounts = new Map();
    for (const e of groupEdges) {
      for (const v of e.data?.vlans || []) {
        vlanCounts.set(v, (vlanCounts.get(v) || 0) + 1);
      }
    }
    const sharedVlans = Array.from(vlanCounts.entries())
      .filter(([, c]) => c >= 2)
      .map(([v]) => v);

    const hasStorm = maxUtil >= 75 || hasSpike || totalErr > 0;
    const needsL2Audit = !hasStorm && !isRoutedBoundary && l2Involved && sharedVlans.length > 0;
    const isSuspect = !isWhitelisted && !isRoutedBoundary && hasStorm;
    const ringType = isSuspect ? 'suspect_loop' : !isWhitelisted && needsL2Audit ? 'audit_l2' : 'redundant_ring';

    const sig = groupEdges.map((e) => e.id).sort().join('|');
    seenSignatures.add(sig);

    rings.push({
      id: ringId,
      signature: sig,
      type: ringType,
      isWhitelisted,
      isRoutedBoundary,
      nodeIds: [aId, bId],
      edgeIds: groupEdges.map((e) => e.id),
      nodeNames: [
        nodeA.data?.sysName || nodeA.data?.label || aId,
        nodeB.data?.sysName || nodeB.data?.label || bId,
      ],
      sharedVlans,
      maxUtil,
      confidence: isSuspect || ringType === 'audit_l2'
        ? computeConfidence({
            hasSpike,
            totalErr,
            totalFlaps,
            highUtilCount: groupEdges.filter((e) => getEdgeMaxUtil(e) >= 75).length,
            sharedVlansCount: sharedVlans.length,
          })
        : null,
      suggestedMitigation: isSuspect ? buildMitigationForEdges(groupEdges, nodeMap) : null,
      reason: isWhitelisted
        ? 'Ditandai aman oleh operator (LACP / RSTP / OSPF)'
        : isRoutedBoundary
        ? `Jalur ganda Routed L3 (/30-/31) — bukan broadcast domain L2`
        : hasStorm
        ? `Jalur ganda aktif dengan anomali beban (${maxUtil.toFixed(1)}%)${hasSpike ? ' + spike mendadak' : ''}${totalErr > 0 ? ' + error port' : ''}`
        : ringType === 'audit_l2'
        ? `Jalur ganda L2 membawa VLAN sama (${sharedVlans.slice(0, 4).join(', ')}) tanpa gejala storm — pastikan LACP/RSTP aktif`
        : `${groupEdges.length} link paralel aktif (Redundant / LACP)`,
    });
  }

  // 2. Simple cycle DFS on topology graph
  const adj = new Map();
  for (const [pairKey, groupEdges] of pairGroups.entries()) {
    const [u, v] = pairKey.split('__');
    const repEdge = groupEdges[0];
    if (!adj.has(u)) adj.set(u, []);
    if (!adj.has(v)) adj.set(v, []);
    adj.get(u).push({ neighbor: v, edge: repEdge });
    adj.get(v).push({ neighbor: u, edge: repEdge });
  }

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
          const ringEdges = [...pathEdges, edge];
          const sig = ringEdges.map((e) => e.id).sort().join('|');
          if (!seenSignatures.has(sig)) {
            seenSignatures.add(sig);
            const ringId = `ring-${sig}`;
            const isWhitelisted = safeSet.has(ringId);

            const ringNodes = pathNodes.map((id) => nodeMap.get(id)).filter(Boolean);
            const l2Count = ringNodes.filter(isLayer2Device).length;
            const routedEdgesCount = ringEdges.filter(isEdgeRoutedL3).length;
            // A single L3 routed (/30 or /31) boundary breaks the L2 broadcast cycle
            const isRoutedBoundary = routedEdgesCount >= 1;

            const maxUtil = Math.max(...ringEdges.map(getEdgeMaxUtil));
            const highUtilEdges = ringEdges.filter((e) => getEdgeMaxUtil(e) >= 75).length;
            const totalErr = ringEdges.reduce((acc, e) => acc + getEdgeErrorRate(e), 0);
            const hasSpike = ringEdges.some(hasEdgeSuddenSpike);
            const totalFlaps = ringEdges.reduce((acc, e) => acc + getEdgeFlapCount(e), 0);

            const vlanEdgeFreq = new Map();
            for (const re of ringEdges) {
              for (const v of new Set(re.data?.vlans || [])) {
                vlanEdgeFreq.set(v, (vlanEdgeFreq.get(v) || 0) + 1);
              }
            }
            const sharedVlans = Array.from(vlanEdgeFreq.entries())
              .filter(([, cnt]) => cnt >= ringEdges.length)
              .map(([v]) => v);

            const hasStorm = highUtilEdges >= 2 || hasSpike || (maxUtil >= 80 && totalErr > 0);
            const needsL2Audit = !hasStorm && !isRoutedBoundary && l2Count >= 2 && sharedVlans.length > 0;
            const isSuspect = !isWhitelisted && !isRoutedBoundary && hasStorm;
            const ringType = isSuspect ? 'suspect_loop' : !isWhitelisted && needsL2Audit ? 'audit_l2' : 'redundant_ring';

            rings.push({
              id: ringId,
              signature: sig,
              type: ringType,
              isWhitelisted,
              isRoutedBoundary,
              nodeIds: [...pathNodes],
              edgeIds: ringEdges.map((e) => e.id),
              nodeNames: ringNodes.map((n) => n.data?.sysName || n.data?.label || n.id),
              sharedVlans,
              maxUtil,
              confidence: isSuspect || ringType === 'audit_l2'
                ? computeConfidence({
                    hasSpike,
                    totalErr,
                    totalFlaps,
                    highUtilCount: highUtilEdges,
                    sharedVlansCount: sharedVlans.length,
                  })
                : null,
              suggestedMitigation: isSuspect ? buildMitigationForEdges(ringEdges, nodeMap) : null,
              reason: isWhitelisted
                ? 'Ditandai aman oleh operator (OSPF / RSTP / LACP)'
                : isRoutedBoundary
                ? `Ring terisolasi batas Routed L3 (/30-/31) — aman dari L2 broadcast loop`
                : hasStorm
                ? `Ring aktif dengan ${highUtilEdges} link beban tinggi (Peak ${maxUtil.toFixed(1)}%)${hasSpike ? ' + spike mendadak' : ''}${totalFlaps >= 3 ? ` + flapping (${totalFlaps}x)` : ''}`
                : ringType === 'audit_l2'
                ? `Ring melibatkan ${l2Count} perangkat L2 dengan VLAN sama (${sharedVlans.slice(0, 4).join(', ')}) tanpa gejala storm — verifikasi STP/RSTP`
                : `Topologi Ring ${pathNodes.length} node normal (Redundant Path)`,
            });
          }
          continue;
        }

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

  // 3. Port-Level Storm Suspects vs Physical/CRC Error Anomalies
  const stormSuspects = [];
  const physicalErrorSuspects = [];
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
      const spike = Boolean(p.suddenSpike);
      const ppsSpike = Boolean(p.ppsSpike);
      const totalPps = Number(p.totalPps || 0);
      const avgPktBytes = p.avgPktBytes != null ? Number(p.avgPktBytes) : null;
      const flap = Number(p.flapCount || 0);

      const isHighUtilStorm =
        utilPct >= 85 &&
        utilPct <= 120 &&
        (errRate > 0 || spike || flap >= 3 || (inBps / p.ifSpeed >= 0.7 && outBps / p.ifSpeed >= 0.7));
      const isTinyPktFlood = utilPct <= 120 && totalPps >= 25000 && totalPps <= 50000000 && avgPktBytes != null && avgPktBytes >= 20 && avgPktBytes <= 180;
      const isPpsFlood = utilPct <= 120 && ppsSpike && totalPps >= 25000 && totalPps <= 50000000;
      const isErrorBurst = errRate >= 15;

      const isStormCandidate = isHighUtilStorm || isTinyPktFlood || isPpsFlood;
      if (isStormCandidate) {
        const confidence = computeConfidence({
          hasSpike: spike || ppsSpike || isTinyPktFlood,
          totalErr: errRate,
          totalFlaps: flap,
          highUtilCount: utilPct >= 75 ? 1 : 0,
          sharedVlansCount: 0,
        });
        const ppsLabel = totalPps >= 1000 ? `${Math.round(totalPps / 1000)}k pps` : `${totalPps} pps`;
        stormSuspects.push({
          id: `${node.id}-${p.port_id}`,
          node,
          nodeId: node.id,
          devName,
          portName: p.ifName || p.ifDescr || 'port',
          utilPct: Number(utilPct.toFixed(1)),
          confidence,
          suggestedMitigation: `Matikan sementara / cek kabel hilir pada ${devName}:${p.ifName || 'port'} (util ${utilPct.toFixed(1)}%${
            totalPps > 0 ? `, ${ppsLabel}` : ''
          }${avgPktBytes != null ? `, ~${avgPktBytes} B/pkt` : ''}${
            spike && p.baselineUtilPct != null ? `, spike dari ~${p.baselineUtilPct}%` : ''
          }${errRate > 0 ? `, error ${errRate.toFixed(1)}/s` : ''})`,
          reason: isTinyPktFlood
            ? `Indikasi broadcast/loop paket kecil (${ppsLabel}, rata-rata ~${avgPktBytes} B/pkt, util ${utilPct.toFixed(1)}%)`
            : isPpsFlood
            ? `Lonjakan paket mendadak (${ppsLabel}, util ${utilPct.toFixed(1)}%)`
            : errRate > 0
            ? `Utilisasi ${utilPct.toFixed(1)}% disertai packet error (${errRate.toFixed(1)}/s)`
            : spike
            ? `Lonjakan trafik mendadak ke ${utilPct.toFixed(1)}% (baseline ~${p.baselineUtilPct ?? 0}%)`
            : `Lonjakan trafik simetris RX & TX tinggi (${utilPct.toFixed(1)}%) — indikasi broadcast/L2 loop`,
        });
      } else if (isErrorBurst) {
        const ppsLabel = totalPps >= 1000 ? `${Math.round(totalPps / 1000)}k pps` : `${totalPps} pps`;
        physicalErrorSuspects.push({
          id: `err-${node.id}-${p.port_id}`,
          node,
          nodeId: node.id,
          devName,
          portName: p.ifName || p.ifDescr || 'port',
          utilPct: Number(utilPct.toFixed(1)),
          errRate: Number(errRate.toFixed(1)),
          avgPktBytes,
          totalPps,
          suggestedMitigation: `Cek patchcord FO, modul SFP+, RX/TX dBm, atau L2MTU pada ${devName}:${p.ifName || 'port'} (tidak perlu mematikan port jika trafik normal)`,
          reason: `Packet / CRC error aktif (${errRate.toFixed(1)}/s) dengan paket normal (${utilPct.toFixed(1)}%${
            totalPps > 0 ? `, ${ppsLabel}` : ''
          }${avgPktBytes != null ? `, ~${avgPktBytes} B/pkt` : ''}) — indikasi masalah fisik/optik, bukan loop`,
        });
      }
      if (utilPct >= 85 && utilPct <= 120) {
        hotPorts.push({ p, utilPct });
      }
    }

    if (hotPorts.length >= 2 && isLayer2Device(node)) {
      const alreadyListed = stormSuspects.some((s) => s.nodeId === node.id);
      if (!alreadyListed) {
        const topHot = hotPorts.sort((a, b) => b.utilPct - a.utilPct)[0];
        stormSuspects.push({
          id: `multi-${node.id}`,
          node,
          nodeId: node.id,
          devName,
          portName: hotPorts.map((h) => h.p.ifName).slice(0, 3).join(', '),
          utilPct: Number(topHot.utilPct.toFixed(1)),
          confidence: 'Sedang',
          suggestedMitigation: `Periksa patchcord antar port pada ${devName} (terutama ${topHot.p.ifName} ${topHot.utilPct.toFixed(1)}%)`,
          reason: `${hotPorts.length} port L2 bersamaan di atas 85% utilisasi — cek potensi loop antar port`,
        });
      }
    }
  }

  const typeOrder = { suspect_loop: 0, audit_l2: 1, redundant_ring: 2 };
  rings.sort((a, b) => {
    const ta = typeOrder[a.type] ?? 2;
    const tb = typeOrder[b.type] ?? 2;
    if (ta !== tb) return ta - tb;
    return b.maxUtil - a.maxUtil;
  });

  return {
    rings,
    stormSuspects,
    physicalErrorSuspects,
    suspectLoopCount: rings.filter((r) => r.type === 'suspect_loop').length + stormSuspects.length,
    physicalErrorCount: physicalErrorSuspects.length,
    auditL2Count: rings.filter((r) => r.type === 'audit_l2').length,
    redundantRingCount: rings.filter((r) => r.type !== 'suspect_loop').length,
  };
}
