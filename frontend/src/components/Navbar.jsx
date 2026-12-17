import React, { useState, useRef, useEffect } from 'react';
import {
  RefreshCw,
  PlusCircle,
  Save,
  Network,
  Activity,
  CheckCircle2,
  Layers,
  Route,
  X,
  ChevronDown,
  Settings,
  ArrowRightLeft,
  LayoutGrid,
  Globe,
  Cable,
  Pencil,
  Flame,
  Spline,
  Cloud,
  BoxSelect,
  SlidersHorizontal,
  Search,
  History,
  Monitor,
  ImageDown,
  Download,
  Upload,
  Bell,
  BellOff,
  Volume2,
  VolumeX
} from 'lucide-react';

export const Navbar = ({
  stats,
  loading,
  saving,
  onRefresh,
  livePolling = true,
  onToggleLivePolling,
  cacheMeta = null,
  reconnecting = false,
  onAddConverter,
  onAddMetroCloud,
  onOpenManualLinkModal,
  onSavePositions,
  onAutoArrange,
  onOpenSettings,
  onOpenLinkMatrix,
  onOpenCommandPalette,
  onOpenIncidentHistory,
  onOpenIpam,
  onEnterKiosk,
  onExportPng,
  onBackupJson,
  onRestoreJson,
  edgeCount = 0,
  manualEdgeCount = 0,
  viewMode = 'compact',
  onToggleViewMode,
  hidePingProbes = true,
  onToggleHidePing,
  showTrafficHeatmap = false,
  onToggleTrafficHeatmap,
  edgeRoutingMode = 'orthogonal',
  onToggleEdgeRouting,
  groupSelectMode = false,
  onToggleGroupSelect,
  activeLayer = 'physical',
  onChangeLayer,
  lastSaved,
  vlans = [],
  selectedVlan,
  onSelectVlan,
  topologies = [],
  activeTopologyId = 'default',
  onSelectTopology,
  onCreateTopology,
  onManageTopology,
  showCanvasControls = true,
  alertConfig = { enabled: true, soundEnabled: true },
  activeAlertCount = 0,
  onToggleAlertsEnabled,
  onToggleAlertSound,
  onTestAlertSound,
  onOpenAlertModal,
  onResetAckedAlerts
}) => {
  const [showToolsMenu, setShowToolsMenu] = useState(false);
  const [showTopoMenu, setShowTopoMenu] = useState(false);
  const [showAlertMenu, setShowAlertMenu] = useState(false);
  const [showMobileMetroInput, setShowMobileMetroInput] = useState(false);
  const [mobileMetroName, setMobileMetroName] = useState('Bilqis');
  const toolsMenuRef = useRef(null);
  const topoMenuRef = useRef(null);
  const alertMenuRef = useRef(null);
  const restoreInputRef = useRef(null);

  // Close dropdowns when clicking outside
  useEffect(() => {
    const handleClickOutside = (e) => {
      if (toolsMenuRef.current && !toolsMenuRef.current.contains(e.target)) {
        setShowToolsMenu(false);
        setShowMobileMetroInput(false);
      }
      if (topoMenuRef.current && !topoMenuRef.current.contains(e.target)) {
        setShowTopoMenu(false);
      }
      if (alertMenuRef.current && !alertMenuRef.current.contains(e.target)) {
        setShowAlertMenu(false);
      }
    };
    document.addEventListener('mousedown', handleClickOutside);
    return () => document.removeEventListener('mousedown', handleClickOutside);
  }, []);

  const activeTopo = topologies.find((t) => t.id === activeTopologyId) || { id: 'default', name: 'Topologi Utama', mode: 'all' };

  return (
    <header className="h-14 bg-slate-900/95 backdrop-blur border-b border-slate-800 px-3 sm:px-4 flex items-center justify-between relative z-40 shrink-0 gap-2 sm:gap-3 select-none">
      {/* 1. Left: Brand & Compact Telemetry Counters */}
      <div className="flex items-center gap-2.5 sm:gap-3 shrink-0 min-w-0">
        <div className="flex items-center gap-2 min-w-0">
          <div className="w-8 h-8 rounded-lg bg-gradient-to-tr from-cyan-600 to-blue-500 flex items-center justify-center text-white shadow-md shadow-cyan-500/20 shrink-0">
            <Network size={18} />
          </div>
          <div className="min-w-0">
            <div className="flex items-center gap-1.5">
              <h1 className="font-bold text-xs sm:text-sm text-white truncate hidden sm:block">
                NOC
              </h1>

              {/* Topology Workspace Switcher */}
              <div className="relative" ref={topoMenuRef}>
                <button
                  type="button"
                  onClick={() => setShowTopoMenu((prev) => !prev)}
                  className="flex items-center gap-1 px-2 py-0.5 rounded-lg bg-slate-800/90 hover:bg-slate-700/80 border border-slate-700 text-xs font-semibold text-cyan-300 transition-colors max-w-[160px]"
                  title="Ganti Topologi atau Buat Topologi Baru"
                >
                  <span className="truncate">{activeTopo.name}</span>
                  <ChevronDown size={12} className="shrink-0 text-slate-400" />
                </button>

                {showTopoMenu && (
                  <div className="absolute left-0 top-full mt-1.5 w-64 bg-slate-900 border border-slate-700 rounded-xl shadow-2xl p-1.5 z-50 text-xs space-y-1 animate-in fade-in zoom-in-95 duration-150">
                    <div className="px-2 py-1 text-[10px] font-bold uppercase text-slate-400">
                      Daftar Topologi
                    </div>
                    <div className="max-h-56 overflow-y-auto space-y-0.5">
                      {topologies.map((t) => {
                        const isCur = t.id === activeTopologyId;
                        return (
                          <button
                            key={t.id}
                            type="button"
                            onClick={() => {
                              onSelectTopology?.(t.id);
                              setShowTopoMenu(false);
                            }}
                            className={`w-full flex items-center justify-between gap-2 px-2.5 py-1.5 rounded-lg text-left transition-colors ${
                              isCur
                                ? 'bg-cyan-500/20 text-cyan-200 border border-cyan-500/40'
                                : 'hover:bg-slate-800 text-slate-200 border border-transparent'
                            }`}
                          >
                            <div className="min-w-0">
                              <div className="font-semibold truncate">{t.name}</div>
                              <div className="text-[10px] text-slate-400 truncate">
                                {t.mode === 'all'
                                  ? 'Semua Device LibreNMS'
                                  : `${t.includedDeviceIds?.length || 0} device dipilih`}
                              </div>
                            </div>
                            {isCur && <CheckCircle2 size={13} className="text-cyan-400 shrink-0" />}
                          </button>
                        );
                      })}
                    </div>

                    <div className="my-1 border-t border-slate-800" />

                    {onManageTopology && (
                      <button
                        type="button"
                        onClick={() => {
                          onManageTopology(activeTopo);
                          setShowTopoMenu(false);
                        }}
                        className="w-full flex items-center gap-2 px-2.5 py-1.5 rounded-lg hover:bg-slate-800 text-slate-200 text-left"
                      >
                        <Settings size={13} className="text-cyan-400 shrink-0" />
                        <span>Kelola Device Topologi Ini</span>
                      </button>
                    )}

                    {onCreateTopology && (
                      <button
                        type="button"
                        onClick={() => {
                          onCreateTopology();
                          setShowTopoMenu(false);
                        }}
                        className="w-full flex items-center gap-2 px-2.5 py-1.5 rounded-lg bg-cyan-500/15 hover:bg-cyan-500/25 text-cyan-300 border border-cyan-500/30 text-left font-semibold"
                      >
                        <PlusCircle size={13} className="text-cyan-400 shrink-0" />
                        <span>+ Buat Topologi Baru</span>
                      </button>
                    )}
                  </div>
                )}
              </div>
            </div>
          </div>
        </div>

        {/* Compact Counters (Visible on xl+ without crowding) */}
        <div className="hidden xl:flex items-center gap-1.5 pl-3 border-l border-slate-800 text-[11px]">
          <div className="flex items-center gap-1 bg-slate-800/70 px-2 py-0.5 rounded-md border border-slate-700/70">
            <Layers size={11} className="text-cyan-400" />
            <span className="font-semibold text-white">{stats.totalDevices || 0}</span>
            <span className="text-slate-400">Dev</span>
          </div>

          <div className="flex items-center gap-1 bg-slate-800/70 px-2 py-0.5 rounded-md border border-slate-700/70">
            <Activity size={11} className="text-emerald-400" />
            <span className="font-semibold text-emerald-400">{stats.totalAutoEdges || 0}</span>
            <span className="text-slate-400">Link</span>
          </div>
        </div>
      </div>

      {/* 2. Center: Data Context (Layer Switcher + VLAN Tracer — only on Topology Map) */}
      {showCanvasControls ? (
      <div className="flex items-center gap-2 min-w-0 flex-1 justify-center max-w-2xl">
        {/* 3-Layer Cable Switcher */}
        <div
          className="hidden md:flex items-center bg-slate-950/90 p-0.5 rounded-lg border border-slate-700/80 text-[11px] font-semibold shrink-0"
          role="group"
          aria-label="Layer Link Kabel"
        >
          <button
            type="button"
            onClick={() => onChangeLayer?.('physical')}
            className={`flex items-center gap-1 px-2 py-1 rounded-md transition-all ${
              activeLayer === 'physical'
                ? 'bg-cyan-600 text-white shadow-sm'
                : 'text-slate-400 hover:text-slate-200'
            }`}
            title="Layer Fisik: Hanya menampilkan kabel fisik riil (Auto SFP/Ether + Manual)"
          >
            <Cable size={12} />
            <span>Fisik</span>
          </button>

          <button
            type="button"
            onClick={() => onChangeLayer?.('manual')}
            className={`flex items-center gap-1 px-2 py-1 rounded-md transition-all ${
              activeLayer === 'manual'
                ? 'bg-blue-600 text-white shadow-sm'
                : 'text-slate-400 hover:text-slate-200'
            }`}
            title="Layer Link Manual: Workspace khusus untuk membuat & mengelola kabel manual Anda"
          >
            <Pencil size={11} />
            <span>Manual</span>
            <span className={`text-[9px] px-1 rounded-full ${
              activeLayer === 'manual' ? 'bg-blue-900/80 text-blue-100' : 'bg-slate-800 text-slate-400'
            }`}>
              {manualEdgeCount}
            </span>
          </button>

          <button
            type="button"
            onClick={() => onChangeLayer?.('all')}
            className={`flex items-center gap-1 px-2 py-1 rounded-md transition-all ${
              activeLayer === 'all'
                ? 'bg-purple-600 text-white shadow-sm'
                : 'text-slate-400 hover:text-slate-200'
            }`}
            title="Semua Link: Menampilkan kabel fisik, manual, serta link logis/VLAN"
          >
            <Globe size={12} />
            <span>Semua</span>
          </button>
        </div>

        {/* VLAN Path Tracer Selector */}
        <div className="flex items-center min-w-0 max-w-[220px] sm:max-w-[280px] flex-1">
          <div className="flex items-center gap-1.5 bg-slate-950/90 border border-slate-700 hover:border-cyan-500/60 rounded-lg px-2 sm:px-2.5 py-1 text-xs transition-colors w-full min-w-0">
            <Route size={13} className={selectedVlan ? 'text-cyan-400 animate-pulse shrink-0' : 'text-slate-400 shrink-0'} />
            <span className="hidden lg:inline text-slate-400 font-medium shrink-0 text-[11px]">VLAN:</span>

            <select
              value={selectedVlan || ''}
              onChange={(e) => onSelectVlan(e.target.value || null)}
              className="bg-transparent text-[11px] sm:text-xs font-semibold text-cyan-300 focus:outline-none cursor-pointer truncate flex-1 min-w-0"
            >
              <option value="" className="bg-slate-900 text-slate-200">
                Semua VLAN (Normal)
              </option>
              <optgroup label="Multi-Hop VLANs" className="bg-slate-900 text-slate-400">
                {vlans.filter(v => v.deviceCount > 1).map(v => (
                  <option key={v.id} value={v.id} className="bg-slate-900 text-cyan-300">
                    ⚡ {v.label} ({v.deviceCount} Dev)
                  </option>
                ))}
              </optgroup>
              <optgroup label="Single Device VLANs" className="bg-slate-900 text-slate-400">
                {vlans.filter(v => v.deviceCount <= 1).map(v => (
                  <option key={v.id} value={v.id} className="bg-slate-900 text-slate-300">
                    • {v.label}
                  </option>
                ))}
              </optgroup>
            </select>

            {selectedVlan && (
              <button
                onClick={() => onSelectVlan(null)}
                className="text-slate-400 hover:text-rose-400 p-0.5 shrink-0 transition-colors"
                title="Reset VLAN Tracer"
              >
                <X size={13} />
              </button>
            )}
          </div>
        </div>
      </div>
      ) : (
        <div className="flex-1" />
      )}

      {/* 3. Right: Primary Actions, System Status & Utility Menu */}
      <div className="flex items-center gap-1.5 sm:gap-2 shrink-0">
        {/* Quick Search (Ctrl+K) */}
        {onOpenCommandPalette && (
          <button
            type="button"
            onClick={onOpenCommandPalette}
            className="flex items-center gap-1.5 px-2.5 py-1.5 rounded-lg bg-slate-800/90 hover:bg-slate-700/80 text-slate-300 border border-slate-700 text-xs font-medium transition-colors"
            title="Pencarian Cepat (Ctrl+K): Cari Router, Switch, Port, VLAN, atau Metro-E"
          >
            <Search size={13} className="text-cyan-400" />
            <span className="hidden sm:inline">Cari</span>
            <kbd className="hidden xl:inline-block px-1 py-0.2 rounded bg-slate-900 border border-slate-700 text-[9px] font-mono text-slate-400">
              Ctrl+K
            </kbd>
          </button>
        )}

        {/* Save Layout (only on Topology Map) */}
        {showCanvasControls && (
        <button
          type="button"
          onClick={onSavePositions}
          disabled={saving}
          className={`hidden md:flex items-center gap-1.5 px-2.5 py-1.5 rounded-lg border text-xs font-medium transition-colors disabled:opacity-50 ${
            lastSaved
              ? 'bg-emerald-950/70 text-emerald-300 border-emerald-600/60'
              : 'bg-slate-800/90 hover:bg-slate-700/80 text-slate-200 border-slate-700'
          }`}
          title="Simpan posisi layout saat ini ke server"
        >
          {lastSaved ? (
            <CheckCircle2 size={13} className="text-emerald-400" />
          ) : (
            <Save size={13} className={saving ? 'animate-pulse text-cyan-400' : 'text-slate-300'} />
          )}
          <span>{saving ? 'Menyimpan...' : lastSaved ? 'Tersimpan' : 'Simpan'}</span>
        </button>
        )}

        {/* Live Auto-Polling Status Pill */}
        <button
          type="button"
          onClick={onToggleLivePolling}
          className={`hidden sm:flex items-center gap-1.5 px-2 py-1.5 rounded-lg border text-[11px] font-semibold transition-colors ${
            reconnecting
              ? 'bg-rose-950/70 text-rose-300 border-rose-700/70'
              : cacheMeta?.stale
              ? 'bg-amber-950/70 text-amber-300 border-amber-700/70'
              : livePolling
              ? 'bg-emerald-950/60 text-emerald-300 border-emerald-700/60 hover:bg-emerald-900/50'
              : 'bg-slate-800/90 text-slate-400 border-slate-700 hover:text-slate-200'
          }`}
          title={
            reconnecting
              ? 'Koneksi ke backend terputus sesaat, mencoba ulang...'
              : cacheMeta?.stale
              ? `Menggunakan cache aman (LibreNMS error: ${cacheMeta.lastError || 'timeout'})`
              : livePolling
              ? `Live Auto-Polling aktif (20 detik) • Fetch LibreNMS: ${cacheMeta?.fetchDurationMs ?? '-'}ms. Klik untuk jeda.`
              : 'Live Auto-Polling dijeda. Klik untuk mengaktifkan kembali.'
          }
        >
          <span
            className={`w-2 h-2 rounded-full ${
              reconnecting
                ? 'bg-rose-400 animate-ping'
                : cacheMeta?.stale
                ? 'bg-amber-400'
                : livePolling
                ? 'bg-emerald-400 animate-pulse'
                : 'bg-slate-500'
            }`}
          />
          <span>
            {reconnecting
              ? 'Retry'
              : cacheMeta?.stale
              ? 'Cache'
              : livePolling
              ? 'Live'
              : 'Paused'}
          </span>
        </button>

        {/* Sync LibreNMS Button */}
        <button
          type="button"
          onClick={onRefresh}
          disabled={loading}
          className="flex items-center gap-1.5 px-2.5 sm:px-3 py-1.5 rounded-lg bg-cyan-600 hover:bg-cyan-500 text-white text-xs font-semibold shadow-md shadow-cyan-600/30 transition-all disabled:opacity-50"
          title="Sinkronisasi paksa data terkini dari LibreNMS"
        >
          <RefreshCw size={13} className={loading ? 'animate-spin' : ''} />
          <span className="hidden sm:inline">Sync</span>
        </button>

        {/* Real-Time Alert & Sound Controls */}
        <div className="relative" ref={alertMenuRef}>
          <button
            type="button"
            onClick={() => setShowAlertMenu((v) => !v)}
            className={`relative flex items-center gap-1.5 px-2.5 py-1.5 rounded-lg border text-xs font-semibold transition-colors ${
              !alertConfig.enabled
                ? 'bg-slate-800/80 border-slate-700 text-slate-400'
                : activeAlertCount > 0
                ? 'bg-rose-950/90 border-rose-500/70 text-rose-200 animate-pulse'
                : 'bg-slate-800/90 hover:bg-slate-700/80 border-slate-700 text-slate-200'
            }`}
            title={alertConfig.enabled ? 'Pengaturan Alert Real-Time & Suara' : 'Alert Real-Time Dimatikan'}
          >
            {alertConfig.enabled ? (
              <Bell size={13} className={activeAlertCount > 0 ? 'text-rose-400' : 'text-cyan-400'} />
            ) : (
              <BellOff size={13} className="text-slate-500" />
            )}
            {activeAlertCount > 0 && alertConfig.enabled && (
              <span className="px-1.5 py-0.2 rounded-full bg-rose-600 text-white text-[10px] font-bold">
                {activeAlertCount}
              </span>
            )}
          </button>

          {showAlertMenu && (
            <div className="absolute right-0 top-full mt-1.5 w-60 bg-slate-900 border border-slate-700 rounded-xl shadow-2xl p-2 z-50 text-xs space-y-1.5">
              <div className="px-1.5 py-1 text-[10px] font-bold uppercase tracking-wider text-slate-400">
                Alert Real-Time NOC
              </div>
              <button
                type="button"
                onClick={() => onToggleAlertsEnabled?.()}
                className="w-full flex items-center justify-between px-2.5 py-2 rounded-lg bg-slate-950/70 hover:bg-slate-800 border border-slate-800 text-slate-200"
              >
                <span className="flex items-center gap-2">
                  {alertConfig.enabled ? <Bell size={13} className="text-emerald-400" /> : <BellOff size={13} className="text-rose-400" />}
                  <span>Popup Alert</span>
                </span>
                <span className={`text-[10px] font-bold px-1.5 py-0.5 rounded ${alertConfig.enabled ? 'bg-emerald-500/20 text-emerald-300' : 'bg-rose-500/20 text-rose-300'}`}>
                  {alertConfig.enabled ? 'AKTIF' : 'OFF'}
                </span>
              </button>

              <button
                type="button"
                onClick={() => onToggleAlertSound?.()}
                className="w-full flex items-center justify-between px-2.5 py-2 rounded-lg bg-slate-950/70 hover:bg-slate-800 border border-slate-800 text-slate-200"
              >
                <span className="flex items-center gap-2">
                  {alertConfig.soundEnabled ? <Volume2 size={13} className="text-cyan-400" /> : <VolumeX size={13} className="text-slate-500" />}
                  <span>Suara Alert</span>
                </span>
                <span className={`text-[10px] font-bold px-1.5 py-0.5 rounded ${alertConfig.soundEnabled ? 'bg-cyan-500/20 text-cyan-300' : 'bg-slate-800 text-slate-400'}`}>
                  {alertConfig.soundEnabled ? 'ON' : 'MUTE'}
                </span>
              </button>

              <div className="grid grid-cols-2 gap-1.5 pt-1">
                <button
                  type="button"
                  onClick={() => onTestAlertSound?.()}
                  className="px-2 py-1.5 rounded-lg bg-slate-800 hover:bg-slate-700 text-cyan-300 border border-slate-700 text-[11px] font-semibold"
                >
                  Tes Suara
                </button>
                <button
                  type="button"
                  onClick={() => {
                    onOpenAlertModal?.();
                    setShowAlertMenu(false);
                  }}
                  className="px-2 py-1.5 rounded-lg bg-slate-800 hover:bg-slate-700 text-amber-300 border border-slate-700 text-[11px] font-semibold"
                >
                  Lihat Alert
                </button>
              </div>
              <button
                type="button"
                onClick={() => {
                  onResetAckedAlerts?.();
                  setShowAlertMenu(false);
                }}
                className="w-full px-2 py-1.5 rounded-lg bg-slate-800 hover:bg-slate-700 text-slate-300 border border-slate-700 text-[11px] font-semibold"
              >
                Reset Sudah Dilihat
              </button>
            </div>
          )}
        </div>

        {/* Utility / Tools Menu */}
        <div className="relative" ref={toolsMenuRef}>
          <button
            type="button"
            onClick={() => setShowToolsMenu(!showToolsMenu)}
            className="flex items-center gap-1 px-2.5 py-1.5 rounded-lg bg-slate-800/90 hover:bg-slate-700/80 text-slate-200 border border-slate-700 text-xs font-medium transition-colors"
            title="Menu Pengaturan, Auto-Arrange & Alat Kanvas"
          >
            <SlidersHorizontal size={13} className="text-cyan-400" />
            <span className="hidden sm:inline lg:hidden">Tools</span>
            <ChevronDown size={12} className={`transition-transform duration-200 ${showToolsMenu ? 'rotate-180' : ''}`} />
          </button>

          {showToolsMenu && (
            <div className="absolute right-0 top-full mt-1.5 w-64 bg-slate-900 border border-slate-700 rounded-xl shadow-2xl p-1.5 z-50 text-xs space-y-1 animate-in fade-in zoom-in-95 duration-150 max-h-[82vh] overflow-y-auto">
              {/* Mobile/Tablet Controls (< lg) when Floating CanvasDock is hidden */}
              <div className="lg:hidden space-y-1">
                <div className="md:hidden p-1.5 bg-slate-950/80 rounded-lg border border-slate-800 space-y-1">
                  <div className="text-[10px] font-semibold uppercase text-slate-400 px-1">Layer Link Kabel</div>
                  <div className="grid grid-cols-3 gap-1">
                    <button
                      onClick={() => { onChangeLayer?.('physical'); setShowToolsMenu(false); }}
                      className={`py-1 rounded text-[11px] font-semibold ${activeLayer === 'physical' ? 'bg-cyan-600 text-white' : 'bg-slate-800 text-slate-400'}`}
                    >
                      Fisik
                    </button>
                    <button
                      onClick={() => { onChangeLayer?.('manual'); setShowToolsMenu(false); }}
                      className={`py-1 rounded text-[11px] font-semibold ${activeLayer === 'manual' ? 'bg-blue-600 text-white' : 'bg-slate-800 text-slate-400'}`}
                    >
                      Manual ({manualEdgeCount})
                    </button>
                    <button
                      onClick={() => { onChangeLayer?.('all'); setShowToolsMenu(false); }}
                      className={`py-1 rounded text-[11px] font-semibold ${activeLayer === 'all' ? 'bg-purple-600 text-white' : 'bg-slate-800 text-slate-400'}`}
                    >
                      Semua
                    </button>
                  </div>
                </div>

                <button
                  onClick={() => {
                    onToggleGroupSelect?.();
                    setShowToolsMenu(false);
                  }}
                  className="w-full flex items-center gap-2 px-2.5 py-2 rounded-lg hover:bg-slate-800 text-slate-200 transition-colors text-left"
                >
                  <BoxSelect size={14} className={groupSelectMode ? 'text-cyan-300 shrink-0' : 'text-slate-400 shrink-0'} />
                  <div>
                    <div className="font-semibold text-white">Mode Pilih Grup</div>
                    <div className="text-[10px] text-slate-400">
                      {groupSelectMode ? 'Aktif (Drag kotak seleksi)' : 'Nonaktif (atau Shift+Drag)'}
                    </div>
                  </div>
                </button>

                <button
                  onClick={() => {
                    onOpenManualLinkModal?.();
                    setShowToolsMenu(false);
                  }}
                  className="w-full flex items-center gap-2 px-2.5 py-2 rounded-lg hover:bg-blue-950/60 text-blue-300 transition-colors text-left"
                >
                  <PlusCircle size={14} className="text-blue-400 shrink-0" />
                  <div>
                    <div className="font-semibold text-white">Tambah Link Manual</div>
                    <div className="text-[10px] text-slate-400">Sambungkan port secara manual</div>
                  </div>
                </button>

                <button
                  onClick={() => {
                    onAddConverter();
                    setShowToolsMenu(false);
                  }}
                  className="w-full flex items-center gap-2 px-2.5 py-2 rounded-lg hover:bg-amber-950/60 text-amber-300 transition-colors text-left"
                >
                  <PlusCircle size={14} className="text-amber-400 shrink-0" />
                  <div>
                    <div className="font-semibold text-white">Tambah Converter FO</div>
                    <div className="text-[10px] text-slate-400">Box Media Converter 1G</div>
                  </div>
                </button>

                {onAddMetroCloud && (
                  <div className="space-y-1">
                    <button
                      onClick={() => setShowMobileMetroInput(prev => !prev)}
                      className="w-full flex items-center gap-2 px-2.5 py-2 rounded-lg hover:bg-sky-950/60 text-sky-300 transition-colors text-left"
                    >
                      <Cloud size={14} className="text-sky-400 shrink-0" />
                      <div>
                        <div className="font-semibold text-white">Tambah Mitra Metro-E</div>
                        <div className="text-[10px] text-slate-400">Cloud Transit (Bilqis, dll.)</div>
                      </div>
                    </button>
                    {showMobileMetroInput && (
                      <div className="px-2 pb-1 flex items-center gap-1">
                        <input
                          type="text"
                          value={mobileMetroName}
                          onChange={(e) => setMobileMetroName(e.target.value)}
                          placeholder="Nama Mitra"
                          className="flex-1 bg-slate-950 border border-slate-700 rounded px-2 py-1 text-xs text-white focus:outline-none focus:border-sky-400"
                        />
                        <button
                          type="button"
                          onClick={() => {
                            if (mobileMetroName.trim()) {
                              onAddMetroCloud(mobileMetroName.trim());
                              setShowMobileMetroInput(false);
                              setShowToolsMenu(false);
                            }
                          }}
                          className="px-2 py-1 rounded bg-sky-600 text-white font-semibold text-[11px]"
                        >
                          OK
                        </button>
                      </div>
                    )}
                  </div>
                )}

                <button
                  onClick={() => {
                    onOpenLinkMatrix();
                    setShowToolsMenu(false);
                  }}
                  className="w-full flex items-center gap-2 px-2.5 py-2 rounded-lg hover:bg-slate-800 text-slate-200 transition-colors text-left"
                >
                  <ArrowRightLeft size={14} className="text-cyan-400 shrink-0" />
                  <div>
                    <div className="font-semibold text-white">Daftar Kabel ({edgeCount})</div>
                    <div className="text-[10px] text-slate-400">Pencarian & Telemetri SFP</div>
                  </div>
                </button>

                <button
                  onClick={() => {
                    onToggleViewMode();
                    setShowToolsMenu(false);
                  }}
                  className="w-full flex items-center gap-2 px-2.5 py-2 rounded-lg hover:bg-slate-800 text-slate-200 transition-colors text-left"
                >
                  <LayoutGrid size={14} className="text-cyan-400 shrink-0" />
                  <div>
                    <div className="font-semibold text-white">Mode Tampilan</div>
                    <div className="text-[10px] text-slate-400">
                      Saat ini: {viewMode === 'compact' ? 'Ringkas (NOC)' : 'Detail Port'}
                    </div>
                  </div>
                </button>

                <button
                  onClick={() => {
                    onToggleTrafficHeatmap?.();
                    setShowToolsMenu(false);
                  }}
                  className="w-full flex items-center gap-2 px-2.5 py-2 rounded-lg hover:bg-slate-800 text-slate-200 transition-colors text-left"
                >
                  <Flame size={14} className={showTrafficHeatmap ? 'text-orange-400 shrink-0' : 'text-slate-400 shrink-0'} />
                  <div>
                    <div className="font-semibold text-white">Heatmap Trafik</div>
                    <div className="text-[10px] text-slate-400">
                      {showTrafficHeatmap ? 'Aktif: Utilisasi Kapasitas' : 'Nonaktif (Standar Media)'}
                    </div>
                  </div>
                </button>

                <button
                  onClick={() => {
                    onToggleEdgeRouting?.();
                    setShowToolsMenu(false);
                  }}
                  className="w-full flex items-center gap-2 px-2.5 py-2 rounded-lg hover:bg-slate-800 text-slate-200 transition-colors text-left"
                >
                  <Spline size={14} className={edgeRoutingMode === 'curve' ? 'text-cyan-400 shrink-0' : 'text-slate-400 shrink-0'} />
                  <div>
                    <div className="font-semibold text-white">Model Jalur Kabel</div>
                    <div className="text-[10px] text-slate-400">
                      Saat ini: {edgeRoutingMode === 'curve' ? 'Curve (Bezier Halus)' : 'Siku (Orthogonal)'}
                    </div>
                  </div>
                </button>

                <div className="my-1 border-t border-slate-800" />
              </div>

              {/* Utility Actions (Always in this menu) */}
              {onOpenIpam && (
                <button
                  onClick={() => {
                    onOpenIpam();
                    setShowToolsMenu(false);
                  }}
                  className="lg:hidden w-full flex items-center gap-2 px-2.5 py-2 rounded-lg hover:bg-emerald-950/60 text-emerald-300 transition-colors text-left"
                >
                  <Network size={14} className="text-emerald-400 shrink-0" />
                  <div>
                    <div className="font-semibold text-white">IPAM (Subnet &amp; IP)</div>
                    <div className="text-[10px] text-slate-400">Alokasi, Konflik &amp; Blok IP</div>
                  </div>
                </button>
              )}

              {onOpenIncidentHistory && (
                <button
                  onClick={() => {
                    onOpenIncidentHistory();
                    setShowToolsMenu(false);
                  }}
                  className="w-full flex items-center gap-2 px-2.5 py-2 rounded-lg hover:bg-amber-950/60 text-amber-300 transition-colors text-left"
                >
                  <History size={14} className="text-amber-400 shrink-0" />
                  <div>
                    <div className="font-semibold text-white">Riwayat Insiden (24J)</div>
                    <div className="text-[10px] text-slate-400">Timeline UP/DOWN & Flapping</div>
                  </div>
                </button>
              )}

              <button
                onClick={() => {
                  onAutoArrange('vertical');
                  setShowToolsMenu(false);
                }}
                className="w-full flex items-center gap-2 px-2.5 py-2 rounded-lg hover:bg-indigo-950/60 text-indigo-300 transition-colors text-left"
              >
                <Layers size={14} className="text-indigo-400 shrink-0" />
                <div>
                  <div className="font-semibold text-white">Auto-Arrange (Atas → Bawah)</div>
                  <div className="text-[10px] text-slate-400">Susun vertikal Core → Dist → Access</div>
                </div>
              </button>

              <button
                onClick={() => {
                  onAutoArrange('horizontal');
                  setShowToolsMenu(false);
                }}
                className="w-full flex items-center gap-2 px-2.5 py-2 rounded-lg hover:bg-cyan-950/60 text-cyan-300 transition-colors text-left"
              >
                <ArrowRightLeft size={14} className="text-cyan-400 shrink-0" />
                <div>
                  <div className="font-semibold text-white">Auto-Arrange (Melebar Kiri → Kanan)</div>
                  <div className="text-[10px] text-slate-400">Susun horizontal Core → Dist → Access</div>
                </div>
              </button>

              <button
                onClick={() => {
                  onToggleHidePing();
                  setShowToolsMenu(false);
                }}
                className="w-full flex items-center gap-2 px-2.5 py-2 rounded-lg hover:bg-slate-800 text-slate-200 transition-colors text-left"
              >
                <Globe size={14} className={hidePingProbes ? 'text-slate-400 shrink-0' : 'text-amber-400 shrink-0'} />
                <div>
                  <div className="font-semibold text-white">Filter Probe Ping</div>
                  <div className="text-[10px] text-slate-400">
                    {hidePingProbes ? 'Disembunyikan (Infra Saja)' : 'Ditampilkan (+Ping)'}
                  </div>
                </div>
              </button>

              <button
                onClick={() => {
                  onSavePositions();
                  setShowToolsMenu(false);
                }}
                disabled={saving}
                className="md:hidden w-full flex items-center gap-2 px-2.5 py-2 rounded-lg hover:bg-slate-800 text-slate-200 transition-colors text-left"
              >
                <Save size={14} className="text-emerald-400 shrink-0" />
                <div>
                  <div className="font-semibold text-white">Simpan Posisi Layout</div>
                  <div className="text-[10px] text-slate-400">Permanen di database</div>
                </div>
              </button>

              <div className="my-1 border-t border-slate-800" />

              {onEnterKiosk && (
                <button
                  onClick={() => {
                    onEnterKiosk();
                    setShowToolsMenu(false);
                  }}
                  className="w-full flex items-center gap-2 px-2.5 py-2 rounded-lg hover:bg-cyan-950/60 text-cyan-300 transition-colors text-left"
                >
                  <Monitor size={14} className="text-cyan-400 shrink-0" />
                  <div>
                    <div className="font-semibold text-white">Mode NOC Wall / TV</div>
                    <div className="text-[10px] text-slate-400">Layar penuh tanpa toolbar (Esc keluar)</div>
                  </div>
                </button>
              )}

              {onExportPng && (
                <button
                  onClick={() => {
                    onExportPng();
                    setShowToolsMenu(false);
                  }}
                  className="w-full flex items-center gap-2 px-2.5 py-2 rounded-lg hover:bg-slate-800 text-slate-200 transition-colors text-left"
                >
                  <ImageDown size={14} className="text-emerald-400 shrink-0" />
                  <div>
                    <div className="font-semibold text-white">Ekspor Gambar (PNG)</div>
                    <div className="text-[10px] text-slate-400">Unduh snapshot topologi kanvas</div>
                  </div>
                </button>
              )}

              {(onBackupJson || onRestoreJson) && (
                <div className="grid grid-cols-2 gap-1 pt-0.5">
                  {onBackupJson && (
                    <button
                      type="button"
                      onClick={() => {
                        onBackupJson();
                        setShowToolsMenu(false);
                      }}
                      className="flex items-center justify-center gap-1.5 px-2 py-1.5 rounded-lg bg-slate-800 hover:bg-slate-700 text-slate-200 border border-slate-700 text-[11px] font-semibold"
                      title="Unduh backup konfigurasi JSON"
                    >
                      <Download size={12} className="text-cyan-400" />
                      <span>Backup</span>
                    </button>
                  )}
                  {onRestoreJson && (
                    <button
                      type="button"
                      onClick={() => restoreInputRef.current?.click()}
                      className="flex items-center justify-center gap-1.5 px-2 py-1.5 rounded-lg bg-slate-800 hover:bg-slate-700 text-slate-200 border border-slate-700 text-[11px] font-semibold"
                      title="Pulihkan konfigurasi dari file backup JSON"
                    >
                      <Upload size={12} className="text-amber-400" />
                      <span>Restore</span>
                    </button>
                  )}
                </div>
              )}

              <input
                ref={restoreInputRef}
                type="file"
                accept="application/json,.json"
                className="hidden"
                onChange={(e) => {
                  const file = e.target.files?.[0];
                  if (file && onRestoreJson) {
                    onRestoreJson(file);
                  }
                  e.target.value = '';
                  setShowToolsMenu(false);
                }}
              />

              <div className="my-1 border-t border-slate-800" />

              <button
                onClick={() => {
                  onOpenSettings();
                  setShowToolsMenu(false);
                }}
                className="w-full flex items-center gap-2 px-2.5 py-2 rounded-lg hover:bg-slate-800 text-slate-200 transition-colors text-left"
              >
                <Settings size={14} className="text-cyan-400 shrink-0" />
                <div>
                  <div className="font-semibold text-white">Pengaturan LibreNMS</div>
                  <div className="text-[10px] text-slate-400">Konfigurasi URL & API Token</div>
                </div>
              </button>
            </div>
          )}
        </div>
      </div>
    </header>
  );
};
