import React, { useEffect, useMemo, useState } from 'react';
import {
  Activity,
  AlertTriangle,
  Crosshair,
  Gauge,
  Radio,
  Search,
  X,
} from 'lucide-react';

function classifyOpticalSeverity(opt) {
  const rx = opt?.rxPower;
  const prevRx = opt?.prevRxPower;
  const drop = prevRx != null && prevRx !== 0 && rx != null && rx !== 0 ? Number(prevRx) - Number(rx) : 0;

  if (rx != null && rx !== 0) {
    if (rx <= -32) return { rank: 0, key: 'los', label: 'LOS', badgeClass: 'bg-rose-950/80 text-rose-300 border-rose-500/50' };
    if (rx < -24) return { rank: 1, key: 'critical', label: 'KRITIS', badgeClass: 'bg-rose-950/70 text-rose-300 border-rose-500/40' };
    if (rx < -20 || drop >= 3.5) {
      return { rank: 2, key: 'warning', label: drop >= 3.5 ? `DROP -${drop.toFixed(1)}` : 'TINGGI', badgeClass: 'bg-amber-950/70 text-amber-300 border-amber-500/40' };
    }
  }
  return { rank: 3, key: 'normal', label: 'NORMAL', badgeClass: 'bg-emerald-950/60 text-emerald-300 border-emerald-500/40' };
}

export const OpticalWatchlistDrawer = ({
  isOpen,
  initialTab = 'optical',
  nodes = [],
  edges = [],
  onClose,
  onFocusDevice,
  onSelectEdge,
}) => {
  const [activeTab, setActiveTab] = useState(initialTab);
  const [onlyAlerts, setOnlyAlerts] = useState(false);
  const [trafficSortBy, setTrafficSortBy] = useState('mbps'); // 'mbps' | 'pct'
  const [search, setSearch] = useState('');

  useEffect(() => {
    if (isOpen && initialTab) {
      setActiveTab(initialTab);
    }
  }, [isOpen, initialTab]);

  const opticalRows = useMemo(() => {
    const list = [];
    for (const node of nodes) {
      if (node.type && node.type !== 'deviceNode') continue;
      const devName = node.data?.sysName || node.data?.hostname || node.id;
      for (const port of node.data?.ports || []) {
        const opt = port?.optical;
        if (!opt || (opt.rxPower == null && opt.txPower == null)) continue;
        const severity = classifyOpticalSeverity(opt);
        list.push({
          id: `${node.id}-${port.port_id}`,
          node,
          devName,
          portName: port.ifName || port.ifDescr || 'SFP',
          ifAlias: port.ifAlias || '',
          txPower: opt.txPower,
          rxPower: opt.rxPower,
          vendor: opt.vendor || '',
          wavelength: opt.wavelength || 0,
          severity,
        });
      }
    }

    list.sort((a, b) => {
      if (a.severity.rank !== b.severity.rank) return a.severity.rank - b.severity.rank;
      const rxA = a.rxPower ?? 0;
      const rxB = b.rxPower ?? 0;
      return rxA - rxB;
    });

    return list;
  }, [nodes]);

  const filteredOptical = useMemo(() => {
    const q = search.trim().toLowerCase();
    return opticalRows.filter((row) => {
      if (onlyAlerts && row.severity.key === 'normal') return false;
      if (!q) return true;
      return (
        row.devName.toLowerCase().includes(q) ||
        row.portName.toLowerCase().includes(q) ||
        row.ifAlias.toLowerCase().includes(q)
      );
    });
  }, [opticalRows, onlyAlerts, search]);

  const nodeNameMap = useMemo(() => {
    const map = new Map();
    for (const n of nodes) {
      map.set(n.id, n.data?.sysName || n.data?.hostname || n.id);
    }
    return map;
  }, [nodes]);

  const trafficRows = useMemo(() => {
    const q = search.trim().toLowerCase();
    return edges
      .filter((e) => e.data?.traffic && ((e.data.traffic.peakBps ?? e.data.traffic.maxBps ?? 0) > 0 || e.data.traffic.utilizationPct > 0))
      .map((edge) => {
        const srcName = nodeNameMap.get(edge.source) || edge.source;
        const tgtName = nodeNameMap.get(edge.target) || edge.target;
        const t = edge.data.traffic;
        const util = Number(t.utilizationPct || 0);
        const peakBps = Number(t.peakBps ?? t.maxBps ?? 0);
        return {
          edge,
          srcName,
          tgtName,
          srcPort: edge.data?.sourceLabel || '',
          tgtPort: edge.data?.targetLabel || '',
          trafficLabel: t.trafficLabel || '',
          util,
          peakBps,
          tier: t.trafficTier || 'normal',
          cirMbps: edge.data?.committedMbps || null,
          mediaType: edge.data?.mediaType || 'copper',
        };
      })
      .filter((row) => {
        if (!q) return true;
        return (
          row.srcName.toLowerCase().includes(q) ||
          row.tgtName.toLowerCase().includes(q) ||
          row.srcPort.toLowerCase().includes(q) ||
          row.tgtPort.toLowerCase().includes(q)
        );
      })
      .sort((a, b) =>
        trafficSortBy === 'mbps'
          ? b.peakBps - a.peakBps || b.util - a.util
          : b.util - a.util || b.peakBps - a.peakBps
      );
  }, [edges, nodeNameMap, search, trafficSortBy]);

  if (!isOpen) return null;

  const alertCount = opticalRows.filter((r) => r.severity.key !== 'normal').length;

  return (
    <aside className="fixed top-24 right-3 bottom-3 w-[360px] max-w-[calc(100vw-24px)] bg-slate-900/95 border border-slate-700/80 rounded-2xl shadow-2xl backdrop-blur-md z-40 flex flex-col overflow-hidden">
      {/* Header */}
      <div className="px-4 py-3 border-b border-slate-800 flex items-center justify-between bg-slate-950/60">
        <div className="flex items-center gap-2">
          {activeTab === 'optical' ? (
            <Radio size={16} className="text-orange-400" />
          ) : (
            <Gauge size={16} className="text-cyan-400" />
          )}
          <div>
            <h3 className="text-xs font-bold text-white uppercase tracking-wider">
              {activeTab === 'optical' ? 'SFP / DOM Watchlist' : 'Top Utilized Links'}
            </h3>
            <p className="text-[10px] text-slate-400">
              {activeTab === 'optical'
                ? `${alertCount} alert dari ${opticalRows.length} port optik`
                : `${trafficRows.length} link aktif dengan telemetry trafik`}
            </p>
          </div>
        </div>
        <button
          type="button"
          onClick={onClose}
          className="p-1.5 rounded-lg text-slate-400 hover:text-white hover:bg-slate-800 transition"
          title="Tutup Watchlist"
        >
          <X size={15} />
        </button>
      </div>

      {/* Tabs */}
      <div className="px-3 pt-2.5 pb-2 border-b border-slate-800/80 flex items-center gap-1.5 bg-slate-950/30">
        <button
          type="button"
          onClick={() => setActiveTab('optical')}
          className={`flex-1 py-1.5 px-2.5 rounded-lg text-xs font-semibold flex items-center justify-center gap-1.5 transition ${
            activeTab === 'optical'
              ? 'bg-orange-500/20 text-orange-200 border border-orange-500/40'
              : 'bg-slate-800/60 text-slate-400 hover:text-slate-200 border border-transparent'
          }`}
        >
          <AlertTriangle size={12} />
          <span>SFP Optik ({opticalRows.length})</span>
        </button>
        <button
          type="button"
          onClick={() => setActiveTab('traffic')}
          className={`flex-1 py-1.5 px-2.5 rounded-lg text-xs font-semibold flex items-center justify-center gap-1.5 transition ${
            activeTab === 'traffic'
              ? 'bg-cyan-500/20 text-cyan-200 border border-cyan-500/40'
              : 'bg-slate-800/60 text-slate-400 hover:text-slate-200 border border-transparent'
          }`}
        >
          <Activity size={12} />
          <span>Top Traffic ({trafficRows.length})</span>
        </button>
      </div>

      {/* Search & Filter */}
      <div className="px-3 py-2 border-b border-slate-800/60 flex items-center gap-2">
        <div className="relative flex-1">
          <Search size={13} className="absolute left-2.5 top-1/2 -translate-y-1/2 text-slate-500" />
          <input
            type="text"
            value={search}
            onChange={(e) => setSearch(e.target.value)}
            placeholder="Cari device atau port..."
            className="w-full pl-8 pr-2.5 py-1.5 rounded-lg bg-slate-950 border border-slate-800 text-xs text-slate-200 placeholder-slate-500 focus:outline-none focus:border-cyan-500"
          />
        </div>
        {activeTab === 'optical' ? (
          <button
            type="button"
            onClick={() => setOnlyAlerts((prev) => !prev)}
            className={`px-2.5 py-1.5 rounded-lg text-[11px] font-semibold border transition shrink-0 ${
              onlyAlerts
                ? 'bg-orange-500/20 border-orange-500/50 text-orange-200'
                : 'bg-slate-900 border-slate-800 text-slate-400 hover:text-slate-200'
            }`}
          >
            {onlyAlerts ? 'Alert Saja' : 'Semua'}
          </button>
        ) : (
          <button
            type="button"
            onClick={() => setTrafficSortBy((prev) => (prev === 'mbps' ? 'pct' : 'mbps'))}
            className="px-2.5 py-1.5 rounded-lg text-[11px] font-semibold border bg-slate-900 border-slate-800 text-cyan-300 hover:border-cyan-500/50 transition shrink-0"
            title="Ubah urutan berdasarkan Mbps atau Persentase Utilisasi"
          >
            Sort: {trafficSortBy === 'mbps' ? 'Mbps' : '%'}
          </button>
        )}
      </div>

      {/* List Body */}
      <div className="flex-1 overflow-y-auto p-3 space-y-2">
        {activeTab === 'optical' ? (
          filteredOptical.length === 0 ? (
            <div className="text-center py-10 text-xs text-slate-500">
              {onlyAlerts
                ? 'Tidak ada port SFP yang mengalami degradasi redaman.'
                : 'Tidak ada data sensor optik SFP yang cocok.'}
            </div>
          ) : (
            filteredOptical.map((row) => (
              <div
                key={row.id}
                className="p-2.5 rounded-xl bg-slate-950/80 border border-slate-800 hover:border-slate-700 transition space-y-1.5"
              >
                <div className="flex items-start justify-between gap-2">
                  <div className="min-w-0">
                    <div className="text-xs font-bold text-slate-100 truncate">{row.devName}</div>
                    <div className="text-[11px] font-mono text-amber-300 truncate">
                      {row.portName}
                      {row.ifAlias && row.ifAlias !== row.portName ? (
                        <span className="text-slate-400 font-sans"> • {row.ifAlias}</span>
                      ) : null}
                    </div>
                  </div>
                  <span className={`px-1.5 py-0.5 rounded text-[9px] font-bold border shrink-0 ${row.severity.badgeClass}`}>
                    {row.severity.label}
                  </span>
                </div>

                <div className="flex items-center justify-between text-[11px] font-mono pt-1 border-t border-slate-800/80">
                  <div className="flex items-center gap-3">
                    <span className="text-slate-400">
                      TX: <span className="text-cyan-300">{row.txPower != null ? `${row.txPower} dBm` : '-'}</span>
                    </span>
                    <span className="text-slate-400">
                      RX:{' '}
                      <span className={row.severity.key === 'normal' ? 'text-emerald-300' : 'text-orange-300 font-bold'}>
                        {row.rxPower != null ? `${row.rxPower} dBm` : '-'}
                      </span>
                    </span>
                  </div>
                  <button
                    type="button"
                    onClick={() => onFocusDevice?.(row.node)}
                    className="inline-flex items-center gap-1 px-2 py-0.5 rounded bg-slate-800 hover:bg-cyan-900/60 text-cyan-300 border border-slate-700 hover:border-cyan-500/50 text-[10px] font-sans font-semibold transition"
                  >
                    <Crosshair size={11} />
                    <span>Fokus</span>
                  </button>
                </div>
              </div>
            ))
          )
        ) : trafficRows.length === 0 ? (
          <div className="text-center py-10 text-xs text-slate-500">
            Belum ada link dengan telemetry trafik aktif.
          </div>
        ) : (
          trafficRows.map((row) => {
            const barColor =
              row.util >= 80
                ? 'bg-rose-500'
                : row.util >= 50
                ? 'bg-amber-400'
                : row.util >= 20
                ? 'bg-cyan-400'
                : 'bg-emerald-400';

            return (
              <button
                key={row.edge.id}
                type="button"
                onClick={() => onSelectEdge?.(row.edge)}
                className="w-full text-left p-2.5 rounded-xl bg-slate-950/80 border border-slate-800 hover:border-cyan-500/50 transition space-y-1.5 cursor-pointer"
              >
                <div className="flex items-center justify-between gap-2">
                  <div className="min-w-0">
                    <div className="text-xs font-bold text-slate-100 truncate">
                      {row.srcName} <span className="text-slate-500">↔</span> {row.tgtName}
                    </div>
                    <div className="text-[10px] font-mono text-slate-400 truncate">
                      {row.srcPort} ↔ {row.tgtPort}
                    </div>
                  </div>
                  <span className="text-xs font-bold font-mono text-cyan-300 shrink-0">
                    {row.util.toFixed(1)}%
                  </span>
                </div>

                <div className="w-full h-1.5 rounded-full bg-slate-800 overflow-hidden">
                  <div
                    className={`h-full rounded-full ${barColor}`}
                    style={{ width: `${Math.min(100, Math.max(3, row.util))}%` }}
                  />
                </div>

                <div className="flex items-center justify-between text-[10px] font-mono text-slate-400">
                  <span>{row.trafficLabel}</span>
                  <span>{row.cirMbps ? `CIR ${row.cirMbps}M` : row.mediaType.toUpperCase()}</span>
                </div>
              </button>
            );
          })
        )}
      </div>
    </aside>
  );
};
