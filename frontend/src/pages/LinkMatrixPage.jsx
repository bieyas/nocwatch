import React, { useMemo, useState } from 'react';
import {
  AlertTriangle,
  ArrowRightLeft,
  Cable,
  Crosshair,
  Download,
  Eye,
  Layers,
  Radio,
  Search,
  Table2,
} from 'lucide-react';

function exportLinksCsv(edges = [], nodeMap) {
  const header = ['Source Device', 'Source Port', 'Target Device', 'Target Port', 'Protocol', 'Health', 'Util %', 'VLANs', 'Label'];
  const lines = [header.join(',')];
  for (const e of edges) {
    const d = e.data || {};
    const row = [
      nodeMap.get(e.source) || e.source,
      d.sourceLabel || '',
      nodeMap.get(e.target) || e.target,
      d.targetLabel || '',
      d.protocol || 'LLDP',
      d.healthStatus || 'online',
      d.traffic?.utilizationPct ?? 0,
      (d.vlans || []).join(' '),
      d.label || '',
    ].map((v) => `"${String(v).replace(/"/g, '""')}"`);
    lines.push(row.join(','));
  }
  const blob = new Blob([lines.join('\n')], { type: 'text/csv;charset=utf-8;' });
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url;
  a.download = 'nocwatch-link-matrix.csv';
  a.click();
  URL.revokeObjectURL(url);
}

export const LinkMatrixPage = ({
  edges = [],
  nodes = [],
  onSelectEdgeOnTopology,
  onRestoreHiddenEdge,
}) => {
  const [activeTab, setActiveTab] = useState('links'); // 'links' | 'vlans'
  const [searchTerm, setSearchTerm] = useState('');
  const [filterType, setFilterType] = useState('all'); // 'all' | 'alerts' | 'physical' | 'optical' | 'logical' | 'manual' | 'hidden'
  const [sortBy, setSortBy] = useState('default'); // 'default' | 'traffic' | 'health'

  const nodeMap = useMemo(() => {
    const map = new Map();
    nodes.forEach((n) => {
      map.set(n.id, n.data?.sysName || n.data?.label || n.id);
    });
    return map;
  }, [nodes]);

  const stats = useMemo(() => {
    let alerts = 0;
    let optical = 0;
    let manual = 0;
    let hidden = 0;
    for (const e of edges) {
      const d = e.data || {};
      if (d.hidden) {
        hidden += 1;
        continue;
      }
      if (d.healthStatus === 'offline' || d.healthStatus === 'degraded') alerts += 1;
      if (d.isOptical) optical += 1;
      if (d.isManual) manual += 1;
    }
    return { total: edges.length, alerts, optical, manual, hidden };
  }, [edges]);

  const filteredEdges = useMemo(() => {
    const q = searchTerm.trim().toLowerCase();
    const list = edges.filter((e) => {
      const d = e.data || {};
      if (filterType === 'hidden') {
        if (!d.hidden) return false;
      } else if (d.hidden) {
        return false;
      }
      if (filterType === 'alerts' && d.healthStatus !== 'offline' && d.healthStatus !== 'degraded') return false;
      if (filterType === 'physical' && d.isPhysicalLink === false) return false;
      if (filterType === 'logical' && d.isPhysicalLink !== false) return false;
      if (filterType === 'optical' && !d.isOptical) return false;
      if (filterType === 'manual' && !d.isManual) return false;

      if (!q) return true;
      const srcName = (nodeMap.get(e.source) || e.source).toLowerCase();
      const tgtName = (nodeMap.get(e.target) || e.target).toLowerCase();
      return (
        srcName.includes(q) ||
        tgtName.includes(q) ||
        (d.sourceLabel || '').toLowerCase().includes(q) ||
        (d.targetLabel || '').toLowerCase().includes(q) ||
        (d.vlans || []).join(' ').toLowerCase().includes(q) ||
        (d.label || '').toLowerCase().includes(q)
      );
    });

    if (sortBy === 'traffic') {
      return [...list].sort(
        (a, b) => (b.data?.traffic?.utilizationPct || 0) - (a.data?.traffic?.utilizationPct || 0)
      );
    }
    if (sortBy === 'health') {
      const rank = { offline: 0, degraded: 1, admin_down: 2, online: 3 };
      return [...list].sort(
        (a, b) => (rank[a.data?.healthStatus] ?? 3) - (rank[b.data?.healthStatus] ?? 3)
      );
    }
    return list;
  }, [edges, filterType, searchTerm, sortBy, nodeMap]);

  // Aggregate VLAN Matrix across all visible links
  const vlanGroups = useMemo(() => {
    const q = searchTerm.trim().toLowerCase();
    const map = new Map();
    for (const e of edges) {
      const d = e.data || {};
      if (d.hidden) continue;
      for (const v of d.vlans || []) {
        const key = String(v);
        if (!map.has(key)) {
          map.set(key, {
            vlan: key,
            links: [],
            devices: new Set(),
            alertCount: 0,
          });
        }
        const g = map.get(key);
        g.links.push(e);
        g.devices.add(nodeMap.get(e.source) || e.source);
        g.devices.add(nodeMap.get(e.target) || e.target);
        if (d.healthStatus === 'offline' || d.healthStatus === 'degraded') g.alertCount += 1;
      }
    }

    return Array.from(map.values())
      .filter((g) => {
        if (!q) return true;
        if (`vlan ${g.vlan}`.includes(q) || g.vlan.toLowerCase().includes(q)) return true;
        return Array.from(g.devices).some((dev) => dev.toLowerCase().includes(q));
      })
      .sort((a, b) => Number(a.vlan) - Number(b.vlan));
  }, [edges, nodeMap, searchTerm]);

  return (
    <div className="flex-1 h-full overflow-y-auto bg-slate-950 text-slate-100 p-4 md:p-6">
      <div className="max-w-7xl mx-auto space-y-4">
        {/* Header */}
        <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 bg-slate-900/70 border border-slate-800 rounded-2xl p-4">
          <div className="flex items-start gap-3">
            <div className="p-2.5 rounded-xl bg-cyan-500/15 border border-cyan-500/30 text-cyan-400 shrink-0">
              <Table2 size={20} />
            </div>
            <div>
              <h1 className="text-lg font-bold text-white">Link Matrix &amp; VLAN Segmentation</h1>
              <p className="text-xs text-slate-400 mt-0.5">
                Inventaris seluruh koneksi fisik/logical, status kesehatan link, utilisasi traffic, dan distribusi VLAN.
              </p>
            </div>
          </div>

          <button
            type="button"
            onClick={() => exportLinksCsv(filteredEdges, nodeMap)}
            disabled={filteredEdges.length === 0}
            className="px-3 py-1.5 rounded-xl bg-slate-800 hover:bg-slate-700 text-slate-200 border border-slate-700 text-xs font-semibold flex items-center gap-1.5 disabled:opacity-50 self-start sm:self-auto"
          >
            <Download size={13} />
            <span>Export CSV</span>
          </button>
        </div>

        {/* KPI Cards */}
        <div className="grid grid-cols-2 lg:grid-cols-4 gap-3">
          <div className="p-3.5 rounded-2xl bg-slate-900/70 border border-slate-800">
            <div className="text-[11px] text-slate-400">Total Links</div>
            <div className="text-2xl font-bold text-white mt-0.5">{stats.total}</div>
          </div>
          <div className="p-3.5 rounded-2xl bg-slate-900/70 border border-slate-800">
            <div className="text-[11px] text-slate-400">Bermasalah (Putus/Degradasi)</div>
            <div className="text-2xl font-bold text-rose-400 mt-0.5">{stats.alerts}</div>
          </div>
          <div className="p-3.5 rounded-2xl bg-slate-900/70 border border-slate-800">
            <div className="text-[11px] text-slate-400">Fiber Optic</div>
            <div className="text-2xl font-bold text-amber-300 mt-0.5">{stats.optical}</div>
          </div>
          <div className="p-3.5 rounded-2xl bg-slate-900/70 border border-slate-800">
            <div className="text-[11px] text-slate-400">Manual / Hidden</div>
            <div className="text-2xl font-bold text-cyan-300 mt-0.5">
              {stats.manual} <span className="text-sm text-slate-500">/ {stats.hidden} hidden</span>
            </div>
          </div>
        </div>

        {/* Tabs & Search */}
        <div className="flex flex-col lg:flex-row lg:items-center justify-between gap-3 bg-slate-900/60 border border-slate-800 rounded-2xl p-3">
          <div className="flex items-center gap-2">
            <button
              type="button"
              onClick={() => setActiveTab('links')}
              className={`px-3.5 py-1.5 rounded-xl text-xs font-semibold border transition flex items-center gap-1.5 ${
                activeTab === 'links'
                  ? 'bg-cyan-500/20 border-cyan-500/50 text-cyan-200'
                  : 'bg-slate-950 border-slate-800 text-slate-400 hover:text-slate-200'
              }`}
            >
              <ArrowRightLeft size={13} />
              <span>Link Matrix ({filteredEdges.length})</span>
            </button>
            <button
              type="button"
              onClick={() => setActiveTab('vlans')}
              className={`px-3.5 py-1.5 rounded-xl text-xs font-semibold border transition flex items-center gap-1.5 ${
                activeTab === 'vlans'
                  ? 'bg-purple-500/20 border-purple-500/50 text-purple-200'
                  : 'bg-slate-950 border-slate-800 text-slate-400 hover:text-slate-200'
              }`}
            >
              <Layers size={13} />
              <span>VLAN Matrix ({vlanGroups.length})</span>
            </button>
          </div>

          <div className="flex flex-wrap items-center gap-2">
            <div className="relative min-w-[220px] flex-1 sm:flex-initial">
              <Search size={13} className="absolute left-3 top-1/2 -translate-y-1/2 text-slate-500" />
              <input
                type="text"
                value={searchTerm}
                onChange={(e) => setSearchTerm(e.target.value)}
                placeholder="Cari router, port, atau VLAN..."
                className="w-full pl-8 pr-3 py-1.5 rounded-xl bg-slate-950 border border-slate-800 text-xs text-white placeholder-slate-500 focus:outline-none focus:border-cyan-500"
              />
            </div>

            {activeTab === 'links' && (
              <select
                value={sortBy}
                onChange={(e) => setSortBy(e.target.value)}
                className="px-2.5 py-1.5 rounded-xl bg-slate-950 border border-slate-800 text-xs text-slate-200"
              >
                <option value="default">Urutan Default</option>
                <option value="traffic">Utilisasi Tertinggi</option>
                <option value="health">Bermasalah Teratas</option>
              </select>
            )}
          </div>
        </div>

        {/* Link Matrix Filter Pills */}
        {activeTab === 'links' && (
          <div className="flex items-center gap-1.5 flex-wrap text-xs">
            {[
              { id: 'all', label: `Semua (${stats.total - stats.hidden})` },
              { id: 'alerts', label: `Bermasalah (${stats.alerts})` },
              { id: 'physical', label: 'Fisik Saja' },
              { id: 'optical', label: `Fiber Optic (${stats.optical})` },
              { id: 'logical', label: 'Logical / VLAN' },
              { id: 'manual', label: `Manual (${stats.manual})` },
              ...(stats.hidden > 0 ? [{ id: 'hidden', label: `Hidden (${stats.hidden})` }] : []),
            ].map((pill) => (
              <button
                key={pill.id}
                type="button"
                onClick={() => setFilterType(pill.id)}
                className={`px-3 py-1 rounded-xl font-semibold border transition ${
                  filterType === pill.id
                    ? pill.id === 'alerts'
                      ? 'bg-rose-500/20 border-rose-500/50 text-rose-200'
                      : 'bg-cyan-500/20 border-cyan-500/50 text-cyan-200'
                    : 'bg-slate-900 border-slate-800 text-slate-400 hover:text-slate-200'
                }`}
              >
                {pill.label}
              </button>
            ))}
          </div>
        )}

        {/* TAB 1: LINK MATRIX TABLE */}
        {activeTab === 'links' ? (
          <div className="rounded-2xl border border-slate-800 bg-slate-900/70 overflow-hidden">
            <div className="overflow-x-auto">
              <table className="w-full text-left border-collapse text-xs">
                <thead className="bg-slate-950/90 text-slate-400 uppercase text-[10px] tracking-wider border-b border-slate-800">
                  <tr>
                    <th className="px-4 py-2.5">Source</th>
                    <th className="px-4 py-2.5">Target</th>
                    <th className="px-4 py-2.5">Media / Protokol</th>
                    <th className="px-4 py-2.5">VLAN</th>
                    <th className="px-4 py-2.5">Utilisasi</th>
                    <th className="px-4 py-2.5">Health</th>
                    <th className="px-4 py-2.5 text-right">Aksi</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-800/70">
                  {filteredEdges.length === 0 ? (
                    <tr>
                      <td colSpan={7} className="px-4 py-10 text-center text-slate-500">
                        Tidak ada link yang cocok dengan filter saat ini.
                      </td>
                    </tr>
                  ) : (
                    filteredEdges.map((edge) => {
                      const d = edge.data || {};
                      const srcName = nodeMap.get(edge.source) || edge.source;
                      const tgtName = nodeMap.get(edge.target) || edge.target;
                      const util = d.traffic?.utilizationPct ?? null;
                      return (
                        <tr key={edge.id} className="hover:bg-slate-800/35">
                          <td className="px-4 py-2.5">
                            <div className="font-semibold text-white">{srcName}</div>
                            <div className="font-mono text-[10px] text-emerald-300">{d.sourceLabel || '-'}</div>
                          </td>
                          <td className="px-4 py-2.5">
                            <div className="font-semibold text-white">{tgtName}</div>
                            <div className="font-mono text-[10px] text-cyan-300">{d.targetLabel || '-'}</div>
                          </td>
                          <td className="px-4 py-2.5">
                            <div className="flex items-center gap-1.5">
                              {d.isOptical ? (
                                <Radio size={12} className="text-amber-400" />
                              ) : (
                                <Cable size={12} className="text-cyan-400" />
                              )}
                              <span className="font-mono uppercase text-[11px] text-slate-200">
                                {d.protocol || 'LLDP'}
                              </span>
                            </div>
                            {d.label && <div className="text-[10px] text-blue-300">{d.label}</div>}
                          </td>
                          <td className="px-4 py-2.5 font-mono text-[11px] text-purple-300">
                            {d.vlans?.length > 0 ? d.vlans.slice(0, 4).join(', ') + (d.vlans.length > 4 ? ` +${d.vlans.length - 4}` : '') : '-'}
                          </td>
                          <td className="px-4 py-2.5 font-mono text-[11px]">
                            {util != null ? (
                              <span className={util >= 80 ? 'text-rose-300 font-bold' : util >= 50 ? 'text-amber-300' : 'text-slate-200'}>
                                {util.toFixed(1)}%
                              </span>
                            ) : (
                              <span className="text-slate-500">-</span>
                            )}
                          </td>
                          <td className="px-4 py-2.5">
                            <span
                              className={`px-2 py-0.5 rounded text-[10px] font-bold uppercase border ${
                                d.healthStatus === 'offline'
                                  ? 'bg-rose-950 text-rose-300 border-rose-700'
                                  : d.healthStatus === 'degraded'
                                  ? 'bg-amber-950 text-orange-300 border-orange-700'
                                  : d.healthStatus === 'admin_down'
                                  ? 'bg-slate-800 text-slate-400 border-slate-700'
                                  : 'bg-emerald-950/70 text-emerald-300 border-emerald-800/70'
                              }`}
                            >
                              {d.healthStatus || 'online'}
                            </span>
                          </td>
                          <td className="px-4 py-2.5 text-right">
                            {d.hidden ? (
                              <button
                                type="button"
                                onClick={() => onRestoreHiddenEdge?.(edge.id)}
                                className="inline-flex items-center gap-1 px-2.5 py-1 rounded-lg bg-emerald-950/70 hover:bg-emerald-900 text-emerald-300 border border-emerald-700 text-[11px] font-semibold"
                              >
                                <Eye size={11} />
                                <span>Restore</span>
                              </button>
                            ) : (
                              <button
                                type="button"
                                onClick={() => onSelectEdgeOnTopology?.(edge)}
                                className="inline-flex items-center gap-1 px-2.5 py-1 rounded-lg bg-slate-800 hover:bg-cyan-900/60 text-cyan-300 border border-slate-700 text-[11px] font-semibold"
                              >
                                <Crosshair size={11} />
                                <span>Lihat di Peta</span>
                              </button>
                            )}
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
          /* TAB 2: VLAN MATRIX */
          <div className="grid grid-cols-1 md:grid-cols-2 gap-3">
            {vlanGroups.length === 0 ? (
              <div className="md:col-span-2 p-10 text-center text-xs text-slate-500 bg-slate-900/60 border border-slate-800 rounded-2xl">
                Tidak ada VLAN yang terdeteksi pada link saat ini.
              </div>
            ) : (
              vlanGroups.map((g) => (
                <div
                  key={g.vlan}
                  className="p-4 rounded-2xl bg-slate-900/70 border border-slate-800 space-y-2.5"
                >
                  <div className="flex items-center justify-between gap-2">
                    <div className="flex items-center gap-2">
                      <span className="px-2.5 py-0.5 rounded-lg bg-purple-500/20 border border-purple-500/40 text-purple-200 font-mono font-bold text-xs">
                        VLAN {g.vlan}
                      </span>
                      <span className="text-[11px] text-slate-400">
                        {g.links.length} link • {g.devices.size} perangkat
                      </span>
                    </div>
                    {g.alertCount > 0 && (
                      <span className="px-2 py-0.5 rounded bg-rose-950/70 border border-rose-700/60 text-rose-300 text-[10px] font-bold flex items-center gap-1">
                        <AlertTriangle size={11} />
                        {g.alertCount} bermasalah
                      </span>
                    )}
                  </div>

                  <div className="flex flex-wrap gap-1.5">
                    {g.links.slice(0, 10).map((edge) => {
                      const src = nodeMap.get(edge.source) || edge.source;
                      const tgt = nodeMap.get(edge.target) || edge.target;
                      const isAlert =
                        edge.data?.healthStatus === 'offline' || edge.data?.healthStatus === 'degraded';
                      return (
                        <button
                          key={edge.id}
                          type="button"
                          onClick={() => onSelectEdgeOnTopology?.(edge)}
                          className={`px-2 py-1 rounded-lg border text-[10px] font-mono transition ${
                            isAlert
                              ? 'bg-rose-950/50 border-rose-700/60 text-rose-200 hover:bg-rose-900/50'
                              : 'bg-slate-950 border-slate-800 text-slate-300 hover:border-cyan-500/50 hover:text-cyan-200'
                          }`}
                          title="Klik untuk melihat link ini di peta"
                        >
                          {src}:{edge.data?.sourceLabel || '?'} ↔ {tgt}:{edge.data?.targetLabel || '?'}
                        </button>
                      );
                    })}
                    {g.links.length > 10 && (
                      <span className="text-[10px] text-slate-500 self-center">
                        +{g.links.length - 10} link lainnya
                      </span>
                    )}
                  </div>
                </div>
              ))
            )}
          </div>
        )}
      </div>
    </div>
  );
};
