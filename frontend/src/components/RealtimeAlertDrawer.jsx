import React from 'react';
import {
  AlertTriangle,
  BellOff,
  Check,
  CheckCheck,
  Crosshair,
  Radar,
  ServerCrash,
  Thermometer,
  Unplug,
  Volume2,
  VolumeX,
  WifiOff,
  X,
  Zap,
} from 'lucide-react';

function formatAlertTime(ts) {
  if (!ts) return '';
  const d = new Date(ts);
  if (Number.isNaN(d.getTime())) return '';
  return d.toLocaleTimeString('id-ID', { hour: '2-digit', minute: '2-digit', second: '2-digit' });
}

export const RealtimeAlertDrawer = ({
  isOpen = false,
  alerts = [],
  soundEnabled = true,
  onToggleSound,
  onClose,
  onAcknowledge,
  onAcknowledgeAll,
  onDisableAlerts,
  onFocusNode,
  onFocusEdge,
  onOpenLoopTrace,
}) => {
  if (!isOpen || !alerts || alerts.length === 0) return null;

  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-slate-950/80 backdrop-blur-sm animate-in fade-in duration-150 select-none"
      onClick={onClose}
    >
      <div
        onClick={(e) => e.stopPropagation()}
        className="w-full max-w-xl max-h-[82vh] bg-slate-900 border-2 border-rose-500/70 rounded-2xl shadow-2xl overflow-hidden flex flex-col text-xs text-slate-200 ring-1 ring-rose-500/30"
      >
        {/* Modal Header */}
        <div className="px-4 py-3.5 border-b border-slate-800 bg-rose-950/40 flex items-center justify-between gap-3">
          <div className="flex items-center gap-2.5 min-w-0">
            <span className="w-2.5 h-2.5 rounded-full bg-rose-500 animate-ping shrink-0" />
            <div className="min-w-0">
              <h2 className="font-bold text-sm text-white truncate">
                Peringatan Insiden Baru ({alerts.length})
              </h2>
              <p className="text-[11px] text-rose-200/80">
                Preview cepat insiden real-time yang baru terdeteksi di jaringan
              </p>
            </div>
          </div>

          <div className="flex items-center gap-1.5 shrink-0">
            <button
              type="button"
              onClick={onToggleSound}
              className="p-1.5 rounded-lg bg-slate-800 hover:bg-slate-700 text-slate-300 border border-slate-700"
              title={soundEnabled ? 'Bisukan suara alert' : 'Aktifkan suara alert'}
            >
              {soundEnabled ? (
                <Volume2 size={14} className="text-cyan-300" />
              ) : (
                <VolumeX size={14} className="text-slate-500" />
              )}
            </button>
            <button
              type="button"
              onClick={onClose}
              className="p-1.5 rounded-lg text-slate-400 hover:text-white hover:bg-slate-800"
              title="Tutup modal"
            >
              <X size={16} />
            </button>
          </div>
        </div>

        {/* Scrollable Incident List */}
        <div className="flex-1 overflow-y-auto p-4 space-y-2.5">
          {alerts.map((a) => {
            const isCrit = a.severity === 'critical';
            return (
              <div
                key={a.key}
                className={`p-3 rounded-xl border space-y-2 ${
                  isCrit
                    ? 'bg-rose-950/50 border-rose-500/60 text-rose-100'
                    : 'bg-slate-950/80 border-amber-500/50 text-slate-100'
                }`}
              >
                <div className="flex items-start justify-between gap-2">
                  <div className="flex items-start gap-2.5 min-w-0">
                    <div
                      className={`p-1.5 rounded-lg shrink-0 mt-0.5 ${
                        isCrit ? 'bg-rose-500/20 text-rose-300' : 'bg-amber-500/20 text-amber-300'
                      }`}
                    >
                      {a.kind === 'loop_syslog' ? (
                        <Radar size={15} />
                      ) : a.kind === 'device_down' ? (
                        <ServerCrash size={15} />
                      ) : a.kind === 'link_down' ? (
                        <WifiOff size={15} />
                      ) : a.kind === 'hardware_temp' ? (
                        <Thermometer size={15} />
                      ) : a.kind === 'hardware_voltage' ? (
                        <Zap size={15} />
                      ) : a.kind === 'optical_rxlos' ? (
                        <Unplug size={15} />
                      ) : (
                        <AlertTriangle size={15} />
                      )}
                    </div>
                    <div className="min-w-0">
                      <div className="font-bold text-white text-xs sm:text-sm truncate">{a.title}</div>
                      <div className="text-[11px] text-slate-300 leading-snug mt-0.5">{a.detail}</div>
                    </div>
                  </div>
                  <span className="text-[10px] font-mono text-slate-400 shrink-0">
                    {formatAlertTime(a.createdAt)}
                  </span>
                </div>

                <div className="flex items-center justify-end gap-1.5 pt-1.5 border-t border-white/10">
                  {a.nodeTarget && onFocusNode && (
                    <button
                      type="button"
                      onClick={() => {
                        onFocusNode(a.nodeTarget);
                        onClose?.();
                      }}
                      className="px-2.5 py-1 rounded-lg bg-slate-800 hover:bg-cyan-900/70 text-cyan-300 border border-slate-700 text-[11px] font-semibold flex items-center gap-1"
                    >
                      <Crosshair size={12} />
                      <span>Fokus di Peta</span>
                    </button>
                  )}
                  {a.edgeTarget && onFocusEdge && (
                    <button
                      type="button"
                      onClick={() => {
                        onFocusEdge(a.edgeTarget);
                        onClose?.();
                      }}
                      className="px-2.5 py-1 rounded-lg bg-slate-800 hover:bg-cyan-900/70 text-cyan-300 border border-slate-700 text-[11px] font-semibold flex items-center gap-1"
                    >
                      <Crosshair size={12} />
                      <span>Lihat Link</span>
                    </button>
                  )}
                  {a.kind === 'loop_syslog' && onOpenLoopTrace && (
                    <button
                      type="button"
                      onClick={() => {
                        onOpenLoopTrace();
                        onClose?.();
                      }}
                      className="px-2.5 py-1 rounded-lg bg-cyan-500/20 hover:bg-cyan-500/30 text-cyan-200 border border-cyan-500/40 text-[11px] font-semibold flex items-center gap-1"
                    >
                      <Radar size={12} />
                      <span>Lacak Loop</span>
                    </button>
                  )}
                  <button
                    type="button"
                    onClick={() => onAcknowledge(a.key)}
                    className="px-2.5 py-1 rounded-lg bg-slate-800 hover:bg-emerald-900/70 text-emerald-300 border border-slate-700 text-[11px] font-semibold flex items-center gap-1"
                  >
                    <Check size={12} />
                    <span>Dilihat</span>
                  </button>
                </div>
              </div>
            );
          })}
        </div>

        {/* Footer Controls */}
        <div className="px-4 py-3 border-t border-slate-800 bg-slate-950/70 flex flex-wrap items-center justify-between gap-2">
          <button
            type="button"
            onClick={onDisableAlerts}
            className="px-3 py-1.5 rounded-xl bg-slate-800 hover:bg-amber-950/70 text-slate-300 hover:text-amber-200 border border-slate-700 text-xs font-semibold flex items-center gap-1.5"
          >
            <BellOff size={13} />
            <span>Disable Alert</span>
          </button>

          <button
            type="button"
            onClick={onAcknowledgeAll}
            className="px-4 py-1.5 rounded-xl bg-emerald-600 hover:bg-emerald-500 text-white text-xs font-semibold flex items-center gap-1.5"
          >
            <CheckCheck size={14} />
            <span>Sudah Dilihat &amp; Tutup</span>
          </button>
        </div>
      </div>
    </div>
  );
};
