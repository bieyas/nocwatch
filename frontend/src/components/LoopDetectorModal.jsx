import React, { useEffect, useState } from 'react';
import {
  AlertTriangle,
  CheckCircle2,
  ChevronDown,
  ChevronRight,
  Crosshair,
  Radar,
  RefreshCw,
  Repeat,
  ShieldAlert,
  ShieldCheck,
  Wrench,
  X,
} from 'lucide-react';

export const LoopDetectorModal = ({
  isOpen,
  onClose,
  analysis,
  onHighlightRing,
  onFocusDevice,
  onToggleSafeRing,
  onMarkAllAuditSafe,
  onOpenLoopTrace,
}) => {
  const [syslogHotspots, setSyslogHotspots] = useState([]);
  const [showAuditRings, setShowAuditRings] = useState(false);

  useEffect(() => {
    if (!isOpen) return;
    let cancelled = false;
    fetch('/api/syslog/loop-analysis?limit=20')
      .then((r) => r.json())
      .then((json) => {
        if (!cancelled && Array.isArray(json?.hotspots)) {
          setSyslogHotspots(json.hotspots);
        }
      })
      .catch(() => {
        // ignore if syslog endpoint unavailable
      });
    return () => {
      cancelled = true;
    };
  }, [isOpen]);

  if (!isOpen) return null;

  const {
    rings = [],
    stormSuspects = [],
    physicalErrorSuspects = [],
    suspectLoopCount = 0,
    redundantRingCount = 0,
  } = analysis || {};

  const suspectRings = rings.filter((r) => r.type === 'suspect_loop');
  const auditAndSafeRings = rings.filter((r) => r.type !== 'suspect_loop');
  const auditL2Rings = auditAndSafeRings.filter((r) => r.type === 'audit_l2');

  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center p-3 sm:p-5 bg-slate-950/80 backdrop-blur-sm animate-in fade-in duration-150"
      onClick={onClose}
    >
      <div
        className="w-full max-w-4xl max-h-[86vh] bg-slate-900 border border-slate-700 rounded-2xl shadow-2xl overflow-hidden flex flex-col text-xs text-slate-200"
        onClick={(e) => e.stopPropagation()}
      >
        {/* Header */}
        <div className="px-4 py-3 border-b border-slate-800 bg-slate-950/70 flex items-center justify-between gap-2">
          <div className="flex items-center gap-2.5">
            <Repeat
              size={18}
              className={suspectLoopCount > 0 ? 'text-rose-400' : 'text-cyan-400'}
            />
            <div>
              <h2 className="font-bold text-sm text-white">
                Deteksi Ring Topologi &amp; Suspect Loop
              </h2>
              <p className="text-[11px] text-slate-400">
                Memisahkan batas Routed L3 (/30-/31), mengkorelasikan spike trafik mendadak, error, dan riwayat flapping.
              </p>
            </div>
          </div>
          <button
            type="button"
            onClick={onClose}
            className="p-1.5 rounded-lg text-slate-400 hover:text-white hover:bg-slate-800"
          >
            <X size={16} />
          </button>
        </div>

        {/* Summary Strip */}
        <div className="px-4 py-3 border-b border-slate-800/80 grid grid-cols-2 sm:grid-cols-4 gap-2.5 bg-slate-950/30">
          <div className="p-2.5 rounded-xl bg-slate-900 border border-slate-800">
            <div className="text-[10px] text-slate-400">Suspect Loop / Storm</div>
            <div className={`text-lg font-bold font-mono ${suspectLoopCount > 0 ? 'text-rose-400' : 'text-emerald-400'}`}>
              {suspectLoopCount}
            </div>
          </div>
          <div className="p-2.5 rounded-xl bg-slate-900 border border-slate-800">
            <div className="text-[10px] text-slate-400">Anomali Fisik / CRC</div>
            <div className={`text-lg font-bold font-mono ${physicalErrorSuspects.length > 0 ? 'text-amber-300' : 'text-slate-300'}`}>
              {physicalErrorSuspects.length}
            </div>
          </div>
          <div className="p-2.5 rounded-xl bg-slate-900 border border-slate-800">
            <div className="text-[10px] text-slate-400">Redundant / L3 Ring Aman</div>
            <div className="text-lg font-bold font-mono text-cyan-300">{redundantRingCount}</div>
          </div>
          <div className="p-2.5 rounded-xl bg-slate-900 border border-slate-800">
            <div className="text-[10px] text-slate-400">Port Storm Suspect</div>
            <div className={`text-lg font-bold font-mono ${stormSuspects.length > 0 ? 'text-rose-300' : 'text-slate-300'}`}>
              {stormSuspects.length}
            </div>
          </div>
        </div>

        {/* Body */}
        <div className="flex-1 overflow-y-auto p-4 space-y-4">
          {/* Confirmed Syslog Loop Events */}
          {syslogHotspots.length > 0 && (
            <div className="space-y-2">
              <div className="flex items-center justify-between gap-2 flex-wrap">
                <div className="text-[11px] font-bold uppercase tracking-wider text-rose-300 flex items-center gap-1.5">
                  <Radar size={14} />
                  <span>Terbukti Syslog MikroTik ({syslogHotspots.length} MAC)</span>
                </div>
                {onOpenLoopTrace && (
                  <button
                    type="button"
                    onClick={() => {
                      onClose();
                      onOpenLoopTrace();
                    }}
                    className="px-2.5 py-1 rounded-lg bg-cyan-500/15 hover:bg-cyan-500/25 border border-cyan-500/40 text-cyan-200 text-[11px] font-semibold"
                  >
                    Buka Loop &amp; FDB Trace
                  </button>
                )}
              </div>
              <div className="space-y-2">
                {syslogHotspots.slice(0, 4).map((hs, idx) => (
                  <div
                    key={hs.originMac || idx}
                    className="p-3 rounded-xl bg-rose-950/40 border border-rose-500/60 space-y-1.5"
                  >
                    <div className="flex items-center gap-2 flex-wrap">
                      <span className="px-2 py-0.5 rounded bg-rose-600 text-white font-bold text-[10px] uppercase">
                        Keyakinan: PASTI (Syslog)
                      </span>
                      <span className="font-mono font-bold text-amber-300">{hs.originMac || '-'}</span>
                      <span className="text-[11px] text-slate-300">
                        Pelapor: {hs.reporters?.join(', ')} ({hs.count}x)
                      </span>
                    </div>
                    <p className="text-[11px] text-slate-200">{hs.verdict}</p>
                  </div>
                ))}
              </div>
            </div>
          )}

          {/* Port-level Storm Suspects */}
          {stormSuspects.length > 0 && (
            <div className="space-y-2">
              <div className="text-[11px] font-bold uppercase tracking-wider text-rose-300 flex items-center gap-1.5">
                <ShieldAlert size={14} />
                <span>Suspect Loop / Broadcast Storm di Level Port ({stormSuspects.length})</span>
              </div>
              <div className="space-y-2">
                {stormSuspects.map((s) => (
                  <div
                    key={s.id}
                    className="p-3 rounded-xl bg-rose-950/30 border border-rose-500/40 space-y-2"
                  >
                    <div className="flex items-center justify-between gap-3 flex-wrap">
                      <div className="space-y-0.5 min-w-0">
                        <div className="font-bold text-white flex items-center gap-2 flex-wrap">
                          <span>{s.devName}</span>
                          <span className="font-mono text-amber-300 text-[11px]">{s.portName}</span>
                          <span className="px-1.5 py-0.5 rounded bg-rose-950 border border-rose-500/50 text-rose-300 font-mono text-[10px]">
                            {s.utilPct}%
                          </span>
                          {s.confidence && (
                            <span className="px-1.5 py-0.5 rounded bg-slate-900 border border-slate-700 text-slate-200 text-[10px]">
                              Keyakinan: {s.confidence}
                            </span>
                          )}
                        </div>
                        <p className="text-[11px] text-rose-200/90">{s.reason}</p>
                      </div>
                      <button
                        type="button"
                        onClick={() => {
                          onFocusDevice?.(s.node || s.nodeId);
                          onClose();
                        }}
                        className="px-2.5 py-1.5 rounded-lg bg-slate-800 hover:bg-cyan-900/60 text-cyan-300 border border-slate-700 text-[11px] font-semibold flex items-center gap-1"
                      >
                        <Crosshair size={12} />
                        <span>Fokus Perangkat</span>
                      </button>
                    </div>
                    {s.suggestedMitigation && (
                      <div className="p-2 rounded-lg bg-slate-950/80 border border-amber-500/30 text-[11px] text-amber-200 flex items-start gap-1.5">
                        <Wrench size={12} className="text-amber-400 shrink-0 mt-0.5" />
                        <span>
                          <strong>Mitigasi:</strong> {s.suggestedMitigation}
                        </span>
                      </div>
                    )}
                  </div>
                ))}
              </div>
            </div>
          )}

          {/* Physical / CRC Error Anomalies (non-loop) */}
          {physicalErrorSuspects.length > 0 && (
            <div className="space-y-2">
              <div className="text-[11px] font-bold uppercase tracking-wider text-amber-300 flex items-center gap-1.5">
                <AlertTriangle size={14} />
                <span>Anomali Fisik / Packet Error ({physicalErrorSuspects.length})</span>
              </div>
              <div className="space-y-2">
                {physicalErrorSuspects.map((s) => (
                  <div
                    key={s.id}
                    className="p-3 rounded-xl bg-amber-950/25 border border-amber-500/40 space-y-2"
                  >
                    <div className="flex items-center justify-between gap-3 flex-wrap">
                      <div className="space-y-0.5 min-w-0">
                        <div className="font-bold text-white flex items-center gap-2 flex-wrap">
                          <span>{s.devName}</span>
                          <span className="font-mono text-amber-300 text-[11px]">{s.portName}</span>
                          <span className="px-1.5 py-0.5 rounded bg-amber-950 border border-amber-500/50 text-amber-200 font-mono text-[10px]">
                            error {s.errRate}/s
                          </span>
                          <span className="px-1.5 py-0.5 rounded bg-slate-900 border border-slate-700 text-slate-300 font-mono text-[10px]">
                            {s.utilPct}%
                          </span>
                        </div>
                        <p className="text-[11px] text-amber-100/90">{s.reason}</p>
                      </div>
                      <button
                        type="button"
                        onClick={() => {
                          onFocusDevice?.(s.node || s.nodeId);
                          onClose();
                        }}
                        className="px-2.5 py-1.5 rounded-lg bg-slate-800 hover:bg-cyan-900/60 text-cyan-300 border border-slate-700 text-[11px] font-semibold flex items-center gap-1"
                      >
                        <Crosshair size={12} />
                        <span>Fokus Perangkat</span>
                      </button>
                    </div>
                    <div className="p-2 rounded-lg bg-slate-950/80 border border-amber-500/30 text-[11px] text-amber-200 flex items-start gap-1.5">
                      <Wrench size={12} className="text-amber-400 shrink-0 mt-0.5" />
                      <span>
                        <strong>Saran Cek Fisik:</strong> {s.suggestedMitigation}
                      </span>
                    </div>
                  </div>
                ))}
              </div>
            </div>
          )}

          {/* Rings & Cycles */}
          <div className="space-y-2.5">
            <div className="text-[11px] font-bold uppercase tracking-wider text-slate-300 flex items-center gap-1.5">
              <RefreshCw size={13} className="text-cyan-400" />
              <span>Ring &amp; Jalur Ganda Terdeteksi ({rings.length})</span>
            </div>

            {rings.length === 0 ? (
              <div className="p-6 rounded-xl bg-slate-950/60 border border-slate-800 text-center text-slate-400 flex flex-col items-center gap-2">
                <CheckCircle2 size={22} className="text-emerald-400" />
                <span>Tidak ada siklus tertutup (ring) atau jalur ganda aktif pada topologi &amp; layer ini.</span>
              </div>
            ) : (
              <div className="space-y-2.5">
                {suspectRings.length === 0 && (
                  <div className="p-3 rounded-xl bg-emerald-950/25 border border-emerald-500/30 text-emerald-200 text-xs flex items-center gap-2">
                    <CheckCircle2 size={15} className="text-emerald-400 shrink-0" />
                    <span>Tidak ada ring dengan gejala storm / loop aktif saat ini.</span>
                  </div>
                )}

                {/* Collapsible Audit RSTP & Safe Rings */}
                {auditAndSafeRings.length > 0 && (
                  <div className="rounded-xl bg-slate-950/60 border border-slate-800 overflow-hidden">
                    <div className="px-3 py-2.5 flex flex-wrap items-center justify-between gap-2 bg-slate-950/80">
                      <button
                        type="button"
                        onClick={() => setShowAuditRings((v) => !v)}
                        className="flex items-center gap-2 text-xs font-semibold text-slate-200 hover:text-cyan-300 transition-colors"
                      >
                        {showAuditRings ? <ChevronDown size={15} /> : <ChevronRight size={15} />}
                        <span>
                          Ring Audit RSTP &amp; Jalur Aman ({auditAndSafeRings.length})
                        </span>
                        {auditL2Rings.length > 0 && (
                          <span className="px-1.5 py-0.5 rounded bg-indigo-950/80 border border-indigo-500/40 text-indigo-300 text-[10px]">
                            {auditL2Rings.length} Audit L2
                          </span>
                        )}
                      </button>

                      {auditL2Rings.length > 0 && onMarkAllAuditSafe && (
                        <button
                          type="button"
                          onClick={() => onMarkAllAuditSafe(auditL2Rings.map((r) => r.id))}
                          className="px-2.5 py-1 rounded-lg bg-emerald-950/60 hover:bg-emerald-900/70 text-emerald-300 border border-emerald-700/60 text-[11px] font-semibold flex items-center gap-1"
                        >
                          <ShieldCheck size={12} />
                          <span>Tandai Semua Audit Aman ({auditL2Rings.length})</span>
                        </button>
                      )}
                    </div>
                  </div>
                )}

                {(showAuditRings ? rings : suspectRings).map((ring) => {
                  const isSuspect = ring.type === 'suspect_loop';
                  const isAudit = ring.type === 'audit_l2';
                  return (
                    <div
                      key={ring.id}
                      className={`p-3 rounded-xl border space-y-2 ${
                        isSuspect
                          ? 'bg-amber-950/25 border-amber-500/50'
                          : isAudit
                          ? 'bg-indigo-950/20 border-indigo-500/35'
                          : 'bg-slate-950/80 border-slate-800'
                      }`}
                    >
                      <div className="flex items-start justify-between gap-2 flex-wrap">
                        <div className="space-y-1 min-w-0 flex-1">
                          <div className="flex items-center gap-2 flex-wrap">
                            <span
                              className={`px-2 py-0.5 rounded text-[10px] font-bold border flex items-center gap-1 ${
                                isSuspect
                                  ? 'bg-amber-950/80 text-amber-300 border-amber-500/60'
                                  : isAudit
                                  ? 'bg-indigo-950/70 text-indigo-300 border-indigo-500/50'
                                  : 'bg-cyan-950/70 text-cyan-300 border-cyan-500/40'
                              }`}
                            >
                              {isSuspect || isAudit ? <AlertTriangle size={10} /> : <CheckCircle2 size={10} />}
                              {isSuspect
                                ? 'SUSPECT LOOP L2'
                                : isAudit
                                ? 'AUDIT RSTP / L2'
                                : ring.isWhitelisted
                                ? 'RING AMAN (WHITELIST)'
                                : ring.isRoutedBoundary
                                ? 'ROUTED L3 RING'
                                : 'REDUNDANT RING'}
                            </span>
                            {ring.confidence && (
                              <span
                                className={`px-1.5 py-0.5 rounded text-[10px] font-semibold border ${
                                  ring.confidence === 'Tinggi'
                                    ? 'bg-rose-950/80 text-rose-300 border-rose-500/50'
                                    : ring.confidence === 'Sedang'
                                    ? 'bg-amber-950/80 text-amber-300 border-amber-500/50'
                                    : 'bg-slate-900 text-slate-300 border-slate-700'
                                }`}
                              >
                                Keyakinan: {ring.confidence}
                              </span>
                            )}
                            <span className="font-mono text-[11px] text-slate-300">
                              Peak {ring.maxUtil.toFixed(1)}%
                            </span>
                            {ring.sharedVlans?.length > 0 && (
                              <span className="text-[10px] font-mono text-purple-300 bg-purple-950/60 px-1.5 py-0.5 rounded border border-purple-700/40">
                                VLAN: {ring.sharedVlans.slice(0, 5).join(', ')}
                              </span>
                            )}
                          </div>

                          <div className="font-semibold text-white text-xs">
                            {ring.nodeNames.join(' ↔ ')} ↔ {ring.nodeNames[0]}
                          </div>
                          <div className="text-[11px] text-slate-400">{ring.reason}</div>
                        </div>

                        <div className="flex items-center gap-1.5 shrink-0">
                          {onToggleSafeRing && (
                            <button
                              type="button"
                              onClick={() => onToggleSafeRing(ring.id)}
                              className={`px-2.5 py-1.5 rounded-lg border text-[11px] font-semibold flex items-center gap-1 transition ${
                                ring.isWhitelisted
                                  ? 'bg-emerald-950/60 border-emerald-500/50 text-emerald-300 hover:bg-slate-800'
                                  : 'bg-slate-800 hover:bg-emerald-950/60 text-slate-300 hover:text-emerald-300 border-slate-700'
                              }`}
                              title={ring.isWhitelisted ? 'Lepas status aman' : 'Tandai ring ini aman (OSPF/RSTP/LACP)'}
                            >
                              <ShieldCheck size={12} />
                              <span>{ring.isWhitelisted ? 'Lepas Aman' : 'Tandai Aman'}</span>
                            </button>
                          )}
                          <button
                            type="button"
                            onClick={() => {
                              onHighlightRing?.(ring);
                              onClose();
                            }}
                            className="px-3 py-1.5 rounded-lg bg-cyan-600 hover:bg-cyan-500 text-white text-[11px] font-semibold flex items-center gap-1"
                          >
                            <Crosshair size={12} />
                            <span>Sorot di Peta</span>
                          </button>
                        </div>
                      </div>

                      {ring.suggestedMitigation && (
                        <div className="p-2 rounded-lg bg-slate-950/80 border border-amber-500/30 text-[11px] text-amber-200 flex items-start gap-1.5">
                          <Wrench size={12} className="text-amber-400 shrink-0 mt-0.5" />
                          <span>
                            <strong>Rekomendasi Mitigasi:</strong> {ring.suggestedMitigation}
                          </span>
                        </div>
                      )}
                    </div>
                  );
                })}
              </div>
            )}
          </div>
        </div>
      </div>
    </div>
  );
};
