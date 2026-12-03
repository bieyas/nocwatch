import React, { useMemo, useState } from 'react';
import {
  AlertTriangle,
  Crosshair,
  Download,
  LayoutGrid,
  List,
  Pencil,
  Plus,
  Sparkles,
  Star,
  Trash2,
} from 'lucide-react';
import { exportSubnetCsv, findNextFreeIp } from '../../utils/ipamUtils';
import { IpamVisualGrid } from './IpamVisualGrid';

export const IpamSubnetDetail = ({
  subnet,
  isFavorite = false,
  onToggleFavorite,
  onEditSubnet,
  onDeleteSubnet,
  onOpenReserveIp,
  onRemoveAllocation,
  onFocusDeviceOnTopology,
  conflictIpsSet,
  overlappingCidrsSet,
}) => {
  const [viewMode, setViewMode] = useState('table'); // 'table' | 'grid'

  const nextFreeIp = useMemo(() => findNextFreeIp(subnet), [subnet]);

  if (!subnet) {
    return (
      <div className="flex-1 flex items-center justify-center p-8 text-xs text-slate-500">
        Pilih salah satu subnet di sebelah kiri untuk melihat detail alokasi IP.
      </div>
    );
  }

  const hasOverlap = overlappingCidrsSet.has(subnet.cidr);
  const subnetConflicts = (subnet.entries || []).filter((e) => conflictIpsSet.has(e.ip));

  return (
    <div className="flex-1 overflow-y-auto p-4 md:p-5 space-y-4">
      {/* Header Card */}
      <div className="p-4 rounded-2xl bg-slate-900/90 border border-slate-800 space-y-3">
        <div className="flex items-start justify-between gap-3 flex-wrap">
          <div className="space-y-1">
            <div className="flex items-center gap-2 flex-wrap">
              <button
                type="button"
                onClick={() => onToggleFavorite?.(subnet.cidr)}
                title={isFavorite ? 'Hapus dari favorit' : 'Tandai sebagai favorit'}
                className={`p-1 rounded-lg border transition ${
                  isFavorite
                    ? 'bg-amber-500/20 border-amber-400/60 text-amber-300'
                    : 'bg-slate-950 border-slate-800 text-slate-500 hover:text-amber-300'
                }`}
              >
                <Star size={14} fill={isFavorite ? 'currentColor' : 'none'} />
              </button>
              <h2 className="text-base font-bold font-mono text-white">{subnet.cidr}</h2>
              <span className="text-[10px] uppercase px-2 py-0.5 rounded bg-slate-800 text-slate-300 font-semibold">
                {subnet.category}
              </span>
              <span className="text-[10px] px-2 py-0.5 rounded bg-slate-950 border border-slate-800 text-slate-400">
                {subnet.source === 'manual' ? 'Manual' : 'LibreNMS Auto'}
              </span>
            </div>
            {subnet.description && (
              <p className="text-xs text-slate-300">{subnet.description}</p>
            )}
          </div>

          <div className="flex items-center gap-1.5 flex-wrap">
            {nextFreeIp && (
              <button
                type="button"
                onClick={() => onOpenReserveIp?.(nextFreeIp)}
                className="px-2.5 py-1.5 rounded-lg bg-cyan-600 hover:bg-cyan-500 text-white text-xs font-semibold flex items-center gap-1.5 transition"
                title={`Alokasikan IP kosong berikutnya (${nextFreeIp})`}
              >
                <Sparkles size={12} />
                <span>Reserve Next ({nextFreeIp})</span>
              </button>
            )}
            <button
              type="button"
              onClick={() => onOpenReserveIp?.('')}
              className="px-2.5 py-1.5 rounded-lg bg-slate-800 hover:bg-slate-700 text-slate-200 border border-slate-700 text-xs font-semibold flex items-center gap-1"
            >
              <Plus size={12} />
              <span>Reserve IP</span>
            </button>
            <button
              type="button"
              onClick={() => exportSubnetCsv(subnet)}
              className="px-2.5 py-1.5 rounded-lg bg-slate-800 hover:bg-slate-700 text-slate-200 border border-slate-700 text-xs font-semibold flex items-center gap-1"
              title="Export alokasi IP subnet ini ke CSV"
            >
              <Download size={12} />
              <span>CSV</span>
            </button>
            <button
              type="button"
              onClick={() => onEditSubnet?.(subnet)}
              className="p-1.5 rounded-lg bg-slate-800 hover:bg-slate-700 text-slate-300 border border-slate-700"
              title="Edit deskripsi / kategori subnet"
            >
              <Pencil size={13} />
            </button>
            {subnet.source === 'manual' && (
              <button
                type="button"
                onClick={() => onDeleteSubnet?.(subnet.cidr)}
                className="p-1.5 rounded-lg bg-rose-950/60 hover:bg-rose-900/70 text-rose-300 border border-rose-800/60"
                title="Hapus subnet manual"
              >
                <Trash2 size={13} />
              </button>
            )}
          </div>
        </div>

        {/* Network Metadata Strip */}
        <div className="grid grid-cols-2 sm:grid-cols-4 gap-2 pt-2 border-t border-slate-800/80 text-[11px]">
          <div className="p-2 rounded-lg bg-slate-950 border border-slate-800/80">
            <div className="text-slate-500">Network</div>
            <div className="font-mono font-semibold text-slate-200">{subnet.networkIp}</div>
          </div>
          <div className="p-2 rounded-lg bg-slate-950 border border-slate-800/80">
            <div className="text-slate-500">Broadcast</div>
            <div className="font-mono font-semibold text-slate-200">{subnet.broadcastIp}</div>
          </div>
          <div className="p-2 rounded-lg bg-slate-950 border border-slate-800/80">
            <div className="text-slate-500">Terpakai / Usable</div>
            <div className="font-mono font-semibold text-cyan-300">
              {subnet.usedCount} / {subnet.totalUsable}
            </div>
          </div>
          <div className="p-2 rounded-lg bg-slate-950 border border-slate-800/80">
            <div className="text-slate-500">Tersedia (Free)</div>
            <div className="font-mono font-semibold text-emerald-300">{subnet.freeCount} IP</div>
          </div>
        </div>
      </div>

      {/* Overlap / Conflict Warning */}
      {(hasOverlap || subnetConflicts.length > 0) && (
        <div className="p-3 rounded-xl bg-rose-950/40 border border-rose-500/40 text-rose-200 text-xs flex items-start gap-2">
          <AlertTriangle size={15} className="text-rose-400 shrink-0 mt-0.5" />
          <div className="space-y-0.5">
            {hasOverlap && (
              <div>Blok subnet <strong>{subnet.cidr}</strong> terdeteksi tumpang tindih (overlap) dengan subnet lain.</div>
            )}
            {subnetConflicts.length > 0 && (
              <div>Ditemukan <strong>{subnetConflicts.length} entri konflik IP</strong> (IP terpasang di lebih dari 1 perangkat).</div>
            )}
          </div>
        </div>
      )}

      {/* View Mode Switcher */}
      <div className="flex items-center justify-between">
        <div className="text-xs font-bold text-slate-300">
          Daftar Alamat IP ({subnet.entries?.length || 0})
        </div>
        <div className="flex items-center gap-1 bg-slate-900 p-1 rounded-xl border border-slate-800">
          <button
            type="button"
            onClick={() => setViewMode('table')}
            className={`px-2.5 py-1 rounded-lg text-[11px] font-semibold flex items-center gap-1 transition ${
              viewMode === 'table' ? 'bg-cyan-500/20 text-cyan-200' : 'text-slate-400 hover:text-slate-200'
            }`}
          >
            <List size={12} />
            <span>Tabel</span>
          </button>
          <button
            type="button"
            onClick={() => setViewMode('grid')}
            className={`px-2.5 py-1 rounded-lg text-[11px] font-semibold flex items-center gap-1 transition ${
              viewMode === 'grid' ? 'bg-cyan-500/20 text-cyan-200' : 'text-slate-400 hover:text-slate-200'
            }`}
          >
            <LayoutGrid size={12} />
            <span>Visual Grid</span>
          </button>
        </div>
      </div>

      {/* Table or Visual Grid */}
      {viewMode === 'grid' ? (
        <div className="p-4 rounded-2xl bg-slate-900/80 border border-slate-800">
          <IpamVisualGrid
            subnet={subnet}
            conflictIpsSet={conflictIpsSet}
            onSelectFreeIp={(ip) => onOpenReserveIp?.(ip)}
            onSelectEntry={(entry) => {
              if (entry.devNodeId) onFocusDeviceOnTopology?.(entry.devNodeId);
            }}
          />
        </div>
      ) : (
        <div className="rounded-2xl border border-slate-800 bg-slate-900/80 overflow-hidden">
          <div className="overflow-x-auto">
            <table className="w-full text-left border-collapse text-xs">
              <thead className="bg-slate-950/90 text-slate-400 uppercase text-[10px] tracking-wider border-b border-slate-800">
                <tr>
                  <th className="px-4 py-2.5">Alamat IP</th>
                  <th className="px-4 py-2.5">Perangkat / Label</th>
                  <th className="px-4 py-2.5">Interface / Catatan</th>
                  <th className="px-4 py-2.5">Status</th>
                  <th className="px-4 py-2.5 text-right">Aksi</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-800/70">
                {(subnet.entries || []).length === 0 ? (
                  <tr>
                    <td colSpan={5} className="px-4 py-8 text-center text-slate-500">
                      Belum ada IP terpakai atau di-reserve pada subnet ini.
                    </td>
                  </tr>
                ) : (
                  subnet.entries.map((e, idx) => {
                    const isConflict = conflictIpsSet.has(e.ip);
                    return (
                      <tr key={`${e.ip}-${e.portId || idx}`} className="hover:bg-slate-800/40">
                        <td className="px-4 py-2.5 font-mono font-bold text-cyan-300">
                          {e.ip}
                        </td>
                        <td className="px-4 py-2.5 font-semibold text-slate-100">
                          {e.devName || e.label || '-'}
                        </td>
                        <td className="px-4 py-2.5 text-slate-300 font-mono text-[11px]">
                          {e.ifName || '-'}
                          {(e.notes || e.ifAlias) && (
                            <span className="font-sans text-slate-400 ml-1.5">• {e.notes || e.ifAlias}</span>
                          )}
                        </td>
                        <td className="px-4 py-2.5">
                          <span
                            className={`px-2 py-0.5 rounded border text-[10px] font-bold uppercase ${
                              isConflict
                                ? 'bg-rose-950/70 border-rose-500/60 text-rose-300'
                                : e.source === 'manual'
                                ? 'bg-amber-950/60 border-amber-500/50 text-amber-300'
                                : 'bg-emerald-950/60 border-emerald-500/40 text-emerald-300'
                            }`}
                          >
                            {isConflict ? 'KONFLIK' : e.status || 'aktif'}
                          </span>
                        </td>
                        <td className="px-4 py-2.5 text-right">
                          {e.devNodeId ? (
                            <button
                              type="button"
                              onClick={() => onFocusDeviceOnTopology?.(e.devNodeId)}
                              className="inline-flex items-center gap-1 px-2 py-1 rounded-lg bg-slate-800 hover:bg-cyan-900/60 text-cyan-300 border border-slate-700 text-[11px] font-semibold"
                            >
                              <Crosshair size={11} />
                              <span>Lihat di Peta</span>
                            </button>
                          ) : e.source === 'manual' ? (
                            <button
                              type="button"
                              onClick={() => onRemoveAllocation?.(e.ip)}
                              className="inline-flex items-center gap-1 px-2 py-1 rounded-lg bg-rose-950/60 hover:bg-rose-900 text-rose-300 border border-rose-800/50 text-[11px]"
                            >
                              <Trash2 size={11} />
                              <span>Hapus</span>
                            </button>
                          ) : null}
                        </td>
                      </tr>
                    );
                  })
                )}
              </tbody>
            </table>
          </div>
        </div>
      )}
    </div>
  );
};
