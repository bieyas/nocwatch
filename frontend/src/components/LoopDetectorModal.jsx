import React from 'react';
import {
  AlertTriangle,
  CheckCircle2,
  Crosshair,
  RefreshCw,
  Repeat,
  ShieldAlert,
  X,
} from 'lucide-react';

export const LoopDetectorModal = ({
  isOpen,
  onClose,
  analysis,
  onHighlightRing,
  onFocusDevice,
}) => {
  if (!isOpen) return null;

  const {
    rings = [],
    stormSuspects = [],
    suspectLoopCount = 0,
    redundantRingCount = 0,
  } = analysis || {};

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
                Analisis siklus L2/L3 pada Layer aktif dikombinasikan dengan anomali trafik &amp; error port LibreNMS.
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
        <div className="px-4 py-3 border-b border-slate-800/80 grid grid-cols-3 gap-2.5 bg-slate-950/30">
          <div className="p-2.5 rounded-xl bg-slate-900 border border-slate-800">
            <div className="text-[10px] text-slate-400">Suspect Loop / Storm</div>
            <div className={`text-lg font-bold font-mono ${suspectLoopCount > 0 ? 'text-rose-400' : 'text-emerald-400'}`}>
              {suspectLoopCount}
            </div>
          </div>
          <div className="p-2.5 rounded-xl bg-slate-900 border border-slate-800">
            <div className="text-[10px] text-slate-400">Redundant Ring Normal</div>
            <div className="text-lg font-bold font-mono text-cyan-300">{redundantRingCount}</div>
          </div>
          <div className="p-2.5 rounded-xl bg-slate-900 border border-slate-800">
            <div className="text-[10px] text-slate-400">Port Storm Suspect</div>
            <div className={`text-lg font-bold font-mono ${stormSuspects.length > 0 ? 'text-amber-300' : 'text-slate-300'}`}>
              {stormSuspects.length}
            </div>
          </div>
        </div>

        {/* Body */}
        <div className="flex-1 overflow-y-auto p-4 space-y-4">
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
                    className="p-3 rounded-xl bg-rose-950/30 border border-rose-500/40 flex items-center justify-between gap-3 flex-wrap"
                  >
                    <div className="space-y-0.5 min-w-0">
                      <div className="font-bold text-white flex items-center gap-2">
                        <span>{s.devName}</span>
                        <span className="font-mono text-amber-300 text-[11px]">{s.portName}</span>
                        <span className="px-1.5 py-0.5 rounded bg-rose-950 border border-rose-500/50 text-rose-300 font-mono text-[10px]">
                          {s.utilPct}%
                        </span>
                      </div>
                      <p className="text-[11px] text-rose-200/90">{s.reason}</p>
                    </div>
                    <button
                      type="button"
                      onClick={() => {
                        onFocusDevice?.(s.node);
                        onClose();
                      }}
                      className="px-2.5 py-1.5 rounded-lg bg-slate-800 hover:bg-cyan-900/60 text-cyan-300 border border-slate-700 text-[11px] font-semibold flex items-center gap-1"
                    >
                      <Crosshair size={12} />
                      <span>Fokus Perangkat</span>
                    </button>
                  </div>
                ))}
              </div>
            </div>
          )}

          {/* Rings & Cycles */}
          <div className="space-y-2">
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
              <div className="space-y-2">
                {rings.map((ring) => {
                  const isSuspect = ring.type === 'suspect_loop';
                  return (
                    <div
                      key={ring.id}
                      className={`p-3 rounded-xl border space-y-2 ${
                        isSuspect
                          ? 'bg-amber-950/25 border-amber-500/50'
                          : 'bg-slate-950/80 border-slate-800'
                      }`}
                    >
                      <div className="flex items-start justify-between gap-2 flex-wrap">
                        <div className="space-y-1 min-w-0">
                          <div className="flex items-center gap-2 flex-wrap">
                            <span
                              className={`px-2 py-0.5 rounded text-[10px] font-bold border flex items-center gap-1 ${
                                isSuspect
                                  ? 'bg-amber-950/80 text-amber-300 border-amber-500/60'
                                  : 'bg-cyan-950/70 text-cyan-300 border-cyan-500/40'
                              }`}
                            >
                              {isSuspect ? <AlertTriangle size={10} /> : <CheckCircle2 size={10} />}
                              {isSuspect ? 'POTENSI LOOP L2' : 'REDUNDANT RING'}
                            </span>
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

                        <button
                          type="button"
                          onClick={() => {
                            onHighlightRing?.(ring);
                            onClose();
                          }}
                          className="px-3 py-1.5 rounded-lg bg-cyan-600 hover:bg-cyan-500 text-white text-[11px] font-semibold flex items-center gap-1 shrink-0"
                        >
                          <Crosshair size={12} />
                          <span>Sorot di Peta</span>
                        </button>
                      </div>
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
