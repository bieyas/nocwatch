import React, { Suspense, lazy, useState, useEffect, useCallback, useMemo, useRef } from 'react';
import {
  ReactFlow,
  Background,
  Controls,
  MiniMap,
  useNodesState,
  useEdgesState,
  SelectionMode,
  ConnectionMode,
  getNodesBounds,
  getViewportForBounds
} from '@xyflow/react';
import { toPng } from 'html-to-image';

import { 
  Map as MapIcon, 
  ListFilter, 
  Maximize2, 
  Info, 
  X,
  Plus,
  Route,
  Layers,
  Settings,
  Pencil,
  BoxSelect,
  Save
} from 'lucide-react';

import { DeviceNode } from './components/DeviceNode';
import { MediaConverterNode } from './components/MediaConverterNode';
import { MetroCloudNode } from './components/MetroCloudNode';
import { InternetCloudNode } from './components/InternetCloudNode';
import { NetworkEdge } from './components/NetworkEdge';
import { computeEdgeCorridorLanes } from './utils/edgeCorridor';
import { Navbar } from './components/Navbar';
import { CanvasDock } from './components/CanvasDock';
import { BottomSheet } from './components/BottomSheet';
import { MobileDeviceList } from './components/MobileDeviceList';
import { SettingsModal } from './components/SettingsModal';
import { LinkInspectorHUD } from './components/LinkInspectorHUD';
import { ManualLinkModal } from './components/ManualLinkModal';
import { CableAlertBanner } from './components/CableAlertBanner';
import { CommandPalette } from './components/CommandPalette';
import { TopologyManagerModal } from './components/TopologyManagerModal';
import { KpiSummaryBar } from './components/KpiSummaryBar';
import { OpticalWatchlistDrawer } from './components/OpticalWatchlistDrawer';
import { PopGroupOverlay } from './components/PopGroupOverlay';
import { LoopDetectorModal } from './components/LoopDetectorModal';
import { RealtimeAlertDrawer } from './components/RealtimeAlertDrawer';
import { Sidebar } from './components/layout/Sidebar';
import { WallboardOverlay } from './components/layout/WallboardOverlay';
const OverviewPage = lazy(() => import('./pages/OverviewPage').then((m) => ({ default: m.OverviewPage })));
const OpticalPage = lazy(() => import('./pages/OpticalPage').then((m) => ({ default: m.OpticalPage })));
const CapacityPage = lazy(() => import('./pages/CapacityPage').then((m) => ({ default: m.CapacityPage })));
const IpamPage = lazy(() => import('./pages/IpamPage').then((m) => ({ default: m.IpamPage })));
const IncidentsPage = lazy(() => import('./pages/IncidentsPage').then((m) => ({ default: m.IncidentsPage })));
const LinkMatrixPage = lazy(() => import('./pages/LinkMatrixPage').then((m) => ({ default: m.LinkMatrixPage })));
const LoopTracePage = lazy(() => import('./pages/LoopTracePage').then((m) => ({ default: m.LoopTracePage })));
const SettingsPage = lazy(() => import('./pages/SettingsPage').then((m) => ({ default: m.SettingsPage })));
import { usePersistedState } from './hooks/usePersistedState';
import { BlastRadiusPanel } from './components/BlastRadiusPanel';
import { PacketPathPanel } from './components/PacketPathPanel';
import { calculateHierarchicalLayout } from './utils/hierarchicalLayout';
import { analyzeDeviceDependencies, evaluateLinkHealth } from './utils/linkHealth';
import { computeBlastRadius } from './utils/blastRadius';
import { tracePacketPath } from './utils/packetTracer';
import { detectRingsAndLoops } from './utils/loopDetector';
import { playAlertTone } from './utils/alertSound';

const VALID_PAGES = new Set([
  'topology',
  'overview',
  'optical',
  'capacity',
  'ipam',
  'incidents',
  'link-matrix',
  'loop-trace',
  'settings',
]);

function readPageFromHash() {
  try {
    const raw = (window.location.hash || '').replace(/^#\/?/, '').trim();
    return VALID_PAGES.has(raw) ? raw : null;
  } catch {
    return null;
  }
}

export default function App() {
  const [nodes, setNodes, onNodesChange] = useNodesState([]);
  const [edges, setEdges, onEdgesChange] = useEdgesState([]);
  const [vlans, setVlans] = useState([]);
  const [selectedVlan, setSelectedVlan] = useState(null);
  const [selectedEdgeId, setSelectedEdgeId] = useState(null);
  const [showManualLinkModal, setShowManualLinkModal] = useState(false);
  const [connectingFromNodeId, setConnectingFromNodeId] = useState(null);
  const [watchlistState, setWatchlistState] = useState({ open: false, tab: 'optical' });
  const [selectedPop, setSelectedPop] = useState(null);
  const [showLoopModal, setShowLoopModal] = useState(false);
  const [highlightedRing, setHighlightedRing] = useState(null);
  const [safeRingIds, setSafeRingIds] = usePersistedState('noc_safe_rings', []);
  const [defaultLandingPage, setDefaultLandingPage] = usePersistedState('noc_default_page', 'topology');
  const [sidebarCollapsed, setSidebarCollapsed] = usePersistedState('noc_sidebar_collapsed', false);
  const [activePage, setActivePage] = useState(
    () => readPageFromHash() || (defaultLandingPage === 'overview' ? 'overview' : 'topology')
  );
  const [wallboardConfig, setWallboardConfig] = usePersistedState('noc_wallboard_config', {
    enabledCycle: true,
    intervalSeconds: 30,
    includeOverview: true,
    cycleTopologyIds: [],
  });
  const [wallboardPaused, setWallboardPaused] = useState(false);
  const [wallboardSlideIdx, setWallboardSlideIdx] = useState(0);
  const [wallboardSecondsLeft, setWallboardSecondsLeft] = useState(30);
  const [editingManualEdge, setEditingManualEdge] = useState(null);
  const [globalViewMode, setGlobalViewMode] = useState(() => {
    try {
      const saved = localStorage.getItem('noc_view_mode');
      return saved === 'compact' || saved === 'detailed' ? saved : 'detailed';
    } catch {
      return 'detailed';
    }
  }); // 'compact' | 'detailed'

  useEffect(() => {
    try {
      localStorage.setItem('noc_view_mode', globalViewMode);
    } catch {
      // ignore storage errors
    }
  }, [globalViewMode]);
  const [hidePingProbes, setHidePingProbes] = useState(true);
  const [showTrafficHeatmap, setShowTrafficHeatmap] = useState(false);
  const [edgeRoutingMode, setEdgeRoutingMode] = useState(() => {
    try {
      const saved = localStorage.getItem('noc_edge_routing_mode');
      return saved === 'curve' || saved === 'orthogonal' ? saved : 'orthogonal';
    } catch {
      return 'orthogonal';
    }
  }); // 'orthogonal' | 'curve'

  useEffect(() => {
    try {
      localStorage.setItem('noc_edge_routing_mode', edgeRoutingMode);
    } catch {
      // ignore storage errors
    }
  }, [edgeRoutingMode]);
  const [groupSelectMode, setGroupSelectMode] = useState(false);
  const [activeLayer, setActiveLayer] = useState('physical'); // 'physical' | 'manual' | 'all'
  const [stats, setStats] = useState({ totalDevices: 0, totalAutoEdges: 0, totalManualEdges: 0 });
  const [loading, setLoading] = useState(true);
  const [saving, setSaving] = useState(false);
  const [lastSaved, setLastSaved] = useState(false);
  const [error, setError] = useState(null);
  const [livePolling, setLivePolling] = useState(true);
  const [cacheMeta, setCacheMeta] = useState(null);
  const [librenmsUrl, setLibrenmsUrl] = useState('');
  const [reconnecting, setReconnecting] = useState(false);
  const [reactFlowInstance, setReactFlowInstance] = useState(null);
  const reactFlowInstanceRef = useRef(null);
  const pendingFocusRef = useRef(null);
  const hasInitialFitRef = useRef(false);
  const nodesRef = useRef([]);
  const baselineSpeedsRef = useRef(new Map());

  useEffect(() => {
    reactFlowInstanceRef.current = reactFlowInstance;
  }, [reactFlowInstance]);

  // Clear stale ReactFlow instance whenever leaving the Topology Map so remounts wait for fresh onInit
  useEffect(() => {
    if (activePage !== 'topology') {
      setReactFlowInstance(null);
      reactFlowInstanceRef.current = null;
    }
  }, [activePage]);

  useEffect(() => {
    nodesRef.current = nodes;
  }, [nodes]);

  // Mobile navigation state
  const [mobileTab, setMobileTab] = useState('map'); // 'map' | 'list'
  const [selectedDevice, setSelectedDevice] = useState(null);
  const [showLegendModal, setShowLegendModal] = useState(false);
  const [showSettingsModal, setShowSettingsModal] = useState(false);
  const [showCommandPalette, setShowCommandPalette] = useState(false);
  const [topologies, setTopologies] = useState([{ id: 'default', name: 'Topologi Utama', mode: 'all', includedDeviceIds: [] }]);
  const [activeTopologyId, setActiveTopologyId] = useState(() => {
    try {
      return localStorage.getItem('noc_active_topology') || 'default';
    } catch {
      return 'default';
    }
  });
  const activeTopologyIdRef = useRef(activeTopologyId);
  activeTopologyIdRef.current = activeTopologyId;
  const [availableDevices, setAvailableDevices] = useState([]);
  const [topoModalState, setTopoModalState] = useState({ open: false, mode: 'create', topology: null });
  const [pendingConnection, setPendingConnection] = useState(null);
  const [blastSimulation, setBlastSimulation] = useState(null);
  const [blastMultiMode, setBlastMultiMode] = useState(false);
  const [blastVerifiedOnly, setBlastVerifiedOnly] = useState(false);
  const [packetTraceTargetId, setPacketTraceTargetId] = useState(null);
  const [packetTraceCuts, setPacketTraceCuts] = useState(() => new Set());
  const [kioskMode, setKioskMode] = useState(false);

  const [alertConfig, setAlertConfig] = usePersistedState('noc_alert_config', {
    enabled: true,
    soundEnabled: true,
  });
  const [ackedAlertKeys, setAckedAlertKeys] = usePersistedState('noc_acked_alerts', []);
  const [recentSyslogLoops, setRecentSyslogLoops] = useState([]);
  const [alertModalOpen, setAlertModalOpen] = useState(false);
  const seenAlertKeysRef = useRef(new Set());
  const alertBaselineReadyRef = useRef(false);

  // Sync activePage with URL hash so browser refresh & Back/Forward preserve the opened page
  useEffect(() => {
    if (kioskMode) return;
    if (readPageFromHash() !== activePage) {
      window.location.hash = `#/${activePage}`;
    }
  }, [activePage, kioskMode]);

  useEffect(() => {
    const handleHashChange = () => {
      const next = readPageFromHash();
      if (next) {
        setActivePage((prev) => (prev === next ? prev : next));
      }
    };
    window.addEventListener('hashchange', handleHashChange);
    return () => window.removeEventListener('hashchange', handleHashChange);
  }, []);

  // Global Ctrl+K / Cmd+K shortcut for Command Palette + Esc to exit Kiosk
  useEffect(() => {
    const handleGlobalKey = (e) => {
      if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === 'k') {
        e.preventDefault();
        setShowCommandPalette(prev => !prev);
      } else if (e.key === 'Escape') {
        setKioskMode(false);
      }
    };
    window.addEventListener('keydown', handleGlobalKey);
    return () => window.removeEventListener('keydown', handleGlobalKey);
  }, []);

  // Define custom node and edge types
  const nodeTypes = useMemo(() => ({
    deviceNode: DeviceNode,
    mediaConverter: MediaConverterNode,
    metroCloud: MetroCloudNode,
    internetCloud: InternetCloudNode
  }), []);

  const edgeTypes = useMemo(() => ({
    networkEdge: NetworkEdge
  }), []);

  // Fetch topology list on mount
  useEffect(() => {
    fetch('/api/topologies')
      .then(r => r.json())
      .then(d => {
        if (d?.success && Array.isArray(d.topologies) && d.topologies.length > 0) {
          setTopologies(d.topologies);
          if (!d.topologies.some(t => t.id === activeTopologyIdRef.current)) {
            setActiveTopologyId('default');
          }
        }
      })
      .catch(() => {});
  }, []);

  // Fetch topology from backend (forceRefresh = true bypasses server cache)
  const fetchTopology = useCallback(async (forceRefresh = false, targetTopoId = activeTopologyIdRef.current) => {
    setLoading(true);
    setError(null);
    try {
      const q = `topoId=${encodeURIComponent(targetTopoId)}${forceRefresh ? '&refresh=1' : ''}`;
      const endpoint = `/api/topology?${q}`;
      const res = await fetch(endpoint);
      if (!res.ok) throw new Error(`HTTP error! status: ${res.status}`);
      const data = await res.json();
      
      if (!data.success) {
        throw new Error(data.error || 'Failed to fetch topology');
      }

      // Format custom nodes delete handler
      const formattedNodes = data.nodes.map(n => {
        if (n.type === 'mediaConverter' || n.type === 'metroCloud' || n.type === 'internetCloud') {
          return {
            ...n,
            dragHandle: '.node-header-drag',
            data: {
              ...n.data,
              onDelete: handleDeleteCustomNode
            }
          };
        }
        return {
          ...n,
          dragHandle: '.node-header-drag'
        };
      });

      // Record initial UP physical port speeds as baseline to detect runtime speed downgrades (e.g. 1G -> 100M)
      formattedNodes.forEach(n => {
        (n.data?.ports || []).forEach(p => {
          const pid = String(p.port_id);
          if (p.isPhysical && p.ifOperStatus === 'up' && p.ifSpeed > 0 && !baselineSpeedsRef.current.has(pid)) {
            baselineSpeedsRef.current.set(pid, p.ifSpeed);
          }
        });
      });

      setNodes(formattedNodes);
      setEdges(data.edges);
      setVlans(data.vlans || []);
      if (Array.isArray(data.availableDevices)) {
        setAvailableDevices(data.availableDevices);
      }
      setStats(data.stats || { totalDevices: 0, totalAutoEdges: 0, totalManualEdges: 0 });
      setCacheMeta(data.cacheMeta || null);
      if (data.librenmsUrl) {
        setLibrenmsUrl(data.librenmsUrl);
      }
      setReconnecting(false);

      // Restore saved viewport (zoom/pan) if available, otherwise fitView once on initial load
      if (!hasInitialFitRef.current) {
        hasInitialFitRef.current = true;
        setTimeout(() => {
          if (reactFlowInstanceRef.current) {
            try {
              const vpKey = targetTopoId === 'default' ? 'noc_saved_viewport' : `noc_saved_viewport_${targetTopoId}`;
              const savedVp = localStorage.getItem(vpKey);
              if (savedVp) {
                const vp = JSON.parse(savedVp);
                if (typeof vp?.x === 'number' && typeof vp?.y === 'number' && typeof vp?.zoom === 'number') {
                  reactFlowInstanceRef.current.setViewport(vp, { duration: 400 });
                  return;
                }
              }
            } catch {
              // fallback to fitView
            }
            reactFlowInstanceRef.current.fitView({ padding: 0.25, duration: 800 });
          }
        }, 120);
      }
    } catch (err) {
      console.error('Fetch topology error:', err);
      setError(err.message);
    } finally {
      setLoading(false);
    }
  }, [setNodes, setEdges]);

  // Initial load (runs once)
  useEffect(() => {
    fetchTopology(false);
  }, [fetchTopology]);

  // Lightweight live telemetry polling (every 20s) without resetting positions or UI state
  const pollTelemetry = useCallback(async () => {
    if (typeof document !== 'undefined' && document.hidden) return;
    try {
      const res = await fetch('/api/topology/telemetry');
      if (!res.ok) throw new Error(`HTTP ${res.status}`);
      const data = await res.json();
      if (!data.success) return;

      setReconnecting(false);
      if (data.cacheMeta) setCacheMeta(data.cacheMeta);

      // 1. Update node & port telemetry first
      const updatedNodes = nodesRef.current.map((n) => {
        if (n.type !== 'deviceNode') return n;
        const devStat = data.deviceStatuses?.[n.id];
        const updatedPorts = (n.data?.ports || []).map((p) => {
          const ps = data.portStatuses?.[String(p.port_id)];
          if (!ps) return p;
          if (p.isPhysical && ps.ifOperStatus === 'up' && ps.ifSpeed > 0 && !baselineSpeedsRef.current.has(String(p.port_id))) {
            baselineSpeedsRef.current.set(String(p.port_id), ps.ifSpeed);
          }
          return {
            ...p,
            ifOperStatus: ps.ifOperStatus,
            ifAdminStatus: ps.ifAdminStatus,
            ifSpeed: ps.ifSpeed,
            ifDuplex: ps.ifDuplex,
            ifInErrors_rate: ps.ifInErrors_rate,
            ifOutErrors_rate: ps.ifOutErrors_rate,
            ifInOctets_rate: ps.ifInOctets_rate,
            ifOutOctets_rate: ps.ifOutOctets_rate,
            totalPps: ps.totalPps ?? p.totalPps ?? 0,
            avgPktBytes: ps.avgPktBytes !== undefined ? ps.avgPktBytes : (p.avgPktBytes ?? null),
            ppsSpike: ps.ppsSpike ?? p.ppsSpike ?? false,
            suddenSpike: ps.suddenSpike ?? p.suddenSpike ?? false,
            baselineUtilPct: ps.baselineUtilPct ?? p.baselineUtilPct ?? 0,
            optical: ps.optical ?? p.optical
          };
        });

        return {
          ...n,
          data: {
            ...n.data,
            status: devStat?.status ?? n.data.status,
            uptime: devStat?.uptime ?? n.data.uptime,
            lastPolled: devStat?.lastPolled ?? n.data.lastPolled,
            bgpPeers: devStat?.bgpPeers ?? n.data.bgpPeers,
            hardwareHealth: devStat?.hardwareHealth !== undefined ? devStat.hardwareHealth : n.data.hardwareHealth,
            ports: updatedPorts
          }
        };
      });

      // 2. Re-evaluate upstream dependency root-cause tree
      const depAnalysis = analyzeDeviceDependencies(updatedNodes);
      const nodesWithDep = updatedNodes.map((n) => {
        if (n.type !== 'deviceNode') return n;
        return {
          ...n,
          data: {
            ...n.data,
            dependencyInfo: depAnalysis.get(n.id) || n.data.dependencyInfo
          }
        };
      });
      setNodes(nodesWithDep);

      const updatedNodeMap = new Map();
      nodesWithDep.forEach((n) => updatedNodeMap.set(n.id, n));

      // 3. Re-evaluate Link Health Engine for every edge (Auto + Manual)
      setEdges((prevEdges) =>
        prevEdges.map((e) => {
          const srcNode = updatedNodeMap.get(e.source);
          const tgtNode = updatedNodeMap.get(e.target);
          const srcPortId = e.sourceHandle?.replace(/^port-/, '');
          const tgtPortId = e.targetHandle?.replace(/^port-/, '');
          const srcPort = srcPortId ? srcNode?.data?.ports?.find(p => String(p.port_id) === srcPortId) || null : null;
          const tgtPort = tgtPortId ? tgtNode?.data?.ports?.find(p => String(p.port_id) === tgtPortId) || null : null;

          const srcStatus = srcNode?.type === 'deviceNode' ? srcNode.data.status : 'up';
          const tgtStatus = tgtNode?.type === 'deviceNode' ? tgtNode.data.status : 'up';

          const health = evaluateLinkHealth({
            sourceName: srcNode?.data?.sysName || srcNode?.data?.label || e.source,
            targetName: tgtNode?.data?.sysName || tgtNode?.data?.label || e.target,
            sourceDeviceStatus: srcStatus,
            targetDeviceStatus: tgtStatus,
            sourcePort: srcPort,
            targetPort: tgtPort,
            sourceDep: depAnalysis.get(e.source),
            targetDep: depAnalysis.get(e.target),
            sourceBaselineSpeed: srcPortId ? baselineSpeedsRef.current.get(srcPortId) : null,
            targetBaselineSpeed: tgtPortId ? baselineSpeedsRef.current.get(tgtPortId) : null,
            committedMbps: e.data?.committedMbps || null
          });

          const buildMetrics = (port) => port ? {
            ifOperStatus: port.ifOperStatus || 'unknown',
            ifAdminStatus: port.ifAdminStatus || 'up',
            ifSpeed: port.ifSpeed || 0,
            ifDuplex: port.ifDuplex || null,
            ifInErrors_rate: port.ifInErrors_rate || 0,
            ifOutErrors_rate: port.ifOutErrors_rate || 0,
            ifInOctets_rate: port.ifInOctets_rate || 0,
            ifOutOctets_rate: port.ifOutOctets_rate || 0
          } : null;

          return {
            ...e,
            animated: health.healthStatus === 'online' || health.healthStatus === 'degraded',
            data: {
              ...e.data,
              opticalData: srcPort?.optical || tgtPort?.optical || e.data?.opticalData || null,
              sourcePortStatus: srcPort?.ifOperStatus ?? e.data?.sourcePortStatus ?? null,
              targetPortStatus: tgtPort?.ifOperStatus ?? e.data?.targetPortStatus ?? null,
              sourceAdminStatus: srcPort?.ifAdminStatus ?? e.data?.sourceAdminStatus ?? null,
              targetAdminStatus: tgtPort?.ifAdminStatus ?? e.data?.targetAdminStatus ?? null,
              sourceDeviceStatus: srcStatus,
              targetDeviceStatus: tgtStatus,
              sourcePortMetrics: buildMetrics(srcPort) ?? e.data?.sourcePortMetrics ?? null,
              targetPortMetrics: buildMetrics(tgtPort) ?? e.data?.targetPortMetrics ?? null,
              ...health
            }
          };
        })
      );
    } catch {
      setReconnecting(true);
    }
  }, [setNodes, setEdges]);

  useEffect(() => {
    if (!livePolling) return;
    const timer = setInterval(pollTelemetry, 20000);
    const onVisChange = () => {
      if (!document.hidden) pollTelemetry();
    };
    document.addEventListener('visibilitychange', onVisChange);
    return () => {
      clearInterval(timer);
      document.removeEventListener('visibilitychange', onVisChange);
    };
  }, [livePolling, pollTelemetry]);

  // Save positions to backend
  const handleSavePositions = useCallback(async () => {
    setSaving(true);
    try {
      const positions = {};
      nodes.forEach(n => {
        positions[n.id] = n.position;
      });

      const res = await fetch(`/api/topology/positions?topoId=${encodeURIComponent(activeTopologyIdRef.current)}`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ positions })
      });

      if (res.ok) {
        if (reactFlowInstanceRef.current) {
          try {
            const vp = reactFlowInstanceRef.current.getViewport();
            const vpKey = activeTopologyIdRef.current === 'default' ? 'noc_saved_viewport' : `noc_saved_viewport_${activeTopologyIdRef.current}`;
            localStorage.setItem(vpKey, JSON.stringify(vp));
          } catch {
            // ignore
          }
        }
        setLastSaved(true);
        setTimeout(() => setLastSaved(false), 3000);
      }
    } catch (err) {
      console.error('Failed to save positions:', err);
    } finally {
      setSaving(false);
    }
  }, [nodes]);

  // Enrich a newly created/edited manual edge immediately with live node/port telemetry & health
  const enrichEdgeWithLiveHealth = useCallback((edge) => {
    const currentNodes = nodesRef.current;
    const srcNode = currentNodes.find(n => n.id === edge.source);
    const tgtNode = currentNodes.find(n => n.id === edge.target);
    const srcPortId = edge.sourceHandle?.replace(/^port-/, '');
    const tgtPortId = edge.targetHandle?.replace(/^port-/, '');
    const srcPort = srcPortId ? srcNode?.data?.ports?.find(p => String(p.port_id) === srcPortId) || null : null;
    const tgtPort = tgtPortId ? tgtNode?.data?.ports?.find(p => String(p.port_id) === tgtPortId) || null : null;
    const srcStatus = srcNode?.type === 'deviceNode' ? srcNode.data.status : 'up';
    const tgtStatus = tgtNode?.type === 'deviceNode' ? tgtNode.data.status : 'up';

    const health = evaluateLinkHealth({
      sourceName: srcNode?.data?.sysName || srcNode?.data?.label || edge.source,
      targetName: tgtNode?.data?.sysName || tgtNode?.data?.label || edge.target,
      sourceDeviceStatus: srcStatus,
      targetDeviceStatus: tgtStatus,
      sourcePort: srcPort,
      targetPort: tgtPort,
      sourceDep: srcNode?.data?.dependencyInfo,
      targetDep: tgtNode?.data?.dependencyInfo,
      committedMbps: edge.data?.committedMbps || null
    });

    const buildMetrics = (port) => port ? {
      ifOperStatus: port.ifOperStatus || 'unknown',
      ifAdminStatus: port.ifAdminStatus || 'up',
      ifSpeed: port.ifSpeed || 0,
      ifDuplex: port.ifDuplex || null,
      ifInErrors_rate: port.ifInErrors_rate || 0,
      ifOutErrors_rate: port.ifOutErrors_rate || 0,
      ifInOctets_rate: port.ifInOctets_rate || 0,
      ifOutOctets_rate: port.ifOutOctets_rate || 0
    } : null;

    return {
      ...edge,
      animated: health.healthStatus === 'online' || health.healthStatus === 'degraded',
      data: {
        ...edge.data,
        opticalData: srcPort?.optical || tgtPort?.optical || edge.data?.opticalData || null,
        sourcePortStatus: srcPort?.ifOperStatus ?? null,
        targetPortStatus: tgtPort?.ifOperStatus ?? null,
        sourceAdminStatus: srcPort?.ifAdminStatus ?? null,
        targetAdminStatus: tgtPort?.ifAdminStatus ?? null,
        sourceDeviceStatus: srcStatus,
        targetDeviceStatus: tgtStatus,
        sourcePortMetrics: buildMetrics(srcPort),
        targetPortMetrics: buildMetrics(tgtPort),
        ...health
      }
    };
  }, []);

  // Handle new edge connection drawn by user on canvas (drag port-to-port)
  const onConnect = useCallback((params) => {
    if (!params?.source || !params?.target) return;
    if (params.source === params.target && params.sourceHandle === params.targetHandle) return;

    const existingManual = edges.find(e =>
      e.data?.isManual &&
      ((e.source === params.source && e.sourceHandle === params.sourceHandle && e.target === params.target && e.targetHandle === params.targetHandle) ||
       (e.source === params.target && e.sourceHandle === params.targetHandle && e.target === params.source && e.targetHandle === params.sourceHandle))
    );
    if (existingManual) {
      setSelectedEdgeId(existingManual.id);
      setEditingManualEdge(existingManual);
      setPendingConnection(null);
      setShowManualLinkModal(true);
      return;
    }

    setEditingManualEdge(null);
    setPendingConnection({
      source: params.source,
      sourceHandle: params.sourceHandle || '',
      target: params.target,
      targetHandle: params.targetHandle || ''
    });
    setShowManualLinkModal(true);
  }, [edges]);

  // Save manual edge created/edited via ManualLinkModal
  const handleSaveManualEdge = useCallback(async (edgePayload, isEdit) => {
    const enrichedEdge = enrichEdgeWithLiveHealth(edgePayload);
    const res = await fetch(`/api/topology/manual-edges/${enrichedEdge.id}?topoId=${encodeURIComponent(activeTopologyIdRef.current)}`, {
      method: 'PUT',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ edge: enrichedEdge })
    });
    if (!res.ok) {
      throw new Error(`Gagal menyimpan link manual (HTTP ${res.status})`);
    }

    setEdges((eds) => {
      let updated;
      if (isEdit) {
        updated = eds.map(e => (e.id === enrichedEdge.id ? { ...e, ...enrichedEdge } : e));
      } else {
        updated = [...eds, enrichedEdge];
      }
      const manualCount = updated.filter(e => e.data?.isManual).length;
      setStats(prev => ({ ...prev, totalManualEdges: manualCount }));
      return updated;
    });
    setSelectedEdgeId(enrichedEdge.id);
  }, [setEdges, enrichEdgeWithLiveHealth]);

  // Delete custom node
  const handleDeleteCustomNode = useCallback((nodeId) => {
    setNodes((nds) => {
      const updated = nds.filter(n => n.id !== nodeId);
      const customOnly = updated.filter(n => n.type === 'mediaConverter' || n.type === 'metroCloud' || n.type === 'internetCloud');
      fetch(`/api/topology/custom-nodes?topoId=${encodeURIComponent(activeTopologyIdRef.current)}`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ nodes: customOnly })
      }).catch(err => console.error('Failed to update custom nodes:', err));
      return updated;
    });
  }, [setNodes]);

  // Add new Converter FO box
  const handleAddConverter = useCallback(() => {
    const newId = `converter-${Date.now()}`;
    const newNode = {
      id: newId,
      type: 'mediaConverter',
      dragHandle: '.node-header-drag',
      position: { x: 300 + Math.random() * 100, y: 200 + Math.random() * 100 },
      data: {
        label: `Converter FO #${nodes.filter(n => n.type === 'mediaConverter').length + 1}`,
        onDelete: handleDeleteCustomNode
      }
    };

    setNodes((nds) => {
      const updated = [...nds, newNode];
      const customOnly = updated.filter(n => n.type === 'mediaConverter' || n.type === 'metroCloud' || n.type === 'internetCloud');
      fetch(`/api/topology/custom-nodes?topoId=${encodeURIComponent(activeTopologyIdRef.current)}`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ nodes: customOnly })
      }).catch(err => console.error('Failed to save custom nodes:', err));
      return updated;
    });
  }, [nodes, setNodes, handleDeleteCustomNode]);

  // Add new Metro-E Partner Cloud node (e.g. Bilqis)
  const handleAddMetroCloud = useCallback((providerName = 'Bilqis') => {
    const cleanProvider = (providerName || 'Bilqis').trim();
    const newId = `metro-${Date.now()}`;
    const newNode = {
      id: newId,
      type: 'metroCloud',
      dragHandle: '.node-header-drag',
      position: { x: 340 + Math.random() * 120, y: 220 + Math.random() * 100 },
      data: {
        label: `Metro-E ${cleanProvider}`,
        provider: cleanProvider,
        notes: 'L2 Transit / QinQ',
        onDelete: handleDeleteCustomNode
      }
    };

    setNodes((nds) => {
      const updated = [...nds, newNode];
      const customOnly = updated.filter(n => n.type === 'mediaConverter' || n.type === 'metroCloud' || n.type === 'internetCloud');
      fetch(`/api/topology/custom-nodes?topoId=${encodeURIComponent(activeTopologyIdRef.current)}`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ nodes: customOnly })
      }).catch(err => console.error('Failed to save custom nodes:', err));
      return updated;
    });
  }, [setNodes, handleDeleteCustomNode]);

  // Add new Internet / Upstream Cloud node
  const handleAddInternetCloud = useCallback(() => {
    const newId = `internet-${Date.now()}`;
    const newNode = {
      id: newId,
      type: 'internetCloud',
      dragHandle: '.node-header-drag',
      position: { x: 380 + Math.random() * 80, y: 40 + Math.random() * 40 },
      data: {
        label: 'Internet / Upstream',
        notes: 'BGP Upstream Transit',
        onDelete: handleDeleteCustomNode
      }
    };

    setNodes((nds) => {
      const updated = [...nds, newNode];
      const customOnly = updated.filter(n => n.type === 'mediaConverter' || n.type === 'metroCloud' || n.type === 'internetCloud');
      fetch(`/api/topology/custom-nodes?topoId=${encodeURIComponent(activeTopologyIdRef.current)}`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ nodes: customOnly })
      }).catch(err => console.error('Failed to save custom nodes:', err));
      return updated;
    });
  }, [setNodes, handleDeleteCustomNode]);

  // Update per-edge routingStyle / waypoints override and optionally persist to backend
  const handleUpdateEdgeOverride = useCallback(async (edgeId, override, persist = true) => {
    setEdges((eds) =>
      eds.map((e) => {
        if (e.id !== edgeId) return e;
        return {
          ...e,
          data: {
            ...e.data,
            ...(override.routingStyle !== undefined ? { routingStyle: override.routingStyle } : {}),
            ...(override.waypoints !== undefined ? { waypoints: override.waypoints } : {})
          }
        };
      })
    );

    if (!persist) return;
    try {
      await fetch(`/api/topology/edge-overrides/${encodeURIComponent(edgeId)}?topoId=${encodeURIComponent(activeTopologyIdRef.current)}`, {
        method: 'PUT',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(override)
      });
    } catch (err) {
      console.error('Failed to save edge override:', err);
    }
  }, [setEdges]);

  const handleUpdateNodeRole = useCallback(async (nodeId, role) => {
    setNodes(prev =>
      prev.map(n => {
        if (n.id !== nodeId) return n;
        return {
          ...n,
          data: {
            ...n.data,
            deviceRole: role === 'auto' ? n.data?.deviceRole : role,
            roleSource: role === 'auto' ? 'auto' : 'manual'
          }
        };
      })
    );

    try {
      await fetch(`/api/topology/node-overrides/${encodeURIComponent(nodeId)}?topoId=${encodeURIComponent(activeTopologyIdRef.current)}`, {
        method: 'PUT',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ role })
      });
      if (role === 'auto') {
        fetchTopology(false);
      }
    } catch (err) {
      console.error('Failed to save node role override:', err);
    }
  }, [setNodes, fetchTopology]);

  const handleUpdateNodeOverride = useCallback(async (nodeId, patch) => {
    setNodes(prev =>
      prev.map(n => {
        if (n.id !== nodeId) return n;
        return {
          ...n,
          data: {
            ...n.data,
            ...patch
          }
        };
      })
    );

    try {
      await fetch(`/api/topology/node-overrides/${encodeURIComponent(nodeId)}?topoId=${encodeURIComponent(activeTopologyIdRef.current)}`, {
        method: 'PUT',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(patch)
      });
    } catch (err) {
      console.error('Failed to save node override:', err);
    }
  }, [setNodes]);

  // Quick-remove a LibreNMS device from the currently active custom topology
  const handleRemoveDeviceFromTopology = useCallback(async (nodeId, label) => {
    const activeTopo = topologies.find(t => t.id === activeTopologyIdRef.current);
    if (!activeTopo || activeTopo.mode !== 'custom') return;
    if (!window.confirm(`Keluarkan "${label || nodeId}" dari topologi "${activeTopo.name}"?`)) return;

    const nextIds = (activeTopo.includedDeviceIds || []).filter(id => String(id) !== String(nodeId));
    try {
      const res = await fetch(`/api/topologies/${encodeURIComponent(activeTopo.id)}`, {
        method: 'PUT',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ includedDeviceIds: nextIds })
      });
      const json = await res.json();
      if (res.ok && json.success) {
        if (Array.isArray(json.topologies)) setTopologies(json.topologies);
        fetchTopology(false, activeTopo.id);
      }
    } catch (err) {
      console.error('Failed to remove device from topology:', err);
    }
  }, [topologies, fetchTopology]);

  // Focus & highlight a specific device on map (works both inline and across page switches)
  const handleFocusDeviceOnMap = useCallback((deviceOrId) => {
    if (!deviceOrId) return;
    const targetId = typeof deviceOrId === 'string' ? deviceOrId : deviceOrId.id;
    const liveNode =
      nodesRef.current.find(
        (n) =>
          n.id === targetId ||
          String(n.data?.deviceId) === String(targetId) ||
          n.id === `dev-${targetId}`
      ) || (typeof deviceOrId === 'object' ? deviceOrId : null);

    if (!liveNode) return;

    setMobileTab('map');
    setSelectedEdgeId(null);
    setNodes((prev) => prev.map((n) => ({ ...n, selected: n.id === liveNode.id })));

    if (activePage === 'topology' && reactFlowInstanceRef.current) {
      const pos = liveNode.position || { x: 0, y: 0 };
      setTimeout(() => {
        reactFlowInstanceRef.current?.setCenter(
          pos.x + 160,
          pos.y + 120,
          { zoom: 1.1, duration: 750 }
        );
      }, 60);
    } else {
      pendingFocusRef.current = { type: 'node', target: liveNode };
      setActivePage('topology');
    }
  }, [activePage, setNodes]);

  // Hierarchical 3-Tier Auto-Arrange (Core -> Distribution -> Access)
  const handleAutoArrange = useCallback(async (direction = 'vertical') => {
    const dir = direction === 'horizontal' ? 'horizontal' : 'vertical';
    const arrangedNodes = calculateHierarchicalLayout(nodes, edges, globalViewMode === 'compact', dir);
    setNodes(arrangedNodes);

    // Collect positions and persist immediately
    const positions = {};
    arrangedNodes.forEach(n => {
      positions[n.id] = n.position;
    });

    try {
      await fetch(`/api/topology/positions?topoId=${encodeURIComponent(activeTopologyIdRef.current)}`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ positions })
      });
      setLastSaved(true);
      setTimeout(() => setLastSaved(false), 3000);
    } catch (err) {
      console.error('Failed to auto-save arranged positions:', err);
    }

    // Smoothly frame the balanced 3-tier structure in canvas
    setTimeout(() => {
      if (reactFlowInstance) {
        reactFlowInstance.fitView({ padding: 0.25, duration: 800 });
      }
    }, 100);
  }, [nodes, edges, globalViewMode, reactFlowInstance, setNodes]);

  const wallboardSlides = useMemo(() => {
    const selectedIds = wallboardConfig.cycleTopologyIds || [];
    const targetTopos =
      selectedIds.length > 0
        ? topologies.filter((t) => selectedIds.includes(t.id))
        : topologies;
    const slides = targetTopos.map((t) => ({
      type: 'topology',
      topoId: t.id,
      label: t.name,
    }));
    if (wallboardConfig.includeOverview) {
      slides.push({ type: 'overview', label: 'Overview NOC' });
    }
    return slides;
  }, [topologies, wallboardConfig.cycleTopologyIds, wallboardConfig.includeOverview]);

  const applyWallboardSlide = useCallback(
    (idx) => {
      if (!wallboardSlides.length) return;
      const safeIdx = ((idx % wallboardSlides.length) + wallboardSlides.length) % wallboardSlides.length;
      const slide = wallboardSlides[safeIdx];
      setWallboardSlideIdx(safeIdx);
      setWallboardSecondsLeft(Number(wallboardConfig.intervalSeconds || 30));

      if (slide.type === 'overview') {
        setActivePage('overview');
      } else {
        setActivePage('topology');
        if (slide.topoId && slide.topoId !== activeTopologyIdRef.current) {
          setActiveTopologyId(slide.topoId);
          try { localStorage.setItem('noc_active_topology', slide.topoId); } catch {}
          hasInitialFitRef.current = false;
          fetchTopology(false, slide.topoId);
        }
      }
    },
    [wallboardSlides, wallboardConfig.intervalSeconds, fetchTopology]
  );

  useEffect(() => {
    if (!kioskMode || !wallboardConfig.enabledCycle || wallboardPaused || wallboardSlides.length <= 1) {
      return;
    }
    const timer = setInterval(() => {
      setWallboardSecondsLeft((prev) => {
        if (prev <= 1) {
          applyWallboardSlide(wallboardSlideIdx + 1);
          return Number(wallboardConfig.intervalSeconds || 30);
        }
        return prev - 1;
      });
    }, 1000);
    return () => clearInterval(timer);
  }, [
    kioskMode,
    wallboardConfig.enabledCycle,
    wallboardConfig.intervalSeconds,
    wallboardPaused,
    wallboardSlides.length,
    wallboardSlideIdx,
    applyWallboardSlide,
  ]);

  // Handle ESC key to clear link selection
  useEffect(() => {
    const handleKeyDown = (e) => {
      if (e.key === 'Escape') {
        setSelectedEdgeId(null);
      }
    };
    window.addEventListener('keydown', handleKeyDown);
    return () => window.removeEventListener('keydown', handleKeyDown);
  }, []);

  // Node click handler (ignore clicks on interactive controls inside nodes like "Detail Port")
  const onNodeClick = useCallback((event, node) => {
    if (event?.target?.closest('button, input, select, .nodrag')) {
      return;
    }
    if (blastMultiMode && blastSimulation && node) {
      setBlastSimulation((prev) => {
        const currentTargets = prev?.targets || [];
        const exists = currentTargets.some((t) => t.kind === 'node' && t.id === node.id);
        const nextTargets = exists
          ? currentTargets.filter((t) => !(t.kind === 'node' && t.id === node.id))
          : [...currentTargets, { kind: 'node', id: node.id }];
        if (nextTargets.length === 0) return null;
        return computeBlastRadius({ targets: nextTargets, nodes, edges, verifiedOnly: blastVerifiedOnly });
      });
      return;
    }
    if (event?.ctrlKey || event?.metaKey || event?.shiftKey || groupSelectMode) {
      return;
    }
    if (node && node.data) {
      setSelectedDevice(node);
    }
  }, [groupSelectMode, blastMultiMode, blastSimulation, blastVerifiedOnly, nodes, edges]);

  const selectedNodeCount = useMemo(() => nodes.filter(n => n.selected).length, [nodes]);

  const metroProviders = useMemo(() => {
    const set = new Set();
    nodes.forEach((n) => {
      if (n.type === 'metroCloud' && n.data?.provider) set.add(n.data.provider);
      if (n.data?.deviceRole === 'metro-e') {
        const nm = (n.data?.sysName || '').toLowerCase();
        if (nm.includes('bilqis')) set.add('Bilqis');
      }
    });
    edges.forEach((e) => {
      if (e.data?.mediaType === 'metro-e' && e.data?.metroProvider) set.add(e.data.metroProvider);
    });
    return Array.from(set).sort();
  }, [nodes, edges]);

  const handleSimulateBlast = useCallback((kind, targetId) => {
    setSelectedEdgeId(null);
    setSelectedDevice(null);
    if (blastMultiMode && blastSimulation) {
      const currentTargets = blastSimulation.targets || [];
      const exists = currentTargets.some((t) => t.kind === kind && t.id === targetId);
      const nextTargets = exists
        ? currentTargets.filter((t) => !(t.kind === kind && t.id === targetId))
        : [...currentTargets, { kind, id: targetId }];
      setBlastSimulation(nextTargets.length > 0 ? computeBlastRadius({ targets: nextTargets, nodes, edges, verifiedOnly: blastVerifiedOnly }) : null);
      return;
    }
    setBlastSimulation(computeBlastRadius({ kind, targetId, nodes, edges, verifiedOnly: blastVerifiedOnly }));
  }, [nodes, edges, blastMultiMode, blastSimulation, blastVerifiedOnly]);

  const packetTrace = useMemo(() => {
    if (!packetTraceTargetId) return null;
    return tracePacketPath({
      targetNodeId: packetTraceTargetId,
      nodes,
      edges,
      simulatedDownEdgeIds: packetTraceCuts
    });
  }, [packetTraceTargetId, nodes, edges, packetTraceCuts]);

  const handleTracePacket = useCallback((nodeId) => {
    setBlastSimulation(null);
    setSelectedEdgeId(null);
    setSelectedDevice(null);
    setPacketTraceCuts(new Set());
    setPacketTraceTargetId(nodeId);
  }, []);

  const handleBackupJson = useCallback(() => {
    window.location.href = `/api/topology/backup?topoId=${encodeURIComponent(activeTopologyIdRef.current)}`;
  }, []);

  const handleRestoreJson = useCallback(async (file) => {
    try {
      const text = await file.text();
      const parsed = JSON.parse(text);
      const res = await fetch(`/api/topology/restore?topoId=${encodeURIComponent(activeTopologyIdRef.current)}`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(parsed)
      });
      const json = await res.json();
      if (!res.ok || !json.success) throw new Error(json.error || 'Restore gagal');
      await fetchTopology(false);
    } catch (err) {
      alert(`Gagal restore konfigurasi: ${err.message}`);
    }
  }, [fetchTopology]);

  const handleExportPng = useCallback(async () => {
    const viewportEl = document.querySelector('.react-flow__viewport');
    if (!viewportEl || nodes.length === 0) return;
    try {
      const bounds = getNodesBounds(nodes);
      const width = Math.max(1280, Math.round(bounds.width + 240));
      const height = Math.max(720, Math.round(bounds.height + 240));
      const viewport = getViewportForBounds(bounds, width, height, 0.2, 2, 0.12);
      const dataUrl = await toPng(viewportEl, {
        backgroundColor: '#080c14',
        width,
        height,
        style: {
          width: `${width}px`,
          height: `${height}px`,
          transform: `translate(${viewport.x}px, ${viewport.y}px) scale(${viewport.zoom})`
        }
      });
      const a = document.createElement('a');
      a.download = `fastkho-topology-${new Date().toISOString().slice(0, 10)}.png`;
      a.href = dataUrl;
      a.click();
    } catch (err) {
      console.error('Export PNG failed:', err);
      alert('Gagal mengekspor gambar topologi.');
    }
  }, [nodes]);

  // Active selected edge object
  const selectedEdge = useMemo(() => edges.find(e => e.id === selectedEdgeId), [edges, selectedEdgeId]);

  // Focus, highlight, and zoom in on a specific link (works across page switches too)
  const handleFocusLink = useCallback((edge) => {
    if (!edge) return;
    setMobileTab('map');
    setSelectedEdgeId(edge.id);
    setNodes((prev) => prev.map((n) => ({ ...n, selected: n.id === edge.source || n.id === edge.target })));

    if (activePage === 'topology' && reactFlowInstanceRef.current) {
      const srcNode = nodes.find((n) => n.id === edge.source);
      const tgtNode = nodes.find((n) => n.id === edge.target);
      if (srcNode && tgtNode) {
        setTimeout(() => {
          reactFlowInstanceRef.current?.fitView({
            nodes: [srcNode, tgtNode],
            padding: 0.35,
            duration: 750,
          });
        }, 60);
      }
    } else {
      pendingFocusRef.current = { type: 'edge', target: edge };
      setActivePage('topology');
    }
  }, [activePage, nodes, setNodes]);

  // Execute deferred focus/highlight once fresh ReactFlow mounts after switching to Topology Map
  useEffect(() => {
    if (activePage !== 'topology' || !reactFlowInstance || !pendingFocusRef.current) return;
    const pending = pendingFocusRef.current;
    pendingFocusRef.current = null;
    const timer = setTimeout(() => {
      if (pending.type === 'node' && pending.target) {
        const liveNode = nodesRef.current.find((n) => n.id === pending.target.id) || pending.target;
        const pos = liveNode.position || { x: 0, y: 0 };
        setNodes((prev) => prev.map((n) => ({ ...n, selected: n.id === liveNode.id })));
        reactFlowInstance.setCenter(
          pos.x + 160,
          pos.y + 120,
          { zoom: 1.1, duration: 750 }
        );
      } else if (pending.type === 'edge' && pending.target) {
        const srcNode = nodesRef.current.find((n) => n.id === pending.target.source);
        const tgtNode = nodesRef.current.find((n) => n.id === pending.target.target);
        setSelectedEdgeId(pending.target.id);
        setNodes((prev) =>
          prev.map((n) => ({
            ...n,
            selected: n.id === pending.target.source || n.id === pending.target.target,
          }))
        );
        if (srcNode && tgtNode) {
          reactFlowInstance.fitView({
            nodes: [srcNode, tgtNode],
            padding: 0.35,
            duration: 750,
          });
        }
      }
    }, 180);
    return () => clearTimeout(timer);
  }, [activePage, reactFlowInstance, setNodes]);

  // Delete manual edge
  const handleDeleteManualEdge = useCallback(async (edgeId) => {
    setEdges(eds => {
      const updated = eds.filter(e => e.id !== edgeId);
      setStats(prev => ({ ...prev, totalManualEdges: updated.filter(e => e.data?.isManual).length }));
      return updated;
    });
    setSelectedEdgeId(null);
    try {
      await fetch(`/api/topology/manual-edges/${edgeId}?topoId=${encodeURIComponent(activeTopologyIdRef.current)}`, { method: 'DELETE' });
    } catch (e) {
      console.warn('Manual edge deleted locally:', e);
    }
  }, [setEdges]);

  const manualEdgeCount = useMemo(() => edges.filter(e => e.data?.isManual).length, [edges]);

  // Lookup node names
  const devNameMap = useMemo(() => {
    const map = new Map();
    nodes.forEach(n => map.set(n.id, n.data?.sysName || n.data?.label || n.id));
    return map;
  }, [nodes]);

  // Port to remote device/port connection mapping for direct 1-click port inspection
  const nodePortConnections = useMemo(() => {
    const connMap = {};
    // Sort edges so that physical links take priority over logical broadcast peers
    const sortedEdges = [...edges].sort((a, b) => {
      const aPhys = a.data?.isPhysicalLink ? 1 : 0;
      const bPhys = b.data?.isPhysicalLink ? 1 : 0;
      return aPhys - bPhys;
    });

    const relevantEdges = (
      activeLayer === 'manual'
        ? sortedEdges.filter(e => e.data?.isManual)
        : activeLayer === 'physical'
        ? sortedEdges.filter(e => e.data?.isPhysicalLink !== false)
        : sortedEdges
    ).filter(e => !e.data?.hidden);

    relevantEdges.forEach(e => {
      const srcPortId = e.sourceHandle ? e.sourceHandle.replace('port-', '') : null;
      const tgtPortId = e.targetHandle ? e.targetHandle.replace('port-', '') : null;

      if (srcPortId && e.source) {
        if (!connMap[e.source]) connMap[e.source] = {};
        if (!connMap[e.source][srcPortId] || e.data?.isPhysicalLink) {
          connMap[e.source][srcPortId] = {
            edgeId: e.id,
            remoteDevName: devNameMap.get(e.target) || e.target,
            remotePortLabel: e.data?.targetLabel || 'port',
            isPhysical: !!e.data?.isPhysicalLink
          };
        }
      }

      if (tgtPortId && e.target) {
        if (!connMap[e.target]) connMap[e.target] = {};
        if (!connMap[e.target][tgtPortId] || e.data?.isPhysicalLink) {
          connMap[e.target][tgtPortId] = {
            edgeId: e.id,
            remoteDevName: devNameMap.get(e.source) || e.source,
            remotePortLabel: e.data?.sourceLabel || 'port',
            isPhysical: !!e.data?.isPhysicalLink
          };
        }
      }
    });
    return connMap;
  }, [edges, devNameMap, activeLayer]);

  // Compute Active VLAN info
  const activeVlanInfo = useMemo(() => {
    if (!selectedVlan) return null;
    return vlans.find(v => v.id === selectedVlan) || { id: selectedVlan, label: `VLAN ${selectedVlan}`, deviceCount: 0 };
  }, [selectedVlan, vlans]);

  // Filter out ping probe targets if hidePingProbes is active
  const visibleSourceNodes = useMemo(() => {
    if (!hidePingProbes) return nodes;
    return nodes.filter(n => !n.data?.isPingProbe && n.data?.os !== 'ping');
  }, [nodes, hidePingProbes]);

  const visibleNodeIds = useMemo(() => new Set(visibleSourceNodes.map(n => n.id)), [visibleSourceNodes]);

  const loopAnalysis = useMemo(() => {
    const layerEdges = edges.filter((e) => {
      if (e.data?.hidden || !visibleNodeIds.has(e.source) || !visibleNodeIds.has(e.target)) return false;
      if (activeLayer === 'manual') return e.data?.isManual === true;
      if (activeLayer === 'physical') return e.data?.isPhysicalLink !== false;
      return true;
    });
    return detectRingsAndLoops({ nodes: visibleSourceNodes, edges: layerEdges, safeRingIds });
  }, [visibleSourceNodes, edges, visibleNodeIds, activeLayer, safeRingIds]);

  // Pass selectedEdge, selectedVlan, port connections, and globalViewMode into nodes
  const displayNodes = useMemo(() => {
    return visibleSourceNodes.map(n => {
      let isNodeDimmed = false;
      let isNodeHighlighted = false;

      if (packetTrace) {
        const activeTracePath = packetTrace.hasSimulatedCuts ? packetTrace.failoverPath : packetTrace.primaryPath;
        const inPath = activeTracePath?.nodeIds?.includes(n.id) || packetTrace.primaryPath?.nodeIds?.includes(n.id);
        if (inPath) {
          isNodeHighlighted = true;
        } else {
          isNodeDimmed = true;
        }
      } else if (blastSimulation) {
        if (blastSimulation.affectedNodeIds.has(n.id)) {
          isNodeHighlighted = true;
        } else {
          isNodeDimmed = true;
        }
      } else if (selectedEdge) {
        if (n.id === selectedEdge.source || n.id === selectedEdge.target) {
          isNodeHighlighted = true;
        } else {
          isNodeDimmed = true;
        }
      } else if (highlightedRing) {
        if (highlightedRing.nodeIds?.includes(n.id)) {
          isNodeHighlighted = true;
        } else {
          isNodeDimmed = true;
        }
      } else if (selectedPop) {
        if ((n.data?.popGroup || '').trim() === selectedPop) {
          isNodeHighlighted = true;
        } else {
          isNodeDimmed = true;
        }
      } else if (selectedVlan) {
        const carriesVlan = (n.data?.ports || []).some(p => p.vlanId === selectedVlan);
        if (carriesVlan) {
          isNodeHighlighted = true;
        } else {
          isNodeDimmed = true;
        }
      }

      const layerPortConns = nodePortConnections[n.id] || {};
      const layerConnectedPortIds =
        activeLayer === 'manual' ? Object.keys(layerPortConns) : n.data?.connectedPortIds;

      return {
        ...n,
        data: {
          ...n.data,
          selectedVlan,
          isNodeDimmed,
          isNodeHighlighted,
          globalViewMode,
          isConnectingOtherNode: Boolean(connectingFromNodeId && connectingFromNodeId !== n.id),
          connectedPortIds: layerConnectedPortIds,
          portConnections: layerPortConns,
          onUpdateNodeRole: handleUpdateNodeRole,
          onUpdateNodeOverride: handleUpdateNodeOverride,
          onSimulateBlast: handleSimulateBlast,
          onTracePacket: handleTracePacket,
          onRemoveFromTopology:
            topologies.find(t => t.id === activeTopologyId)?.mode === 'custom'
              ? handleRemoveDeviceFromTopology
              : undefined,
          onSelectEdge: (edgeId) => {
            setSelectedEdgeId(edgeId);
            const targetEdge = edges.find(ed => ed.id === edgeId);
            if (targetEdge) handleFocusLink(targetEdge);
          }
        }
      };
    });
  }, [visibleSourceNodes, selectedVlan, selectedPop, highlightedRing, selectedEdge, blastSimulation, packetTrace, nodePortConnections, edges, handleFocusLink, globalViewMode, activeLayer, connectingFromNodeId, handleUpdateNodeRole, handleUpdateNodeOverride, handleSimulateBlast, handleTracePacket, topologies, activeTopologyId, handleRemoveDeviceFromTopology]);

  // Style edges dynamically: Layer filter + Parallel offset grouping + Click selection + VLAN tracing
  const displayEdges = useMemo(() => {
    // Only render non-hidden edges where both endpoints are visible
    let activeEdges = edges.filter(e => !e.data?.hidden && visibleNodeIds.has(e.source) && visibleNodeIds.has(e.target));

    // Filter by active cable layer
    if (activeLayer === 'manual') {
      activeEdges = activeEdges.filter(e => e.data?.isManual === true);
    } else if (activeLayer === 'physical') {
      activeEdges = activeEdges.filter(e => e.data?.isPhysicalLink !== false);
    }

    // 1. Group edges to calculate parallel lane offsets & global corridor lanes
    const pairGroups = new Map();
    for (const e of activeEdges) {
      const pairKey = [e.source, e.target].sort().join('---');
      if (!pairGroups.has(pairKey)) pairGroups.set(pairKey, []);
      pairGroups.get(pairKey).push(e);
    }
    const corridorLanes = computeEdgeCorridorLanes(activeEdges, visibleSourceNodes);

    return activeEdges.map(e => {
      const pairKey = [e.source, e.target].sort().join('---');
      const group = pairGroups.get(pairKey) || [e];
      const parallelIndex = group.indexOf(e);
      const parallelTotal = group.length;
      const lane = corridorLanes.get(e.id);

      const edgeVlans = e.data?.vlans || [];
      let isHighlighted = false;
      let isDimmed = false;
      let traceRole = null;

      if (packetTrace) {
        if (packetTraceCuts.has(e.id)) {
          traceRole = 'cut';
          isHighlighted = true;
        } else if (packetTrace.isRerouted && packetTrace.failoverPath?.edgeIds?.includes(e.id)) {
          traceRole = 'failover';
          isHighlighted = true;
        } else if (!packetTrace.hasSimulatedCuts && packetTrace.primaryPath?.edgeIds?.includes(e.id)) {
          traceRole = 'primary';
          isHighlighted = true;
        } else {
          isDimmed = true;
        }
      } else if (blastSimulation) {
        if (blastSimulation.affectedEdgeIds.has(e.id)) {
          isHighlighted = true;
        } else {
          isDimmed = true;
        }
      } else if (selectedEdgeId) {
        if (e.id === selectedEdgeId) {
          isHighlighted = true;
        } else {
          isDimmed = true;
        }
      } else if (highlightedRing) {
        if (highlightedRing.edgeIds?.includes(e.id)) {
          isHighlighted = true;
        } else {
          isDimmed = true;
        }
      } else if (selectedVlan) {
        const carriesVlan = edgeVlans.includes(selectedVlan);
        if (carriesVlan) {
          isHighlighted = true;
        } else {
          isDimmed = true;
        }
      }

      return {
        ...e,
        selected: e.id === selectedEdgeId,
        type: 'networkEdge',
        data: {
          ...e.data,
          showManualLabel: activeLayer === 'manual',
          showTrafficHeatmap,
          globalRoutingMode: edgeRoutingMode,
          onUpdateWaypoints: (edgeId, waypoints, persist) =>
            handleUpdateEdgeOverride(edgeId, { waypoints }, persist),
          parallelIndex,
          parallelTotal,
          corridorCenterX: lane?.corridorCenterX ?? null,
          corridorOffsetX: lane?.corridorOffsetX ?? 0,
          cBracketOffset: lane?.cBracketOffset ?? 32,
          isHighlighted,
          isDimmed,
          traceRole,
          onSelect: (edgeId) => setSelectedEdgeId(edgeId)
        }
      };
    });
  }, [edges, visibleNodeIds, visibleSourceNodes, selectedVlan, highlightedRing, selectedEdgeId, blastSimulation, packetTrace, packetTraceCuts, activeLayer, showTrafficHeatmap, edgeRoutingMode, handleUpdateEdgeOverride]);

  // Poll recent loop_protect syslog events every 15s for real-time corner alerts
  useEffect(() => {
    let active = true;
    const pollSyslog = async () => {
      try {
        const res = await fetch('/api/syslog/events?category=loop_protect&limit=5');
        if (!res.ok) return;
        const json = await res.json();
        if (active && Array.isArray(json?.events)) {
          setRecentSyslogLoops(json.events);
        }
      } catch {
        // ignore transient network errors
      }
    };
    pollSyslog();
    const timer = setInterval(pollSyslog, 15000);
    return () => {
      active = false;
      clearInterval(timer);
    };
  }, []);

  // Build deduplicated real-time alerts (new incidents only, excluding acknowledged)
  const { activeRealtimeAlerts, allCurrentAlertKeys } = useMemo(() => {
    const list = [];
    const snapshotTs = cacheMeta?.updatedAt || null;
    const nameMap = new Map(
      visibleSourceNodes.map((n) => [n.id, n.data?.sysName || n.data?.label || n.id])
    );

    // 1. Offline infra devices (exclude ping probes)
    for (const n of visibleSourceNodes) {
      if (n.type && n.type !== 'deviceNode') continue;
      if (n.data?.isPingProbe || n.data?.os === 'ping') continue;
      if (n.data?.status !== 'up') {
        const name = n.data?.sysName || n.data?.label || n.id;
        list.push({
          key: `dev-down:${n.id}`,
          kind: 'device_down',
          severity: 'critical',
          title: `${name} DOWN`,
          detail: `Perangkat tidak merespons (${n.data?.hostname || n.id})`,
          nodeTarget: n,
          createdAt: n.data?.lastPolled || snapshotTs,
        });
      }
    }

    // 2. Offline physical / manual links
    for (const e of displayEdges) {
      if (e.data?.isPhysicalLink === false) continue;
      if (e.data?.healthStatus === 'offline') {
        const src = nameMap.get(e.source) || e.source;
        const tgt = nameMap.get(e.target) || e.target;
        list.push({
          key: `edge-down:${e.id}`,
          kind: 'link_down',
          severity: 'warning',
          title: `Link Putus: ${src} ↔ ${tgt}`,
          detail: `${e.data?.sourceLabel || '?'} ↔ ${e.data?.targetLabel || '?'}`,
          edgeTarget: e,
          createdAt: snapshotTs,
        });
      }
    }

    // 3. Recent syslog loop_protect / RX looped events (within last 30m of latest snapshot)
    const refNow = snapshotTs || Date.now();
    const cutoff = refNow - 30 * 60 * 1000;
    for (const ev of recentSyslogLoops) {
      const ts = Date.parse(ev.timestamp || ev.receivedAt || '') || 0;
      if (ts < cutoff) continue;
      list.push({
        key: `syslog-loop:${ev.id}`,
        kind: 'loop_syslog',
        severity: 'critical',
        title: `Loop Terdeteksi (${ev.hostTag || ev.sourceIp})`,
        detail: `${ev.parsed?.rxInterface || 'port'}${ev.parsed?.originMac ? ` • MAC ${ev.parsed.originMac}` : ''}`,
        createdAt: ev.timestamp || ev.receivedAt,
      });
    }

    // 4. Port-level broadcast/PPS storm suspects
    for (const s of loopAnalysis.stormSuspects || []) {
      list.push({
        key: `storm:${s.id}`,
        kind: 'storm_suspect',
        severity: 'critical',
        title: `Suspect Storm: ${s.devName}:${s.portName}`,
        detail: s.reason,
        nodeTarget: s.node || s.nodeId,
        createdAt: snapshotTs,
      });
    }

    // 5. Critical Hardware Health (Overheat, PSU Voltage Drop, Optical RX LOS)
    for (const n of visibleSourceNodes) {
      if (n.type && n.type !== 'deviceNode') continue;
      if (n.data?.maintenanceMode) continue;
      const hw = n.data?.hardwareHealth;
      if (!hw) continue;
      const name = n.data?.sysName || n.data?.label || n.id;

      if (hw.tempStatus === 'critical' && hw.maxTemp != null) {
        list.push({
          key: `hw-temp:${n.id}`,
          kind: 'hardware_temp',
          severity: 'critical',
          title: `Suhu Kritis: ${name} (${hw.maxTemp}°C)`,
          detail: hw.tempDescr ? `${hw.tempDescr} melewati batas kritis` : 'Suhu perangkat melewati ambang batas kritis',
          nodeTarget: n,
          createdAt: snapshotTs,
        });
      }

      if (hw.voltageStatus === 'critical' && hw.psuVoltage != null) {
        list.push({
          key: `hw-volt:${n.id}`,
          kind: 'hardware_voltage',
          severity: 'critical',
          title: `Tegangan PSU Kritis: ${name} (${hw.psuVoltage}V)`,
          detail: 'Tegangan PSU/board di luar batas normal — segera periksa daya POP',
          nodeTarget: n,
          createdAt: snapshotTs,
        });
      }

      if ((hw.rxLossCount || 0) > 0) {
        const lostPorts = (n.data?.ports || [])
          .filter((p) => p.optical?.rxLoss)
          .map((p) => p.ifName)
          .slice(0, 4);
        list.push({
          key: `hw-rxlos:${n.id}`,
          kind: 'optical_rxlos',
          severity: 'critical',
          title: `Optical RX LOS: ${name}`,
          detail:
            lostPorts.length > 0
              ? `Sinyal optik hilang (LOS) pada ${lostPorts.join(', ')}`
              : `${hw.rxLossCount} port SFP mengalami Optical RX Loss`,
          nodeTarget: n,
          createdAt: snapshotTs,
        });
      }
    }

    const allKeys = new Set(list.map((a) => a.key));
    const ackSet = new Set(ackedAlertKeys);
    const active = list.filter((a) => !ackSet.has(a.key));
    return { activeRealtimeAlerts: active, allCurrentAlertKeys: allKeys };
  }, [visibleSourceNodes, displayEdges, recentSyslogLoops, loopAnalysis.stormSuspects, ackedAlertKeys, cacheMeta?.updatedAt]);

  // Play synthesized Web Audio alert only when genuinely NEW unacknowledged alerts appear
  useEffect(() => {
    if (visibleSourceNodes.length === 0) return;
    if (!alertBaselineReadyRef.current) {
      alertBaselineReadyRef.current = true;
      seenAlertKeysRef.current = new Set(allCurrentAlertKeys);
      return;
    }

    const newAlerts = activeRealtimeAlerts.filter((a) => !seenAlertKeysRef.current.has(a.key));
    seenAlertKeysRef.current = new Set(allCurrentAlertKeys);

    if (newAlerts.length > 0 && alertConfig.enabled && !kioskMode) {
      setAlertModalOpen(true);
      if (alertConfig.soundEnabled) {
        const hasCritical = newAlerts.some((a) => a.severity === 'critical');
        playAlertTone(hasCritical ? 'critical' : 'warning');
      }
    }
  }, [activeRealtimeAlerts, allCurrentAlertKeys, alertConfig.enabled, alertConfig.soundEnabled, kioskMode, visibleSourceNodes.length]);

  const handleAcknowledgeAlert = useCallback(
    (key) => {
      setAckedAlertKeys((prev) => (prev.includes(key) ? prev : [...prev.slice(-199), key]));
    },
    [setAckedAlertKeys]
  );

  const handleAcknowledgeAllAlerts = useCallback(() => {
    setAckedAlertKeys((prev) => {
      const merged = new Set([...prev, ...activeRealtimeAlerts.map((a) => a.key)]);
      return Array.from(merged).slice(-250);
    });
    setAlertModalOpen(false);
  }, [activeRealtimeAlerts, setAckedAlertKeys]);

  return (
    <div className="w-screen h-screen flex flex-col bg-[#080c14] select-none overflow-hidden">
      {/* Global Center Modal for New Real-Time Incidents */}
      {!kioskMode && alertConfig.enabled && (
        <RealtimeAlertDrawer
          isOpen={alertModalOpen}
          alerts={activeRealtimeAlerts}
          soundEnabled={alertConfig.soundEnabled}
          onClose={() => setAlertModalOpen(false)}
          onToggleSound={() =>
            setAlertConfig((prev) => ({ ...prev, soundEnabled: !prev.soundEnabled }))
          }
          onAcknowledge={handleAcknowledgeAlert}
          onAcknowledgeAll={handleAcknowledgeAllAlerts}
          onDisableAlerts={() => {
            setAlertConfig((prev) => ({ ...prev, enabled: false }));
            setAlertModalOpen(false);
          }}
          onFocusNode={(node) => handleFocusDeviceOnMap(node)}
          onFocusEdge={(edge) => handleFocusLink(edge)}
          onOpenLoopTrace={() => setActivePage('loop-trace')}
        />
      )}

      {/* Top Navigation (hidden in NOC Wall / TV Kiosk Mode) */}
      {!kioskMode && (
      <Navbar
        stats={stats}
        loading={loading}
        saving={saving}
        lastSaved={lastSaved}
        onRefresh={() => fetchTopology(true)}
        livePolling={livePolling}
        onToggleLivePolling={() => setLivePolling(prev => !prev)}
        cacheMeta={cacheMeta}
        reconnecting={reconnecting}
        onAddConverter={handleAddConverter}
        onAddMetroCloud={handleAddMetroCloud}
        onOpenManualLinkModal={() => {
          setEditingManualEdge(null);
          setShowManualLinkModal(true);
        }}
        onSavePositions={handleSavePositions}
        onAutoArrange={handleAutoArrange}
        onOpenSettings={() => setShowSettingsModal(true)}
        onOpenLinkMatrix={() => setActivePage('link-matrix')}
        onOpenCommandPalette={() => setShowCommandPalette(true)}
        onOpenIncidentHistory={() => setActivePage('incidents')}
        onOpenIpam={() => setActivePage('ipam')}
        onEnterKiosk={() => setKioskMode(true)}
        onExportPng={handleExportPng}
        onBackupJson={handleBackupJson}
        onRestoreJson={handleRestoreJson}
        edgeCount={displayEdges.length}
        manualEdgeCount={manualEdgeCount}
        viewMode={globalViewMode}
        onToggleViewMode={() => setGlobalViewMode(prev => prev === 'compact' ? 'detailed' : 'compact')}
        hidePingProbes={hidePingProbes}
        onToggleHidePing={() => setHidePingProbes(prev => !prev)}
        showTrafficHeatmap={showTrafficHeatmap}
        onToggleTrafficHeatmap={() => setShowTrafficHeatmap(prev => !prev)}
        edgeRoutingMode={edgeRoutingMode}
        onToggleEdgeRouting={() => setEdgeRoutingMode(prev => prev === 'orthogonal' ? 'curve' : 'orthogonal')}
        groupSelectMode={groupSelectMode}
        onToggleGroupSelect={() => setGroupSelectMode(prev => !prev)}
        activeLayer={activeLayer}
        onChangeLayer={(layer) => {
          setSelectedEdgeId(null);
          setActiveLayer(layer);
        }}
        vlans={vlans}
        selectedVlan={selectedVlan}
        onSelectVlan={setSelectedVlan}
        topologies={topologies}
        activeTopologyId={activeTopologyId}
        onSelectTopology={(nextId) => {
          setActiveTopologyId(nextId);
          try { localStorage.setItem('noc_active_topology', nextId); } catch {}
          setSelectedEdgeId(null);
          setSelectedDevice(null);
          setBlastSimulation(null);
          setPacketTraceTargetId(null);
          hasInitialFitRef.current = false;
          fetchTopology(false, nextId);
        }}
        onCreateTopology={() => setTopoModalState({ open: true, mode: 'create', topology: null })}
        onManageTopology={(topo) => setTopoModalState({ open: true, mode: 'edit', topology: topo })}
        showCanvasControls={activePage === 'topology'}
        alertConfig={alertConfig}
        activeAlertCount={activeRealtimeAlerts.length}
        onToggleAlertsEnabled={() =>
          setAlertConfig((prev) => ({ ...prev, enabled: !prev.enabled }))
        }
        onToggleAlertSound={() =>
          setAlertConfig((prev) => ({ ...prev, soundEnabled: !prev.soundEnabled }))
        }
        onTestAlertSound={() => playAlertTone('critical')}
        onOpenAlertModal={() => setAlertModalOpen(true)}
        onResetAckedAlerts={() => setAckedAlertKeys([])}
      />
      )}

      {/* Workspace Shell: Left Sidebar + Right Content */}
      <div className="flex-1 flex min-h-0 overflow-hidden">
        {!kioskMode && (
          <Sidebar
            activePage={activePage}
            onSelectPage={(pageId) => setActivePage(pageId)}
            collapsed={sidebarCollapsed}
            onToggleCollapse={() => setSidebarCollapsed((prev) => !prev)}
            badges={{
              downDevices: visibleSourceNodes.filter((n) => (!n.type || n.type === 'deviceNode') && n.data?.status !== 'up').length,
              opticalAlerts: visibleSourceNodes.reduce(
                (acc, n) =>
                  acc +
                  (n.data?.ports || []).filter((p) => p?.optical?.rxPower != null && p.optical.rxPower !== 0 && p.optical.rxPower < -20).length,
                0
              ),
              suspectLoops: loopAnalysis.suspectLoopCount,
            }}
            onOpenLoopDetector={() => setShowLoopModal(true)}
          />
        )}

        <div className="flex-1 flex flex-col min-w-0 min-h-0 overflow-hidden relative">
          {kioskMode && (
            <WallboardOverlay
              currentLabel={
                wallboardSlides[wallboardSlideIdx]?.label ||
                (activePage === 'overview'
                  ? 'Overview NOC'
                  : topologies.find((t) => t.id === activeTopologyId)?.name || 'NOC Wall Mode')
              }
              nextLabel={
                wallboardSlides.length > 1
                  ? wallboardSlides[(wallboardSlideIdx + 1) % wallboardSlides.length]?.label
                  : null
              }
              secondsLeft={wallboardSecondsLeft}
              isPaused={wallboardPaused}
              hasCycle={Boolean(wallboardConfig.enabledCycle) && wallboardSlides.length > 1}
              onTogglePause={() => setWallboardPaused((p) => !p)}
              onPrev={() => applyWallboardSlide(wallboardSlideIdx - 1)}
              onNext={() => applyWallboardSlide(wallboardSlideIdx + 1)}
              onExit={() => {
                setKioskMode(false);
                setWallboardPaused(false);
              }}
            />
          )}

          {(activePage === 'overview' || (!kioskMode && ['optical', 'capacity', 'ipam', 'incidents', 'link-matrix', 'loop-trace', 'settings'].includes(activePage))) ? (
            <Suspense
              fallback={
                <div className="flex-1 h-full flex items-center justify-center bg-slate-950 text-xs text-slate-400">
                  Memuat halaman...
                </div>
              }
            >
              {activePage === 'overview' ? (
                <OverviewPage
                  nodes={visibleSourceNodes}
                  edges={displayEdges}
                  activeTopo={topologies.find((t) => t.id === activeTopologyId) || null}
                  onOpenTopology={() => setActivePage('topology')}
                  onFocusDeviceOnTopology={(dev) => {
                    setActivePage('topology');
                    handleFocusDeviceOnMap(dev);
                  }}
                  onSelectEdgeOnTopology={(edge) => {
                    setActivePage('topology');
                    setSelectedEdgeId(edge.id);
                    handleFocusLink(edge);
                  }}
                />
              ) : activePage === 'optical' && !kioskMode ? (
                <OpticalPage
                  nodes={visibleSourceNodes}
                  activeTopo={topologies.find((t) => t.id === activeTopologyId) || null}
                  onFocusDeviceOnTopology={(dev) => {
                    setActivePage('topology');
                    handleFocusDeviceOnMap(dev);
                  }}
                />
              ) : activePage === 'capacity' && !kioskMode ? (
                <CapacityPage
                  nodes={visibleSourceNodes}
                  edges={displayEdges}
                  activeTopo={topologies.find((t) => t.id === activeTopologyId) || null}
                  onSelectEdgeOnTopology={(edge) => {
                    setActivePage('topology');
                    setSelectedEdgeId(edge.id);
                    handleFocusLink(edge);
                  }}
                />
              ) : activePage === 'ipam' && !kioskMode ? (
                <IpamPage
                  nodes={visibleSourceNodes}
                  activeTopo={topologies.find((t) => t.id === activeTopologyId) || null}
                  onFocusDeviceOnTopology={(dev) => {
                    setActivePage('topology');
                    handleFocusDeviceOnMap(dev);
                  }}
                />
              ) : activePage === 'incidents' && !kioskMode ? (
                <IncidentsPage
                  nodes={visibleSourceNodes}
                  onFocusDeviceOnTopology={(dev) => {
                    setActivePage('topology');
                    handleFocusDeviceOnMap(dev);
                  }}
                />
              ) : activePage === 'link-matrix' && !kioskMode ? (
                <LinkMatrixPage
                  edges={edges}
                  nodes={nodes}
                  onSelectEdgeOnTopology={(edge) => {
                    setActivePage('topology');
                    setSelectedEdgeId(edge.id);
                    handleFocusLink(edge);
                  }}
                  onRestoreHiddenEdge={(edgeId) => handleUpdateEdgeOverride(edgeId, { hidden: false })}
                />
              ) : activePage === 'loop-trace' && !kioskMode ? (
                <LoopTracePage
                  nodes={visibleSourceNodes}
                  onFocusDeviceOnTopology={(dev) => {
                    setActivePage('topology');
                    handleFocusDeviceOnMap(dev);
                  }}
                />
              ) : activePage === 'settings' && !kioskMode ? (
                <SettingsPage
                  defaultLandingPage={defaultLandingPage}
                  onChangeDefaultLandingPage={(page) => setDefaultLandingPage(page)}
                  sidebarCollapsed={sidebarCollapsed}
                  onToggleSidebarCollapse={() => setSidebarCollapsed((prev) => !prev)}
                  globalViewMode={globalViewMode}
                  onToggleViewMode={() => setGlobalViewMode((prev) => (prev === 'compact' ? 'detailed' : 'compact'))}
                  topologies={topologies}
                  activeTopologyId={activeTopologyId}
                  onSelectTopology={(nextId) => {
                    setActiveTopologyId(nextId);
                    try { localStorage.setItem('noc_active_topology', nextId); } catch {}
                    hasInitialFitRef.current = false;
                    fetchTopology(false, nextId);
                  }}
                  onCreateTopology={() => setTopoModalState({ open: true, mode: 'create', topology: null })}
                  onManageTopology={(topo) => setTopoModalState({ open: true, mode: 'edit', topology: topo })}
                  onOpenLibreNmsModal={() => setShowSettingsModal(true)}
                  wallboardConfig={wallboardConfig}
                  onChangeWallboardConfig={setWallboardConfig}
                  onEnterWallboard={() => {
                    setWallboardPaused(false);
                    setWallboardSecondsLeft(Number(wallboardConfig.intervalSeconds || 30));
                    setKioskMode(true);
                    setActivePage('topology');
                  }}
                />
              ) : null}
            </Suspense>
          ) : (
            <>
              {/* Interactive KPI Summary Bar (hidden in Kiosk Mode) */}
              {!kioskMode && (
                <KpiSummaryBar
                  nodes={visibleSourceNodes}
                  edges={displayEdges}
                  activeTopo={topologies.find(t => t.id === activeTopologyId) || null}
                  showTrafficHeatmap={showTrafficHeatmap}
                  onToggleTrafficHeatmap={() => setShowTrafficHeatmap(prev => !prev)}
                  onFocusDevice={(dev) => handleFocusDeviceOnMap(dev)}
                  onSelectEdge={(edge) => {
                    setSelectedEdgeId(edge.id);
                    handleFocusLink(edge);
                  }}
                  onOpenWatchlist={(tab) => setWatchlistState({ open: true, tab })}
                  selectedPop={selectedPop}
                  onSelectPop={(pop) => setSelectedPop(prev => prev === pop ? null : pop)}
                  loopAnalysis={loopAnalysis}
                  onOpenLoopDetector={() => setShowLoopModal(true)}
                />
              )}

      {/* Inline Ring / Suspect Loop Highlight Bar */}
      {highlightedRing && (
        <div className="bg-amber-950/90 border-b border-amber-500/40 text-slate-100 px-4 py-1.5 flex items-center justify-between gap-2 z-20 shrink-0 backdrop-blur shadow-lg">
          <div className="flex items-center gap-2 text-xs min-w-0">
            <span className="font-bold text-amber-300 shrink-0">
              {highlightedRing.type === 'suspect_loop' ? '⚠️ Menyorot Suspect Loop:' : '🔄 Menyorot Ring:'}
            </span>
            <span className="truncate text-slate-200 font-semibold">
              {highlightedRing.nodeNames?.join(' ↔ ')} ↔ {highlightedRing.nodeNames?.[0]}
            </span>
          </div>
          <button
            type="button"
            onClick={() => setHighlightedRing(null)}
            className="px-2.5 py-1 rounded-md bg-slate-800 hover:bg-slate-700 text-slate-200 text-xs font-semibold border border-slate-700 shrink-0"
          >
            Matikan Sorot
          </button>
        </div>
      )}

      {/* Inline Dedicated Manual Cable Layer Workspace Bar */}
      {activeLayer === 'manual' && (
        <div className="bg-blue-950/90 border-b border-blue-500/40 text-slate-100 px-4 py-1.5 flex items-center justify-between gap-2 z-20 shrink-0 backdrop-blur shadow-lg">
          <div className="flex items-center gap-2 text-xs min-w-0">
            <Pencil size={14} className="text-blue-400 shrink-0" />
            <span className="font-bold text-blue-200 truncate">Layer Link Manual</span>
            <span className="text-[11px] px-2 py-0.5 rounded-full bg-blue-900/70 text-blue-200 border border-blue-500/40 font-mono shrink-0">
              {manualEdgeCount} Kabel
            </span>
            <span className="hidden lg:inline text-[11px] text-slate-300 truncate">
              • Tarik kabel antar-port di Mode Detail atau gunakan tombol di kanan
            </span>
          </div>

          <div className="flex items-center gap-2 shrink-0">
            <button
              onClick={() => {
                setEditingManualEdge(null);
                setShowManualLinkModal(true);
              }}
              className="px-2.5 py-1 rounded-md bg-blue-600 hover:bg-blue-500 text-white text-xs font-semibold flex items-center gap-1 transition-colors shadow-sm"
            >
              <Plus size={13} />
              <span>Tambah Link Manual</span>
            </button>
            <button
              onClick={handleAddConverter}
              className="hidden sm:flex px-2.5 py-1 rounded-md bg-amber-600/20 hover:bg-amber-600/30 text-amber-300 border border-amber-500/40 text-xs font-semibold items-center gap-1 transition-colors"
            >
              <Plus size={13} />
              <span>Converter FO</span>
            </button>
          </div>
        </div>
      )}

      {/* Inline Active VLAN Tracer Bar (No overlap with canvas nodes) */}
      {selectedVlan && (
        <div className="bg-cyan-950/90 border-b border-cyan-500/40 text-slate-100 px-4 py-1.5 flex items-center justify-between z-20 shrink-0 backdrop-blur shadow-lg animate-in slide-in-from-top duration-200">
          <div className="flex items-center gap-2.5 text-xs">
            <Route size={15} className="text-cyan-400 animate-pulse shrink-0" />
            <span className="font-semibold text-slate-300">Penelusuran Jalur Layanan: </span>
            <span className="font-bold text-cyan-300 bg-cyan-900/60 px-2 py-0.5 rounded border border-cyan-500/40">
              {activeVlanInfo?.label}
            </span>
            <span className="hidden sm:inline text-slate-400 text-[11px]">
              • {activeVlanInfo?.deviceCount} Router Terlibat
            </span>
          </div>

          <button
            onClick={() => setSelectedVlan(null)}
            className="px-2.5 py-1 rounded-md bg-slate-800 hover:bg-slate-700 text-slate-300 hover:text-white text-xs font-semibold flex items-center gap-1.5 transition-colors border border-slate-700"
          >
            <X size={13} />
            <span>Matikan Tracer</span>
          </button>
        </div>
      )}

      {/* Main Content Area */}
      <main className="flex-1 w-full h-full relative overflow-hidden">

        {error && (
          <div className="absolute top-4 left-1/2 -translate-x-1/2 z-50 bg-rose-950/90 border border-rose-500/50 text-rose-200 px-4 py-2 rounded-lg text-xs shadow-xl backdrop-blur flex items-center gap-2">
            <span>⚠️ {error}</span>
            <button 
              onClick={() => fetchTopology(true)}
              className="ml-2 underline text-white font-semibold"
            >
              Retry
            </button>
          </div>
        )}

        {/* Tab 1: Map / Canvas */}
        <div className={`w-full h-full ${mobileTab === 'map' ? 'block' : 'hidden md:block'}`}>
          <ReactFlow
            nodes={displayNodes}
            edges={displayEdges}
            onNodesChange={onNodesChange}
            onEdgesChange={onEdgesChange}
            onConnect={onConnect}
            onConnectStart={(_, params) => setConnectingFromNodeId(params?.nodeId || null)}
            onConnectEnd={() => setConnectingFromNodeId(null)}
            connectionMode={ConnectionMode.Loose}
            connectionLineStyle={{ stroke: '#22d3ee', strokeWidth: 2.5, strokeDasharray: '6 4' }}
            onNodeClick={onNodeClick}
            nodeTypes={nodeTypes}
            edgeTypes={edgeTypes}
            onEdgeClick={(e, edge) => {
              if (packetTrace) {
                setPacketTraceCuts((prev) => {
                  const next = new Set(prev);
                  if (next.has(edge.id)) next.delete(edge.id);
                  else next.add(edge.id);
                  return next;
                });
                return;
              }
              if (blastMultiMode && blastSimulation) {
                handleSimulateBlast('edge', edge.id);
                return;
              }
              setSelectedEdgeId(edge.id);
            }}
            onPaneClick={() => setSelectedEdgeId(null)}
            onInit={setReactFlowInstance}
            selectionOnDrag={groupSelectMode}
            panOnDrag={groupSelectMode ? [1, 2] : true}
            selectionMode={SelectionMode.Partial}
            multiSelectionKeyCode={['Control', 'Meta', 'Shift']}
            fitView={!pendingFocusRef.current}
            fitViewOptions={{ padding: 0.25 }}
            minZoom={0.15}
            maxZoom={2}
            defaultEdgeOptions={{
              type: 'networkEdge',
              animated: true
            }}
          >
            <Background color="#1e293b" gap={24} size={1.5} />
            <PopGroupOverlay nodes={visibleSourceNodes} selectedPop={selectedPop} />
            
            {/* Desktop Controls */}
            {!kioskMode && (
              <div className="hidden md:block">
                <Controls position="top-right" className="!bg-slate-900 !border-slate-800 !text-slate-200 shadow-xl" />
              </div>
            )}

            {/* Desktop MiniMap */}
            {!kioskMode && (
              <div className="hidden md:block">
                <MiniMap 
                  position="bottom-right"
                  nodeColor={(node) => {
                    if (node.data?.status === 'down') return '#f43f5e';
                    if (node.type === 'mediaConverter') return '#f59e0b';
                    if (node.data?.isMikrotik) return '#3b82f6';
                    if (node.data?.isOLT) return '#d97706';
                    return '#10b981';
                  }}
                  className="!bg-slate-900/90 !border-slate-800 rounded-lg shadow-xl"
                />
              </div>
            )}
          </ReactFlow>

          {/* Top-Left Cable Alert & Parent Dependency Banner */}
          <div className="absolute top-3 left-3 z-20 pointer-events-auto">
            <CableAlertBanner
              edges={edges.filter(e => !e.data?.hidden)}
              nodes={visibleSourceNodes}
              onSelectEdge={(edge) => {
                setSelectedEdgeId(edge.id);
                handleFocusLink(edge);
              }}
              onSelectDevice={(dev) => handleFocusDeviceOnMap(dev)}
            />
          </div>

          {/* Bottom-Center Floating Canvas Dock (hidden in Kiosk Mode or when bottom panels are open) */}
          {!kioskMode && !packetTrace && !blastSimulation && selectedNodeCount < 2 && (
            <div className="absolute bottom-4 left-1/2 -translate-x-1/2 z-20 pointer-events-auto">
              <CanvasDock
                viewMode={globalViewMode}
                onToggleViewMode={() => setGlobalViewMode(prev => prev === 'compact' ? 'detailed' : 'compact')}
                showTrafficHeatmap={showTrafficHeatmap}
                onToggleTrafficHeatmap={() => setShowTrafficHeatmap(prev => !prev)}
                edgeRoutingMode={edgeRoutingMode}
                onToggleEdgeRouting={() => setEdgeRoutingMode(prev => prev === 'orthogonal' ? 'curve' : 'orthogonal')}
                groupSelectMode={groupSelectMode}
                onToggleGroupSelect={() => setGroupSelectMode(prev => !prev)}
                onOpenManualLinkModal={() => {
                  setEditingManualEdge(null);
                  setShowManualLinkModal(true);
                }}
                onAddConverter={handleAddConverter}
                onAddMetroCloud={handleAddMetroCloud}
                onAddInternetCloud={handleAddInternetCloud}
              />
            </div>
          )}

          {/* Top-Center Floating Drag-Link Guide */}
          {connectingFromNodeId && (
            <div className="absolute top-16 left-1/2 -translate-x-1/2 z-30 pointer-events-none px-3 py-1 rounded-full bg-cyan-950/90 border border-cyan-400/60 text-cyan-200 text-xs font-medium shadow-xl backdrop-blur animate-pulse">
              🔗 Lepaskan ke titik port perangkat tujuan untuk membuat link manual
            </div>
          )}

          {/* Right Slide-Over SFP / DOM & Top Traffic Watchlist Drawer */}
          {!kioskMode && (
            <OpticalWatchlistDrawer
              isOpen={watchlistState.open}
              initialTab={watchlistState.tab}
              nodes={visibleSourceNodes}
              edges={displayEdges}
              onClose={() => setWatchlistState((prev) => ({ ...prev, open: false }))}
              onFocusDevice={(dev) => handleFocusDeviceOnMap(dev)}
              onSelectEdge={(edge) => {
                setSelectedEdgeId(edge.id);
                handleFocusLink(edge);
              }}
            />
          )}

          {/* Bottom-Center End-to-End Internet Packet & Failover Tracer */}
          {packetTrace && (
            <PacketPathPanel
              trace={packetTrace}
              simulatedDownEdgeIds={packetTraceCuts}
              onToggleCutEdge={(edgeId) => {
                setPacketTraceCuts((prev) => {
                  const next = new Set(prev);
                  if (next.has(edgeId)) next.delete(edgeId);
                  else next.add(edgeId);
                  return next;
                });
              }}
              onResetCuts={() => setPacketTraceCuts(new Set())}
              onClose={() => {
                setPacketTraceTargetId(null);
                setPacketTraceCuts(new Set());
              }}
            />
          )}

          {/* Bottom-Center What-If Blast Radius Panel */}
          {blastSimulation && (
            <BlastRadiusPanel
              simulation={blastSimulation}
              multiSelectMode={blastMultiMode}
              onToggleMultiSelect={() => setBlastMultiMode((prev) => !prev)}
              verifiedOnly={blastVerifiedOnly}
              onToggleVerifiedOnly={() => {
                setBlastVerifiedOnly((prev) => {
                  const nextVal = !prev;
                  setBlastSimulation((cur) =>
                    cur?.targets?.length
                      ? computeBlastRadius({ targets: cur.targets, nodes, edges, verifiedOnly: nextVal })
                      : cur
                  );
                  return nextVal;
                });
              }}
              metroProviders={metroProviders}
              onSimulateMetroProvider={(provider) => handleSimulateBlast('metro-provider', provider)}
              onClose={() => {
                setBlastSimulation(null);
                setBlastMultiMode(false);
              }}
              onSelectVlan={(vlanId) => setSelectedVlan(vlanId)}
            />
          )}

          {/* Bottom-Center Group Selection & Drag Bar */}
          {selectedNodeCount >= 2 && !selectedEdge && (
            <div className="fixed bottom-6 left-1/2 -translate-x-1/2 z-30 bg-slate-900/95 border border-cyan-500/60 rounded-2xl shadow-2xl backdrop-blur-md px-3.5 py-2 flex items-center gap-3 text-xs text-slate-200 animate-in slide-in-from-bottom duration-150">
              <div className="flex items-center gap-2">
                <BoxSelect size={15} className="text-cyan-400 shrink-0" />
                <span className="font-bold text-cyan-300">{selectedNodeCount} node terpilih</span>
                <span className="hidden sm:inline text-slate-400">
                  • Geser salah satu header untuk memindah grup
                </span>
              </div>
              <button
                type="button"
                onClick={handleSavePositions}
                disabled={saving}
                className="flex items-center gap-1 px-2.5 py-1 rounded-lg bg-cyan-600 hover:bg-cyan-500 text-white font-semibold transition-colors disabled:opacity-50"
                title="Simpan posisi grup saat ini ke server"
              >
                <Save size={12} />
                <span>Simpan Posisi</span>
              </button>
              <button
                type="button"
                onClick={() => setNodes(prev => prev.map(n => n.selected ? { ...n, selected: false } : n))}
                className="px-2 py-1 rounded-lg bg-slate-800 hover:bg-slate-700 text-slate-300 border border-slate-700 transition-colors"
              >
                Batal Pilih
              </button>
            </div>
          )}

          {/* Desktop Legend Overlay - Enterprise Media / Heatmap Standard */}
          <div className="hidden md:block absolute bottom-6 left-6 z-10 bg-slate-900/95 backdrop-blur border border-slate-800 rounded-xl p-3.5 text-xs text-slate-300 space-y-2 pointer-events-auto shadow-2xl">
            <div className="font-semibold text-slate-200 text-[11px] uppercase tracking-wider flex items-center justify-between">
              <span>{showTrafficHeatmap ? 'Bandwidth Heatmap' : 'Media & Cable Standard'}</span>
            </div>
            {showTrafficHeatmap ? (
              <div className="space-y-1.5 text-[11px]">
                <div className="flex items-center gap-2">
                  <span className="w-5 h-1 bg-emerald-500 rounded-full inline-block" />
                  <span>&lt; 40% (Lancar)</span>
                </div>
                <div className="flex items-center gap-2">
                  <span className="w-5 h-1 bg-yellow-400 rounded-full inline-block" />
                  <span className="text-yellow-200">40% – 69% (Sedang)</span>
                </div>
                <div className="flex items-center gap-2">
                  <span className="w-5 h-1 bg-orange-500 rounded-full inline-block" />
                  <span className="text-orange-300">70% – 89% (Padat)</span>
                </div>
                <div className="flex items-center gap-2">
                  <span className="w-5 h-1 bg-pink-500 rounded-full inline-block" />
                  <span className="text-pink-300 font-semibold">&ge; 90% (Bottleneck)</span>
                </div>
                <div className="flex items-center gap-2">
                  <span className="w-5 h-0.5 border-t-2 border-dashed border-rose-500 inline-block" />
                  <span className="text-rose-300 font-semibold">Kabel Putus / Link Down</span>
                </div>
              </div>
            ) : (
            <div className="space-y-1.5 text-[11px]">
              <div className="flex items-center gap-2">
                <span className="w-5 h-1 bg-amber-400 rounded-full inline-block shadow-[0_0_6px_#f59e0b]" />
                <span className="text-amber-200 font-medium">Fiber Optic / SFP (Laser)</span>
              </div>
              <div className="flex items-center gap-2">
                <span className="w-5 h-1 bg-emerald-500 rounded-full inline-block shadow-[0_0_6px_#10b981]" />
                <span>Auto Trunk / LLDP (1G/10G)</span>
              </div>
              <div className="flex items-center gap-2">
                <span className="w-5 h-0.5 border-t-2 border-dashed border-blue-400 inline-block" />
                <span>Manual Patchcord / FO Converter</span>
              </div>
              <div className="flex items-center gap-2">
                <span className="w-5 h-0.5 border-t-2 border-dotted border-purple-400 inline-block" />
                <span>Manual Wireless / Radio</span>
              </div>
              <div className="flex items-center gap-2">
                <span className="w-5 h-1 bg-orange-500 rounded-full inline-block shadow-[0_0_6px_#f97316]" />
                <span className="text-orange-300">Degradasi (Redaman / CRC / Speed)</span>
              </div>
              <div className="flex items-center gap-2">
                <span className="w-5 h-0.5 border-t-2 border-dashed border-rose-500 inline-block" />
                <span className="text-rose-300 font-semibold">Kabel Putus / Link Down</span>
              </div>
              {selectedVlan && (
                <div className="flex items-center gap-2">
                  <span className="w-5 h-1 bg-cyan-400 inline-block shadow-[0_0_8px_#06b6d4]" />
                  <span className="text-cyan-300 font-bold">Jalur VLAN {selectedVlan} Terpilih</span>
                </div>
              )}
            </div>
            )}
            <div className="flex items-center gap-2 text-[11px] pt-1.5 border-t border-slate-800">
              <span className="w-2 h-2 rounded-full bg-emerald-400 shadow-[0_0_4px_#34d399]" />
              <span>Link UP</span>
              <span className="w-2 h-2 rounded-full bg-slate-600 ml-2" />
              <span>Link DOWN</span>
            </div>
          </div>

          {/* Mobile Thumb Action Floating Buttons */}
          <div className="md:hidden absolute right-4 bottom-20 z-20 flex flex-col gap-2.5">
            {/* Auto Arrange 3-Tier FAB */}
            <button
              onClick={handleAutoArrange}
              className="w-11 h-11 rounded-full bg-slate-900/90 text-indigo-400 border border-slate-700 shadow-xl flex items-center justify-center active:scale-95 transition-transform"
              title="Auto-Arrange 3-Tier"
            >
              <Layers size={18} />
            </button>

            <button
              onClick={() => reactFlowInstance && reactFlowInstance.fitView({ padding: 0.2, duration: 600 })}
              className="w-11 h-11 rounded-full bg-slate-900/90 text-cyan-400 border border-slate-700 shadow-xl flex items-center justify-center active:scale-95 transition-transform"
              title="Fit View"
            >
              <Maximize2 size={18} />
            </button>

            <button
              onClick={() => setShowLegendModal(true)}
              className="w-11 h-11 rounded-full bg-slate-900/90 text-slate-300 border border-slate-700 shadow-xl flex items-center justify-center active:scale-95 transition-transform"
              title="Show Legend"
            >
              <Info size={18} />
            </button>
          </div>
        </div>

        {/* Tab 2: Mobile Device List View */}
        {mobileTab === 'list' && (
          <div className="md:hidden w-full h-full">
            <MobileDeviceList 
              devices={nodes} 
              edges={edges}
              onSelectDevice={(dev) => setSelectedDevice(dev)}
              onFocusDeviceOnMap={handleFocusDeviceOnMap}
            />
          </div>
        )}
      </main>
            </>
          )}
        </div>
      </div>

      {/* Mobile Bottom Navigation Bar */}
      <nav className="md:hidden h-14 bg-slate-900/95 backdrop-blur border-t border-slate-800 flex items-center justify-around z-30 shrink-0">
        <button
          onClick={() => setMobileTab('map')}
          className={`flex-1 h-full flex flex-col items-center justify-center gap-1 transition-colors ${
            mobileTab === 'map' ? 'text-cyan-400 font-semibold' : 'text-slate-500 hover:text-slate-400'
          }`}
        >
          <MapIcon size={18} />
          <span className="text-[10px]">Peta Topologi</span>
        </button>

        <button
          onClick={() => setMobileTab('list')}
          className={`flex-1 h-full flex flex-col items-center justify-center gap-1 transition-colors ${
            mobileTab === 'list' ? 'text-cyan-400 font-semibold' : 'text-slate-500 hover:text-slate-400'
          }`}
        >
          <ListFilter size={18} />
          <span className="text-[10px]">Daftar Perangkat ({nodes.length})</span>
        </button>

        <button
          onClick={() => setShowSettingsModal(true)}
          className="flex-1 h-full flex flex-col items-center justify-center gap-1 transition-colors text-slate-500 hover:text-cyan-400"
        >
          <Settings size={18} />
          <span className="text-[10px]">Pengaturan</span>
        </button>
      </nav>

      {/* Link Inspector HUD (Opens on link click / port click) */}
      {selectedEdge && (
        <LinkInspectorHUD
          edge={selectedEdge}
          nodes={nodes}
          onClose={() => setSelectedEdgeId(null)}
          onFocusLink={handleFocusLink}
          onSelectVlan={setSelectedVlan}
          selectedVlan={selectedVlan}
          onDeleteManualEdge={handleDeleteManualEdge}
          onEditManualEdge={(edge) => {
            setEditingManualEdge(edge);
            setShowManualLinkModal(true);
          }}
          onUpdateEdgeOverride={handleUpdateEdgeOverride}
          onSimulateBlast={handleSimulateBlast}
        />
      )}

      {/* Manual Link Builder / Editor Modal */}
      <ManualLinkModal
        isOpen={showManualLinkModal}
        onClose={() => {
          setShowManualLinkModal(false);
          setEditingManualEdge(null);
          setPendingConnection(null);
        }}
        nodes={nodes}
        editingEdge={editingManualEdge}
        initialConnection={pendingConnection}
        onSave={handleSaveManualEdge}
      />

      {/* Settings Modal */}
      <SettingsModal 
        isOpen={showSettingsModal}
        onClose={() => setShowSettingsModal(false)}
        onSaved={fetchTopology}
      />

      {/* Ctrl+K Quick Search Command Palette */}
      <CommandPalette
        isOpen={showCommandPalette}
        onClose={() => setShowCommandPalette(false)}
        nodes={visibleSourceNodes}
        edges={edges}
        vlans={vlans}
        onSelectNode={(node) => {
          handleFocusDeviceOnMap(node);
          setNodes(prev => prev.map(n => ({ ...n, selected: n.id === node.id })));
        }}
        onSelectEdge={(edge) => {
          setSelectedEdgeId(edge.id);
          handleFocusLink(edge);
        }}
        onSelectVlan={(vlanId) => setSelectedVlan(vlanId)}
        onOpenIpam={() => setActivePage('ipam')}
      />

      {/* Multi-Topology Create / Manage Devices Modal */}
      <TopologyManagerModal
        isOpen={topoModalState.open}
        mode={topoModalState.mode}
        editingTopology={topoModalState.topology}
        availableDevices={availableDevices}
        activeTopologyId={activeTopologyId}
        onClose={() => setTopoModalState({ open: false, mode: 'create', topology: null })}
        onSaved={(savedTopo, updatedList) => {
          if (Array.isArray(updatedList)) setTopologies(updatedList);
          if (savedTopo?.id) {
            setActiveTopologyId(savedTopo.id);
            try { localStorage.setItem('noc_active_topology', savedTopo.id); } catch {}
            hasInitialFitRef.current = false;
            fetchTopology(false, savedTopo.id);
          }
        }}
        onDeleted={(deletedId, updatedList) => {
          if (Array.isArray(updatedList)) setTopologies(updatedList);
          if (activeTopologyId === deletedId) {
            setActiveTopologyId('default');
            try { localStorage.setItem('noc_active_topology', 'default'); } catch {}
            hasInitialFitRef.current = false;
            fetchTopology(false, 'default');
          }
        }}
      />

      {/* Mobile Bottom Sheet */}
      {selectedDevice && (
        <BottomSheet 
          device={selectedDevice} 
          onClose={() => setSelectedDevice(null)}
          onFocusDevice={handleFocusDeviceOnMap}
          edges={edges}
          allDevices={nodes}
          librenmsUrl={librenmsUrl}
        />
      )}

      {/* Ring & Suspect Loop Detector Modal */}
      <LoopDetectorModal
        isOpen={showLoopModal}
        onClose={() => setShowLoopModal(false)}
        analysis={loopAnalysis}
        onHighlightRing={(ring) => {
          setActivePage('topology');
          setHighlightedRing(ring);
        }}
        onFocusDevice={(dev) => {
          setActivePage('topology');
          handleFocusDeviceOnMap(dev);
        }}
        onOpenLoopTrace={() => setActivePage('loop-trace')}
        onToggleSafeRing={(ringId) => {
          setSafeRingIds((prev) =>
            prev.includes(ringId) ? prev.filter((id) => id !== ringId) : [...prev, ringId]
          );
        }}
        onMarkAllAuditSafe={(ringIds) => {
          setSafeRingIds((prev) => Array.from(new Set([...prev, ...ringIds])));
        }}
      />

      {/* Mobile Legend Modal */}
      {showLegendModal && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/60 backdrop-blur-sm p-4">
          <div className="w-full max-w-sm bg-slate-900 border border-slate-700 rounded-2xl p-4 text-xs text-slate-200 space-y-3 shadow-2xl animate-in fade-in zoom-in-95 duration-200">
            <div className="flex items-center justify-between pb-2 border-b border-slate-800">
              <h4 className="font-bold text-sm text-white">Panduan Koneksi & SFP</h4>
              <button onClick={() => setShowLegendModal(false)} className="p-1 text-slate-400 hover:text-white">
                <X size={18} />
              </button>
            </div>
            
            <div className="space-y-2">
              <div className="flex items-center gap-2">
                <span className="w-5 h-1 bg-emerald-500 rounded" />
                <span>Kabel Hijau: LLDP/MNDP (Otomatis)</span>
              </div>
              <div className="flex items-center gap-2">
                <span className="w-5 h-1 border-t-2 border-dashed border-blue-500" />
                <span>Kabel Biru Putus: Manual / Converter FO</span>
              </div>
              {selectedVlan && (
                <div className="flex items-center gap-2">
                  <span className="w-5 h-1 bg-cyan-400 shadow-[0_0_6px_#06b6d4]" />
                  <span className="text-cyan-300 font-bold">Jalur VLAN {selectedVlan} Terpilih</span>
                </div>
              )}
              <div className="flex items-center gap-2">
                <span className="w-2.5 h-2.5 rounded-full bg-emerald-400" />
                <span>Port UP (Aktif)</span>
                <span className="w-2.5 h-2.5 rounded-full bg-slate-600 ml-3" />
                <span>Port DOWN</span>
              </div>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
