/**
 * Link Health Engine & Upstream Dependency Root-Cause Analyzer
 * Classifies links into: 'online' | 'degraded' | 'offline' | 'admin_down'
 */

/**
 * Analyze device outage tree using LibreNMS dependency_parent_id.
 * Distinguishes Root-Cause offline devices from Downstream Isolated children.
 */
export function analyzeDeviceDependencies(devices = []) {
  const devMap = new Map();
  const childrenMap = new Map();

  for (const d of devices) {
    const devNodeId = d.id || `dev-${d.device_id}`;
    const isUp = d.data ? d.data.status === 'up' : d.status === 1;
    const rawParents = d.data?.dependencyParentIds
      ? d.data.dependencyParentIds
      : d.dependency_parent_id
      ? String(d.dependency_parent_id)
          .split(',')
          .map((id) => `dev-${id.trim()}`)
          .filter(Boolean)
      : [];

    devMap.set(devNodeId, {
      id: devNodeId,
      name: d.data?.sysName || d.sysName || d.hostname || devNodeId,
      isUp,
      isPingProbe: d.data ? !!d.data.isPingProbe : (d.os || '').toLowerCase() === 'ping',
      parentIds: rawParents
    });

    for (const pId of rawParents) {
      if (!childrenMap.has(pId)) childrenMap.set(pId, []);
      childrenMap.get(pId).push(devNodeId);
    }
  }

  const analysis = new Map();

  for (const [devId, info] of devMap.entries()) {
    // BFS upstream to find if any parent ancestor is DOWN
    let rootCauseParent = null;
    if (!info.isUp) {
      const queue = [...info.parentIds];
      const visited = new Set([devId]);
      while (queue.length > 0) {
        const pId = queue.shift();
        if (visited.has(pId)) continue;
        visited.add(pId);

        const parent = devMap.get(pId);
        if (!parent) continue;
        if (!parent.isUp) {
          rootCauseParent = parent;
          // Continue BFS to find highest down ancestor if chained
          queue.push(...parent.parentIds);
        }
      }
    }

    // Count downstream children (recursively)
    const countDownstream = (startId) => {
      const visited = new Set([startId]);
      const queue = [...(childrenMap.get(startId) || [])];
      let total = 0;
      while (queue.length > 0) {
        const cid = queue.shift();
        if (visited.has(cid)) continue;
        visited.add(cid);
        const child = devMap.get(cid);
        if (child && !child.isPingProbe) {
          total++;
        }
        for (const nextId of (childrenMap.get(cid) || [])) {
          queue.push(nextId);
        }
      }
      return total;
    };

    analysis.set(devId, {
      isDownstreamIsolated: !info.isUp && rootCauseParent !== null,
      rootCauseParentId: rootCauseParent?.id || null,
      rootCauseParentName: rootCauseParent?.name || null,
      downstreamCount: countDownstream(devId)
    });
  }

  return analysis;
}

/**
 * Evaluate optical degradation or LOS for one port
 */
function checkPortOptical(port, devName, offlineReasons, degradedReasons) {
  const opt = port?.optical;
  if (!opt) return;

  const rx = opt.rxPower;
  const prevRx = opt.prevRxPower;

  if (rx != null && rx !== 0) {
    if (rx <= -32) {
      offlineReasons.push(`${devName}:${port.ifName} LOS Optik (${rx} dBm)`);
    } else if (rx < -24) {
      degradedReasons.push(`${devName}:${port.ifName} Redaman Kritis (${rx} dBm)`);
    } else if (rx < -20) {
      degradedReasons.push(`${devName}:${port.ifName} Redaman Tinggi (${rx} dBm)`);
    }

    if (prevRx != null && prevRx !== 0 && prevRx - rx >= 3.5) {
      degradedReasons.push(`${devName}:${port.ifName} Sinyal Drop (${prevRx} → ${rx} dBm)`);
    }
  }
}

/**
 * Evaluate errors & duplex/speed degradation on one port
 */
function checkPortErrorsAndSpeed(port, devName, reasons, baselineSpeed) {
  if (!port) return false;
  let isDegraded = false;

  const inErr = Number(port.ifInErrors_rate || 0);
  const outErr = Number(port.ifOutErrors_rate || 0);
  if (inErr > 0 || outErr > 0) {
    isDegraded = true;
    reasons.push(`${devName}:${port.ifName} CRC/Packet Error (${inErr} in / ${outErr} out)`);
  }

  if (port.ifOperStatus === 'up') {
    if (port.ifDuplex === 'halfDuplex') {
      isDegraded = true;
      reasons.push(`${devName}:${port.ifName} Half-Duplex`);
    }
    const speed = Number(port.ifSpeed || 0);
    if (speed > 0 && speed <= 10000000) {
      isDegraded = true;
      reasons.push(`${devName}:${port.ifName} Speed turun ke 10M`);
    } else if (baselineSpeed && speed > 0 && speed < baselineSpeed) {
      isDegraded = true;
      reasons.push(
        `${devName}:${port.ifName} Speed turun (${Math.round(baselineSpeed / 1e6)}M → ${Math.round(speed / 1e6)}M)`
      );
    }
  }

  return isDegraded;
}

/**
 * Compute bandwidth utilization & heatmap tier across both endpoints
 */
export function computeLinkTraffic(sourcePort, targetPort, committedMbps = null) {
  const measurePort = (port) => {
    if (!port) return null;
    const speed = committedMbps > 0 ? Number(committedMbps) * 1000000 : Number(port.ifSpeed || 0);
    const inBps = Number(port.ifInOctets_rate || 0) * 8;
    const outBps = Number(port.ifOutOctets_rate || 0) * 8;
    const peakBps = Math.max(inBps, outBps);
    const pct = speed > 0 ? Math.min(100, (peakBps / speed) * 100) : 0;
    return { speed, inBps, outBps, peakBps, pct };
  };

  const s = measurePort(sourcePort);
  const t = measurePort(targetPort);

  let chosen = null;
  if (s && t) {
    chosen = s.pct >= t.pct ? s : t;
  } else {
    chosen = s || t;
  }

  if (!chosen || chosen.speed <= 0) {
    return {
      utilizationPct: 0,
      peakBps: 0,
      capacityBps: 0,
      trafficTier: 'idle',
      trafficLabel: ''
    };
  }

  const pct = Number(chosen.pct.toFixed(1));
  let trafficTier = 'idle';
  if (pct >= 90) trafficTier = 'saturated';
  else if (pct >= 70) trafficTier = 'high';
  else if (pct >= 40) trafficTier = 'moderate';

  const formatRate = (bps) => {
    if (bps >= 1e9) return `${(bps / 1e9).toFixed(1)}G`;
    if (bps >= 1e6) return `${Math.round(bps / 1e6)}M`;
    if (bps >= 1e3) return `${Math.round(bps / 1e3)}K`;
    return `${Math.round(bps)}b`;
  };

  const trafficLabel = chosen.peakBps >= 1000000
    ? `${formatRate(chosen.peakBps)} · ${Math.round(pct)}%`
    : `${pct}%`;

  return {
    utilizationPct: pct,
    peakBps: chosen.peakBps,
    capacityBps: chosen.speed,
    trafficTier,
    trafficLabel
  };
}

/**
 * Evaluate full link health across both endpoints
 */
export function evaluateLinkHealth({
  sourceName = 'Perangkat A',
  targetName = 'Perangkat B',
  sourceDeviceStatus = 'up',
  targetDeviceStatus = 'up',
  sourcePort = null,
  targetPort = null,
  sourceDep = null,
  targetDep = null,
  sourceBaselineSpeed = null,
  targetBaselineSpeed = null,
  committedMbps = null
}) {
  const offlineReasons = [];
  const degradedReasons = [];
  const adminDownReasons = [];

  // 1. Device Down checks (+ root cause dependency attribution)
  const srcDevDown = sourceDeviceStatus !== 'up';
  const tgtDevDown = targetDeviceStatus !== 'up';

  if (srcDevDown) {
    if (sourceDep?.isDownstreamIsolated) {
      offlineReasons.push(`${sourceName} terisolasi (induk ${sourceDep.rootCauseParentName} OFFLINE)`);
    } else {
      offlineReasons.push(`${sourceName} OFFLINE`);
    }
  }
  if (tgtDevDown) {
    if (targetDep?.isDownstreamIsolated) {
      offlineReasons.push(`${targetName} terisolasi (induk ${targetDep.rootCauseParentName} OFFLINE)`);
    } else {
      offlineReasons.push(`${targetName} OFFLINE`);
    }
  }

  // 2. Port Admin & Oper Status checks
  const checkPortState = (port, devName, devDown) => {
    if (!port) return;
    const oper = port.ifOperStatus || 'unknown';
    const admin = port.ifAdminStatus || 'up';

    if (admin === 'down') {
      adminDownReasons.push(`${devName}:${port.ifName} Admin Down`);
    } else if (!devDown && (oper === 'down' || oper === 'lowerLayerDown' || oper === 'notPresent')) {
      offlineReasons.push(`${devName}:${port.ifName} LINK DOWN`);
    }
  };

  checkPortState(sourcePort, sourceName, srcDevDown);
  checkPortState(targetPort, targetName, tgtDevDown);

  // 3. Optical Power & Attenuation checks
  checkPortOptical(sourcePort, sourceName, offlineReasons, degradedReasons);
  checkPortOptical(targetPort, targetName, offlineReasons, degradedReasons);

  // 4. Error rates & Speed/Duplex checks
  checkPortErrorsAndSpeed(sourcePort, sourceName, degradedReasons, sourceBaselineSpeed);
  checkPortErrorsAndSpeed(targetPort, targetName, degradedReasons, targetBaselineSpeed);

  const traffic = computeLinkTraffic(sourcePort, targetPort, committedMbps);

  // Determine final status by priority: admin_down -> offline -> degraded -> online
  if (adminDownReasons.length > 0 && offlineReasons.length === 0) {
    return {
      healthStatus: 'admin_down',
      healthReasons: adminDownReasons,
      healthSummary: adminDownReasons[0],
      isUpstreamIsolated: false,
      traffic
    };
  }

  if (offlineReasons.length > 0) {
    return {
      healthStatus: 'offline',
      healthReasons: offlineReasons,
      healthSummary: offlineReasons[0],
      isUpstreamIsolated: Boolean(sourceDep?.isDownstreamIsolated || targetDep?.isDownstreamIsolated),
      traffic
    };
  }

  if (degradedReasons.length > 0) {
    return {
      healthStatus: 'degraded',
      healthReasons: degradedReasons,
      healthSummary: degradedReasons[0],
      isUpstreamIsolated: false,
      traffic
    };
  }

  return {
    healthStatus: 'online',
    healthReasons: [],
    healthSummary: 'Operasional Normal',
    isUpstreamIsolated: false,
    traffic
  };
}
