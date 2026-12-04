import React, { useCallback, useEffect, useMemo, useState } from 'react';
import {
  Activity,
  AlertTriangle,
  CheckCircle2,
  Crosshair,
  Download,
  History,
  RefreshCw,
  Search,
  WifiOff,
} from 'lucide-react';

function exportIncidentsCsv(events = []) {
  const header = ['Waktu', 'Perangkat', 'Port', 'Dari', 'Menjadi'];
  const lines = [header.join(',')];
  for (const ev of events) {
    const row = [
      new Date(ev.timestamp).toISOString(),
      ev.devName || '',
      ev.portName || '(Device)',
      ev.fromStatus || '',
      ev.toStatus || '',
    ].map((v) => `"${String(v).replace(/"/g, '""')}"`);
    lines.push(row.join(','));
  }
  const blob = new Blob([lines.join('\n')], { type: 'text/csv;charset=utf-8;' });
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url;
  a.download = `nocwatch-incidents-24h.csv`;
  a.click();
  URL.revokeObjectURL(url);
}

export const IncidentsPage = ({ nodes = [], onFocusDeviceOnTopology }) => {
  const [tab, setTab] = useState('timeline'); // 'timeline' | 'flapping'
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState('');
  const [data, setData] = useState({
    events: [],
    flapping: [],
    totalEvents24h: 0,
    flappingCount: 0,
  });

  const [searchTerm, setSearchTerm] = useState('');
  const [transitionFilter, setTransitionFilter] = useState('all'); // 'all' | 'down' | 'up'
  const [scopeFilter, setScopeFilter] = useState('all'); // 'all' | 'device' | 'port'

  const fetchIncidents = useCallback(async () => {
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
  }, []);

  useEffect(() => {
    fetchIncidents();
  }, [fetchIncidents]);

  const jumpToDevice = (devId) => {
    const targetNode = nodes.find((n) => n.id === devId);
    if (targetNode && onFocusDeviceOnTopology) {
      onFocusDeviceOnTopology(targetNode);
    }
  };

  const downCount = useMemo(
    () => (data.events || []).filter((e) => e.toStatus === 'down').length,
    [data.events]
  );

  const topOffender = useMemo(() => {
    const counts = new Map();
    for (const ev of data.events || []) {
      if (ev.toStatus !== 'down') continue;
      const key = `${ev.devName}${ev.portName ? ` : ${ev.portName}` : ''}`;
      counts.set(key, (counts.get(key) || 0) + 1);
    }
    let best = null;
    for (const [label, count] of counts.entries()) {
      if (!best || count > best.count) best = { label, count };
    }
    return best;
  }, [data.events]);

  const q = searchTerm.trim().toLowerCase();

  const filteredEvents = useMemo(() => {
    return (data.events || []).filter((ev) => {
      if (transitionFilter === 'down' && ev.toStatus !== 'down') return false;
      if (transitionFilter === 'up' && ev.toStatus !== 'up') return false;
      if (scopeFilter === 'device' && ev.portName) return false;
      if (scopeFilter === 'port' && !ev.portName) return false;
      if (!q) return true;
      return (
        (ev.devName || '').toLowerCase().includes(q) ||
        (ev.portName || '').toLowerCase().includes(q)
      );
    });
  }, [data.events, transitionFilter, scopeFilter, q]);

  const filteredFlapping = useMemo(() => {
    return (data.flapping || []).filter((item) => {
      if (scopeFilter === 'device' && item.portName) return false;
      if (scopeFilter === 'port' && !item.portName) return false;
      if (!q) return true;
      return (
        (item.devName || '').toLowerCase().includes(q) ||
        (item.portName || '').toLowerCase().includes(q)
      );
    });
  }, [data.flapping, scopeFilter, q]);

  return (
    <div className="flex-1 h-full overflow-y-auto bg-slate-950 text-slate-100 p-4 md:p-6">
      <div className="max-w-7xl mx-auto space-y-4">
        {/* Header */}
        <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 bg-slate-900/70 border border-slate-800 rounded-2xl p-4">
          <div className="flex items-start gap-3">
            <div className="p-2.5 rounded-xl bg-amber-500/15 border border-amber-500/30 text-amber-400 shrink-0">
              <History size={20} />
            </div>
            <div>
              <h1 className="text-lg font-bold text-white">Riwayat Insiden &amp; Flapping (24 Jam)</h1>
              <p className="text-xs text-slate-400 mt-0.5">
                Catatan otomatis perubahan status UP/DOWN perangkat &amp; port fisik serta deteksi flapping.
              </p>
            </div>
          </div>

          <div className="flex items-center gap-2">
            <button
              type="button"
              onClick={() => exportIncidentsCsv(filteredEvents)}
              disabled={filteredEvents.length === 0}
              className="px-3 py-1.5 rounded-xl bg-slate-800 hover:bg-slate-700 text-slate-200 border border-slate-700 text-xs font-semibold flex items-center gap-1.5 disabled:opacity-50"
            >
              <Download size={13} />
              <span>Export CSV</span>
            </button>
            <button
              type="button"
              onClick={fetchIncidents}
              disabled={loading}
              className="px-3 py-1.5 rounded-xl bg-cyan-600 hover:bg-cyan-500 text-white text-xs font-semibold flex items-center gap-1.5 disabled:opacity-50"
            >
              <RefreshCw size={13} className={loading ? 'animate-spin' : ''} />
              <span>Refresh</span>
            </button>
          </div>
        </div>

        {/* KPI Cards */}
        <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-3">
          <div className="p-3.5 rounded-2xl bg-slate-900/70 border border-slate-800">
            <div className="text-[11px] text-slate-400">Total Transisi (24J)</div>
            <div className="text-2xl font-bold text-white mt-0.5">{data.totalEvents24h || 0}</div>
          </div>
          <div className="p-3.5 rounded-2xl bg-slate-900/70 border border-slate-800">
            <div className="text-[11px] text-slate-400">Insiden DOWN</div>
            <div className="text-2xl font-bold text-rose-400 mt-0.5">{downCount}</div>
          </div>
          <div className="p-3.5 rounded-2xl bg-slate-900/70 border border-slate-800">
            <div className="text-[11px] text-slate-400">Kandidat Flapping (≥3x)</div>
            <div className="text-2xl font-bold text-amber-400 mt-0.5">{data.flappingCount || 0}</div>
          </div>
          <div className="p-3.5 rounded-2xl bg-slate-900/70 border border-slate-800">
            <div className="text-[11px] text-slate-400">Top Offender (DOWN)</div>
            <div className="text-xs font-bold text-cyan-300 mt-1 truncate" title={topOffender?.label || '-'}>
              {topOffender ? `${topOffender.label} (${topOffender.count}x)` : 'Tidak ada'}
            </div>
          </div>
        </div>

        {/* Filter & Tabs */}
        <div className="flex flex-col lg:flex-row lg:items-center justify-between gap-3 bg-slate-900/60 border border-slate-800 rounded-2xl p-3">
          <div className="flex items-center gap-2">
            <button
              type="button"
              onClick={() => setTab('timeline')}
              className={`px-3.5 py-1.5 rounded-xl text-xs font-semibold border transition ${
                tab === 'timeline'
                  ? 'bg-cyan-500/20 border-cyan-500/50 text-cyan-200'
                  : 'bg-slate-950 border-slate-800 text-slate-400 hover:text-slate-200'
              }`}
            >
              Timeline 24 Jam ({filteredEvents.length})
            </button>
            <button
              type="button"
              onClick={() => setTab('flapping')}
              className={`px-3.5 py-1.5 rounded-xl text-xs font-semibold border transition flex items-center gap-1.5 ${
                tab === 'flapping'
                  ? 'bg-orange-500/20 border-orange-500/50 text-orange-200'
                  : 'bg-slate-950 border-slate-800 text-slate-400 hover:text-slate-200'
              }`}
            >
              <Activity size={13} />
              <span>Deteksi Flapping ({filteredFlapping.length})</span>
            </button>
          </div>

          <div className="flex flex-wrap items-center gap-2">
            <div className="relative min-w-[210px] flex-1 sm:flex-initial">
              <Search size={13} className="absolute left-3 top-1/2 -translate-y-1/2 text-slate-500" />
              <input
                type="text"
                value={searchTerm}
                onChange={(e) => setSearchTerm(e.target.value)}
                placeholder="Cari perangkat atau port..."
                className="w-full pl-8 pr-3 py-1.5 rounded-xl bg-slate-950 border border-slate-800 text-xs text-white placeholder-slate-500 focus:outline-none focus:border-cyan-500"
              />
            </div>

            {tab === 'timeline' && (
              <select
                value={transitionFilter}
                onChange={(e) => setTransitionFilter(e.target.value)}
                className="px-2.5 py-1.5 rounded-xl bg-slate-950 border border-slate-800 text-xs text-slate-200"
              >
                <option value="all">Semua Transisi</option>
                <option value="down">DOWN saja</option>
                <option value="up">UP / Pulih saja</option>
              </select>
            )}

            <select
              value={scopeFilter}
              onChange={(e) => setScopeFilter(e.target.value)}
              className="px-2.5 py-1.5 rounded-xl bg-slate-950 border border-slate-800 text-xs text-slate-200"
            >
              <option value="all">Device &amp; Port</option>
              <option value="device">Device saja</option>
              <option value="port">Port saja</option>
            </select>
          </div>
        </div>

        {error && (
          <div className="p-3 rounded-xl bg-rose-950/60 border border-rose-500/40 text-rose-200 text-xs">
            {error}
          </div>
        )}

        {/* Table Content */}
        {tab === 'timeline' ? (
          <div className="rounded-2xl border border-slate-800 bg-slate-900/70 overflow-hidden">
            <div className="overflow-x-auto">
              <table className="w-full text-left border-collapse text-xs">
                <thead className="bg-slate-950/90 text-slate-400 uppercase text-[10px] tracking-wider border-b border-slate-800">
                  <tr>
                    <th className="px-4 py-2.5">Waktu</th>
                    <th className="px-4 py-2.5">Perangkat</th>
                    <th className="px-4 py-2.5">Port / Scope</th>
                    <th className="px-4 py-2.5">Transisi Status</th>
                    <th className="px-4 py-2.5 text-right">Aksi</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-800/70">
                  {filteredEvents.length === 0 ? (
                    <tr>
                      <td colSpan={5} className="px-4 py-10 text-center text-slate-500">
                        {loading ? 'Memuat log insiden...' : 'Tidak ada insiden yang cocok dengan filter.'}
                      </td>
                    </tr>
                  ) : (
                    filteredEvents.map((ev) => {
                      const isDown = ev.toStatus === 'down';
                      return (
                        <tr key={ev.id} className="hover:bg-slate-800/35">
                          <td className="px-4 py-2.5 font-mono text-[11px] text-slate-400 whitespace-nowrap">
                            {new Date(ev.timestamp).toLocaleString('id-ID')}
                          </td>
                          <td className="px-4 py-2.5 font-semibold text-white">
                            <div className="flex items-center gap-2">
                              {isDown ? (
                                <WifiOff size={13} className="text-rose-400 shrink-0" />
                              ) : (
                                <CheckCircle2 size={13} className="text-emerald-400 shrink-0" />
                              )}
                              <span>{ev.devName}</span>
                            </div>
                          </td>
                          <td className="px-4 py-2.5 font-mono text-[11px]">
                            {ev.portName ? (
                              <span className="px-2 py-0.5 rounded bg-slate-800 text-cyan-300">
                                {ev.portName}
                              </span>
                            ) : (
                              <span className="text-slate-500">Status Perangkat</span>
                            )}
                          </td>
                          <td className="px-4 py-2.5">
                            <span
                              className={`px-2 py-0.5 rounded text-[10px] font-bold uppercase border ${
                                isDown
                                  ? 'bg-rose-950/70 text-rose-300 border-rose-700/60'
                                  : 'bg-emerald-950/70 text-emerald-300 border-emerald-700/60'
                              }`}
                            >
                              {ev.fromStatus} → {ev.toStatus}
                            </span>
                          </td>
                          <td className="px-4 py-2.5 text-right">
                            <button
                              type="button"
                              onClick={() => jumpToDevice(ev.devId)}
                              className="inline-flex items-center gap-1 px-2.5 py-1 rounded-lg bg-slate-800 hover:bg-cyan-900/60 text-cyan-300 border border-slate-700 text-[11px] font-semibold"
                            >
                              <Crosshair size={11} />
                              <span>Lihat di Peta</span>
                            </button>
                          </td>
                        </tr>
                      );
                    })
                  )}
                </tbody>
              </table>
            </div>
          </div>
        ) : (
          <div className="rounded-2xl border border-slate-800 bg-slate-900/70 overflow-hidden">
            <div className="overflow-x-auto">
              <table className="w-full text-left border-collapse text-xs">
                <thead className="bg-slate-950/90 text-slate-400 uppercase text-[10px] tracking-wider border-b border-slate-800">
                  <tr>
                    <th className="px-4 py-2.5">Perangkat</th>
                    <th className="px-4 py-2.5">Port</th>
                    <th className="px-4 py-2.5">Frekuensi Flapping</th>
                    <th className="px-4 py-2.5">Perubahan Terakhir</th>
                    <th className="px-4 py-2.5">Status Kini</th>
                    <th className="px-4 py-2.5 text-right">Aksi</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-800/70">
                  {filteredFlapping.length === 0 ? (
                    <tr>
                      <td colSpan={6} className="px-4 py-10 text-center text-slate-500">
                        Tidak ada port/perangkat flapping (≥ 3x perubahan status dalam 24J).
                      </td>
                    </tr>
                  ) : (
                    filteredFlapping.map((item) => (
                      <tr key={item.key} className="hover:bg-slate-800/35">
                        <td className="px-4 py-2.5 font-semibold text-white">
                          <div className="flex items-center gap-2">
                            <AlertTriangle size={13} className="text-orange-400 shrink-0" />
                            <span>{item.devName}</span>
                          </div>
                        </td>
                        <td className="px-4 py-2.5 font-mono text-cyan-300 text-[11px]">
                          {item.portName || 'Device'}
                        </td>
                        <td className="px-4 py-2.5">
                          <span className="px-2 py-0.5 rounded bg-orange-950/70 text-orange-300 border border-orange-700/60 text-[10px] font-bold">
                            {item.transitionCount}x Flap
                          </span>
                        </td>
                        <td className="px-4 py-2.5 font-mono text-[11px] text-slate-400">
                          {new Date(item.lastChangedAt).toLocaleString('id-ID')}
                        </td>
                        <td className="px-4 py-2.5">
                          <span
                            className={`px-2 py-0.5 rounded text-[10px] font-bold uppercase ${
                              item.latestStatus === 'down'
                                ? 'bg-rose-950 text-rose-300 border border-rose-700'
                                : 'bg-emerald-950 text-emerald-300 border border-emerald-700'
                            }`}
                          >
                            {item.latestStatus}
                          </span>
                        </td>
                        <td className="px-4 py-2.5 text-right">
                          <button
                            type="button"
                            onClick={() => jumpToDevice(item.devId)}
                            className="inline-flex items-center gap-1 px-2.5 py-1 rounded-lg bg-slate-800 hover:bg-cyan-900/60 text-cyan-300 border border-slate-700 text-[11px] font-semibold"
                          >
                            <Crosshair size={11} />
                            <span>Lihat di Peta</span>
                          </button>
                        </td>
                      </tr>
                    ))
                  )}
                </tbody>
              </table>
            </div>
          </div>
        )}
      </div>
    </div>
  );
};
