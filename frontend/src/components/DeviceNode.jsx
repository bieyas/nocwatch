import React, { useState, useEffect, useRef, memo } from 'react';
import { Handle, Position, useUpdateNodeInternals } from '@xyflow/react';
import { 
  Server, 
  Router as RouterIcon, 
  Activity, 
  Zap,
  Globe,
  Link2,
  Radio,
  GripHorizontal,
  ChevronDown,
  ChevronUp,
  Network,
  ShieldAlert,
  Route,
  Cloud,
  Trash2,
  Wrench,
  MapPin
} from 'lucide-react';

export const DeviceNode = memo(({ id, data, isConnectable, selected }) => {
  const [showOnlyPhysical, setShowOnlyPhysical] = useState(true);
  const [showTagEditor, setShowTagEditor] = useState(false);
  const [draftPop, setDraftPop] = useState('');
  const [draftMaint, setDraftMaint] = useState(false);
  const [draftNote, setDraftNote] = useState('');
  const [searchTerm, setSearchTerm] = useState('');
  const [isCtrlDown, setIsCtrlDown] = useState(false);
  const [isExpanded, setIsExpanded] = useState(data.isExpanded ?? false);
  const updateNodeInternals = useUpdateNodeInternals();
  const portListRef = useRef(null);

  // Sync with global view mode toggle
  useEffect(() => {
    if (data.globalViewMode !== undefined) {
      setIsExpanded(data.globalViewMode === 'detailed');
    }
  }, [data.globalViewMode]);

  const {
    sysName,
    hostname,
    hardware,
    version,
    status,
    isMikrotik,
    isOLT,
    deviceRole,
    roleSource = 'auto',
    onUpdateNodeRole,
    bgpPeers = [],
    hardwareHealth = null,
    ports = [],
    connectedPortIds = [],
    selectedVlan = null,
    isNodeDimmed = false,
    isNodeHighlighted = false
  } = data;

  const effectiveRole = deviceRole || (isOLT ? 'olt' : isMikrotik ? 'router' : 'server');
  const roleMeta = {
    router: { label: 'ROUTER', badgeClass: 'bg-blue-600/25 text-blue-300 border-blue-500/40', iconBg: 'bg-blue-600/30 text-blue-400 border border-blue-500/30' },
    switch: { label: 'SWITCH', badgeClass: 'bg-teal-600/25 text-teal-300 border-teal-500/40', iconBg: 'bg-teal-600/30 text-teal-300 border border-teal-500/40' },
    olt: { label: 'OLT', badgeClass: 'bg-amber-600/25 text-amber-300 border-amber-500/40', iconBg: 'bg-amber-600/30 text-amber-400 border border-amber-500/30' },
    'metro-e': { label: 'METRO-E', badgeClass: 'bg-sky-600/25 text-sky-300 border-sky-400/50', iconBg: 'bg-sky-500/25 text-sky-300 border border-sky-400/40' },
    probe: { label: 'PROBE', badgeClass: 'bg-slate-600/30 text-slate-300 border-slate-500/40', iconBg: 'bg-slate-700/40 text-slate-300 border border-slate-500/40' },
    server: { label: 'SERVER', badgeClass: 'bg-purple-600/25 text-purple-300 border-purple-500/40', iconBg: 'bg-purple-600/30 text-purple-400 border border-purple-500/30' }
  }[effectiveRole] || { label: 'ROUTER', badgeClass: 'bg-blue-600/25 text-blue-300 border-blue-500/40', iconBg: 'bg-blue-600/30 text-blue-400 border border-blue-500/30' };

  const connectedSet = new Set(connectedPortIds.map(String));
  const opticalPortsCount = ports.filter(p => p.optical).length;
  const isConnectingTarget = Boolean(data.isConnectingOtherNode);

  // Check if this device participates in selected VLAN or hover highlight
  const deviceHasVlan = selectedVlan ? (data.vlans || []).includes(selectedVlan) || ports.some(p => p.vlanId === selectedVlan) : false;
  const isDimmed = (selectedVlan && !deviceHasVlan) || isNodeDimmed;
  const isHighlighted = deviceHasVlan || isNodeHighlighted;

  // Filter ports: ALWAYS include connected ports, optical telemetry, OR ports carrying selectedVlan
  const filteredPorts = ports.filter(p => {
    if (selectedVlan && p.vlanId === selectedVlan) return true;

    const isConnected = connectedSet.has(String(p.port_id));
    if (isConnected) return true;

    if (p.optical && (p.optical.rxPower != null || p.optical.txPower != null)) return true;

    if (showOnlyPhysical && !p.isPhysical) return false;
    if (searchTerm) {
      const term = searchTerm.toLowerCase();
      const matchName = (p.ifName || '').toLowerCase().includes(term);
      const matchAlias = (p.ifAlias || '').toLowerCase().includes(term);
      const matchDescr = (p.ifDescr || '').toLowerCase().includes(term);
      return matchName || matchAlias || matchDescr;
    }
    return true;
  });

  // Sort: VLAN-matched port first, then Connected, then Optical, then others
  const sortedPorts = [...filteredPorts].sort((a, b) => {
    if (selectedVlan) {
      const aVlan = a.vlanId === selectedVlan ? 10 : 0;
      const bVlan = b.vlanId === selectedVlan ? 10 : 0;
      if (aVlan !== bVlan) return bVlan - aVlan;
    }
    const aConn = connectedSet.has(String(a.port_id)) ? 2 : (a.optical ? 1 : 0);
    const bConn = connectedSet.has(String(b.port_id)) ? 2 : (b.optical ? 1 : 0);
    return bConn - aConn;
  });

  const connectedKey = connectedPortIds.join(',');
  useEffect(() => {
    updateNodeInternals(id);
  }, [id, showOnlyPhysical, searchTerm, updateNodeInternals, sortedPorts.length, selectedVlan, isExpanded, connectedKey]);

  // Intercept wheel on port list:
  // If Ctrl is pressed -> scroll the port list container
  // If Ctrl is NOT pressed -> let event bubble so React Flow zooms the canvas!
  useEffect(() => {
    if (!isExpanded) return;
    const el = portListRef.current;
    if (!el) return;

    const handleWheel = (e) => {
      if (e.ctrlKey) {
        e.preventDefault();
        e.stopPropagation();
        el.scrollTop += e.deltaY;
      }
    };

    const handleKeyDown = (e) => {
      if (e.key === 'Control') setIsCtrlDown(true);
    };
    const handleKeyUp = (e) => {
      if (e.key === 'Control') setIsCtrlDown(false);
    };
    const handleBlur = () => setIsCtrlDown(false);

    el.addEventListener('wheel', handleWheel, { passive: false });
    window.addEventListener('keydown', handleKeyDown);
    window.addEventListener('keyup', handleKeyUp);
    window.addEventListener('blur', handleBlur);

    return () => {
      el.removeEventListener('wheel', handleWheel);
      window.removeEventListener('keydown', handleKeyDown);
      window.removeEventListener('keyup', handleKeyUp);
      window.removeEventListener('blur', handleBlur);
    };
  }, [isExpanded]);

  const isUp = status === 'up';

  return (
    <div className={`rounded-xl shadow-2xl w-88 text-slate-100 overflow-hidden transition-all duration-300 ${
      isDimmed 
        ? 'opacity-20 grayscale blur-[0.4px] bg-slate-950 border border-slate-800' 
        : selected
        ? 'bg-slate-900 border-2 border-cyan-400 shadow-[0_0_25px_rgba(6,182,212,0.5)] ring-2 ring-cyan-400/70'
        : isHighlighted 
        ? 'bg-slate-900 border-2 border-cyan-400 shadow-[0_0_25px_rgba(6,182,212,0.4)] ring-2 ring-cyan-500/50' 
        : !isUp
        ? 'bg-slate-900/95 border-2 border-rose-500/80 shadow-[0_0_18px_rgba(244,63,94,0.35)]'
        : effectiveRole === 'metro-e'
        ? 'bg-slate-900/95 border-2 border-sky-500/70 hover:border-cyan-400'
        : 'bg-slate-900/95 border-2 border-slate-700 hover:border-cyan-500'
    }`}>
      {/* Offline / Upstream Dependency Ribbon */}
      {!isUp && (
        <div className={`px-3 py-1 text-[10px] font-bold uppercase tracking-wider flex items-center justify-between ${
          data.dependencyInfo?.isDownstreamIsolated
            ? 'bg-purple-900/90 text-purple-200 border-b border-purple-700'
            : 'bg-rose-900/90 text-rose-100 border-b border-rose-700'
        }`}>
          <span className="truncate">
            {data.dependencyInfo?.isDownstreamIsolated
              ? `Terisolasi (Induk: ${data.dependencyInfo.rootCauseParentName})`
              : 'Perangkat Offline (Root Cause)'}
          </span>
          {data.dependencyInfo?.downstreamCount > 0 && !data.dependencyInfo?.isDownstreamIsolated && (
            <span className="text-[9px] px-1.5 py-0.2 rounded bg-rose-950 text-rose-200 shrink-0 ml-1">
              {data.dependencyInfo.downstreamCount} anak terdampak
            </span>
          )}
        </div>
      )}

      {/* Active VLAN Tracer Ribbon */}
      {deviceHasVlan && (
        <div className="bg-gradient-to-r from-cyan-600 to-blue-600 px-3 py-1 text-[10px] font-bold text-white uppercase tracking-wider flex items-center justify-between shadow-md">
          <span className="flex items-center gap-1.5">
            <span className="w-2 h-2 rounded-full bg-cyan-300 animate-ping inline-block" />
            Jalur VLAN {selectedVlan} Aktif
          </span>
          <span className="text-[9px] bg-cyan-950/80 px-1.5 py-0.2 rounded text-cyan-200">
            Terlibat
          </span>
        </div>
      )}

      {/* 
        Node Header:
        - Only clicking & dragging HERE moves the node ('node-header-drag')
        - Visual grip icon to indicate draggability
      */}
      <div className={`node-header-drag cursor-grab active:cursor-grabbing p-3 border-b border-slate-800 ${isUp ? 'bg-gradient-to-r from-slate-900 to-slate-800' : 'bg-red-950/40'}`}>
        {/* Row 1: Icon + Full Node Name + Status & Grip */}
        <div className="flex items-start justify-between gap-2">
          <div className="flex items-center gap-2 min-w-0 flex-1">
            <div className={`p-1.5 rounded-lg shrink-0 ${roleMeta.iconBg}`}>
              {effectiveRole === 'switch' ? (
                <Network size={18} />
              ) : effectiveRole === 'metro-e' ? (
                <Cloud size={18} />
              ) : effectiveRole === 'olt' ? (
                <Zap size={18} />
              ) : effectiveRole === 'probe' ? (
                <Activity size={18} />
              ) : effectiveRole === 'server' ? (
                <Server size={18} />
              ) : (
                <RouterIcon size={18} />
              )}
            </div>
            <h3 className="font-bold text-sm text-white leading-snug break-words min-w-0" title={sysName}>
              {sysName}
            </h3>
          </div>

          <div className="flex items-center gap-1.5 shrink-0 pt-0.5">
            <span className={`w-2.5 h-2.5 rounded-full ${isUp ? 'bg-emerald-400 shadow-[0_0_8px_#34d399]' : 'bg-rose-500 shadow-[0_0_8px_#f43f5e]'}`} />
            <span className="text-[11px] font-semibold uppercase text-slate-300">
              {status}
            </span>
            <GripHorizontal size={15} className="text-slate-500 hover:text-slate-300 ml-0.5" title="Drag node from here" />
          </div>
        </div>

        {/* Row 2: IP + Role Switcher + Quick Actions (Trace & Blast) */}
        <div className="mt-1.5 flex items-center justify-between gap-2">
          <div className="flex items-center gap-2 min-w-0">
            <p className="text-xs text-slate-400 font-mono flex items-center gap-1 truncate">
              <Globe size={11} className="shrink-0" />
              {hostname}
            </p>
            <select
              value={roleSource === 'manual' ? effectiveRole : 'auto'}
              onChange={(e) => {
                e.stopPropagation();
                if (onUpdateNodeRole) onUpdateNodeRole(id, e.target.value);
              }}
              onClick={(e) => e.stopPropagation()}
              onMouseDown={(e) => e.stopPropagation()}
              title={`Peran perangkat (${roleSource === 'manual' ? 'Manual' : 'Auto'}): klik untuk ubah`}
              className={`nodrag cursor-pointer text-[9px] font-bold uppercase px-1.5 py-0.5 rounded border outline-none appearance-none shrink-0 ${roleMeta.badgeClass}`}
            >
              <option value="auto" className="bg-slate-900 text-slate-200">
                {roleSource === 'auto' ? roleMeta.label : 'Reset Auto'}
              </option>
              <option value="router" className="bg-slate-900 text-blue-300">ROUTER</option>
              <option value="switch" className="bg-slate-900 text-teal-300">CRS / SWITCH</option>
              <option value="metro-e" className="bg-slate-900 text-sky-300">METRO-E (MITRA)</option>
              <option value="olt" className="bg-slate-900 text-amber-300">OLT</option>
              <option value="probe" className="bg-slate-900 text-slate-300">PROBE</option>
              <option value="server" className="bg-slate-900 text-purple-300">SERVER</option>
            </select>
          </div>

          <div className="flex items-center gap-1 shrink-0">
            {data.onTracePacket && (
              <button
                type="button"
                onClick={(e) => {
                  e.stopPropagation();
                  data.onTracePacket(id);
                }}
                onMouseDown={(e) => e.stopPropagation()}
                className="nodrag p-1 rounded text-slate-400 hover:text-emerald-300 hover:bg-emerald-950/50 transition-colors"
                title="Trace Alur Paket Internet (Upstream → Node Ini) & Simulasi Failover"
              >
                <Route size={13} />
              </button>
            )}
            {data.onSimulateBlast && (
              <button
                type="button"
                onClick={(e) => {
                  e.stopPropagation();
                  data.onSimulateBlast('node', id);
                }}
                onMouseDown={(e) => e.stopPropagation()}
                className="nodrag p-1 rounded text-slate-400 hover:text-amber-300 hover:bg-amber-950/50 transition-colors"
                title="Simulasi Dampak (What-If): Lihat perangkat terdampak jika node ini mati"
              >
                <ShieldAlert size={13} />
              </button>
            )}
            {data.onUpdateNodeOverride && (
              <button
                type="button"
                onClick={(e) => {
                  e.stopPropagation();
                  setDraftPop(data.popGroup || '');
                  setDraftMaint(Boolean(data.maintenanceMode));
                  setDraftNote(data.maintenanceNote || '');
                  setShowTagEditor((prev) => !prev);
                }}
                onMouseDown={(e) => e.stopPropagation()}
                className={`nodrag p-1 rounded transition-colors ${
                  data.maintenanceMode
                    ? 'text-amber-300 bg-amber-950/60 hover:bg-amber-900/70'
                    : data.popGroup
                    ? 'text-cyan-300 hover:bg-cyan-950/50'
                    : 'text-slate-400 hover:text-cyan-300 hover:bg-slate-800'
                }`}
                title="Atur POP/Area & Status Maintenance perangkat"
              >
                <Wrench size={13} />
              </button>
            )}
            {data.onRemoveFromTopology && (
              <button
                type="button"
                onClick={(e) => {
                  e.stopPropagation();
                  data.onRemoveFromTopology(id, label);
                }}
                onMouseDown={(e) => e.stopPropagation()}
                className="nodrag p-1 rounded text-slate-400 hover:text-rose-300 hover:bg-rose-950/50 transition-colors"
                title="Keluarkan perangkat ini dari topologi aktif"
              >
                <Trash2 size={13} />
              </button>
            )}
          </div>
        </div>

        {/* POP Group & Maintenance Badges */}
        {(data.popGroup || data.maintenanceMode) && (
          <div className="mt-1.5 flex items-center gap-1.5 flex-wrap">
            {data.popGroup && (
              <span className="inline-flex items-center gap-1 px-1.5 py-0.5 rounded bg-cyan-950/70 border border-cyan-500/40 text-cyan-200 text-[9px] font-semibold">
                <MapPin size={9} />
                {data.popGroup}
              </span>
            )}
            {data.maintenanceMode && (
              <span
                className="inline-flex items-center gap-1 px-1.5 py-0.5 rounded bg-amber-950/80 border border-amber-500/50 text-amber-200 text-[9px] font-bold"
                title={data.maintenanceNote || 'Sedang dalam maintenance'}
              >
                <Wrench size={9} />
                MAINTENANCE{data.maintenanceNote ? `: ${data.maintenanceNote}` : ''}
              </span>
            )}
          </div>
        )}

        {/* Inline POP & Maintenance Editor */}
        {showTagEditor && (
          <div
            className="nodrag mt-2 p-2 rounded-lg bg-slate-950/90 border border-slate-700 space-y-1.5 text-[10px]"
            onClick={(e) => e.stopPropagation()}
            onMouseDown={(e) => e.stopPropagation()}
          >
            <div className="flex items-center gap-1.5">
              <input
                type="text"
                value={draftPop}
                onChange={(e) => setDraftPop(e.target.value)}
                placeholder="Nama POP / Area (mis. POP Taras)"
                className="flex-1 px-2 py-1 rounded bg-slate-900 border border-slate-700 text-slate-100 placeholder-slate-500 focus:outline-none focus:border-cyan-500"
              />
            </div>
            <label className="flex items-center gap-1.5 text-amber-200 cursor-pointer">
              <input
                type="checkbox"
                checked={draftMaint}
                onChange={(e) => setDraftMaint(e.target.checked)}
                className="rounded border-slate-600 bg-slate-900 text-amber-500"
              />
              <span>Tandai Under Maintenance</span>
            </label>
            {draftMaint && (
              <input
                type="text"
                value={draftNote}
                onChange={(e) => setDraftNote(e.target.value)}
                placeholder="Catatan maintenance (mis. Splicing FO)"
                className="w-full px-2 py-1 rounded bg-slate-900 border border-slate-700 text-slate-100 placeholder-slate-500 focus:outline-none focus:border-amber-500"
              />
            )}
            <div className="flex items-center justify-end gap-1.5 pt-0.5">
              <button
                type="button"
                onClick={() => setShowTagEditor(false)}
                className="px-2 py-0.5 rounded bg-slate-800 text-slate-300 hover:bg-slate-700"
              >
                Batal
              </button>
              <button
                type="button"
                onClick={() => {
                  data.onUpdateNodeOverride?.(id, {
                    popGroup: draftPop.trim(),
                    maintenanceMode: draftMaint,
                    maintenanceNote: draftMaint ? draftNote.trim() : '',
                  });
                  setShowTagEditor(false);
                }}
                className="px-2.5 py-0.5 rounded bg-cyan-600 hover:bg-cyan-500 text-white font-semibold"
              >
                Simpan
              </button>
            </div>
          </div>
        )}

        {/* Hardware & Optical summary */}
        <div className="mt-2.5 flex items-center justify-between text-[11px] bg-slate-950/60 px-2.5 py-1 rounded-md border border-slate-800/80">
          <span className="text-slate-300 truncate font-medium" title={hardware}>
            {hardware || 'RouterOS'}
          </span>
          <div className="flex items-center gap-1.5">
            {bgpPeers.length > 0 && (() => {
              const establishedCount = bgpPeers.filter(p => p.bgpPeerState === 'established').length;
              const localAs = bgpPeers[0]?.bgpLocalAs;
              const allUp = establishedCount === bgpPeers.length;
              return (
                <span
                  className={`text-[10px] px-1.5 py-0.2 rounded border font-mono font-semibold ${
                    allUp
                      ? 'text-emerald-300 bg-emerald-500/15 border-emerald-500/35'
                      : 'text-amber-300 bg-amber-500/20 border-amber-500/40'
                  }`}
                  title={bgpPeers.map(p => `AS${p.bgpPeerRemoteAs} (${p.bgpPeerIdentifier}): ${p.bgpPeerState}`).join('\n')}
                >
                  BGP{localAs ? ` AS${localAs}` : ''} · {establishedCount}/{bgpPeers.length}
                </span>
              );
            })()}
            {opticalPortsCount > 0 && (
              <span className="text-[10px] text-amber-300 bg-amber-500/20 px-1.5 py-0.2 rounded border border-amber-500/30 flex items-center gap-1 font-mono">
                <Radio size={10} /> {opticalPortsCount} SFP/FO
              </span>
            )}
            {hardwareHealth?.maxTemp != null && (isExpanded || hardwareHealth.tempStatus !== 'normal') && (
              <span
                className={`text-[10px] px-1.5 py-0.2 rounded border font-mono font-semibold ${
                  hardwareHealth.tempStatus === 'critical'
                    ? 'bg-rose-500/25 text-rose-200 border-rose-500/60'
                    : hardwareHealth.tempStatus === 'warning'
                    ? 'bg-amber-500/20 text-amber-200 border-amber-500/50'
                    : 'bg-slate-800/80 text-slate-300 border-slate-700'
                }`}
                title={`${hardwareHealth.tempDescr || 'Suhu'}: ${hardwareHealth.maxTemp}°C${
                  hardwareHealth.tempLimit ? ` (batas ${hardwareHealth.tempLimit}°C)` : ''
                }`}
              >
                {hardwareHealth.maxTemp}°C
              </span>
            )}
            {hardwareHealth?.psuVoltage != null && (isExpanded || hardwareHealth.voltageStatus !== 'normal') && (
              <span
                className={`text-[10px] px-1.5 py-0.2 rounded border font-mono font-semibold ${
                  hardwareHealth.voltageStatus === 'critical'
                    ? 'bg-rose-500/25 text-rose-200 border-rose-500/60'
                    : hardwareHealth.voltageStatus === 'warning'
                    ? 'bg-amber-500/20 text-amber-200 border-amber-500/50'
                    : 'bg-slate-800/80 text-emerald-300 border-slate-700'
                }`}
                title={`${hardwareHealth.voltageDescr || 'Tegangan'}: ${hardwareHealth.psuVoltage}V`}
              >
                {hardwareHealth.psuVoltage}V
              </span>
            )}
            <span className="text-slate-400 text-[10px] shrink-0 font-mono">
              {version ? version.split(' ')[0] : ''}
            </span>
          </div>
        </div>
      </div>

      {/* Compact View Footer */}
      {!isExpanded ? (
        <div className="p-2.5 bg-slate-950/70 border-t border-slate-800 flex items-center justify-between">
          <div className="flex items-center gap-1.5 text-[11px] text-slate-300">
            <span className="font-semibold text-cyan-400">{sortedPorts.length}</span>
            <span className="text-slate-400">Ports</span>
            {connectedSet.size > 0 && (
              <span className="text-[10px] px-1.5 py-0.2 rounded-full bg-emerald-500/20 text-emerald-400 border border-emerald-500/30 flex items-center gap-1 font-semibold">
                <Link2 size={10} /> {connectedSet.size} linked
              </span>
            )}
          </div>

          <button
            type="button"
            onClick={(e) => {
              e.stopPropagation();
              setIsExpanded(true);
            }}
            onMouseDown={(e) => e.stopPropagation()}
            className="nodrag flex items-center gap-1 px-2.5 py-1 rounded-lg bg-slate-800 hover:bg-slate-700 text-cyan-300 text-[11px] font-semibold border border-slate-700 transition-colors cursor-pointer"
          >
            <span>Detail Port</span>
            <ChevronDown size={12} />
          </button>

          {/* Hidden Handles mapped along the node borders so React Flow connects correctly in compact mode */}
          <div className="absolute inset-0 pointer-events-none opacity-0">
            {sortedPorts.map((p, idx) => {
              const topPercent = Math.min(90, Math.max(10, (idx + 1) * (100 / (sortedPorts.length + 1))));
              return (
                <React.Fragment key={p.port_id}>
                  <Handle
                    type="target"
                    position={Position.Left}
                    id={`port-${p.port_id}`}
                    style={{ top: `${topPercent}%` }}
                  />
                  <Handle
                    type="source"
                    position={Position.Right}
                    id={`port-${p.port_id}`}
                    style={{ top: `${topPercent}%` }}
                  />
                </React.Fragment>
              );
            })}
          </div>
        </div>
      ) : (
        <>
          {/* Port Control Bar (nodrag so clicking search or buttons won't drag node) */}
          <div className="nodrag px-3 py-2 bg-slate-950/80 border-b border-slate-800 flex items-center justify-between gap-2">
            <div className="flex items-center gap-1.5 text-xs text-slate-300">
              <span className="font-semibold text-cyan-400">{sortedPorts.length}</span>
              <span className="text-slate-400">Ports</span>
              {connectedSet.size > 0 && (
                <span className="text-[10px] px-1.5 py-0.2 rounded-full bg-emerald-500/20 text-emerald-400 border border-emerald-500/30 flex items-center gap-1">
                  <Link2 size={10} /> {connectedSet.size} linked
                </span>
              )}
            </div>

            <div className="flex items-center gap-2">
              {/* Toggle Physical Only */}
              <button
                type="button"
                onClick={(e) => {
                  e.stopPropagation();
                  setShowOnlyPhysical(!showOnlyPhysical);
                }}
                className={`px-2 py-0.5 rounded text-[10px] font-medium transition-colors ${
                  showOnlyPhysical 
                    ? 'bg-cyan-500/20 text-cyan-300 border border-cyan-500/40' 
                    : 'bg-slate-800 text-slate-400 border border-slate-700'
                }`}
                title={showOnlyPhysical ? "Showing physical + linked + SFP ports. Click for all." : "Showing all ports. Click for physical only."}
              >
                {showOnlyPhysical ? 'Physical' : 'All'}
              </button>

              {/* Quick Search */}
              <div className="relative">
                <input
                  type="text"
                  placeholder="Search..."
                  value={searchTerm}
                  onClick={(e) => e.stopPropagation()}
                  onChange={(e) => setSearchTerm(e.target.value)}
                  className="w-16 focus:w-24 transition-all bg-slate-900 border border-slate-700 rounded px-1.5 py-0.5 text-[11px] text-slate-200 placeholder-slate-500 focus:outline-none focus:border-cyan-500"
                />
              </div>

              {/* Close Button */}
              <button
                type="button"
                onClick={(e) => {
                  e.stopPropagation();
                  setIsExpanded(false);
                }}
                className="flex items-center gap-0.5 px-2 py-0.5 rounded bg-slate-800 hover:bg-slate-700 text-slate-300 text-[10px] font-medium border border-slate-700 transition-colors"
                title="Tutup daftar port"
              >
                <span>Tutup</span>
                <ChevronUp size={11} />
              </button>
            </div>
          </div>

          {/* 
            Port List Container (nodrag):
            - When hovering and Ctrl is pressed: scrolls the port list
            - When hovering WITHOUT Ctrl: wheel event bubbles and zooms canvas
          */}
          <div 
            ref={portListRef}
            className="nodrag group/list p-2 space-y-2 max-h-76 overflow-y-auto relative"
          >
        {sortedPorts.length === 0 ? (
          <div className="text-center py-4 text-xs text-slate-500">
            No ports found
          </div>
        ) : (
          sortedPorts.map((port) => {
            const isPortUp = port.ifOperStatus === 'up';
            const isSfp = (port.ifName || '').toLowerCase().includes('sfp');
            const isConnected = connectedSet.has(String(port.port_id));
            const portHandleId = `port-${port.port_id}`;
            const opt = port.optical;

            return (
              <div
                key={port.port_id}
                className={`relative group px-2.5 py-1.5 rounded-lg border text-xs transition-colors ${
                  isConnected 
                    ? 'bg-emerald-950/30 border-emerald-500/40 hover:border-emerald-400' 
                    : opt 
                    ? 'bg-slate-850/90 border-slate-700 hover:border-amber-500/50'
                    : 'bg-slate-850/80 hover:bg-slate-800/90 border-slate-800 hover:border-slate-700'
                }`}
              >
                {/* Left Connection Handle */}
                <Handle
                  type="target"
                  position={Position.Left}
                  id={portHandleId}
                  isConnectable={isConnectable}
                  className={`!w-3.5 !h-3.5 !border-2 !border-slate-900 !-left-2 transition-all hover:!scale-150 hover:!ring-2 hover:!ring-cyan-400/70 !cursor-crosshair ${
                    isConnectingTarget ? '!ring-2 !ring-cyan-400/80 !scale-125 animate-pulse ' : ''
                  }${
                    isConnected ? '!bg-emerald-400 shadow-[0_0_8px_#34d399]' : opt ? '!bg-amber-400' : '!bg-cyan-400'
                  }`}
                  title={`Drag dari/ke ${port.ifName} untuk membuat link manual`}
                />

                {/* Port Row Top: Identity & Speed */}
                <div className="flex items-center justify-between">
                  <div className="flex items-center gap-2 overflow-hidden pr-2">
                    <span 
                      className={`w-2 h-2 rounded-full shrink-0 ${
                        isPortUp 
                          ? 'bg-emerald-400 shadow-[0_0_6px_#34d399]' 
                          : 'bg-slate-600'
                      }`} 
                      title={`Status: ${port.ifOperStatus}`}
                    />
                    <div className="truncate flex items-center gap-1.5">
                      <span className={`font-mono font-medium ${isSfp ? 'text-amber-300' : isConnected ? 'text-emerald-300' : 'text-slate-200'}`}>
                        {port.ifName}
                      </span>
                      {isSfp && (
                        <span className="text-[9px] px-1 bg-amber-500/20 text-amber-300 rounded border border-amber-500/30 font-semibold">
                          SFP
                        </span>
                      )}
                      {data.portConnections?.[port.port_id] ? (
                        <button
                          type="button"
                          onClick={(e) => {
                            e.stopPropagation();
                            data.onSelectEdge?.(data.portConnections[port.port_id].edgeId);
                          }}
                          className="text-[9px] px-1.5 py-0.5 bg-emerald-950/90 hover:bg-cyan-950 text-emerald-300 hover:text-cyan-300 rounded border border-emerald-600/60 hover:border-cyan-500 font-semibold flex items-center gap-1 transition-all shadow-sm cursor-pointer"
                          title={`Klik untuk sorot kabel ke ${data.portConnections[port.port_id].remoteDevName} (${data.portConnections[port.port_id].remotePortLabel})`}
                        >
                          <Link2 size={9} className="text-emerald-400 shrink-0" />
                          <span className="truncate max-w-[110px]">
                            → {data.portConnections[port.port_id].remoteDevName}:{data.portConnections[port.port_id].remotePortLabel}
                          </span>
                        </button>
                      ) : isConnected && (
                        <span className="text-[9px] px-1 bg-emerald-500/20 text-emerald-300 rounded border border-emerald-500/30 font-semibold flex items-center gap-0.5">
                          <Link2 size={9} /> LINK
                        </span>
                      )}
                      {port.vlanId && (
                        <span className={`text-[9px] px-1 rounded font-semibold border transition-all ${
                          selectedVlan === port.vlanId
                            ? 'bg-cyan-400 text-slate-950 border-cyan-300 shadow-[0_0_8px_#06b6d4]'
                            : 'bg-purple-500/20 text-purple-300 border-purple-500/30'
                        }`}>
                          VLAN {port.vlanId}
                        </span>
                      )}
                    </div>
                  </div>

                  {/* Port Speed */}
                  <div className="text-[10px] text-slate-400 font-mono shrink-0">
                    {port.ifSpeed > 0 ? (
                      port.ifSpeed >= 10000000000 ? '10G' :
                      port.ifSpeed >= 1000000000 ? '1G' :
                      port.ifSpeed >= 100000000 ? '100M' : ''
                    ) : ''}
                  </div>
                </div>

                {/* Port Alias if different */}
                {port.ifAlias && port.ifAlias !== port.ifName && (
                  <p className="text-[10px] text-slate-400 truncate pl-4 mt-0.5" title={port.ifAlias}>
                    {port.ifAlias}
                  </p>
                )}

                {/* SFP / OPTICAL POWER TELEMETRY (dBm) */}
                {opt && (opt.txPower != null || opt.rxPower != null || opt.vendor) && (
                  <div className="mt-1.5 pt-1 border-t border-slate-700/60 pl-3">
                    <div className="flex items-center justify-between text-[10px] font-mono">
                      <div className="flex items-center gap-2">
                        {/* Tx Power */}
                        {opt.txPower != null && (
                          <span className="text-slate-300">
                            TX: <span className="font-semibold text-cyan-300">{opt.txPower > 0 ? `+${opt.txPower}` : opt.txPower} dBm</span>
                          </span>
                        )}

                        {/* Rx Power with color assessment */}
                        {opt.rxPower != null && (
                          <span className="flex items-center gap-1">
                            <span className="text-slate-300">RX:</span>
                            <span 
                              className={`font-semibold px-1 py-0.2 rounded ${
                                opt.opticalStatus === 'critical'
                                  ? 'bg-rose-950/80 text-rose-300 border border-rose-500/50 shadow-[0_0_6px_#f43f5e]'
                                  : opt.opticalStatus === 'warning'
                                  ? 'bg-amber-950/80 text-amber-300 border border-amber-500/50 shadow-[0_0_6px_#f59e0b]'
                                  : 'bg-emerald-950/80 text-emerald-300 border border-emerald-500/50'
                              }`}
                              title={
                                opt.opticalStatus === 'critical' ? 'Critical: Redaman Terlalu Tinggi / Signal Loss' :
                                opt.opticalStatus === 'warning' ? 'Warning: Redaman Tinggi / Perlu Cek Patchcord' : 'Redaman Normal / Signal Bagus'
                              }
                            >
                              {opt.rxPower > 0 ? `+${opt.rxPower}` : opt.rxPower} dBm
                            </span>
                          </span>
                        )}
                      </div>

                      {/* Transceiver Vendor & Wavelength */}
                      {(opt.vendor || opt.wavelength > 0) && (
                        <span className="text-[9px] text-slate-400 truncate" title={`${opt.vendor} ${opt.serial ? `SN: ${opt.serial}` : ''}`}>
                          {opt.vendor || ''} {opt.wavelength ? `${opt.wavelength}nm` : ''}
                        </span>
                      )}
                    </div>
                  </div>
                )}

                {/* Right Connection Handle */}
                <Handle
                  type="source"
                  position={Position.Right}
                  id={portHandleId}
                  isConnectable={isConnectable}
                  className={`!w-3.5 !h-3.5 !border-2 !border-slate-900 !-right-2 transition-all hover:!scale-150 hover:!ring-2 hover:!ring-cyan-400/70 !cursor-crosshair ${
                    isConnectingTarget ? '!ring-2 !ring-cyan-400/80 !scale-125 animate-pulse ' : ''
                  }${
                    isConnected ? '!bg-emerald-400 shadow-[0_0_8px_#34d399]' : opt ? '!bg-amber-400' : '!bg-emerald-400'
                  }`}
                  title={`Drag dari/ke ${port.ifName} untuk membuat link manual`}
                />
              </div>
            );
          })
        )}
      </div>

      {/* Subtle Bottom Navigation & Drag Link Helper Hint */}
      <div className={`px-2.5 py-1 text-[9px] font-mono border-t border-slate-800 flex items-center justify-between gap-2 transition-colors ${
        isCtrlDown ? 'bg-cyan-950/60 text-cyan-300' : 'bg-slate-950/80 text-slate-500'
      }`}>
        <span className="truncate">
          {sortedPorts.length > 5
            ? (isCtrlDown ? '⚡ Ctrl active: Scroll wheel to browse ports' : '💡 Hold Ctrl + Scroll to browse ports')
            : '🔗 Drag titik port kiri/kanan ke port perangkat lain = Link Manual'}
        </span>
        {sortedPorts.length > 5 && (
          <span className="text-[8px] uppercase tracking-wider text-slate-600 shrink-0">
            Drag port ● = Link Manual
          </span>
        )}
      </div>
        </>
      )}
    </div>
  );
});
