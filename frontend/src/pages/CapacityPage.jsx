import React, { useMemo, useState } from 'react';
import {
  Activity,
  Crosshair,
  Gauge,
  RefreshCw,
  Search,
  X,
} from 'lucide-react';

function formatBps(bps = 0) {
  if (bps >= 1e9) return `${(bps / 1e9).toFixed(2)} Gbps`;
  if (bps >= 1e6) return `${(bps / 1e6).toFixed(1)} Mbps`;
  if (bps >= 1e3) return `${Math.round(bps / 1e3)} Kbps`;
  return `${Math.round(bps)} bps`;
}

export const CapacityPage = ({
  nodes = [],
  edges = [],
  activeTopo = null,
  onSelectEdgeOnTopology,
}) => {
  const [search, setSearch] = useState('');
  const [utilFilter, setUtilFilter] = useState('all'); // 'all' | 'high50' | 'sat80' | 'metro'
  const [minMbpsFilter, setMinMbpsFilter] = useState('all'); // 'all' | '100' | '500' | '1000'
  const [sortBy, setSortBy] = useState('mbps'); // 'mbps' | 'pct'
  const [mediaFilter, setMediaFilter] = useState('all');
  const [graphModal, setGraphModal] = useState(null); // { portId, title, range, tick, error }

  const nodeNameMap = useMemo(() => {
    const map = new Map();
    for (const n of nodes) {
      map.set(n.id, n.data?.sysName || n.data?.hostname || n.id);
    }
    return map;
  }, [nodes]);

  const { rows, stats } = useMemo(() => {
    let saturated = 0;
    let high = 0;
    let metroCount = 0;
    let totalMaxBps = 0;

    const list = edges.map((edge) => {
      const srcName = nodeNameMap.get(edge.source) || edge.source;
      const tgtName = nodeNameMap.get(edge.target) || edge.target;
      const t = edge.data?.traffic || null;
      const util = Number(t?.utilizationPct || 0);
      const maxBps = Number(t?.peakBps ?? t?.maxBps ?? 0);
      const mediaType = edge.data?.mediaType || 'copper';
      const cirMbps = edge.data?.committedMbps || null;
      const circuitId = edge.data?.circuitId || '';

      totalMaxBps += maxBps;
      if (util >= 80) saturated += 1;
      else if (util >= 50) high += 1;
      if (mediaType === 'metro-e') metroCount += 1;

      const sourcePortId =
        edge.data?.sourcePortMetrics?.port_id ||
        (edge.sourceHandle?.startsWith('port-') ? edge.sourceHandle.replace('port-', '') : null);
      const targetPortId =
        edge.data?.targetPortMetrics?.port_id ||
        (edge.targetHandle?.startsWith('port-') ? edge.targetHandle.replace('port-', '') : null);

      return {
        edge,
        srcName,
        tgtName,
        srcPort: edge.data?.sourceLabel || 'port',
        tgtPort: edge.data?.targetLabel || 'port',
        mediaType,
        cirMbps,
        circuitId,
        util,
        maxBps,
        trafficLabel: maxBps > 0 ? formatBps(maxBps) : (t?.trafficLabel || '-'),
        healthStatus: edge.data?.healthStatus || 'online',
        portId: sourcePortId || targetPortId || null,
      };
    });

    list.sort((a, b) =>
      sortBy === 'mbps'
        ? b.maxBps - a.maxBps || b.util - a.util
        : b.util - a.util || b.maxBps - a.maxBps
    );

    return {
      rows: list,
      stats: {
        total: list.length,
        saturated,
        high,
        metroCount,
        totalMaxBps,
      },
    };
  }, [edges, nodeNameMap, sortBy]);

  const filtered = useMemo(() => {
    const q = search.trim().toLowerCase();
    const minBps = minMbpsFilter === 'all' ? 0 : Number(minMbpsFilter) * 1_000_000;
    return rows.filter((r) => {
      if (utilFilter === 'sat80' && r.util < 80) return false;
      if (utilFilter === 'high50' && r.util < 50) return false;
      if (utilFilter === 'metro' && r.mediaType !== 'metro-e') return false;
      if (minBps > 0 && r.maxBps < minBps) return false;
      if (mediaFilter !== 'all' && r.mediaType !== mediaFilter) return false;
      if (!q) return true;
      return (
        r.srcName.toLowerCase().includes(q) ||
        r.tgtName.toLowerCase().includes(q) ||
        r.srcPort.toLowerCase().includes(q) ||
        r.tgtPort.toLowerCase().includes(q) ||
        r.circuitId.toLowerCase().includes(q)
      );
    });
  }, [rows, search, utilFilter, minMbpsFilter, mediaFilter]);

  return (
    <div className="flex-1 h-full overflow-y-auto bg-slate-950 p-4 md:p-6 space-y-4">
      {/* Header */}
      <div className="flex items-center justify-between gap-3 flex-wrap">
        <div>
          <h1 className="text-lg font-bold text-white flex items-center gap-2">
            <Gauge size={20} className="text-cyan-400" />
            <span>Traffic &amp; Capacity Planning</span>
          </h1>
          <p className="text-xs text-slate-400 mt-0.5">
            Topologi aktif: <span className="text-cyan-300 font-semibold">{activeTopo?.name || 'Topologi Utama'}</span>
            {' '}• Total Throughput Terukur: <span className="font-mono text-slate-200">{formatBps(stats.totalMaxBps)}</span>
          </p>
        </div>
      </div>

      {/* Summary Cards */}
      <div className="grid grid-cols-2 sm:grid-cols-4 gap-2.5">
        <button
          type="button"
          onClick={() => setUtilFilter('all')}
          className={`p-3 rounded-xl border text-left transition ${
            utilFilter === 'all' ? 'bg-slate-800 border-cyan-500/50' : 'bg-slate-900/90 border-slate-800 hover:border-slate-700'
          }`}
        >
          <div className="text-[11px] text-slate-400">Total Link</div>
          <div className="text-xl font-bold font-mono text-white">{stats.total}</div>
        </button>

        <button
          type="button"
          onClick={() => setUtilFilter('sat80')}
          className={`p-3 rounded-xl border text-left transition ${
            utilFilter === 'sat80' ? 'bg-rose-950/60 border-rose-500/60' : 'bg-slate-900/90 border-slate-800 hover:border-slate-700'
          }`}
        >
          <div className="text-[11px] text-rose-300">Saturated (&ge; 80%)</div>
          <div className="text-xl font-bold font-mono text-rose-400">{stats.saturated}</div>
        </button>

        <button
          type="button"
          onClick={() => setUtilFilter('high50')}
          className={`p-3 rounded-xl border text-left transition ${
            utilFilter === 'high50' ? 'bg-amber-950/50 border-amber-500/50' : 'bg-slate-900/90 border-slate-800 hover:border-slate-700'
          }`}
        >
          <div className="text-[11px] text-amber-300">Tinggi (&ge; 50%)</div>
          <div className="text-xl font-bold font-mono text-amber-300">{stats.high}</div>
        </button>

        <button
          type="button"
          onClick={() => setUtilFilter('metro')}
          className={`p-3 rounded-xl border text-left transition ${
            utilFilter === 'metro' ? 'bg-sky-950/50 border-sky-500/50' : 'bg-slate-900/90 border-slate-800 hover:border-slate-700'
          }`}
        >
          <div className="text-[11px] text-sky-300">Link Metro-E (CIR)</div>
          <div className="text-xl font-bold font-mono text-sky-300">{stats.metroCount}</div>
        </button>
      </div>

      {/* Inline Port Graph Preview Panel */}
      {graphModal && (
        <div className="p-4 rounded-2xl bg-slate-900 border border-cyan-500/50 space-y-2.5 shadow-xl">
          <div className="flex items-center justify-between gap-2 flex-wrap">
            <div className="flex items-center gap-2 text-xs font-bold text-white">
              <Activity size={15} className="text-cyan-400" />
              <span>Grafik Trafik LibreNMS: {graphModal.title}</span>
            </div>
            <div className="flex items-center gap-1.5">
              {['6h', '24h', '7d', '30d'].map((r) => (
                <button
                  key={r}
                  type="button"
                  onClick={() => setGraphModal((prev) => ({ ...prev, range: r, error: false }))}
                  className={`px-2 py-0.5 rounded text-[11px] font-mono border ${
                    graphModal.range === r
                      ? 'bg-cyan-500/25 text-cyan-200 border-cyan-500/60'
                      : 'bg-slate-950 text-slate-400 border-slate-800 hover:text-slate-200'
                  }`}
                >
                  {r}
                </button>
              ))}
              <button
                type="button"
                onClick={() => setGraphModal((prev) => ({ ...prev, tick: prev.tick + 1, error: false }))}
                className="p-1 rounded bg-slate-950 text-slate-400 hover:text-cyan-300 border border-slate-800"
                title="Refresh grafik"
              >
                <RefreshCw size={12} />
              </button>
              <button
                type="button"
                onClick={() => setGraphModal(null)}
                className="p-1 rounded bg-slate-950 text-slate-400 hover:text-white border border-slate-800"
                title="Tutup grafik"
              >
                <X size={13} />
              </button>
            </div>
          </div>

          <div className="rounded-xl overflow-hidden border border-slate-800 bg-slate-950 p-2">
            {graphModal.error ? (
              <div className="py-6 text-center text-xs text-slate-400">
                Grafik LibreNMS untuk port #{graphModal.portId} tidak tersedia saat ini.
              </div>
            ) : (
              <img
                src={`/api/topology/ports/${encodeURIComponent(graphModal.portId)}/graph?range=${graphModal.range}&t=${graphModal.tick}`}
                alt={graphModal.title}
                className="w-full max-w-2xl mx-auto h-auto rounded-lg"
                onError={() => setGraphModal((prev) => (prev ? { ...prev, error: true } : null))}
              />
            )}
          </div>
        </div>
      )}

      {/* Filter Toolbar */}
      <div className="flex items-center gap-2.5 flex-wrap">
        <div className="relative flex-1 min-w-[220px]">
          <Search size={14} className="absolute left-3 top-1/2 -translate-y-1/2 text-slate-500" />
          <input
            type="text"
            value={search}
            onChange={(e) => setSearch(e.target.value)}
            placeholder="Cari perangkat, port, atau Circuit ID..."
            className="w-full pl-9 pr-3 py-2 rounded-xl bg-slate-900 border border-slate-800 text-xs text-slate-100 placeholder-slate-500 focus:outline-none focus:border-cyan-500"
          />
        </div>

        <select
          value={minMbpsFilter}
          onChange={(e) => setMinMbpsFilter(e.target.value)}
          className="px-3 py-2 rounded-xl bg-slate-900 border border-slate-800 text-xs text-slate-200 focus:outline-none focus:border-cyan-500"
        >
          <option value="all">Semua Kecepatan</option>
          <option value="100">&ge; 100 Mbps</option>
          <option value="500">&ge; 500 Mbps</option>
          <option value="1000">&ge; 1 Gbps</option>
        </select>

        <select
          value={sortBy}
          onChange={(e) => setSortBy(e.target.value)}
          className="px-3 py-2 rounded-xl bg-slate-900 border border-slate-800 text-xs text-cyan-300 font-semibold focus:outline-none focus:border-cyan-500"
        >
          <option value="mbps">Urutkan: Mbps / Gbps</option>
          <option value="pct">Urutkan: % Utilisasi</option>
        </select>

        <select
          value={mediaFilter}
          onChange={(e) => setMediaFilter(e.target.value)}
          className="px-3 py-2 rounded-xl bg-slate-900 border border-slate-800 text-xs text-slate-200 focus:outline-none focus:border-cyan-500"
        >
          <option value="all">Semua Media</option>
          <option value="fiber">Fiber Optic</option>
          <option value="metro-e">Metro-E</option>
          <option value="copper">Copper / UTP</option>
          <option value="wireless">Wireless</option>
        </select>
      </div>

      {/* Capacity Table */}
      <div className="rounded-2xl border border-slate-800 bg-slate-900/80 overflow-hidden">
        <div className="overflow-x-auto">
          <table className="w-full text-left border-collapse text-xs">
            <thead className="bg-slate-950/90 text-slate-400 uppercase text-[10px] tracking-wider border-b border-slate-800">
              <tr>
                <th className="px-4 py-3">Link Perangkat</th>
                <th className="px-4 py-3">Port A ↔ Port B</th>
                <th className="px-4 py-3">Media / CIR</th>
                <th className="px-4 py-3">Trafik Aktual</th>
                <th className="px-4 py-3 w-44">Utilisasi</th>
                <th className="px-4 py-3 text-right">Aksi</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-800/70">
              {filtered.length === 0 ? (
                <tr>
                  <td colSpan={6} className="px-4 py-10 text-center text-slate-500">
                    Tidak ada link yang sesuai filter saat ini.
                  </td>
                </tr>
              ) : (
                filtered.map((row) => {
                  const barColor =
                    row.util >= 80
                      ? 'bg-rose-500'
                      : row.util >= 50
                      ? 'bg-amber-400'
                      : row.util >= 20
                      ? 'bg-cyan-400'
                      : 'bg-emerald-400';

                  return (
                    <tr key={row.edge.id} className="hover:bg-slate-800/40 transition-colors">
                      <td className="px-4 py-2.5 font-bold text-slate-100">
                        {row.srcName} <span className="text-slate-500 font-normal">↔</span> {row.tgtName}
                      </td>
                      <td className="px-4 py-2.5 font-mono text-[11px] text-cyan-300">
                        {row.srcPort} ↔ {row.tgtPort}
                      </td>
                      <td className="px-4 py-2.5 font-mono text-[11px] text-slate-300">
                        <span className="uppercase">{row.mediaType}</span>
                        {row.cirMbps ? <span className="text-sky-300"> • CIR {row.cirMbps}M</span> : null}
                        {row.circuitId ? <div className="text-[10px] text-slate-400">SID: {row.circuitId}</div> : null}
                      </td>
                      <td className="px-4 py-2.5 font-mono text-slate-200">{row.trafficLabel}</td>
                      <td className="px-4 py-2.5">
                        <div className="flex items-center gap-2">
                          <div className="flex-1 h-1.5 rounded-full bg-slate-800 overflow-hidden">
                            <div
                              className={`h-full rounded-full ${barColor}`}
                              style={{ width: `${Math.min(100, Math.max(2, row.util))}%` }}
                            />
                          </div>
                          <span className="font-mono font-bold text-[11px] text-slate-200 w-12 text-right">
                            {row.util.toFixed(1)}%
                          </span>
                        </div>
                      </td>
                      <td className="px-4 py-2.5 text-right">
                        <div className="inline-flex items-center gap-1.5">
                          {row.portId && (
                            <button
                              type="button"
                              onClick={() =>
                                setGraphModal({
                                  portId: row.portId,
                                  title: `${row.srcName}:${row.srcPort} ↔ ${row.tgtName}:${row.tgtPort}`,
                                  range: '24h',
                                  tick: 0,
                                  error: false,
                                })
                              }
                              className="inline-flex items-center gap-1 px-2 py-1 rounded-lg bg-slate-800 hover:bg-cyan-900/60 text-cyan-300 border border-slate-700 text-[11px] font-semibold"
                            >
                              <Activity size={11} />
                              <span>Grafik</span>
                            </button>
                          )}
                          <button
                            type="button"
                            onClick={() => onSelectEdgeOnTopology?.(row.edge)}
                            className="inline-flex items-center gap-1 px-2 py-1 rounded-lg bg-slate-800 hover:bg-slate-700 text-slate-200 border border-slate-700 text-[11px] font-semibold"
                          >
                            <Crosshair size={11} />
                            <span>Peta</span>
                          </button>
                        </div>
                      </td>
                    </tr>
                  );
                })
              )}
            </tbody>
          </table>
        </div>
      </div>
    </div>
  );
};
