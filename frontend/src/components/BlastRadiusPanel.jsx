import React, { useState } from 'react';
import {
  ShieldAlert,
  X,
  Copy,
  Check,
  ChevronUp,
  ChevronDown,
  WifiOff,
  AlertTriangle,
  Zap,
  Activity,
  Cloud,
  Plus,
  CheckCircle2
} from 'lucide-react';

function formatBps(bps = 0) {
  if (bps >= 1e9) return `${(bps / 1e9).toFixed(2)} Gbps`;
  if (bps >= 1e6) return `${Math.round(bps / 1e6)} Mbps`;
  if (bps >= 1e3) return `${Math.round(bps / 1e3)} Kbps`;
  return '0 Mbps';
}

export const BlastRadiusPanel = ({
  simulation,
  multiSelectMode = false,
  onToggleMultiSelect,
  verifiedOnly = false,
  onToggleVerifiedOnly,
  metroProviders = [],
  onSimulateMetroProvider,
  onClose,
  onSelectVlan
}) => {
  const [expanded, setExpanded] = useState(false);
  const [copied, setCopied] = useState(false);

  if (!simulation) return null;

  const {
    label,
    riskLevel,
    blackoutNodes = [],
    degradedRedundancyNodes = [],
    affectedEdgeIds,
    impactedOltCount = 0,
    impactedTrafficBps = 0,
    impactedVlans = []
  } = simulation;

  const riskBadgeClass =
    riskLevel === 'KRITIS'
      ? 'bg-rose-950 text-rose-200 border-rose-500'
      : riskLevel === 'TINGGI'
      ? 'bg-orange-950 text-orange-200 border-orange-500'
      : riskLevel === 'SEDANG'
      ? 'bg-amber-950 text-amber-200 border-amber-500'
      : 'bg-emerald-950 text-emerald-200 border-emerald-500';

  const handleCopyReport = () => {
    const lines = [
      `[FastKHO NOC] Analisis Dampak Maintenance (What-If Blast Radius)`,
      `Target Simulasi: ${label}`,
      `Tingkat Risiko: ${riskLevel}`,
      `Perangkat Blackout Total: ${blackoutNodes.length}${blackoutNodes.length ? ` (${blackoutNodes.map(n => n.data?.sysName || n.id).join(', ')})` : ''}`,
      `Perangkat Hilang Redundansi (SPOF): ${degradedRedundancyNodes.length}${degradedRedundancyNodes.length ? ` (${degradedRedundancyNodes.map(n => n.data?.sysName || n.id).join(', ')})` : ''}`,
      `OLT Terdampak: ${impactedOltCount}`,
      `Estimasi Trafik Terdampak: ${formatBps(impactedTrafficBps)}`,
      `Kabel Terpengaruh: ${affectedEdgeIds?.size || 0}`,
      impactedVlans.length ? `VLAN Terdampak: ${impactedVlans.slice(0, 15).join(', ')}${impactedVlans.length > 15 ? ` (+${impactedVlans.length - 15})` : ''}` : null
    ].filter(Boolean);

    navigator.clipboard.writeText(lines.join('\n'));
    setCopied(true);
    setTimeout(() => setCopied(false), 2000);
  };

  return (
    <div className="fixed bottom-5 left-1/2 -translate-x-1/2 z-40 w-[95%] max-w-3xl bg-slate-900/95 border-2 border-amber-500/80 rounded-2xl shadow-2xl backdrop-blur-md text-xs text-slate-100 overflow-hidden animate-in slide-in-from-bottom duration-150">
      {/* Header */}
      <div className="px-4 py-2.5 bg-amber-950/50 border-b border-amber-800/50 flex items-center justify-between gap-2 flex-wrap">
        <div className="flex items-center gap-2 min-w-0">
          <ShieldAlert size={16} className="text-amber-400 shrink-0" />
          <span className="font-bold text-sm text-white truncate max-w-[260px] sm:max-w-sm" title={label}>
            Simulasi: {label}
          </span>
          <span className={`px-2 py-0.5 rounded-full text-[10px] font-bold border ${riskBadgeClass}`}>
            RISIKO {riskLevel}
          </span>
        </div>

        <div className="flex items-center gap-1.5 shrink-0">
          {onToggleVerifiedOnly && (
            <button
              type="button"
              onClick={onToggleVerifiedOnly}
              className={`flex items-center gap-1 px-2 py-1 rounded-lg border text-[11px] font-semibold transition-colors ${
                verifiedOnly
                  ? 'bg-emerald-600 text-white border-emerald-400'
                  : 'bg-slate-800 hover:bg-slate-700 text-slate-300 border-slate-700'
              }`}
              title="Hanya hitung link Manual, Metro-E, dan link otomatis yang sudah ditandai Terverifikasi Fisik"
            >
              <CheckCircle2 size={12} />
              <span className="hidden sm:inline">{verifiedOnly ? 'Terverifikasi Saja' : 'Semua Fisik'}</span>
            </button>
          )}

          {onToggleMultiSelect && (
            <button
              type="button"
              onClick={onToggleMultiSelect}
              className={`flex items-center gap-1 px-2 py-1 rounded-lg border text-[11px] font-semibold transition-colors ${
                multiSelectMode
                  ? 'bg-amber-500 text-slate-950 border-amber-400'
                  : 'bg-slate-800 hover:bg-slate-700 text-amber-200 border-slate-700'
              }`}
              title="Aktifkan lalu klik node/kabel lain di kanvas untuk simulasi gangguan bersamaan"
            >
              <Plus size={12} />
              <span>{multiSelectMode ? 'Klik Node/Kabel...' : 'Multi-Target'}</span>
            </button>
          )}

          <button
            type="button"
            onClick={handleCopyReport}
            className="flex items-center gap-1 px-2 py-1 rounded-lg bg-slate-800 hover:bg-slate-700 text-slate-200 border border-slate-700 text-[11px] font-semibold"
            title="Salin ringkasan analisis dampak maintenance"
          >
            {copied ? <Check size={12} className="text-emerald-400" /> : <Copy size={12} />}
            <span>{copied ? 'Tersalin' : 'Salin Laporan'}</span>
          </button>

          <button
            type="button"
            onClick={() => setExpanded((prev) => !prev)}
            className="p-1.5 rounded-lg bg-slate-800 hover:bg-slate-700 text-slate-300 border border-slate-700"
            title={expanded ? 'Ringkas detail' : 'Lihat detail perangkat & VLAN terdampak'}
          >
            {expanded ? <ChevronDown size={13} /> : <ChevronUp size={13} />}
          </button>

          <button
            type="button"
            onClick={onClose}
            className="p-1.5 rounded-lg bg-slate-800 hover:bg-rose-950 text-slate-300 hover:text-rose-300 border border-slate-700"
            title="Tutup Simulasi"
          >
            <X size={13} />
          </button>
        </div>
      </div>

      {/* KPI Summary Strip */}
      <div className="px-4 py-2.5 grid grid-cols-2 sm:grid-cols-4 gap-2 bg-slate-950/60">
        <div className="flex items-center gap-2 px-2.5 py-1.5 rounded-xl bg-rose-950/40 border border-rose-800/50">
          <WifiOff size={14} className="text-rose-400 shrink-0" />
          <div>
            <div className="font-bold text-sm text-rose-200">{blackoutNodes.length}</div>
            <div className="text-[10px] text-rose-300/80">Blackout Total</div>
          </div>
        </div>

        <div className="flex items-center gap-2 px-2.5 py-1.5 rounded-xl bg-amber-950/40 border border-amber-800/50">
          <AlertTriangle size={14} className="text-amber-400 shrink-0" />
          <div>
            <div className="font-bold text-sm text-amber-200">{degradedRedundancyNodes.length}</div>
            <div className="text-[10px] text-amber-300/80">Hilang Redundansi</div>
          </div>
        </div>

        <div className="flex items-center gap-2 px-2.5 py-1.5 rounded-xl bg-orange-950/40 border border-orange-800/50">
          <Zap size={14} className="text-orange-400 shrink-0" />
          <div>
            <div className="font-bold text-sm text-orange-200">{impactedOltCount}</div>
            <div className="text-[10px] text-orange-300/80">OLT Terdampak</div>
          </div>
        </div>

        <div className="flex items-center gap-2 px-2.5 py-1.5 rounded-xl bg-sky-950/40 border border-sky-800/50">
          <Activity size={14} className="text-sky-400 shrink-0" />
          <div>
            <div className="font-bold text-sm text-sky-200 font-mono">{formatBps(impactedTrafficBps)}</div>
            <div className="text-[10px] text-sky-300/80">Trafik Terdampak</div>
          </div>
        </div>
      </div>

      {/* Metro-E Partner Quick SRLG Simulation Pills */}
      {metroProviders.length > 0 && (
        <div className="px-4 py-1.5 border-t border-slate-800/80 bg-slate-900/80 flex items-center gap-1.5 flex-wrap text-[10px]">
          <span className="text-slate-400 font-semibold flex items-center gap-1">
            <Cloud size={11} className="text-sky-400" /> Uji Mitra Metro-E:
          </span>
          {metroProviders.map((prov) => (
            <button
              key={prov}
              type="button"
              onClick={() => onSimulateMetroProvider?.(prov)}
              className="px-2 py-0.5 rounded-full bg-sky-950/70 hover:bg-sky-900 text-sky-300 border border-sky-700/60 font-semibold transition-colors"
            >
              Putus Semua {prov}
            </button>
          ))}
        </div>
      )}

      {/* Expandable Details */}
      {expanded && (
        <div className="p-3.5 border-t border-slate-800 bg-slate-950/80 max-h-56 overflow-y-auto space-y-3">
          {/* Role Breakdown Summary */}
          {(blackoutNodes.length > 0 || degradedRedundancyNodes.length > 0) && (() => {
            const roleMap = new Map();
            for (const n of [...blackoutNodes, ...degradedRedundancyNodes]) {
              const r = (n.data?.deviceRole || n.type || 'device').toUpperCase();
              roleMap.set(r, (roleMap.get(r) || 0) + 1);
            }
            return (
              <div className="flex items-center gap-1.5 flex-wrap pb-2 border-b border-slate-800/80">
                <span className="text-[10px] font-bold uppercase text-slate-400 mr-1">Peran Terdampak:</span>
                {Array.from(roleMap.entries()).map(([roleName, count]) => (
                  <span
                    key={roleName}
                    className="px-2 py-0.5 rounded bg-slate-900 border border-slate-700 text-slate-200 font-mono text-[10px]"
                  >
                    {roleName}: {count}
                  </span>
                ))}
              </div>
            );
          })()}

          {blackoutNodes.length > 0 && (
            <div>
              <div className="text-[10px] font-bold uppercase text-rose-400 mb-1">
                Perangkat Blackout Total (0 Jalur Cadangan ke Core)
              </div>
              <div className="flex flex-wrap gap-1">
                {blackoutNodes.map((n) => (
                  <span
                    key={n.id}
                    className="px-2 py-0.5 rounded-lg bg-rose-950/70 border border-rose-700/60 text-rose-200 font-mono text-[10px]"
                  >
                    {n.data?.sysName || n.data?.label || n.id}
                  </span>
                ))}
              </div>
            </div>
          )}

          {degradedRedundancyNodes.length > 0 && (
            <div>
              <div className="text-[10px] font-bold uppercase text-amber-400 mb-1">
                Bertahan via Backup, tapi Hilang Redundansi (Single Point of Failure)
              </div>
              <div className="flex flex-wrap gap-1">
                {degradedRedundancyNodes.map((n) => (
                  <span
                    key={n.id}
                    className="px-2 py-0.5 rounded-lg bg-amber-950/70 border border-amber-700/60 text-amber-200 font-mono text-[10px]"
                  >
                    {n.data?.sysName || n.data?.label || n.id}
                  </span>
                ))}
              </div>
            </div>
          )}

          {impactedVlans.length > 0 && (
            <div>
              <div className="text-[10px] font-bold uppercase text-purple-400 mb-1">
                VLAN yang Melintasi Ruas / Perangkat Terdampak ({impactedVlans.length})
              </div>
              <div className="flex flex-wrap gap-1">
                {impactedVlans.slice(0, 24).map((v) => (
                  <button
                    key={v}
                    type="button"
                    onClick={() => onSelectVlan?.(v)}
                    className="px-1.5 py-0.5 rounded bg-purple-950/70 hover:bg-purple-900 border border-purple-700/60 text-purple-200 font-mono text-[10px]"
                  >
                    VLAN {v}
                  </button>
                ))}
              </div>
            </div>
          )}
        </div>
      )}
    </div>
  );
};
