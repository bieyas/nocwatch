import React, { useState } from 'react';
import {
  X,
  Radio,
  Cable,
  Zap,
  Wifi,
  Cloud,
  Copy,
  Check,
  Maximize2,
  Minimize2,
  Route,
  CheckCircle2,
  Trash2,
  Pencil,
  AlertTriangle,
  WifiOff,
  PauseCircle,
  GitCommitHorizontal,
  RotateCcw,
  ShieldAlert,
  EyeOff,
  Activity,
  RefreshCw,
  Wrench,
  SlidersHorizontal,
  Info,
} from 'lucide-react';

function formatTraffic(bytesPerSec = 0) {
  const bps = Number(bytesPerSec || 0) * 8;
  if (bps >= 1e9) return `${(bps / 1e9).toFixed(2)} Gbps`;
  if (bps >= 1e6) return `${(bps / 1e6).toFixed(1)} Mbps`;
  if (bps >= 1e3) return `${Math.round(bps / 1e3)} Kbps`;
  return `${Math.round(bps)} bps`;
}

function formatSpeed(ifSpeed = 0) {
  const sp = Number(ifSpeed || 0);
  if (sp >= 1e9) return `${Math.round(sp / 1e9)}G`;
  if (sp >= 1e6) return `${Math.round(sp / 1e6)}M`;
  return '';
}

export const LinkInspectorHUD = ({
  edge,
  nodes = [],
  onClose,
  onFocusLink,
  onSelectVlan,
  selectedVlan,
  onDeleteManualEdge,
  onEditManualEdge,
  onUpdateEdgeOverride,
  onSimulateBlast,
}) => {
  const [activeTab, setActiveTab] = useState('info'); // 'info' | 'graph' | 'controls'
  const [minimized, setMinimized] = useState(false);
  const [copiedTicket, setCopiedTicket] = useState(false);
  const [editingMetro, setEditingMetro] = useState(false);
  const [draftProvider, setDraftProvider] = useState('Bilqis');
  const [draftCid, setDraftCid] = useState('');
  const [draftCir, setDraftCir] = useState('');
  const [graphRange, setGraphRange] = useState('24h');
  const [graphEnd, setGraphEnd] = useState('source');
  const [graphTick, setGraphTick] = useState(0);
  const [graphError, setGraphError] = useState(false);
  const [editingMaint, setEditingMaint] = useState(false);
  const [draftMaintNote, setDraftMaintNote] = useState('');

  if (!edge) return null;

  const { source, target, data = {} } = edge;

  const {
    protocol = 'LLDP',
    sourceLabel = 'port',
    targetLabel = 'port',
    isManual = false,
    vlans = [],
    isOptical = false,
    opticalData = null,
    mediaType = 'copper',
    metroProvider = '',
    circuitId = '',
    committedMbps = null,
    vlanTransport = '',
    verifiedPhysical = false,
    maintenanceMode = false,
    maintenanceNote = '',
    label = '',
    notes = '',
    healthStatus = 'online',
    healthSummary = '',
    healthReasons = [],
    sourcePortStatus = null,
    targetPortStatus = null,
    sourcePortMetrics = null,
    targetPortMetrics = null,
    traffic = null,
  } = data;

  const sourceNode = nodes.find((n) => n.id === source);
  const targetNode = nodes.find((n) => n.id === target);

  const sourceDevName = sourceNode?.data?.sysName || sourceNode?.data?.label || source;
  const targetDevName = targetNode?.data?.sysName || targetNode?.data?.label || target;

  const sourcePortId =
    sourcePortMetrics?.port_id ||
    (edge.sourceHandle?.startsWith('port-') ? edge.sourceHandle.replace('port-', '') : null);
  const targetPortId =
    targetPortMetrics?.port_id ||
    (edge.targetHandle?.startsWith('port-') ? edge.targetHandle.replace('port-', '') : null);
  const activeGraphPortId =
    graphEnd === 'target' ? targetPortId || sourcePortId : sourcePortId || targetPortId;

  const titleText = label
    ? label
    : mediaType === 'metro-e'
    ? `Metro-E${metroProvider ? ` · ${metroProvider}` : ''}`
    : isManual
    ? mediaType === 'wireless'
      ? 'Link Manual Wireless / Radio'
      : isOptical
      ? 'Link Manual Fiber Optic'
      : 'Kabel Manual Patch (UTP)'
    : isOptical
    ? 'Link Fiber Optic (SFP)'
    : 'Trunk Link Otomatis';

  const handleCopyVendorTicket = async () => {
    const statusLabel =
      healthStatus === 'offline' ? 'PUTUS / DOWN' : healthStatus === 'degraded' ? 'DEGRADASI' : 'ONLINE';
    const text = [
      `[FastKHO NOC] Laporan Sirkuit Metro-E`,
      `Mitra: ${metroProvider || '-'}`,
      `Circuit ID / SID: ${circuitId || '-'}`,
      `Ruas: ${sourceDevName} (${sourceLabel}) <-> ${targetDevName} (${targetLabel})`,
      committedMbps ? `Kapasitas Kontrak (CIR): ${committedMbps} Mbps` : null,
      vlanTransport ? `VLAN Transport: ${vlanTransport}` : null,
      `Status Link: ${statusLabel}${healthSummary ? ` (${healthSummary})` : ''}`,
      `Waktu Cek: ${new Date().toLocaleString('id-ID')}`,
    ]
      .filter(Boolean)
      .join('\n');
    let copied = false;
    try {
      if (window.isSecureContext && navigator.clipboard?.writeText) {
        await navigator.clipboard.writeText(text);
        copied = true;
      }
    } catch {
      copied = false;
    }
    if (!copied) {
      try {
        const ta = document.createElement('textarea');
        ta.value = text;
        ta.setAttribute('readonly', '');
        ta.style.position = 'fixed';
        ta.style.top = '-9999px';
        document.body.appendChild(ta);
        ta.select();
        copied = document.execCommand('copy');
        document.body.removeChild(ta);
      } catch {
        copied = false;
      }
    }
    if (copied) {
      setCopiedTicket(true);
      setTimeout(() => setCopiedTicket(false), 2000);
    }
  };

  // Compact Minimized Pill Mode
  if (minimized) {
    return (
      <div className="fixed bottom-4 right-4 z-40 max-w-[92vw] sm:max-w-md bg-slate-900/95 border border-cyan-500/70 rounded-2xl shadow-2xl backdrop-blur-md px-3 py-2 flex items-center gap-2.5 text-xs text-slate-200 select-none">
        <span
          className={`w-2 h-2 rounded-full shrink-0 ${
            healthStatus === 'offline'
              ? 'bg-rose-500'
              : healthStatus === 'degraded'
              ? 'bg-amber-400'
              : 'bg-emerald-400'
          }`}
        />
        <div className="min-w-0 flex-1 truncate font-mono text-[11px]">
          <span className="font-bold text-white">{sourceDevName}</span>
          <span className="text-emerald-300">:{sourceLabel}</span>
          <span className="text-slate-500 mx-1">↔</span>
          <span className="font-bold text-white">{targetDevName}</span>
          <span className="text-cyan-300">:{targetLabel}</span>
          {traffic?.utilizationPct != null && (
            <span className="text-slate-400 ml-2">• {traffic.utilizationPct}%</span>
          )}
        </div>
        <button
          type="button"
          onClick={() => setMinimized(false)}
          className="p-1 rounded-lg bg-slate-800 hover:bg-slate-700 text-cyan-300 border border-slate-700"
          title="Perluas Panel Inspektor"
        >
          <Maximize2 size={13} />
        </button>
        <button
          type="button"
          onClick={onClose}
          className="p-1 rounded-lg text-slate-400 hover:text-white hover:bg-slate-800"
          title="Tutup (Esc)"
        >
          <X size={14} />
        </button>
      </div>
    );
  }

  return (
    <aside className="fixed top-16 right-3 bottom-4 z-40 w-[92vw] sm:w-[380px] bg-slate-900/95 border border-cyan-500/70 rounded-2xl shadow-2xl backdrop-blur-md flex flex-col overflow-hidden text-xs text-slate-200 ring-1 ring-cyan-500/20 select-none animate-in slide-in-from-right duration-200">
      {/* Drawer Header */}
      <div className="px-3.5 py-3 border-b border-slate-800 flex items-start justify-between gap-2 bg-slate-950/60 shrink-0">
        <div className="flex items-start gap-2.5 min-w-0">
          <div
            className={`w-7 h-7 rounded-lg flex items-center justify-center shrink-0 mt-0.5 ${
              mediaType === 'metro-e'
                ? 'bg-sky-500/20 text-sky-300 border border-sky-400/50'
                : mediaType === 'wireless'
                ? 'bg-purple-500/20 text-purple-400 border border-purple-500/40'
                : isOptical
                ? 'bg-amber-500/20 text-amber-400 border border-amber-500/40'
                : isManual
                ? 'bg-blue-500/20 text-blue-400 border border-blue-500/40'
                : 'bg-emerald-500/20 text-emerald-400 border border-emerald-500/40'
            }`}
          >
            {mediaType === 'metro-e' ? (
              <Cloud size={15} />
            ) : mediaType === 'wireless' ? (
              <Wifi size={15} />
            ) : isOptical ? (
              <Radio size={15} />
            ) : isManual ? (
              <Cable size={15} />
            ) : (
              <Zap size={15} />
            )}
          </div>

          <div className="min-w-0">
            <h3 className="font-bold text-sm text-white truncate">{titleText}</h3>
            <div className="flex items-center gap-1.5 flex-wrap mt-0.5">
              <span className="text-[10px] font-mono uppercase px-1.5 py-0.2 rounded bg-slate-800 text-cyan-300 border border-slate-700">
                {isManual ? `MANUAL · ${mediaType.toUpperCase()}` : protocol}
              </span>
              {!isManual && (verifiedPhysical || mediaType === 'metro-e') && (
                <span className="text-[9px] font-bold uppercase px-1.5 py-0.2 rounded bg-emerald-950/80 text-emerald-300 border border-emerald-700/60">
                  Terverifikasi ✓
                </span>
              )}
            </div>
          </div>
        </div>

        <div className="flex items-center gap-1 shrink-0">
          {onFocusLink && (
            <button
              type="button"
              onClick={() => onFocusLink(edge)}
              className="p-1.5 rounded-lg bg-slate-800 hover:bg-slate-700 text-cyan-300 border border-slate-700"
              title="Pusatkan peta ke link ini"
            >
              <Maximize2 size={13} />
            </button>
          )}
          <button
            type="button"
            onClick={() => setMinimized(true)}
            className="p-1.5 rounded-lg bg-slate-800 hover:bg-slate-700 text-slate-300 border border-slate-700"
            title="Perkecil jadi 1 baris"
          >
            <Minimize2 size={13} />
          </button>
          <button
            type="button"
            onClick={onClose}
            className="p-1.5 rounded-lg text-slate-400 hover:text-white hover:bg-slate-800"
            title="Tutup (Esc)"
          >
            <X size={15} />
          </button>
        </div>
      </div>

      {/* 3-Tab Switcher */}
      <div className="grid grid-cols-3 gap-1 p-1.5 bg-slate-950/80 border-b border-slate-800 shrink-0">
        {[
          { id: 'info', label: 'Info', icon: Info },
          { id: 'graph', label: 'Grafik', icon: Activity },
          { id: 'controls', label: 'Kontrol', icon: SlidersHorizontal },
        ].map((t) => {
          const Icon = t.icon;
          const active = activeTab === t.id;
          return (
            <button
              key={t.id}
              type="button"
              onClick={() => {
                if (t.id === 'graph') setGraphError(false);
                setActiveTab(t.id);
              }}
              className={`py-1.5 rounded-xl text-[11px] font-semibold flex items-center justify-center gap-1.5 transition ${
                active
                  ? 'bg-cyan-500/20 text-cyan-200 border border-cyan-500/40'
                  : 'text-slate-400 hover:text-slate-200 hover:bg-slate-900 border border-transparent'
              }`}
            >
              <Icon size={12} />
              <span>{t.label}</span>
            </button>
          );
        })}
      </div>

      {/* Scrollable Tab Body */}
      <div className="flex-1 overflow-y-auto p-3.5 space-y-3">
        {/* TAB 1: INFO */}
        {activeTab === 'info' && (
          <>
            {notes && (
              <div className="px-2.5 py-1.5 rounded-lg bg-slate-950/70 border border-slate-800 text-[11px] text-slate-300">
                {notes}
              </div>
            )}

            {healthStatus !== 'online' && (
              <div
                className={`px-3 py-2 rounded-xl border text-[11px] flex items-start gap-2 ${
                  healthStatus === 'offline'
                    ? 'bg-rose-950/70 border-rose-700/80 text-rose-200'
                    : healthStatus === 'degraded'
                    ? 'bg-amber-950/70 border-orange-600/80 text-amber-200'
                    : 'bg-slate-800/80 border-slate-700 text-slate-300'
                }`}
              >
                {healthStatus === 'offline' ? (
                  <WifiOff size={15} className="text-rose-400 shrink-0 mt-0.5" />
                ) : healthStatus === 'degraded' ? (
                  <AlertTriangle size={15} className="text-orange-400 shrink-0 mt-0.5" />
                ) : (
                  <PauseCircle size={15} className="text-slate-400 shrink-0 mt-0.5" />
                )}
                <div className="min-w-0 flex-1">
                  <div className="font-bold uppercase tracking-wider text-[10px]">
                    {healthStatus === 'offline'
                      ? 'Kabel Putus / Offline'
                      : healthStatus === 'degraded'
                      ? 'Peringatan Degradasi Kualitas Link'
                      : 'Port Admin Down'}
                  </div>
                  <ul className="mt-0.5 space-y-0.5 text-[11px]">
                    {(healthReasons || []).map((reason, idx) => (
                      <li key={idx}>• {reason}</li>
                    ))}
                  </ul>
                </div>
              </div>
            )}

            {maintenanceMode && (
              <div className="px-2.5 py-1.5 rounded-lg bg-amber-950/60 border border-amber-600/50 text-amber-200 text-[11px] flex items-center gap-1.5">
                <Wrench size={12} className="text-amber-400 shrink-0" />
                <span>
                  <strong>Maintenance:</strong> {maintenanceNote || 'Sedang dalam pemeliharaan NOC'}
                </span>
              </div>
            )}

            {/* Endpoints A & B */}
            <div className="space-y-2">
              <div className="bg-slate-950/80 border border-slate-800 rounded-xl p-2.5 space-y-1.5">
                <div className="flex items-center justify-between gap-2">
                  <div className="min-w-0">
                    <span className="text-[9px] uppercase font-bold text-slate-500 tracking-wider flex items-center gap-1.5">
                      Perangkat A
                      {sourcePortStatus && (
                        <span
                          className={`w-1.5 h-1.5 rounded-full ${
                            sourcePortStatus === 'up' ? 'bg-emerald-400' : 'bg-rose-500'
                          }`}
                        />
                      )}
                    </span>
                    <div className="font-bold text-white text-xs truncate" title={sourceDevName}>
                      {sourceDevName}
                    </div>
                  </div>
                  <span className="px-2 py-1 rounded bg-emerald-950/80 border border-emerald-600/50 text-emerald-300 font-mono text-[11px] font-bold shrink-0">
                    {sourceLabel}
                  </span>
                </div>
                {sourcePortMetrics && (
                  <div className="text-[10px] font-mono text-slate-400 flex items-center justify-between pt-1 border-t border-slate-800/70">
                    <span>
                      {formatSpeed(sourcePortMetrics.ifSpeed) || '-'} · ↓ {formatTraffic(sourcePortMetrics.ifInOctets_rate)} / ↑{' '}
                      {formatTraffic(sourcePortMetrics.ifOutOctets_rate)}
                    </span>
                    {(sourcePortMetrics.ifInErrors_rate > 0 || sourcePortMetrics.ifOutErrors_rate > 0) && (
                      <span className="text-orange-400 font-bold">
                        ERR {sourcePortMetrics.ifInErrors_rate}/{sourcePortMetrics.ifOutErrors_rate}
                      </span>
                    )}
                  </div>
                )}
              </div>

              <div className="bg-slate-950/80 border border-slate-800 rounded-xl p-2.5 space-y-1.5">
                <div className="flex items-center justify-between gap-2">
                  <div className="min-w-0">
                    <span className="text-[9px] uppercase font-bold text-slate-500 tracking-wider flex items-center gap-1.5">
                      Perangkat B
                      {targetPortStatus && (
                        <span
                          className={`w-1.5 h-1.5 rounded-full ${
                            targetPortStatus === 'up' ? 'bg-emerald-400' : 'bg-rose-500'
                          }`}
                        />
                      )}
                    </span>
                    <div className="font-bold text-white text-xs truncate" title={targetDevName}>
                      {targetDevName}
                    </div>
                  </div>
                  <span className="px-2 py-1 rounded bg-cyan-950/80 border border-cyan-600/50 text-cyan-300 font-mono text-[11px] font-bold shrink-0">
                    {targetLabel}
                  </span>
                </div>
                {targetPortMetrics && (
                  <div className="text-[10px] font-mono text-slate-400 flex items-center justify-between pt-1 border-t border-slate-800/70">
                    <span>
                      {formatSpeed(targetPortMetrics.ifSpeed) || '-'} · ↓ {formatTraffic(targetPortMetrics.ifInOctets_rate)} / ↑{' '}
                      {formatTraffic(targetPortMetrics.ifOutOctets_rate)}
                    </span>
                    {(targetPortMetrics.ifInErrors_rate > 0 || targetPortMetrics.ifOutErrors_rate > 0) && (
                      <span className="text-orange-400 font-bold">
                        ERR {targetPortMetrics.ifInErrors_rate}/{targetPortMetrics.ifOutErrors_rate}
                      </span>
                    )}
                  </div>
                )}
              </div>
            </div>

            {/* Utilization Bar */}
            {traffic && traffic.capacityBps > 0 && (
              <div className="bg-slate-950/70 border border-slate-800 rounded-xl px-3 py-2 space-y-1">
                <div className="flex items-center justify-between text-[11px] font-mono">
                  <span className="text-slate-400 font-sans font-semibold">Utilisasi Jalur</span>
                  <span
                    className={`font-bold ${
                      traffic.trafficTier === 'saturated'
                        ? 'text-pink-400'
                        : traffic.trafficTier === 'high'
                        ? 'text-orange-400'
                        : traffic.trafficTier === 'moderate'
                        ? 'text-yellow-300'
                        : 'text-emerald-300'
                    }`}
                  >
                    {traffic.utilizationPct}% ({formatTraffic(traffic.peakBps / 8)} / {formatSpeed(traffic.capacityBps)})
                  </span>
                </div>
                <div className="w-full h-1.5 bg-slate-800 rounded-full overflow-hidden">
                  <div
                    className={`h-full rounded-full transition-all duration-300 ${
                      traffic.trafficTier === 'saturated'
                        ? 'bg-pink-500'
                        : traffic.trafficTier === 'high'
                        ? 'bg-orange-500'
                        : traffic.trafficTier === 'moderate'
                        ? 'bg-yellow-400'
                        : 'bg-emerald-500'
                    }`}
                    style={{ width: `${Math.min(100, Math.max(2, traffic.utilizationPct))}%` }}
                  />
                </div>
              </div>
            )}

            {/* Optical DDM or Media Info */}
            {opticalData && (opticalData.rxPower != null || opticalData.txPower != null) ? (
              <div className="flex items-center justify-between gap-2 bg-slate-950/70 px-3 py-2 rounded-xl border border-slate-800 text-[11px] font-mono">
                <div className="flex items-center gap-1.5 text-slate-400 font-sans">
                  <Radio size={13} className="text-amber-400 shrink-0" />
                  <span>Optik SFP</span>
                </div>
                <div className="flex items-center gap-2 flex-wrap justify-end">
                  {opticalData.txPower != null && (
                    <span>
                      TX <strong className="text-cyan-300">{opticalData.txPower} dBm</strong>
                    </span>
                  )}
                  {opticalData.rxPower != null && (
                    <span
                      className={`px-1.5 py-0.2 rounded font-bold ${
                        opticalData.opticalStatus === 'critical'
                          ? 'bg-rose-950 text-rose-300 border border-rose-800'
                          : opticalData.opticalStatus === 'warning'
                          ? 'bg-amber-950 text-amber-300 border border-amber-800'
                          : 'bg-emerald-950 text-emerald-300 border border-emerald-800'
                      }`}
                    >
                      RX {opticalData.rxPower} dBm
                    </span>
                  )}
                  {opticalData.temperature != null && (
                    <span className="text-slate-300">{opticalData.temperature}°C</span>
                  )}
                  {opticalData.voltage != null && (
                    <span className="text-slate-400">{opticalData.voltage}V</span>
                  )}
                  {opticalData.rxLoss && (
                    <span className="px-1.5 py-0.2 rounded bg-rose-950 text-rose-300 border border-rose-700 font-bold">
                      LOS
                    </span>
                  )}
                </div>
              </div>
            ) : (
              <div className="bg-slate-950/70 px-3 py-2 rounded-xl border border-slate-800 flex items-center justify-between gap-2 text-[11px]">
                <div className="flex items-center gap-1.5 text-slate-300 flex-wrap">
                  {mediaType === 'metro-e' ? (
                    <>
                      <Cloud size={13} className="text-sky-400 shrink-0" />
                      <span className="text-sky-200 font-semibold">
                        Metro-E{metroProvider ? ` • ${metroProvider}` : ''}
                      </span>
                      {circuitId && (
                        <span className="px-1.5 py-0.2 rounded bg-sky-950/80 border border-sky-700/60 text-sky-300 font-mono text-[10px]">
                          SID: {circuitId}
                        </span>
                      )}
                      {committedMbps && (
                        <span className="px-1.5 py-0.2 rounded bg-slate-800 border border-slate-700 text-slate-200 font-mono text-[10px]">
                          CIR {committedMbps >= 1000 ? `${committedMbps / 1000}G` : `${committedMbps}M`}
                        </span>
                      )}
                    </>
                  ) : (
                    <>
                      <CheckCircle2 size={13} className="text-emerald-400" />
                      <span>
                        {mediaType === 'wireless'
                          ? 'Link Wireless / Radio PtP'
                          : mediaType === 'fiber'
                          ? 'Kabel Fiber Optic'
                          : 'Kabel Tembaga Cat6 / UTP'}
                      </span>
                    </>
                  )}
                </div>

                {(mediaType === 'metro-e' || healthStatus !== 'online') && (
                  <button
                    type="button"
                    onClick={handleCopyVendorTicket}
                    className="flex items-center gap-1 px-2 py-0.5 rounded bg-sky-950/70 hover:bg-sky-900 text-sky-300 border border-sky-700/60 text-[10px] font-semibold shrink-0"
                  >
                    {copiedTicket ? <Check size={10} className="text-emerald-400" /> : <Copy size={10} />}
                    <span>{copiedTicket ? 'Tersalin!' : 'Salin Tiket'}</span>
                  </button>
                )}
              </div>
            )}

            {/* VLAN Trunk Trace */}
            {vlans && vlans.length > 0 && (
              <div className="space-y-1.5 pt-1 border-t border-slate-800/80">
                <div className="text-slate-400 text-[11px] font-semibold flex items-center gap-1">
                  <Route size={12} className="text-purple-400" />
                  <span>VLAN Trunk ({vlans.length})</span>
                </div>
                <div className="flex items-center gap-1 flex-wrap">
                  {vlans.map((v) => (
                    <button
                      key={v}
                      type="button"
                      onClick={() => onSelectVlan && onSelectVlan(selectedVlan === v ? null : v)}
                      className={`px-1.5 py-0.5 rounded text-[10px] font-mono font-semibold transition-all border ${
                        selectedVlan === v
                          ? 'bg-cyan-400 text-slate-950 border-cyan-300 shadow-[0_0_8px_#06b6d4]'
                          : 'bg-purple-950/70 text-purple-300 hover:bg-purple-900 border-purple-800/60'
                      }`}
                    >
                      VLAN {v}
                    </button>
                  ))}
                </div>
              </div>
            )}
          </>
        )}

        {/* TAB 2: GRAFIK LIBRENMS */}
        {activeTab === 'graph' && (
          <div className="space-y-2.5">
            {!activeGraphPortId ? (
              <div className="p-6 text-center text-slate-400 bg-slate-950/70 border border-slate-800 rounded-xl">
                Port ID LibreNMS tidak tersedia untuk link ini.
              </div>
            ) : (
              <>
                <div className="flex items-center justify-between gap-2 flex-wrap">
                  {sourcePortId && targetPortId ? (
                    <select
                      value={graphEnd}
                      onChange={(e) => {
                        setGraphError(false);
                        setGraphEnd(e.target.value);
                      }}
                      className="flex-1 min-w-[140px] px-2 py-1 rounded-lg bg-slate-950 border border-slate-700 text-[11px] text-slate-200 focus:outline-none"
                    >
                      <option value="source">
                        {sourceDevName}:{sourceLabel}
                      </option>
                      <option value="target">
                        {targetDevName}:{targetLabel}
                      </option>
                    </select>
                  ) : (
                    <span className="text-[11px] font-mono text-cyan-300">Port #{activeGraphPortId}</span>
                  )}

                  <div className="flex items-center gap-1">
                    {['6h', '24h', '7d'].map((r) => (
                      <button
                        key={r}
                        type="button"
                        onClick={() => {
                          setGraphError(false);
                          setGraphRange(r);
                        }}
                        className={`px-2 py-1 rounded-lg text-[10px] font-mono border transition ${
                          graphRange === r
                            ? 'bg-cyan-500/25 text-cyan-200 border-cyan-500/60'
                            : 'bg-slate-950 text-slate-400 border-slate-800 hover:text-slate-200'
                        }`}
                      >
                        {r}
                      </button>
                    ))}
                    <button
                      type="button"
                      onClick={() => {
                        setGraphError(false);
                        setGraphTick((t) => t + 1);
                      }}
                      className="p-1.5 rounded-lg bg-slate-950 text-slate-400 hover:text-cyan-300 border border-slate-800"
                      title="Refresh grafik"
                    >
                      <RefreshCw size={11} />
                    </button>
                  </div>
                </div>

                <div className="rounded-xl overflow-hidden border border-slate-800 bg-slate-950/90 p-1.5">
                  {graphError ? (
                    <div className="py-6 text-center text-[11px] text-slate-400">
                      Grafik LibreNMS untuk port #{activeGraphPortId} tidak tersedia saat ini.
                    </div>
                  ) : (
                    <img
                      src={`/api/topology/ports/${encodeURIComponent(activeGraphPortId)}/graph?range=${graphRange}&t=${graphTick}`}
                      alt={`Grafik Trafik Port ${activeGraphPortId}`}
                      className="w-full h-auto rounded-lg"
                      style={{ filter: 'invert(0.92) hue-rotate(180deg) contrast(1.08)' }}
                      onError={() => setGraphError(true)}
                    />
                  )}
                </div>
              </>
            )}
          </div>
        )}

        {/* TAB 3: KONTROL & EDIT */}
        {activeTab === 'controls' && (
          <div className="space-y-3">
            {/* Routing & Waypoints */}
            {onUpdateEdgeOverride && (
              <div className="p-3 rounded-xl bg-slate-950/70 border border-slate-800 space-y-2">
                <div className="text-[11px] font-semibold text-slate-300">Gaya Jalur &amp; Tekukan Kabel</div>
                <div className="flex items-center gap-1.5 flex-wrap">
                  <div className="flex items-center bg-slate-900 p-0.5 rounded-lg border border-slate-700 text-[11px] font-semibold">
                    {[
                      { id: null, label: 'Auto' },
                      { id: 'orthogonal', label: 'Siku' },
                      { id: 'curve', label: 'Curve' },
                    ].map((opt) => (
                      <button
                        key={opt.label}
                        type="button"
                        onClick={() => onUpdateEdgeOverride(edge.id, { routingStyle: opt.id })}
                        className={`px-2 py-1 rounded ${
                          (data.routingStyle || null) === opt.id
                            ? 'bg-cyan-600 text-white'
                            : 'text-slate-400 hover:text-slate-200'
                        }`}
                      >
                        {opt.label}
                      </button>
                    ))}
                  </div>

                  <button
                    type="button"
                    onClick={() => {
                      const currentWps = data.waypoints || [];
                      const sx = (sourceNode?.position?.x || 0) + 176;
                      const sy = (sourceNode?.position?.y || 0) + 60;
                      const tx = (targetNode?.position?.x || 0) + 176;
                      const ty = (targetNode?.position?.y || 0) + 60;
                      const lastPt = currentWps.length > 0 ? currentWps[currentWps.length - 1] : { x: sx, y: sy };
                      const newWp = {
                        x: Math.round((lastPt.x + tx) / 2),
                        y: Math.round((lastPt.y + ty) / 2) + (currentWps.length > 0 ? 30 : 0),
                      };
                      onUpdateEdgeOverride(edge.id, { waypoints: [...currentWps, newWp] });
                    }}
                    className="flex items-center gap-1 px-2.5 py-1 rounded-lg bg-slate-800 hover:bg-slate-700 text-cyan-300 border border-slate-700 text-[11px] font-semibold"
                  >
                    <GitCommitHorizontal size={12} />
                    <span>+ Tekukan</span>
                  </button>

                  {(data.waypoints || []).length > 0 && (
                    <button
                      type="button"
                      onClick={() => onUpdateEdgeOverride(edge.id, { waypoints: [] })}
                      className="flex items-center gap-1 px-2 py-1 rounded-lg bg-slate-800 hover:bg-rose-950/70 text-rose-300 border border-slate-700 text-[11px]"
                    >
                      <RotateCcw size={11} />
                      <span>Reset ({data.waypoints.length})</span>
                    </button>
                  )}
                </div>
              </div>
            )}

            {/* Simulation & Maintenance */}
            <div className="p-3 rounded-xl bg-slate-950/70 border border-slate-800 space-y-2">
              <div className="text-[11px] font-semibold text-slate-300">Operasional &amp; Simulasi</div>
              <div className="flex flex-wrap gap-1.5">
                {onSimulateBlast && (
                  <button
                    type="button"
                    onClick={() => onSimulateBlast('edge', edge.id)}
                    className="flex items-center gap-1.5 px-2.5 py-1.5 rounded-lg bg-amber-950/60 hover:bg-amber-900/80 text-amber-300 border border-amber-700/70 text-[11px] font-semibold"
                  >
                    <ShieldAlert size={12} />
                    <span>Simulasi Dampak</span>
                  </button>
                )}

                {onUpdateEdgeOverride && (
                  <button
                    type="button"
                    onClick={() => {
                      setDraftMaintNote(maintenanceNote || '');
                      setEditingMaint((prev) => !prev);
                    }}
                    className={`flex items-center gap-1.5 px-2.5 py-1.5 rounded-lg border text-[11px] font-semibold ${
                      maintenanceMode
                        ? 'bg-amber-500/20 text-amber-200 border-amber-500/50'
                        : 'bg-slate-800 hover:bg-slate-700 text-slate-300 border-slate-700'
                    }`}
                  >
                    <Wrench size={12} />
                    <span>{maintenanceMode ? 'Edit Maintenance' : 'Set Maintenance'}</span>
                  </button>
                )}
              </div>

              {editingMaint && onUpdateEdgeOverride && (
                <div className="pt-2 space-y-2 border-t border-slate-800">
                  <input
                    type="text"
                    value={draftMaintNote}
                    onChange={(e) => setDraftMaintNote(e.target.value)}
                    placeholder="Catatan maintenance (mis. Splicing KM 4)"
                    className="w-full px-2.5 py-1.5 rounded-lg bg-slate-900 border border-slate-700 text-white text-[11px]"
                  />
                  <div className="flex items-center gap-1.5">
                    <button
                      type="button"
                      onClick={() => {
                        onUpdateEdgeOverride(edge.id, {
                          maintenanceMode: true,
                          maintenanceNote: draftMaintNote.trim(),
                        });
                        setEditingMaint(false);
                      }}
                      className="px-2.5 py-1 rounded-lg bg-amber-600 hover:bg-amber-500 text-slate-950 font-bold text-[11px]"
                    >
                      Aktifkan
                    </button>
                    {maintenanceMode && (
                      <button
                        type="button"
                        onClick={() => {
                          onUpdateEdgeOverride(edge.id, {
                            maintenanceMode: false,
                            maintenanceNote: '',
                          });
                          setEditingMaint(false);
                        }}
                        className="px-2.5 py-1 rounded-lg bg-slate-800 hover:bg-emerald-950 text-emerald-300 border border-emerald-700/50 text-[11px]"
                      >
                        Selesai
                      </button>
                    )}
                  </div>
                </div>
              )}
            </div>

            {/* Auto-link Verification, Metro-E, Hide OR Manual Edit/Delete */}
            {!isManual && onUpdateEdgeOverride ? (
              <div className="p-3 rounded-xl bg-slate-950/70 border border-slate-800 space-y-2">
                <div className="text-[11px] font-semibold text-slate-300">Verifikasi &amp; Metadata Link</div>
                <div className="flex flex-wrap gap-1.5">
                  <button
                    type="button"
                    onClick={() => onUpdateEdgeOverride(edge.id, { verifiedPhysical: !verifiedPhysical })}
                    className={`flex items-center gap-1 px-2.5 py-1.5 rounded-lg border text-[11px] font-semibold ${
                      verifiedPhysical
                        ? 'bg-emerald-500/20 text-emerald-300 border-emerald-500/50'
                        : 'bg-slate-800 hover:bg-slate-700 text-slate-300 border-slate-700'
                    }`}
                  >
                    <CheckCircle2 size={12} />
                    <span>{verifiedPhysical ? 'Fisik Terverifikasi' : 'Verifikasi Fisik'}</span>
                  </button>

                  <button
                    type="button"
                    onClick={() => {
                      setDraftProvider(metroProvider || 'Bilqis');
                      setDraftCid(circuitId || '');
                      setDraftCir(committedMbps ? String(committedMbps) : '');
                      setEditingMetro((prev) => !prev);
                    }}
                    className={`flex items-center gap-1 px-2.5 py-1.5 rounded-lg border text-[11px] font-semibold ${
                      mediaType === 'metro-e'
                        ? 'bg-sky-500/20 text-sky-300 border-sky-500/50'
                        : 'bg-slate-800 hover:bg-slate-700 text-slate-300 border-slate-700'
                    }`}
                  >
                    <Cloud size={12} />
                    <span>{mediaType === 'metro-e' ? 'Edit Metro-E' : 'Tag Metro-E'}</span>
                  </button>

                  <button
                    type="button"
                    onClick={() => {
                      onUpdateEdgeOverride(edge.id, { hidden: true });
                      onClose?.();
                    }}
                    className="flex items-center gap-1 px-2.5 py-1.5 rounded-lg bg-slate-800 hover:bg-rose-950/80 text-slate-300 hover:text-rose-300 border border-slate-700 hover:border-rose-700/60 text-[11px] font-semibold"
                  >
                    <EyeOff size={12} />
                    <span>Bukan Fisik</span>
                  </button>
                </div>

                {editingMetro && (
                  <div className="pt-2 space-y-2 border-t border-slate-800 text-[11px]">
                    <div className="grid grid-cols-2 gap-1.5">
                      <input
                        type="text"
                        placeholder="Mitra (Bilqis)"
                        value={draftProvider}
                        onChange={(e) => setDraftProvider(e.target.value)}
                        className="bg-slate-900 border border-slate-700 rounded-lg px-2 py-1 text-white"
                      />
                      <input
                        type="text"
                        placeholder="Circuit ID"
                        value={draftCid}
                        onChange={(e) => setDraftCid(e.target.value)}
                        className="bg-slate-900 border border-slate-700 rounded-lg px-2 py-1 text-white font-mono"
                      />
                    </div>
                    <div className="flex items-center gap-1.5">
                      <input
                        type="number"
                        placeholder="CIR Mbps"
                        value={draftCir}
                        onChange={(e) => setDraftCir(e.target.value)}
                        className="flex-1 bg-slate-900 border border-slate-700 rounded-lg px-2 py-1 text-white font-mono"
                      />
                      <button
                        type="button"
                        onClick={() => {
                          onUpdateEdgeOverride(edge.id, {
                            mediaType: 'metro-e',
                            metroProvider: draftProvider.trim() || 'Bilqis',
                            circuitId: draftCid.trim(),
                            committedMbps: Number(draftCir) > 0 ? Number(draftCir) : null,
                          });
                          setEditingMetro(false);
                        }}
                        className="px-2.5 py-1 rounded-lg bg-sky-600 hover:bg-sky-500 text-white font-semibold"
                      >
                        Simpan
                      </button>
                      {mediaType === 'metro-e' && (
                        <button
                          type="button"
                          onClick={() => {
                            onUpdateEdgeOverride(edge.id, {
                              mediaType: null,
                              metroProvider: null,
                              circuitId: null,
                              committedMbps: null,
                            });
                            setEditingMetro(false);
                          }}
                          className="px-2 py-1 rounded-lg bg-slate-800 hover:bg-rose-950 text-rose-300 border border-rose-800/50"
                        >
                          Reset
                        </button>
                      )}
                    </div>
                  </div>
                )}
              </div>
            ) : isManual ? (
              <div className="p-3 rounded-xl bg-slate-950/70 border border-slate-800 flex items-center gap-2">
                {onEditManualEdge && (
                  <button
                    type="button"
                    onClick={() => onEditManualEdge(edge)}
                    className="flex-1 flex items-center justify-center gap-1.5 px-3 py-1.5 rounded-lg bg-blue-950/60 hover:bg-blue-900/80 text-blue-300 border border-blue-800 text-xs font-semibold"
                  >
                    <Pencil size={12} />
                    <span>Edit Link Manual</span>
                  </button>
                )}
                {onDeleteManualEdge && (
                  <button
                    type="button"
                    onClick={() => onDeleteManualEdge(edge.id)}
                    className="flex items-center justify-center gap-1.5 px-3 py-1.5 rounded-lg bg-rose-950/60 hover:bg-rose-900/80 text-rose-300 border border-rose-800 text-xs font-semibold"
                  >
                    <Trash2 size={12} />
                    <span>Hapus</span>
                  </button>
                )}
              </div>
            ) : null}
          </div>
        )}
      </div>
    </aside>
  );
};
