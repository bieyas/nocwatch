import React, { useMemo, useState } from 'react';
import {
  AlertTriangle,
  Crosshair,
  Radio,
  Search,
} from 'lucide-react';

function classifyOptical(opt) {
  const rx = opt?.rxPower;
  const prevRx = opt?.prevRxPower;
  const drop =
    prevRx != null && prevRx !== 0 && rx != null && rx !== 0
      ? Number(prevRx) - Number(rx)
      : 0;

  if (rx != null && rx !== 0) {
    if (rx <= -32) {
      return { rank: 0, key: 'los', label: 'LOS', badgeClass: 'bg-rose-950/80 text-rose-300 border-rose-500/50', drop };
    }
    if (rx < -24) {
      return { rank: 1, key: 'critical', label: 'KRITIS', badgeClass: 'bg-rose-950/70 text-rose-300 border-rose-500/40', drop };
    }
    if (rx < -20 || drop >= 3.5) {
      return {
        rank: 2,
        key: 'warning',
        label: drop >= 3.5 ? `DROP -${drop.toFixed(1)}` : 'TINGGI',
        badgeClass: 'bg-amber-950/70 text-amber-300 border-amber-500/40',
        drop,
      };
    }
  }
  return { rank: 3, key: 'normal', label: 'NORMAL', badgeClass: 'bg-emerald-950/60 text-emerald-300 border-emerald-500/40', drop };
}

export const OpticalPage = ({
  nodes = [],
  activeTopo = null,
  onFocusDeviceOnTopology,
}) => {
  const [search, setSearch] = useState('');
  const [statusFilter, setStatusFilter] = useState('all'); // 'all' | 'alerts' | 'los' | 'critical' | 'warning' | 'normal'
  const [popFilter, setPopFilter] = useState('all');

  const { rows, popOptions, counts } = useMemo(() => {
    const list = [];
    const pops = new Set();
    const stat = { total: 0, los: 0, critical: 0, warning: 0, normal: 0 };

    for (const node of nodes) {
      if (node.type && node.type !== 'deviceNode') continue;
      const devName = node.data?.sysName || node.data?.hostname || node.id;
      const role = (node.data?.deviceRole || 'router').toUpperCase();
      const popGroup = (node.data?.popGroup || '').trim();
      if (popGroup) pops.add(popGroup);

      for (const port of node.data?.ports || []) {
        const opt = port?.optical;
        if (!opt || (opt.rxPower == null && opt.txPower == null)) continue;

        const cls = classifyOptical(opt);
        stat.total += 1;
        stat[cls.key] += 1;

        list.push({
          id: `${node.id}-${port.port_id}`,
          node,
          devName,
          role,
          popGroup,
          portName: port.ifName || port.ifDescr || 'SFP',
          ifAlias: port.ifAlias || '',
          vendor: opt.vendor || '-',
          wavelength: opt.wavelength || 0,
          txPower: opt.txPower != null ? Number(opt.txPower) : null,
          rxPower: opt.rxPower != null ? Number(opt.rxPower) : null,
          temperature: opt.temperature != null ? Number(opt.temperature) : null,
          voltage: opt.voltage != null ? Number(opt.voltage) : null,
          rxLoss: Boolean(opt.rxLoss),
          cls,
        });
      }
    }

    list.sort((a, b) => {
      if (a.cls.rank !== b.cls.rank) return a.cls.rank - b.cls.rank;
      return (a.rxPower ?? 0) - (b.rxPower ?? 0);
    });

    return {
      rows: list,
      popOptions: Array.from(pops).sort(),
      counts: stat,
    };
  }, [nodes]);

  const filtered = useMemo(() => {
    const q = search.trim().toLowerCase();
    return rows.filter((r) => {
      if (statusFilter === 'alerts' && r.cls.key === 'normal') return false;
      if (statusFilter !== 'all' && statusFilter !== 'alerts' && r.cls.key !== statusFilter) return false;
      if (popFilter !== 'all' && r.popGroup !== popFilter) return false;
      if (!q) return true;
      return (
        r.devName.toLowerCase().includes(q) ||
        r.portName.toLowerCase().includes(q) ||
        r.ifAlias.toLowerCase().includes(q) ||
        r.vendor.toLowerCase().includes(q)
      );
    });
  }, [rows, search, statusFilter, popFilter]);

  const alertTotal = counts.los + counts.critical + counts.warning;

  return (
    <div className="flex-1 h-full overflow-y-auto bg-slate-950 p-4 md:p-6 space-y-4">
      {/* Header */}
      <div className="flex items-center justify-between gap-3 flex-wrap">
        <div>
          <h1 className="text-lg font-bold text-white flex items-center gap-2">
            <Radio size={20} className="text-orange-400" />
            <span>SFP &amp; Optical DOM Audit</span>
          </h1>
          <p className="text-xs text-slate-400 mt-0.5">
            Topologi aktif: <span className="text-cyan-300 font-semibold">{activeTopo?.name || 'Topologi Utama'}</span>
            {' '}• {counts.total} port optik terpantau
          </p>
        </div>
      </div>

      {/* Summary Cards */}
      <div className="grid grid-cols-2 sm:grid-cols-5 gap-2.5">
        <button
          type="button"
          onClick={() => setStatusFilter('all')}
          className={`p-3 rounded-xl border text-left transition ${
            statusFilter === 'all' ? 'bg-slate-800 border-cyan-500/50' : 'bg-slate-900/90 border-slate-800 hover:border-slate-700'
          }`}
        >
          <div className="text-[11px] text-slate-400">Total SFP</div>
          <div className="text-xl font-bold font-mono text-white">{counts.total}</div>
        </button>

        <button
          type="button"
          onClick={() => setStatusFilter('alerts')}
          className={`p-3 rounded-xl border text-left transition ${
            statusFilter === 'alerts' ? 'bg-orange-950/50 border-orange-500/60' : 'bg-slate-900/90 border-slate-800 hover:border-slate-700'
          }`}
        >
          <div className="text-[11px] text-orange-300 flex items-center gap-1">
            <AlertTriangle size={11} /> Total Alert
          </div>
          <div className="text-xl font-bold font-mono text-orange-300">{alertTotal}</div>
        </button>

        <button
          type="button"
          onClick={() => setStatusFilter('los')}
          className={`p-3 rounded-xl border text-left transition ${
            statusFilter === 'los' ? 'bg-rose-950/60 border-rose-500/60' : 'bg-slate-900/90 border-slate-800 hover:border-slate-700'
          }`}
        >
          <div className="text-[11px] text-rose-300">LOS (&le; -32 dBm)</div>
          <div className="text-xl font-bold font-mono text-rose-400">{counts.los}</div>
        </button>

        <button
          type="button"
          onClick={() => setStatusFilter('critical')}
          className={`p-3 rounded-xl border text-left transition ${
            statusFilter === 'critical' ? 'bg-rose-950/40 border-rose-500/50' : 'bg-slate-900/90 border-slate-800 hover:border-slate-700'
          }`}
        >
          <div className="text-[11px] text-rose-300">Kritis (&lt; -24 dBm)</div>
          <div className="text-xl font-bold font-mono text-rose-300">{counts.critical}</div>
        </button>

        <button
          type="button"
          onClick={() => setStatusFilter('warning')}
          className={`p-3 rounded-xl border text-left transition ${
            statusFilter === 'warning' ? 'bg-amber-950/50 border-amber-500/50' : 'bg-slate-900/90 border-slate-800 hover:border-slate-700'
          }`}
        >
          <div className="text-[11px] text-amber-300">Tinggi / Drop</div>
          <div className="text-xl font-bold font-mono text-amber-300">{counts.warning}</div>
        </button>
      </div>

      {/* Filter Toolbar */}
      <div className="flex items-center gap-2.5 flex-wrap">
        <div className="relative flex-1 min-w-[220px]">
          <Search size={14} className="absolute left-3 top-1/2 -translate-y-1/2 text-slate-500" />
          <input
            type="text"
            value={search}
            onChange={(e) => setSearch(e.target.value)}
            placeholder="Cari perangkat, port SFP, alias, atau vendor..."
            className="w-full pl-9 pr-3 py-2 rounded-xl bg-slate-900 border border-slate-800 text-xs text-slate-100 placeholder-slate-500 focus:outline-none focus:border-cyan-500"
          />
        </div>

        {popOptions.length > 0 && (
          <select
            value={popFilter}
            onChange={(e) => setPopFilter(e.target.value)}
            className="px-3 py-2 rounded-xl bg-slate-900 border border-slate-800 text-xs text-slate-200 focus:outline-none focus:border-cyan-500"
          >
            <option value="all">Semua POP / Area</option>
            {popOptions.map((pop) => (
              <option key={pop} value={pop}>{pop}</option>
            ))}
          </select>
        )}
      </div>

      {/* Optical Table */}
      <div className="rounded-2xl border border-slate-800 bg-slate-900/80 overflow-hidden">
        <div className="overflow-x-auto">
          <table className="w-full text-left border-collapse text-xs">
            <thead className="bg-slate-950/90 text-slate-400 uppercase text-[10px] tracking-wider border-b border-slate-800">
              <tr>
                <th className="px-4 py-3">Perangkat</th>
                <th className="px-4 py-3">Port SFP / Deskripsi</th>
                <th className="px-4 py-3">Transceiver</th>
                <th className="px-4 py-3">TX Power</th>
                <th className="px-4 py-3">RX Power</th>
                <th className="px-4 py-3">Suhu / Vcc</th>
                <th className="px-4 py-3">Status</th>
                <th className="px-4 py-3 text-right">Aksi</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-800/70">
              {filtered.length === 0 ? (
                <tr>
                  <td colSpan={8} className="px-4 py-10 text-center text-slate-500">
                    Tidak ada port SFP yang sesuai filter saat ini.
                  </td>
                </tr>
              ) : (
                filtered.map((row) => (
                  <tr key={row.id} className="hover:bg-slate-800/40 transition-colors">
                    <td className="px-4 py-2.5">
                      <div className="font-bold text-slate-100">{row.devName}</div>
                      <div className="text-[10px] text-slate-400 font-mono">
                        {row.role}{row.popGroup ? ` • ${row.popGroup}` : ''}
                      </div>
                    </td>
                    <td className="px-4 py-2.5">
                      <div className="font-mono text-amber-300 font-semibold">{row.portName}</div>
                      {row.ifAlias && row.ifAlias !== row.portName && (
                        <div className="text-[11px] text-slate-400 truncate max-w-[240px]">{row.ifAlias}</div>
                      )}
                    </td>
                    <td className="px-4 py-2.5 font-mono text-[11px] text-slate-300">
                      {row.vendor} {row.wavelength ? `(${row.wavelength}nm)` : ''}
                    </td>
                    <td className="px-4 py-2.5 font-mono text-cyan-300">
                      {row.txPower != null ? `${row.txPower} dBm` : '-'}
                    </td>
                    <td className="px-4 py-2.5 font-mono font-bold">
                      <span className={row.cls.key === 'normal' ? 'text-emerald-300' : 'text-orange-300'}>
                        {row.rxPower != null ? `${row.rxPower} dBm` : '-'}
                      </span>
                    </td>
                    <td className="px-4 py-2.5 font-mono text-[11px] text-slate-300">
                      <div className="flex items-center gap-1.5 flex-wrap">
                        <span>{row.temperature != null ? `${row.temperature}°C` : '-'}</span>
                        {row.voltage != null && <span className="text-slate-500">• {row.voltage}V</span>}
                        {row.rxLoss && (
                          <span className="px-1.5 py-0.2 rounded bg-rose-950 border border-rose-700 text-rose-300 text-[9px] font-bold">
                            RX LOS
                          </span>
                        )}
                      </div>
                    </td>
                    <td className="px-4 py-2.5">
                      <span className={`px-2 py-0.5 rounded border text-[10px] font-bold ${row.cls.badgeClass}`}>
                        {row.cls.label}
                      </span>
                    </td>
                    <td className="px-4 py-2.5 text-right">
                      <button
                        type="button"
                        onClick={() => onFocusDeviceOnTopology?.(row.node)}
                        className="inline-flex items-center gap-1 px-2.5 py-1 rounded-lg bg-slate-800 hover:bg-cyan-900/60 text-cyan-300 border border-slate-700 hover:border-cyan-500/50 text-[11px] font-semibold transition"
                      >
                        <Crosshair size={12} />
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
    </div>
  );
};
