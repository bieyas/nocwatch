import express from 'express';
import { getTopologyData, fetchPortGraphImage, getCachedRoutedPortIds, getLibreConfig, getActiveAlertsBatch } from '../services/librenms.js';
import { analyzeDeviceDependencies, evaluateLinkHealth } from '../services/linkHealth.js';
import { getIncidentSummary } from '../services/incidentLog.js';
import {
  readStorage,
  writeStorage,
  savePositions,
  saveManualEdges,
  saveCustomNodes,
  getManualEdges,
  upsertManualEdge,
  deleteManualEdgeById,
  saveEdgeOverride,
  saveNodeOverride,
  getTopologyMeta,
  sanitizeTopoId
} from '../services/storage.js';

export const topologyRouter = express.Router();

/**
 * Classify device role ('router' | 'switch' | 'olt' | 'probe' | 'server')
 * using LibreNMS metadata + naming conventions, with optional manual override.
 */
function classifyDeviceRole(dev, overrideRole = null) {
  if (overrideRole && overrideRole !== 'auto') {
    return { deviceRole: overrideRole, roleSource: 'manual' };
  }

  const os = (dev.os || '').toLowerCase();
  const hw = (dev.hardware || '').toLowerCase();
  const type = (dev.type || '').toLowerCase();
  const name = `${dev.sysName || ''} ${dev.hostname || ''}`.toLowerCase();

  if (os.includes('vsol') || os.includes('zxa') || hw.includes('zxa') || hw.includes('olt') || name.includes('olt') || name.includes('zxan')) {
    return { deviceRole: 'olt', roleSource: 'auto' };
  }
  if (os === 'ping') {
    return { deviceRole: 'probe', roleSource: 'auto' };
  }
  if (/\b(bilqis|metro[-_\s]?e)\b/i.test(name)) {
    return { deviceRole: 'metro-e', roleSource: 'auto' };
  }
  if (
    os === 'swos' ||
    type === 'switch' ||
    /\b(crs\w*|css\w*|switch|catalyst|sg\d+)\b/i.test(hw) ||
    /(^|[\s_-])(crs|sw|switch|css)([\s_-]|$)/i.test(name)
  ) {
    return { deviceRole: 'switch', roleSource: 'auto' };
  }
  if (
    os === 'routeros' ||
    type === 'network' ||
    /\b(ccr\w*|chr\w*|rb\w*|hex|hap|router)\b/i.test(hw) ||
    /\b(rtr|ccr|gw|gateway|core|bgp|pppoe)\b/i.test(name)
  ) {
    return { deviceRole: 'router', roleSource: 'auto' };
  }
  if (os.includes('linux') || os.includes('proxmox') || os.includes('ubuntu') || os.includes('debian') || os.includes('windows') || type === 'server') {
    return { deviceRole: 'server', roleSource: 'auto' };
  }
  return { deviceRole: 'router', roleSource: 'auto' };
}

// Default initial positions arranged nicely by hierarchy
const DEFAULT_POSITIONS = {
  'dev-1': { x: 80, y: 80 },    // aufa-jogoroto (Core 1)
  'dev-2': { x: 540, y: 80 },   // aufa-jogoroto-2 (Core 2)
  'dev-3': { x: 1000, y: 80 },  // bondongoyot (Remote)
  'dev-5': { x: 80, y: 580 },   // olt-jgrt-vsol (OLT)
  'dev-4': { x: 540, y: 580 }   // srv-jgrt (Server)
};

/**
 * GET /api/topology
 * Returns full graph ready for React Flow (supports ?refresh=1 to bypass cache)
 */
topologyRouter.get('/', async (req, res) => {
  try {
    const forceRefresh = req.query.refresh === '1';
    const topoId = sanitizeTopoId(req.query.topoId);
    const [{ devices, edges, cacheMeta }, topoMeta, storage, incidentSummary] = await Promise.all([
      getTopologyData({ forceRefresh }),
      getTopologyMeta(topoId),
      readStorage(topoId),
      getIncidentSummary().catch(() => null)
    ]);

    const routedPortIds = getCachedRoutedPortIds();
    const flapByPortId = new Map();
    const flapByDevId = new Map();
    for (const f of incidentSummary?.flapping || []) {
      if (f.kind === 'port') flapByPortId.set(String(f.targetId), f.transitionCount);
      if (f.devId) flapByDevId.set(f.devId, (flapByDevId.get(f.devId) || 0) + f.transitionCount);
    }

    const availableDevices = devices.map((dev) => {
      const devId = `dev-${dev.device_id}`;
      const nodeOverride = storage.nodeOverrides?.[devId];
      const { deviceRole } = classifyDeviceRole(dev, nodeOverride?.role || null);
      return {
        id: devId,
        deviceId: dev.device_id,
        sysName: dev.sysName || dev.hostname,
        hostname: dev.hostname,
        hardware: dev.hardware || '',
        os: dev.os || '',
        deviceRole,
        status: dev.status === 1 ? 'up' : 'down'
      };
    });

    const includedSet =
      topoMeta.mode === 'custom'
        ? new Set((topoMeta.includedDeviceIds || []).map(String))
        : null;

    const scopedDevices = includedSet
      ? devices.filter((d) => includedSet.has(`dev-${d.device_id}`) || includedSet.has(String(d.device_id)))
      : devices;

    const depAnalysis = analyzeDeviceDependencies(scopedDevices);

    // Collect all connected port IDs across auto and manual edges
    const connectedPortsByDev = new Map();
    const markConnected = (devId, handleId) => {
      if (!devId || !handleId) return;
      const portId = handleId.replace(/^port-/, '');
      if (!connectedPortsByDev.has(devId)) {
        connectedPortsByDev.set(devId, new Set());
      }
      connectedPortsByDev.get(devId).add(portId);
    };

    edges.forEach(e => {
      markConnected(e.source, e.sourceHandle);
      markConnected(e.target, e.targetHandle);
    });

    (storage.manualEdges || []).forEach(e => {
      markConnected(e.source, e.sourceHandle);
      markConnected(e.target, e.targetHandle);
    });

    // Map devices to React Flow nodes
    const deviceNodes = scopedDevices.map((dev, index) => {
      const devId = `dev-${dev.device_id}`;
      const savedPos = storage.positions[devId] || DEFAULT_POSITIONS[devId];

      const col = index % 3;
      const row = Math.floor(index / 3);
      const position = savedPos || { x: 80 + col * 440, y: 80 + row * 500 };

      const isMikrotik = (dev.os || '').toLowerCase() === 'routeros';
      const isOLT = (dev.os || '').toLowerCase().includes('vsol') || (dev.os || '').toLowerCase().includes('zxa') || (dev.sysName || '').toLowerCase().includes('olt');
      const isPingProbe = (dev.os || '').toLowerCase() === 'ping';
      const nodeOverride = storage.nodeOverrides?.[devId];
      const { deviceRole, roleSource } = classifyDeviceRole(dev, nodeOverride?.role || null);

      const connectedPortIds = Array.from(connectedPortsByDev.get(devId) || []);

      return {
        id: devId,
        type: 'deviceNode',
        position,
        dragHandle: '.node-header-drag', // Only drag when clicking the header
        data: {
          deviceId: dev.device_id,
          hostname: dev.hostname,
          sysName: dev.sysName || dev.hostname,
          os: dev.os,
          version: dev.version || '',
          hardware: dev.hardware || (deviceRole === 'switch' ? 'MikroTik CRS/Switch' : isMikrotik ? 'MikroTik Router' : (isOLT ? 'EPON/GPON OLT' : dev.os)),
          deviceRole,
          roleSource,
          popGroup: nodeOverride?.popGroup || '',
          maintenanceMode: Boolean(nodeOverride?.maintenanceMode),
          maintenanceNote: nodeOverride?.maintenanceNote || '',
          status: dev.status === 1 ? 'up' : 'down',
          uptime: dev.uptime || 0,
          lastPolled: dev.last_polled || null,
          dependencyParentIds: dev.dependency_parent_id
            ? String(dev.dependency_parent_id).split(',').map(id => `dev-${id.trim()}`).filter(Boolean)
            : [],
          dependencyInfo: depAnalysis.get(devId) || {
            isDownstreamIsolated: false,
            rootCauseParentId: null,
            rootCauseParentName: null,
            downstreamCount: 0
          },
          ip: dev.hostname,
          isMikrotik,
          isOLT,
          isPingProbe,
          flapCount: flapByDevId.get(devId) || 0,
          ports: (dev.ports || []).map((p) => ({
            ...p,
            isRoutedL3: routedPortIds.has(String(p.port_id)),
            flapCount: flapByPortId.get(String(p.port_id)) || 0
          })),
          vlans: dev.vlans || [],
          bgpPeers: dev.bgpPeers || [],
          hardwareHealth: dev.hardwareHealth || null,
          connectedPortIds
        }
      };
    });

    // Merge custom nodes (e.g. Converter FO, Metro-E Cloud, Internet Cloud) with saved positions
    const customNodes = (storage.customNodes || []).map(cn => ({
      ...cn,
      position: storage.positions?.[cn.id] || cn.position
    }));
    const allNodes = [...deviceNodes, ...customNodes];
    const activeNodeIdSet = new Set(allNodes.map(n => n.id));

    // Helper to test if port label is physical (ether, sfp, combo, etc.)
    const isPhysicalPortName = (name = '') => {
      if (!name) return false;
      const l = name.toLowerCase();
      if (l.includes('vlan') && !l.includes('sfp') && !l.includes('ether')) return false;
      if (l.startsWith('lo') || l.startsWith('bridge') || l.startsWith('bond')) return false;
      return l.startsWith('ether') || l.startsWith('sfp') || l.startsWith('combo') || l.startsWith('pon') || l.startsWith('ge') || l.startsWith('xg') || l.includes('/sfp') || l.includes('/ether');
    };

    // 1. Filter out self-loops (router linked to itself via bridge/mndp)
    const validAutoEdges = edges.filter(e => e.source !== e.target);

    // 2. Track occupied physical ports to enforce STRICT 1-CABLE-PER-PHYSICAL-PORT RULE
    const occupiedPhysicalPorts = new Set();

    // Reserve ports used by manual edges
    (storage.manualEdges || []).forEach(me => {
      if (me.source && me.sourceHandle) occupiedPhysicalPorts.add(`${me.source}:${me.sourceHandle}`);
      if (me.target && me.targetHandle) occupiedPhysicalPorts.add(`${me.target}:${me.targetHandle}`);
    });

    // 3. Sort candidate auto-edges by score (highest confidence first)
    const sortedAutoEdges = [...validAutoEdges].sort((a, b) => (b.score || 50) - (a.score || 50));

    // 4. Group edges by device pair for VLAN aggregation
    const pairGroups = new Map();
    for (const e of sortedAutoEdges) {
      const pairKey = [e.source, e.target].sort().join(' <-> ');
      if (!pairGroups.has(pairKey)) pairGroups.set(pairKey, []);
      pairGroups.get(pairKey).push(e);
    }

    const autoEdges = [];
    const seenEdgeHandles = new Set();

    const deviceMapByNodeId = new Map();
    devices.forEach(d => deviceMapByNodeId.set(`dev-${d.device_id}`, d));

    const buildPortMetrics = (port) => {
      if (!port) return null;
      return {
        ifOperStatus: port.ifOperStatus || 'unknown',
        ifAdminStatus: port.ifAdminStatus || 'up',
        ifSpeed: port.ifSpeed || 0,
        ifDuplex: port.ifDuplex || null,
        ifInErrors_rate: port.ifInErrors_rate || 0,
        ifOutErrors_rate: port.ifOutErrors_rate || 0,
        ifInOctets_rate: port.ifInOctets_rate || 0,
        ifOutOctets_rate: port.ifOutOctets_rate || 0
      };
    };

    pairGroups.forEach((groupEdges) => {
      // Collect all VLANs shared across all sub-links in this pair
      const allPairVlans = new Set();
      for (const ge of groupEdges) {
        const geSrcDev = deviceMapByNodeId.get(ge.source);
        const geTgtDev = deviceMapByNodeId.get(ge.target);
        if (geSrcDev?.vlans && geTgtDev?.vlans) {
          for (const v of geSrcDev.vlans) {
            if (geTgtDev.vlans.includes(v)) allPairVlans.add(v);
          }
        }
        const sPort = geSrcDev?.ports?.find(p => `port-${p.port_id}` === ge.sourceHandle);
        const tPort = geTgtDev?.ports?.find(p => `port-${p.port_id}` === ge.targetHandle);
        if (sPort?.vlanId) allPairVlans.add(sPort.vlanId);
        if (tPort?.vlanId) allPairVlans.add(tPort.vlanId);
      }

      let hasPhysicalCable = false;

      // Evaluate each edge in the pair
      for (const ge of groupEdges) {
        const srcDev = deviceMapByNodeId.get(ge.source);
        const tgtDev = deviceMapByNodeId.get(ge.target);
        const sPort = srcDev?.ports?.find(p => `port-${p.port_id}` === ge.sourceHandle);
        const tPort = tgtDev?.ports?.find(p => `port-${p.port_id}` === ge.targetHandle);
        const sName = sPort?.ifName || ge.sourceLabel || 'port';
        const tName = tPort?.ifName || ge.targetLabel || 'port';

        const isSrcPhys = isPhysicalPortName(sName);
        const isTgtPhys = isPhysicalPortName(tName);
        const srcKey = `${ge.source}:${ge.sourceHandle}`;
        const tgtKey = ge.targetHandle ? `${ge.target}:${ge.targetHandle}` : null;

        // Check if both ends are physical ports AND neither port is already occupied by another physical cable
        let isPhysicalLink = false;
        if (isSrcPhys && isTgtPhys) {
          if (!occupiedPhysicalPorts.has(srcKey) && (!tgtKey || !occupiedPhysicalPorts.has(tgtKey))) {
            isPhysicalLink = true;
            occupiedPhysicalPorts.add(srcKey);
            if (tgtKey) occupiedPhysicalPorts.add(tgtKey);
            hasPhysicalCable = true;
          }
        }

        // Deduplicate handle pairs
        const handleKey = `${srcKey} <-> ${tgtKey || tName}`;
        if (seenEdgeHandles.has(handleKey)) continue;
        seenEdgeHandles.add(handleKey);

        // If not a physical cable, only keep if the pair has no physical cable yet (1 logical trunk per pair)
        if (!isPhysicalLink && hasPhysicalCable) {
          continue; // Don't draw extraneous flooded broadcast lines to the same device pair
        }

        const isSrcOptical = sName.toLowerCase().includes('sfp') || sName.toLowerCase().includes('pon');
        const isTgtOptical = tName.toLowerCase().includes('sfp') || tName.toLowerCase().includes('pon');
        const isOptical = isSrcOptical || isTgtOptical;
        const opticalData = sPort?.optical || tPort?.optical || null;

        const srcStatus = srcDev ? (srcDev.status === 1 ? 'up' : 'down') : 'up';
        const tgtStatus = tgtDev ? (tgtDev.status === 1 ? 'up' : 'down') : 'up';
        const health = evaluateLinkHealth({
          sourceName: srcDev?.sysName || srcDev?.hostname || ge.source,
          targetName: tgtDev?.sysName || tgtDev?.hostname || ge.target,
          sourceDeviceStatus: srcStatus,
          targetDeviceStatus: tgtStatus,
          sourcePort: sPort,
          targetPort: tPort,
          sourceDep: depAnalysis.get(ge.source),
          targetDep: depAnalysis.get(ge.target)
        });

        autoEdges.push({
          id: ge.id,
          source: ge.source,
          sourceHandle: ge.sourceHandle,
          target: ge.target,
          targetHandle: ge.targetHandle,
          type: 'networkEdge',
          animated: health.healthStatus === 'online' || health.healthStatus === 'degraded',
          data: {
            protocol: ge.protocol,
            sourceLabel: sName,
            targetLabel: tName,
            isManual: false,
            isPhysicalLink,
            isOptical,
            opticalData,
            mediaType: isOptical ? 'fiber' : 'copper',
            sourcePortStatus: sPort?.ifOperStatus || null,
            targetPortStatus: tPort?.ifOperStatus || null,
            sourceAdminStatus: sPort?.ifAdminStatus || null,
            targetAdminStatus: tPort?.ifAdminStatus || null,
            sourceDeviceStatus: srcStatus,
            targetDeviceStatus: tgtStatus,
            sourcePortMetrics: buildPortMetrics(sPort),
            targetPortMetrics: buildPortMetrics(tPort),
            ...health,
            vlans: Array.from(allPairVlans),
            bundledCount: groupEdges.length,
            score: ge.score || 50
          }
        });
      }
    });

    // Format manual edges
    const manualEdges = (storage.manualEdges || []).map((e) => {
      const srcDev = deviceMapByNodeId.get(e.source);
      const tgtDev = deviceMapByNodeId.get(e.target);
      const edgeVlans = new Set(e.data?.vlans || []);

      const srcPortId = e.sourceHandle?.replace(/^port-/, '');
      const tgtPortId = e.targetHandle?.replace(/^port-/, '');
      const srcPort = srcDev?.ports?.find(p => String(p.port_id) === srcPortId);
      const tgtPort = tgtDev?.ports?.find(p => String(p.port_id) === tgtPortId);

      if (srcDev?.vlans && tgtDev?.vlans) {
        for (const v of srcDev.vlans) {
          if (tgtDev.vlans.includes(v)) edgeVlans.add(v);
        }
      }

      const isSrcOptical = (srcPort?.ifName || '').toLowerCase().includes('sfp') || e.sourceHandle?.includes('optical');
      const isTgtOptical = (tgtPort?.ifName || '').toLowerCase().includes('sfp') || e.targetHandle?.includes('optical');
      const inferredMediaType = (isSrcOptical || isTgtOptical) ? 'fiber' : 'copper';
      const mediaType = e.data?.mediaType || inferredMediaType;
      const isOptical = mediaType === 'fiber';

      const srcStatus = srcDev ? (srcDev.status === 1 ? 'up' : 'down') : 'up';
      const tgtStatus = tgtDev ? (tgtDev.status === 1 ? 'up' : 'down') : 'up';
      const health = evaluateLinkHealth({
        sourceName: srcDev?.sysName || srcDev?.hostname || e.source,
        targetName: tgtDev?.sysName || tgtDev?.hostname || e.target,
        sourceDeviceStatus: srcStatus,
        targetDeviceStatus: tgtStatus,
        sourcePort: srcPort,
        targetPort: tgtPort,
        sourceDep: depAnalysis.get(e.source),
        targetDep: depAnalysis.get(e.target)
      });

      return {
        ...e,
        type: 'networkEdge',
        animated: health.healthStatus === 'online' || health.healthStatus === 'degraded',
        data: {
          ...(e.data || {}),
          protocol: e.data?.protocol || 'manual',
          isManual: true,
          isPhysicalLink: true,
          isOptical,
          mediaType,
          label: e.data?.label || '',
          notes: e.data?.notes || '',
          opticalData: srcPort?.optical || tgtPort?.optical || null,
          sourceLabel: srcPort?.ifName || e.data?.sourceLabel || e.sourceHandle?.replace(/^port-/, '') || 'port',
          targetLabel: tgtPort?.ifName || e.data?.targetLabel || e.targetHandle?.replace(/^port-/, '') || 'port',
          sourcePortStatus: srcPort?.ifOperStatus || null,
          targetPortStatus: tgtPort?.ifOperStatus || null,
          sourceAdminStatus: srcPort?.ifAdminStatus || null,
          targetAdminStatus: tgtPort?.ifAdminStatus || null,
          sourceDeviceStatus: srcStatus,
          targetDeviceStatus: tgtStatus,
          sourcePortMetrics: buildPortMetrics(srcPort),
          targetPortMetrics: buildPortMetrics(tgtPort),
          ...health,
          vlans: Array.from(edgeVlans)
        }
      };
    });

    // Build Global VLAN Registry
    const vlanMap = new Map();
    for (const dev of devices) {
      const devNodeId = `dev-${dev.device_id}`;
      for (const port of (dev.ports || [])) {
        if (port.vlanId) {
          if (!vlanMap.has(port.vlanId)) {
            vlanMap.set(port.vlanId, {
              id: port.vlanId,
              label: port.vlanLabel || `VLAN ${port.vlanId}`,
              deviceIds: new Set(),
              portCount: 0
            });
          }
          const v = vlanMap.get(port.vlanId);
          v.deviceIds.add(devNodeId);
          v.portCount++;
        }
      }
    }

    const vlansList = Array.from(vlanMap.values())
      .map(v => ({
        id: v.id,
        label: v.label,
        deviceIds: Array.from(v.deviceIds),
        deviceCount: v.deviceIds.size,
        portCount: v.portCount
      }))
      .sort((a, b) => b.deviceCount - a.deviceCount || Number(a.id) - Number(b.id));

    const edgeOverrides = storage.edgeOverrides || {};
    const allMergedEdges = [...autoEdges, ...manualEdges]
      .filter(e => activeNodeIdSet.has(e.source) && activeNodeIdSet.has(e.target))
      .map(e => {
      const ov = edgeOverrides[e.id];
      if (!ov) return e;
      const mergedMediaType = ov.mediaType || e.data?.mediaType;
      return {
        ...e,
        data: {
          ...e.data,
          mediaType: mergedMediaType,
          isOptical: mergedMediaType === 'fiber' || mergedMediaType === 'metro-e' ? true : (mergedMediaType ? false : e.data?.isOptical),
          metroProvider: ov.metroProvider !== undefined ? ov.metroProvider : (e.data?.metroProvider || ''),
          circuitId: ov.circuitId !== undefined ? ov.circuitId : (e.data?.circuitId || ''),
          committedMbps: ov.committedMbps !== undefined ? ov.committedMbps : (e.data?.committedMbps || null),
          vlanTransport: ov.vlanTransport !== undefined ? ov.vlanTransport : (e.data?.vlanTransport || ''),
          hidden: Boolean(ov.hidden),
          verifiedPhysical: Boolean(ov.verifiedPhysical),
          maintenanceMode: Boolean(ov.maintenanceMode),
          maintenanceNote: ov.maintenanceNote !== undefined ? ov.maintenanceNote : (e.data?.maintenanceNote || ''),
          routingStyle: ov.routingStyle || e.data?.routingStyle || null,
          waypoints: Array.isArray(ov.waypoints) ? ov.waypoints : (e.data?.waypoints || [])
        }
      };
    });
    const totalPhysicalEdges = allMergedEdges.filter(e => e.data?.isPhysicalLink).length;

    res.json({
      success: true,
      librenmsUrl: getLibreConfig().url || '',
      topologyMeta: topoMeta,
      availableDevices,
      nodes: allNodes,
      edges: allMergedEdges,
      vlans: vlansList,
      cacheMeta,
      stats: {
        totalDevices: scopedDevices.length,
        totalAutoEdges: autoEdges.length,
        totalManualEdges: manualEdges.length,
        totalPhysicalEdges,
        totalVlans: vlansList.length
      }
    });
  } catch (err) {
    console.error('Topology generation error:', err);
    res.status(500).json({
      success: false,
      error: err.message
    });
  }
});

/**
 * GET /api/topology/telemetry
 * Lightweight endpoint for live auto-refresh polling (status, speed, errors, optical dBm)
 * without forcing frontend layout/position resets.
 */
topologyRouter.get('/telemetry', async (req, res) => {
  try {
    const forceRefresh = req.query.refresh === '1';
    const { devices, cacheMeta } = await getTopologyData({ forceRefresh });

    const deviceStatuses = {};
    const portStatuses = {};

    for (const dev of devices) {
      const devId = `dev-${dev.device_id}`;
      deviceStatuses[devId] = {
        status: dev.status === 1 ? 'up' : 'down',
        uptime: dev.uptime || 0,
        lastPolled: dev.last_polled || null,
        bgpPeers: dev.bgpPeers || [],
        hardwareHealth: dev.hardwareHealth || null
      };

      for (const p of (dev.ports || [])) {
        portStatuses[String(p.port_id)] = {
          ifOperStatus: p.ifOperStatus || 'unknown',
          ifAdminStatus: p.ifAdminStatus || 'up',
          ifSpeed: p.ifSpeed || 0,
          ifDuplex: p.ifDuplex || null,
          ifInErrors_rate: p.ifInErrors_rate || 0,
          ifOutErrors_rate: p.ifOutErrors_rate || 0,
          ifInOctets_rate: p.ifInOctets_rate || 0,
          ifOutOctets_rate: p.ifOutOctets_rate || 0,
          totalPps: p.totalPps || 0,
          avgPktBytes: p.avgPktBytes ?? null,
          ppsSpike: Boolean(p.ppsSpike),
          suddenSpike: Boolean(p.suddenSpike),
          baselineUtilPct: p.baselineUtilPct ?? 0,
          optical: p.optical || null
        };
      }
    }

    res.json({
      success: true,
      deviceStatuses,
      portStatuses,
      cacheMeta
    });
  } catch (err) {
    console.error('Telemetry polling error:', err);
    res.status(500).json({
      success: false,
      error: err.message
    });
  }
});

/**
 * GET /api/topology/alerts
 * Returns active LibreNMS alerts enriched with device metadata (30s cache)
 */
topologyRouter.get('/alerts', async (req, res) => {
  try {
    const forceRefresh = req.query.refresh === '1';
    const [alerts, topoData] = await Promise.all([
      getActiveAlertsBatch({ forceRefresh }),
      getTopologyData().catch(() => ({ devices: [] }))
    ]);
    const devMap = new Map((topoData.devices || []).map((d) => [d.device_id, d]));
    const items = alerts.map((a) => {
      const dev = devMap.get(a.device_id);
      return {
        id: a.id,
        deviceId: a.device_id,
        devNodeId: `dev-${a.device_id}`,
        deviceName: dev?.sysName || dev?.hostname || `device-${a.device_id}`,
        severity: a.severity || 'warning',
        rule: a.name || a.rule || `Rule #${a.rule_id || '?'}`,
        state: a.state,
        timestamp: a.timestamp || null
      };
    });
    res.json({ success: true, count: items.length, alerts: items });
  } catch (err) {
    res.status(502).json({ success: false, error: err.message });
  }
});

/**
 * POST /api/topology/positions
 */
topologyRouter.post('/positions', async (req, res) => {
  try {
    const topoId = sanitizeTopoId(req.query.topoId || req.body?.topoId);
    const { positions } = req.body;
    if (!positions || typeof positions !== 'object') {
      return res.status(400).json({ error: 'Invalid positions payload' });
    }
    const updated = await savePositions(positions, topoId);
    res.json({ success: true, positions: updated });
  } catch (err) {
    res.status(500).json({ error: err.message });
  }
});

/**
 * POST /api/topology/manual-edges
 */
topologyRouter.post('/manual-edges', async (req, res) => {
  try {
    const topoId = sanitizeTopoId(req.query.topoId || req.body?.topoId);
    const { edges } = req.body;
    if (!Array.isArray(edges)) {
      return res.status(400).json({ error: 'Edges must be an array' });
    }
    const updated = await saveManualEdges(edges, topoId);
    res.json({ success: true, manualEdges: updated });
  } catch (err) {
    res.status(500).json({ error: err.message });
  }
});

/**
 * PUT /api/topology/manual-edges/:id
 * Upsert or update metadata of a single manual edge
 */
topologyRouter.put('/manual-edges/:id', async (req, res) => {
  try {
    const topoId = sanitizeTopoId(req.query.topoId || req.body?.topoId);
    const { id } = req.params;
    const edge = req.body?.edge;
    if (!edge || typeof edge !== 'object') {
      return res.status(400).json({ error: 'Invalid edge payload' });
    }
    const updated = await upsertManualEdge({ ...edge, id }, topoId);
    res.json({ success: true, manualEdges: updated });
  } catch (err) {
    res.status(500).json({ error: err.message });
  }
});

/**
 * DELETE /api/topology/manual-edges/:id
 */
topologyRouter.delete('/manual-edges/:id', async (req, res) => {
  try {
    const topoId = sanitizeTopoId(req.query.topoId || req.body?.topoId);
    const { id } = req.params;
    const updated = await deleteManualEdgeById(id, topoId);
    res.json({ success: true, manualEdges: updated });
  } catch (err) {
    res.status(500).json({ error: err.message });
  }
});

/**
 * PUT /api/topology/edge-overrides/:id
 * Save per-edge routingStyle ('orthogonal' | 'curve' | null) or waypoints
 */
topologyRouter.put('/edge-overrides/:id', async (req, res) => {
  try {
    const topoId = sanitizeTopoId(req.query.topoId || req.body?.topoId);
    const { id } = req.params;
    const override = req.body;
    if (!override || typeof override !== 'object') {
      return res.status(400).json({ error: 'Invalid override payload' });
    }
    const updated = await saveEdgeOverride(id, override, topoId);
    res.json({ success: true, edgeOverrides: updated });
  } catch (err) {
    res.status(500).json({ error: err.message });
  }
});

/**
 * PUT /api/topology/node-overrides/:id
 * Save per-node role override ('auto' | 'router' | 'switch' | 'olt' | 'probe' | 'server')
 */
topologyRouter.put('/node-overrides/:id', async (req, res) => {
  try {
    const topoId = sanitizeTopoId(req.query.topoId || req.body?.topoId);
    const { id } = req.params;
    const override = req.body;
    if (!override || typeof override !== 'object') {
      return res.status(400).json({ error: 'Invalid node override payload' });
    }
    const updated = await saveNodeOverride(id, override, topoId);
    res.json({ success: true, nodeOverrides: updated });
  } catch (err) {
    res.status(500).json({ error: err.message });
  }
});

/**
 * GET /api/topology/incidents
 * Returns 24h UP/DOWN transition log and flapping detection
 */
topologyRouter.get('/incidents', async (req, res) => {
  try {
    const summary = await getIncidentSummary();
    res.json({ success: true, ...summary });
  } catch (err) {
    res.status(500).json({ success: false, error: err.message });
  }
});

/**
 * GET /api/topology/backup
 * Download storage.json configuration backup
 */
topologyRouter.get('/backup', async (req, res) => {
  try {
    const data = await readStorage();
    const dateStr = new Date().toISOString().slice(0, 10);
    res.setHeader('Content-Disposition', `attachment; filename="fastkho-topology-backup-${dateStr}.json"`);
    res.json({
      exportedAt: new Date().toISOString(),
      version: 1,
      ...data
    });
  } catch (err) {
    res.status(500).json({ success: false, error: err.message });
  }
});

/**
 * POST /api/topology/restore
 * Restore storage.json configuration from uploaded backup JSON
 */
topologyRouter.post('/restore', async (req, res) => {
  try {
    const topoId = sanitizeTopoId(req.query.topoId || req.body?.topoId);
    const body = req.body;
    if (!body || typeof body !== 'object') {
      return res.status(400).json({ success: false, error: 'Payload backup tidak valid' });
    }
    const sanitized = {
      positions: body.positions && typeof body.positions === 'object' ? body.positions : {},
      manualEdges: Array.isArray(body.manualEdges) ? body.manualEdges : [],
      customNodes: Array.isArray(body.customNodes) ? body.customNodes : [],
      edgeOverrides: body.edgeOverrides && typeof body.edgeOverrides === 'object' ? body.edgeOverrides : {},
      nodeOverrides: body.nodeOverrides && typeof body.nodeOverrides === 'object' ? body.nodeOverrides : {}
    };
    await writeStorage(sanitized, topoId);
    res.json({ success: true });
  } catch (err) {
    res.status(500).json({ success: false, error: err.message });
  }
});

/**
 * POST /api/topology/custom-nodes
 */
topologyRouter.post('/custom-nodes', async (req, res) => {
  try {
    const topoId = sanitizeTopoId(req.query.topoId || req.body?.topoId);
    const { nodes } = req.body;
    if (!Array.isArray(nodes)) {
      return res.status(400).json({ error: 'Nodes must be an array' });
    }
    const updated = await saveCustomNodes(nodes, topoId);
    res.json({ success: true, customNodes: updated });
  } catch (err) {
    res.status(500).json({ error: err.message });
  }
});

/**
 * GET /api/topology/ports/:portId/graph?range=6h|24h|7d|30d
 * Proxy LibreNMS port_bits RRD traffic graph safely without exposing API token
 */
topologyRouter.get('/ports/:portId/graph', async (req, res) => {
  try {
    const { portId } = req.params;
    const range = String(req.query.range || '24h');
    const { contentType, buffer } = await fetchPortGraphImage(portId, range);
    res.setHeader('Content-Type', contentType);
    res.setHeader('Cache-Control', 'public, max-age=30');
    res.send(buffer);
  } catch (err) {
    res.status(502).json({ error: err.message });
  }
});
