import React, { useState, useEffect } from 'react';
import {
  X,
  History,
  Activity,
  WifiOff,
  CheckCircle2,
  RefreshCw,
  AlertTriangle,
  Crosshair
} from 'lucide-react';

export const IncidentHistoryModal = ({
  isOpen,
  onClose,
  nodes = [],
  onFocusDevice
}) => {
  const [tab, setTab] = useState('timeline'); // 'timeline' | 'flapping'
  const [loading, setLoading] = useState(false);
  const [data, setData] = useState({ events: [], flapping: [], totalEvents24h: 0, flappingCount: 0 });
  const [error, setError] = useState('');

  const fetchIncidents = async () => {
    setLoading(true);
    setError('');
    try {
      const res = await fetch('/api/topology/incidents');
      const json = await res.json();
      if (!res.ok || !json.success) throw new Error(json.error || 'Gagal memuat log insiden');
      setData(json);
    } catch (err) {
      setError(err.message);
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    if (!isOpen) return;
    fetchIncidents();
  }, [isOpen]);

  if (!isOpen) return null;

  const jumpToDevice = (devId) => {
    const targetNode = nodes.find((n) => n.id === devId);
    if (targetNode && onFocusDevice) {
      onFocusDevice(targetNode);
      onClose();
    }
  };

  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center p-3 sm:p-4 bg-slate-950/80 backdrop-blur-sm animate-in fade-in duration-150"
      onClick={onClose}
    >
      <div
        className="w-full max-w-2xl bg-slate-900 border border-slate-700 rounded-2xl shadow-2xl overflow-hidden text-xs text-slate-200 flex flex-col max-h-[85vh]"
        onClick={(e) => e.stopPropagation()}
      >
        {/* Header */}
        <div className="px-4 py-3 border-b border-slate-800 flex items-center justify-between bg-slate-950/60">
          <div className="flex items-center gap-2.5">
            <div className="p-2 rounded-xl bg-amber-500/15 text-amber-400 border border-amber-500/30">
              <History size={16} />
            </div>
            <div>
              <h3 className="font-bold text-sm text-white">Riwayat Insiden & Flapping (24 Jam)</h3>
              <p className="text-[11px] text-slate-400">
                {data.totalEvents24h} perubahan status • {data.flappingCount} kandidat flapping
              </p>
            </div>
          </div>

          <div className="flex items-center gap-1.5">
            <button
              type="button"
              onClick={fetchIncidents}
              disabled={loading}
              className="p-1.5 rounded-lg bg-slate-800 hover:bg-slate-700 text-slate-300 border border-slate-700"
              title="Refresh Log"
            >
              <RefreshCw size={14} className={loading ? 'animate-spin text-cyan-400' : ''} />
            </button>
            <button
              type="button"
              onClick={onClose}
              className="p-1.5 rounded-lg bg-slate-800 hover:bg-slate-700 text-slate-400 hover:text-white"
            >
              <X size={15} />
            </button>
          </div>
        </div>

        {/* Tabs */}
        <div className="px-4 pt-2.5 border-b border-slate-800 flex items-center gap-2 bg-slate-900">
          <button
            type="button"
            onClick={() => setTab('timeline')}
            className={`px-3 py-1.5 rounded-t-lg font-semibold border-b-2 transition-colors ${
              tab === 'timeline'
                ? 'border-cyan-400 text-cyan-300 bg-slate-800/60'
                : 'border-transparent text-slate-400 hover:text-slate-200'
            }`}
          >
            Timeline 24 Jam ({data.events.length})
          </button>
          <button
            type="button"
            onClick={() => setTab('flapping')}
            className={`px-3 py-1.5 rounded-t-lg font-semibold border-b-2 transition-colors flex items-center gap-1.5 ${
              tab === 'flapping'
                ? 'border-orange-400 text-orange-300 bg-slate-800/60'
                : 'border-transparent text-slate-400 hover:text-slate-200'
            }`}
          >
            <Activity size={13} />
            <span>Deteksi Flapping ({data.flapping.length})</span>
          </button>
        </div>

        {/* Content */}
        <div className="p-3 sm:p-4 overflow-y-auto space-y-2 flex-1">
          {error && (
            <div className="p-3 rounded-xl bg-rose-950/60 border border-rose-700/60 text-rose-200">
              {error}
            </div>
          )}

          {!loading && !error && tab === 'timeline' && data.events.length === 0 && (
            <div className="py-12 text-center text-slate-500 space-y-1">
              <CheckCircle2 size={24} className="mx-auto text-emerald-500/70" />
              <div className="font-semibold text-slate-300">Belum ada perubahan status UP/DOWN dalam 24 jam terakhir</div>
              <div className="text-[11px]">Backend mencatat otomatis setiap kali ada perangkat atau port fisik berubah status.</div>
            </div>
          )}

          {!loading && tab === 'timeline' && data.events.map((ev) => {
            const isDown = ev.toStatus === 'down';
            return (
              <div
                key={ev.id}
                className="flex items-center justify-between gap-3 p-2.5 rounded-xl bg-slate-950/70 border border-slate-800 hover:border-slate-700"
              >
                <div className="flex items-center gap-2.5 min-w-0">
                  <div className={`p-1.5 rounded-lg shrink-0 ${
                    isDown ? 'bg-rose-500/15 text-rose-400' : 'bg-emerald-500/15 text-emerald-400'
                  }`}>
                    {isDown ? <WifiOff size={14} /> : <CheckCircle2 size={14} />}
                  </div>
                  <div className="min-w-0">
                    <div className="flex items-center gap-1.5 flex-wrap">
                      <span className="font-bold text-white truncate">{ev.devName}</span>
                      {ev.portName && (
                        <span className="px-1.5 py-0.2 rounded bg-slate-800 text-cyan-300 font-mono text-[10px]">
                          {ev.portName}
                        </span>
                      )}
                      <span className={`px-1.5 py-0.2 rounded text-[9px] font-bold uppercase ${
                        isDown ? 'bg-rose-950 text-rose-300 border border-rose-800' : 'bg-emerald-950 text-emerald-300 border border-emerald-800'
                      }`}>
                        {ev.fromStatus.toUpperCase()} → {ev.toStatus.toUpperCase()}
                      </span>
                    </div>
                    <div className="text-[10px] text-slate-500 font-mono mt-0.5">
                      {new Date(ev.timestamp).toLocaleString('id-ID')}
                    </div>
                  </div>
                </div>

                <button
                  type="button"
                  onClick={() => jumpToDevice(ev.devId)}
                  className="p-1.5 rounded-lg bg-slate-800 hover:bg-cyan-950 text-slate-300 hover:text-cyan-300 border border-slate-700 shrink-0"
                  title="Fokus ke perangkat di kanvas"
                >
                  <Crosshair size={13} />
                </button>
              </div>
            );
          })}

          {!loading && !error && tab === 'flapping' && data.flapping.length === 0 && (
            <div className="py-12 text-center text-slate-500 space-y-1">
              <CheckCircle2 size={24} className="mx-auto text-emerald-500/70" />
              <div className="font-semibold text-slate-300">Tidak ada port/perangkat flapping (≥ 3x perubahan status dalam 24J)</div>
            </div>
          )}

          {!loading && tab === 'flapping' && data.flapping.map((item) => (
            <div
              key={item.key}
              className="flex items-center justify-between gap-3 p-2.5 rounded-xl bg-orange-950/20 border border-orange-700/40"
            >
              <div className="flex items-center gap-2.5 min-w-0">
                <div className="p-1.5 rounded-lg bg-orange-500/20 text-orange-400 shrink-0">
                  <AlertTriangle size={14} />
                </div>
                <div className="min-w-0">
                  <div className="flex items-center gap-1.5 flex-wrap">
                    <span className="font-bold text-white truncate">{item.devName}</span>
                    {item.portName && (
                      <span className="px-1.5 py-0.2 rounded bg-slate-800 text-cyan-300 font-mono text-[10px]">
                        {item.portName}
                      </span>
                    )}
                    <span className="px-1.5 py-0.2 rounded bg-orange-950 text-orange-300 border border-orange-700 text-[10px] font-bold">
                      {item.transitionCount}x Flapping
                    </span>
                  </div>
                  <div className="text-[10px] text-slate-400 font-mono mt-0.5">
                    Terakhir: {new Date(item.lastChangedAt).toLocaleString('id-ID')} • Status kini: {item.latestStatus.toUpperCase()}
                  </div>
                </div>
              </div>

              <button
                type="button"
                onClick={() => jumpToDevice(item.devId)}
                className="p-1.5 rounded-lg bg-slate-800 hover:bg-cyan-950 text-slate-300 hover:text-cyan-300 border border-slate-700 shrink-0"
                title="Fokus ke perangkat di kanvas"
              >
                <Crosshair size={13} />
              </button>
            </div>
          ))}
        </div>
      </div>
    </div>
  );
};
