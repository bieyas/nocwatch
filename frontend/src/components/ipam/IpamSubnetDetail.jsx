import React, { useEffect, useMemo, useState } from 'react';
import {
  Activity,
  AlertTriangle,
  Crosshair,
  Download,
  LayoutGrid,
  List,
  Pencil,
  Plus,
  Scissors,
  Sparkles,
  Star,
  Trash2,
} from 'lucide-react';
import { exportSubnetCsv, findNextFreeIp } from '../../utils/ipamUtils';
import { IpamVisualGrid } from './IpamVisualGrid';

export const IpamSubnetDetail = ({
  subnet,
  searchTerm = '',
  isFavorite = false,
  onToggleFavorite,
  onSelectCidr,
  onEditSubnet,
  onDeleteSubnet,
  onOpenReserveIp,
  onOpenCarvePrefix,
  onRemoveAllocation,
  onFocusDeviceOnTopology,
  conflictIpsSet,
  overlappingCidrsSet,
}) => {
  const [viewMode, setViewMode] = useState('table'); // 'table' | 'grid'
  const [statusFilter, setStatusFilter] = useState('all'); // 'all' | 'active' | 'manual' | 'down' | 'conflict'
  const [auditResult, setAuditResult] = useState(null);
  const [auditLoading, setAuditLoading] = useState(false);
  const [auditError, setAuditError] = useState('');

  useEffect(() => {
    setAuditResult(null);
    setAuditError('');
  }, [subnet?.cidr]);

  const runLivenessAudit = async () => {
    if (!subnet?.cidr) return;
    setAuditLoading(true);
    setAuditError('');
    try {
      const res = await fetch(`/api/ipam/audit?cidr=${encodeURIComponent(subnet.cidr)}`);
      const json = await res.json();
      if (!res.ok || !json.success) throw new Error(json.error || 'Gagal menjalankan audit ping');
      setAuditResult(json);
    } catch (err) {
      setAuditError(err.message);
    } finally {
      setAuditLoading(false);
    }
  };

  const aliveIpSet = useMemo(() => new Set(auditResult?.aliveIps || []), [auditResult]);

  const nextFreeIp = useMemo(() => findNextFreeIp(subnet), [subnet]);

  const q = searchTerm.trim().toLowerCase();
  const filteredEntries = useMemo(() => {
    const list = subnet?.entries || [];
    return list.filter((e) => {
      const isConflict = conflictIpsSet.has(e.ip);
      if (statusFilter === 'active' && (e.source === 'manual' || e.ifOperStatus === 'down')) return false;
      if (statusFilter === 'manual' && e.source !== 'manual') return false;
      if (statusFilter === 'down' && e.ifOperStatus !== 'down' && e.devStatus !== 'down') return false;
      if (statusFilter === 'conflict' && !isConflict) return false;
      if (!q) return true;
      // If query matches the subnet CIDR/description itself, show all entries unless an IP/device query also matches
      if (
        subnet.cidr.toLowerCase().includes(q) ||
        (subnet.description || '').toLowerCase().includes(q)
      ) {
        return true;
      }
      return (
        e.ip.toLowerCase().includes(q) ||
        (e.devName || '').toLowerCase().includes(q) ||
        (e.ifName || '').toLowerCase().includes(q) ||
        (e.label || '').toLowerCase().includes(q) ||
        (e.notes || '').toLowerCase().includes(q)
      );
    });
  }, [subnet, statusFilter, q, conflictIpsSet]);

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
                {subnet.source === 'manual' || subnet.source === 'custom' ? 'Manual / Custom' : 'LibreNMS Auto'}
              </span>
              {subnet.vrf && subnet.vrf !== 'global' && (
                <span className="text-[10px] px-2 py-0.5 rounded bg-purple-500/15 border border-purple-500/40 text-purple-200 font-mono">
                  VRF: {subnet.vrf}
                </span>
              )}
              {subnet.vlanId != null && (
                <span className="text-[10px] px-2 py-0.5 rounded bg-emerald-500/15 border border-emerald-500/40 text-emerald-200 font-mono">
                  VLAN {subnet.vlanId}
                </span>
              )}
              {subnet.role && (
                <span className="text-[10px] uppercase px-2 py-0.5 rounded bg-cyan-500/10 border border-cyan-500/30 text-cyan-200 font-semibold">
                  {subnet.role}
                </span>
              )}
              {subnet.site && (
                <span className="text-[10px] px-2 py-0.5 rounded bg-slate-800 text-slate-300">
                  📍 {subnet.site}
                </span>
              )}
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
            {subnet.prefixLen < 31 && (
              <button
                type="button"
                onClick={() => onOpenCarvePrefix?.(subnet)}
                className="px-2.5 py-1.5 rounded-lg bg-indigo-500/15 hover:bg-indigo-500/25 text-indigo-200 border border-indigo-500/40 text-xs font-semibold flex items-center gap-1"
                title="Pecah blok subnet ini menjadi child prefix (/30, /29, /28, dst)"
              >
                <Scissors size={12} />
                <span>Carve Prefix</span>
              </button>
            )}
            {subnet.prefixLen >= 24 && (
              <button
                type="button"
                onClick={runLivenessAudit}
                disabled={auditLoading}
                className="px-2.5 py-1.5 rounded-lg bg-emerald-500/15 hover:bg-emerald-500/25 text-emerald-200 border border-emerald-500/40 text-xs font-semibold flex items-center gap-1 disabled:opacity-50"
                title="Ping sweep subnet untuk mendeteksi IP aktif & Shadow IP yang belum terdokumentasi"
              >
                <Activity size={12} className={auditLoading ? 'animate-pulse' : ''} />
                <span>{auditLoading ? 'Auditing...' : 'Audit Ping'}</span>
              </button>
            )}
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
            {(subnet.source === 'manual' || subnet.source === 'custom') && (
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

        {/* Hierarchy Navigation (Parent / Children) */}
        {(subnet.parentCidr || (subnet.childCidrs && subnet.childCidrs.length > 0)) && (
          <div className="flex items-center gap-2 flex-wrap pt-2 border-t border-slate-800/80 text-[11px]">
            {subnet.parentCidr && (
              <button
                type="button"
                onClick={() => onSelectCidr?.(subnet.parentCidr)}
                className="px-2 py-0.5 rounded-lg bg-slate-950 hover:bg-slate-800 border border-slate-700 text-slate-300 font-mono"
              >
                ↑ Parent: <span className="text-cyan-300">{subnet.parentCidr}</span>
              </button>
            )}
            {subnet.childCidrs?.length > 0 && (
              <div className="flex items-center gap-1 flex-wrap">
                <span className="text-slate-400">Child Prefixes ({subnet.childCidrs.length}):</span>
                {subnet.childCidrs.slice(0, 8).map((c) => (
                  <button
                    key={c}
                    type="button"
                    onClick={() => onSelectCidr?.(c)}
                    className="px-2 py-0.5 rounded-lg bg-indigo-500/10 hover:bg-indigo-500/20 border border-indigo-500/30 text-indigo-200 font-mono"
                  >
                    {c}
                  </button>
                ))}
                {subnet.childCidrs.length > 8 && (
                  <span className="text-slate-500">+{subnet.childCidrs.length - 8} lainnya</span>
                )}
              </div>
            )}
          </div>
        )}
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
              <div>Ditemukan <strong>{subnetConflicts.length} entri konflik IP</strong> (IP terpasang di lebih dari 1 perangkat dalam VRF yang sama).</div>
            )}
          </div>
        </div>
      )}

      {/* Liveness Audit & Shadow IP Result */}
      {auditError && (
        <div className="p-3 rounded-xl bg-rose-950/40 border border-rose-500/40 text-rose-200 text-xs">
          {auditError}
        </div>
      )}

      {auditResult && (
        <div className="p-3.5 rounded-2xl bg-slate-900/90 border border-emerald-500/30 space-y-2.5 text-xs">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <div className="font-semibold text-emerald-300 flex items-center gap-1.5">
              <Activity size={14} />
              <span>Hasil Audit Liveness ({auditResult.summary.scannedCount} host dipindai)</span>
            </div>
            <div className="flex flex-wrap items-center gap-2 text-[11px]">
              <span className="px-2 py-0.5 rounded bg-emerald-500/15 text-emerald-300">
                Alive: {auditResult.summary.aliveCount}
              </span>
              <span className="px-2 py-0.5 rounded bg-cyan-500/15 text-cyan-300">
                Verified: {auditResult.summary.verifiedCount}
              </span>
              <span className="px-2 py-0.5 rounded bg-amber-500/15 text-amber-300 font-semibold">
                Shadow IP: {auditResult.summary.shadowCount}
              </span>
              <span className="px-2 py-0.5 rounded bg-slate-800 text-slate-300">
                Stale: {auditResult.summary.staleCount}
              </span>
            </div>
          </div>

          {auditResult.shadowIps?.length > 0 && (
            <div className="space-y-1.5 pt-1 border-t border-slate-800">
              <div className="text-[11px] font-semibold text-amber-300">
                Shadow / Undocumented IP (Merespons Ping tapi belum tercatat di IPAM):
              </div>
              <div className="flex flex-wrap gap-1.5">
                {auditResult.shadowIps.map((sh) => (
                  <button
                    key={sh.ip}
                    type="button"
                    onClick={() => onOpenReserveIp?.(sh.ip)}
                    className="px-2.5 py-1 rounded-lg bg-amber-500/15 hover:bg-amber-500/25 border border-amber-500/40 text-amber-200 font-mono text-[11px] flex items-center gap-1.5"
                    title="Klik untuk langsung Reserve IP ini"
                  >
                    <span>{sh.ip}</span>
                    {sh.ptr && <span className="text-slate-300 font-sans">({sh.ptr})</span>}
                    <span className="text-cyan-300 font-sans font-semibold">+ Reserve</span>
                  </button>
                ))}
              </div>
            </div>
          )}
        </div>
      )}

      {/* View Mode Switcher & Status Filter */}
      <div className="flex flex-wrap items-center justify-between gap-2">
        <div className="flex items-center gap-2 flex-wrap">
          <div className="text-xs font-bold text-slate-300">
            Daftar Alamat IP ({filteredEntries.length}
            {filteredEntries.length !== (subnet.entries?.length || 0) ? ` / ${subnet.entries?.length || 0}` : ''})
          </div>
          {viewMode === 'table' && (
            <div className="flex items-center gap-1 flex-wrap">
              {[
                { id: 'all', label: 'Semua' },
                { id: 'active', label: 'Aktif' },
                { id: 'manual', label: 'Reserved/Pool' },
                { id: 'down', label: 'Down' },
                { id: 'conflict', label: 'Konflik' },
              ].map((pill) => (
                <button
                  key={pill.id}
                  type="button"
                  onClick={() => setStatusFilter(pill.id)}
                  className={`px-2 py-0.5 rounded-lg text-[10px] font-semibold border transition ${
                    statusFilter === pill.id
                      ? 'bg-cyan-500/20 border-cyan-500/50 text-cyan-200'
                      : 'bg-slate-900 border-slate-800 text-slate-400 hover:text-slate-200'
                  }`}
                >
                  {pill.label}
                </button>
              ))}
            </div>
          )}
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
                {filteredEntries.length === 0 ? (
                  <tr>
                    <td colSpan={5} className="px-4 py-8 text-center text-slate-500">
                      {(subnet.entries || []).length === 0
                        ? 'Belum ada IP terpakai atau di-reserve pada subnet ini.'
                        : 'Tidak ada IP yang cocok dengan filter / pencarian saat ini.'}
                    </td>
                  </tr>
                ) : (
                  filteredEntries.map((e, idx) => {
                    const isConflict = conflictIpsSet.has(e.ip);
                    const isSearchMatch =
                      q &&
                      (e.ip.toLowerCase().includes(q) ||
                        (e.devName || '').toLowerCase().includes(q) ||
                        (e.ifName || '').toLowerCase().includes(q) ||
                        (e.label || '').toLowerCase().includes(q));
                    return (
                      <tr
                        key={`${e.ip}-${e.portId || idx}`}
                        className={isSearchMatch ? 'bg-cyan-500/10 hover:bg-cyan-500/15' : 'hover:bg-slate-800/40'}
                      >
                        <td className="px-4 py-2.5 font-mono font-bold text-cyan-300">
                          <div className="flex items-center gap-1.5">
                            {auditResult && (
                              <span
                                className={`inline-block w-2 h-2 rounded-full ${
                                  aliveIpSet.has(e.ip) ? 'bg-emerald-400' : 'bg-slate-600'
                                }`}
                                title={aliveIpSet.has(e.ip) ? 'Ping: Alive' : 'Ping: No reply'}
                              />
                            )}
                            <span>{e.ip}</span>
                          </div>
                          {auditResult?.ptrMap?.[e.ip] && (
                            <div className="text-[10px] font-sans font-normal text-slate-400">
                              PTR: {auditResult.ptrMap[e.ip]}
                            </div>
                          )}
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
