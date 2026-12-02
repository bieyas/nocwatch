import React, { useMemo } from 'react';
import { intToIp, ipToInt } from '../../utils/ipamUtils';

export const IpamVisualGrid = ({
  subnet,
  conflictIpsSet,
  onSelectFreeIp,
  onSelectEntry,
}) => {
  const cells = useMemo(() => {
    if (!subnet || subnet.prefixLen < 24 || subnet.prefixLen > 32) return [];
    const entryByIp = new Map();
    for (const e of subnet.entries || []) {
      if (!entryByIp.has(e.ip)) entryByIp.set(e.ip, []);
      entryByIp.get(e.ip).push(e);
    }

    const start = ipToInt(subnet.networkIp);
    const end = ipToInt(subnet.broadcastIp);
    const list = [];

    for (let cur = start; cur <= end; cur += 1) {
      const ip = intToIp(cur >>> 0);
      const lastOctet = cur & 255;
      const isNetwork = subnet.prefixLen < 31 && cur === start;
      const isBroadcast = subnet.prefixLen < 31 && cur === end;
      const entries = entryByIp.get(ip) || [];
      const isConflict = conflictIpsSet.has(ip);
      const isReserved = entries.some((e) => e.source === 'manual' || e.status === 'reserved' || e.status === 'gateway');
      const isActive = entries.length > 0 && !isReserved;

      list.push({
        ip,
        lastOctet,
        isNetwork,
        isBroadcast,
        entries,
        isConflict,
        isReserved,
        isActive,
      });
    }
    return list;
  }, [subnet, conflictIpsSet]);

  if (!subnet) return null;

  if (subnet.prefixLen < 24) {
    return (
      <div className="p-6 rounded-xl border border-slate-800 bg-slate-950/60 text-center text-xs text-slate-400">
        Visual Grid hanya tersedia untuk blok <span className="font-mono text-slate-200">/24</span> sampai{' '}
        <span className="font-mono text-slate-200">/32</span> (subnet ini berukuran /{subnet.prefixLen}). Gunakan tampilan Tabel.
      </div>
    );
  }

  return (
    <div className="space-y-3">
      {/* Legend */}
      <div className="flex items-center gap-4 flex-wrap text-[11px] text-slate-400">
        <span className="flex items-center gap-1.5">
          <span className="w-3 h-3 rounded bg-emerald-500/30 border border-emerald-500/60 inline-block" />
          <span>Aktif (LibreNMS)</span>
        </span>
        <span className="flex items-center gap-1.5">
          <span className="w-3 h-3 rounded bg-amber-500/30 border border-amber-500/60 inline-block" />
          <span>Reserved / Manual</span>
        </span>
        <span className="flex items-center gap-1.5">
          <span className="w-3 h-3 rounded bg-rose-500/35 border border-rose-500/70 inline-block" />
          <span>Konflik</span>
        </span>
        <span className="flex items-center gap-1.5">
          <span className="w-3 h-3 rounded bg-slate-900 border border-slate-700 inline-block" />
          <span>Kosong (Klik untuk Reserve)</span>
        </span>
      </div>

      {/* Grid */}
      <div className="grid grid-cols-8 sm:grid-cols-12 md:grid-cols-16 gap-1.5">
        {cells.map((cell) => {
          const title = cell.isNetwork
            ? `${cell.ip} (Network)`
            : cell.isBroadcast
            ? `${cell.ip} (Broadcast)`
            : cell.entries.length > 0
            ? `${cell.ip} • ${cell.entries.map((e) => `${e.devName || e.label} (${e.ifName || 'Manual'})`).join(', ')}`
            : `${cell.ip} (Kosong — klik untuk Reserve)`;

          const styleClass =
            cell.isNetwork || cell.isBroadcast
              ? 'bg-slate-950 border-slate-800/70 text-slate-600 cursor-default'
              : cell.isConflict
              ? 'bg-rose-950/70 border-rose-500/70 text-rose-200 hover:ring-1 hover:ring-rose-400 cursor-pointer'
              : cell.isReserved
              ? 'bg-amber-950/60 border-amber-500/60 text-amber-200 hover:ring-1 hover:ring-amber-400 cursor-pointer'
              : cell.isActive
              ? 'bg-emerald-950/60 border-emerald-500/50 text-emerald-200 hover:ring-1 hover:ring-emerald-400 cursor-pointer'
              : 'bg-slate-900 border-slate-800 text-slate-400 hover:border-cyan-500/60 hover:text-cyan-300 cursor-pointer';

          return (
            <button
              key={cell.ip}
              type="button"
              disabled={cell.isNetwork || cell.isBroadcast}
              onClick={() => {
                if (cell.entries.length > 0) {
                  onSelectEntry?.(cell.entries[0]);
                } else {
                  onSelectFreeIp?.(cell.ip);
                }
              }}
              title={title}
              className={`h-8 rounded-lg border font-mono text-[10px] font-semibold flex items-center justify-center transition ${styleClass}`}
            >
              .{cell.lastOctet}
            </button>
          );
        })}
      </div>
    </div>
  );
};
