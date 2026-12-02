import React, { useState, useEffect, useMemo } from 'react';
import {
  X,
  Network,
  RefreshCw,
  Search,
  AlertTriangle,
  Plus,
  Trash2,
  Crosshair,
  CheckCircle2,
  Sparkles,
  Globe,
  Lock,
  Pencil
} from 'lucide-react';

function ipToInt(ip) {
  const parts = ip.trim().split('.').map(Number);
  return ((parts[0] << 24) >>> 0) + ((parts[1] << 16) >>> 0) + ((parts[2] << 8) >>> 0) + (parts[3] >>> 0);
}

function intToIp(num) {
  return [(num >>> 24) & 255, (num >>> 16) & 255, (num >>> 8) & 255, num & 255].join('.');
}

export const IpamModal = ({
  isOpen,
  onClose,
  nodes = [],
  onFocusDevice,
  initialSearch = ''
}) => {
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState('');
  const [snapshot, setSnapshot] = useState({
    subnets: [],
    conflicts: [],
    stats: { totalSubnets: 0, totalIpsUsed: 0, totalConflicts: 0 }
  });
  const [searchTerm, setSearchTerm] = useState('');
  const [categoryFilter, setCategoryFilter] = useState('all');
  const [selectedCidr, setSelectedCidr] = useState(null);
  const [showConflictsView, setShowConflictsView] = useState(false);

  // Add / Edit subnet form
  const [showAddSubnet, setShowAddSubnet] = useState(false);
  const [editingSubnetOldCidr, setEditingSubnetOldCidr] = useState(null);
  const [editingSubnetIsAuto, setEditingSubnetIsAuto] = useState(false);
  const [newCidr, setNewCidr] = useState('');
  const [newSubnetDesc, setNewSubnetDesc] = useState('');
  const [newSubnetCategory, setNewSubnetCategory] = useState('');

  // Add/Reserve IP form
  const [showReserveIp, setShowReserveIp] = useState(false);
  const [resIp, setResIp] = useState('');
  const [resLabel, setResLabel] = useState('');
  const [resStatus, setResStatus] = useState('reserved');
  const [resNotes, setResNotes] = useState('');

  const fetchIpam = async (force = false) => {
    setLoading(true);
    setError('');
    try {
      const res = await fetch(force ? '/api/ipam?refresh=1' : '/api/ipam');
      const json = await res.json();
      if (!res.ok || !json.success) throw new Error(json.error || 'Gagal memuat data IPAM');
      setSnapshot(json);
      if (json.subnets?.length > 0) {
        setSelectedCidr((prev) =>
          prev && json.subnets.some((s) => s.cidr === prev) ? prev : json.subnets[0].cidr
        );
      }
    } catch (err) {
      setError(err.message);
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    if (!isOpen) return;
    setSearchTerm(initialSearch || '');
    fetchIpam(false);
  }, [isOpen, initialSearch]);

  const filteredSubnets = useMemo(() => {
    const q = searchTerm.trim().toLowerCase();
    return (snapshot.subnets || []).filter((s) => {
      if (categoryFilter !== 'all' && s.category !== categoryFilter) return false;
      if (!q) return true;
      if (s.cidr.toLowerCase().includes(q) || (s.description || '').toLowerCase().includes(q)) {
        return true;
      }
      return (s.entries || []).some(
        (e) =>
          e.ip.toLowerCase().includes(q) ||
          (e.devName || '').toLowerCase().includes(q) ||
          (e.ifName || '').toLowerCase().includes(q) ||
          (e.label || '').toLowerCase().includes(q)
      );
    });
  }, [snapshot.subnets, categoryFilter, searchTerm]);

  const activeSubnet = useMemo(() => {
    return (
      filteredSubnets.find((s) => s.cidr === selectedCidr) ||
      filteredSubnets[0] ||
      null
    );
  }, [filteredSubnets, selectedCidr]);

  const nextFreeIp = useMemo(() => {
    if (!activeSubnet) return null;
    const usedSet = new Set((activeSubnet.entries || []).map((e) => e.ip));
    const netInt = ipToInt(activeSubnet.networkIp);
    const bcastInt = ipToInt(activeSubnet.broadcastIp);
    const start = activeSubnet.prefixLen >= 31 ? netInt : netInt + 1;
    const end = activeSubnet.prefixLen >= 31 ? bcastInt : bcastInt - 1;
    const limit = Math.min(end, start + 1024);
    for (let cur = start; cur <= limit; cur++) {
      const candidate = intToIp(cur >>> 0);
      if (!usedSet.has(candidate)) return candidate;
    }
    return null;
  }, [activeSubnet]);

  if (!isOpen) return null;

  const handleAddSubnet = async (e) => {
    e.preventDefault();
    if (!newCidr.trim()) return;
    try {
      const res = await fetch('/api/ipam/subnets', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          cidr: newCidr.trim(),
          oldCidr: editingSubnetOldCidr || undefined,
          description: newSubnetDesc.trim(),
          ...(newSubnetCategory ? { category: newSubnetCategory } : {})
        })
      });
      const json = await res.json();
      if (!res.ok || !json.success) throw new Error(json.error || 'Gagal menyimpan subnet');
      setNewCidr('');
      setNewSubnetDesc('');
      setNewSubnetCategory('');
      setEditingSubnetOldCidr(null);
      setEditingSubnetIsAuto(false);
      setShowAddSubnet(false);
      await fetchIpam(false);
      setSelectedCidr(json.subnet.cidr);
    } catch (err) {
      setError(err.message);
    }
  };

  const handleDeleteSubnet = async (cidr) => {
    try {
      await fetch('/api/ipam/subnets', {
        method: 'DELETE',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ cidr })
      });
      await fetchIpam(false);
    } catch (err) {
      setError(err.message);
    }
  };

  const handleSaveAllocation = async (e) => {
    e.preventDefault();
    if (!resIp.trim()) return;
    try {
      const res = await fetch(`/api/ipam/allocations/${encodeURIComponent(resIp.trim())}`, {
        method: 'PUT',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          cidr: activeSubnet?.cidr || '',
          label: resLabel.trim(),
          status: resStatus,
          notes: resNotes.trim()
        })
      });
      const json = await res.json();
      if (!res.ok || !json.success) throw new Error(json.error || 'Gagal menyimpan alokasi IP');
      setResIp('');
      setResLabel('');
      setResNotes('');
      setShowReserveIp(false);
      await fetchIpam(false);
    } catch (err) {
      setError(err.message);
    }
  };

  const handleRemoveAllocation = async (ip) => {
    try {
      await fetch(`/api/ipam/allocations/${encodeURIComponent(ip)}`, {
        method: 'PUT',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ remove: true })
      });
      await fetchIpam(false);
    } catch (err) {
      setError(err.message);
    }
  };

  const handleJumpToNode = (devNodeId) => {
    const node = nodes.find((n) => n.id === devNodeId);
    if (node && onFocusDevice) {
      onFocusDevice(node);
      onClose();
    }
  };

  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center p-2 sm:p-4 bg-slate-950/80 backdrop-blur-sm animate-in fade-in duration-150"
      onClick={onClose}
    >
      <div
        className="w-full max-w-5xl h-[86vh] bg-slate-900 border border-slate-700 rounded-2xl shadow-2xl overflow-hidden text-xs text-slate-200 flex flex-col"
        onClick={(e) => e.stopPropagation()}
      >
        {/* Top Header */}
        <div className="px-4 py-3 border-b border-slate-800 bg-slate-950/70 flex items-center justify-between gap-2 flex-wrap">
          <div className="flex items-center gap-2.5">
            <div className="p-2 rounded-xl bg-cyan-500/15 text-cyan-400 border border-cyan-500/30">
              <Network size={17} />
            </div>
            <div>
              <h3 className="font-bold text-sm text-white">IPAM — Manajemen Alamat IP &amp; Subnet</h3>
              <p className="text-[11px] text-slate-400">
                {snapshot.stats?.totalSubnets || 0} Subnet • {snapshot.stats?.totalIpsUsed || 0} IP Terpakai
              </p>
            </div>
            {snapshot.conflicts?.length > 0 && (
              <button
                type="button"
                onClick={() => setShowConflictsView((prev) => !prev)}
                className={`px-2.5 py-0.5 rounded-full border text-[10px] font-bold flex items-center gap-1 transition-colors cursor-pointer ${
                  showConflictsView
                    ? 'bg-rose-600 text-white border-rose-400 shadow-sm shadow-rose-500/30'
                    : 'bg-rose-950 hover:bg-rose-900 text-rose-300 border-rose-500/70 animate-pulse'
                }`}
                title="Klik untuk melihat daftar IP yang bentrok antar perangkat"
              >
                <AlertTriangle size={11} /> {snapshot.conflicts.length} Konflik IP
              </button>
            )}
          </div>

          <div className="flex items-center gap-1.5">
            <button
              type="button"
              onClick={() => fetchIpam(true)}
              disabled={loading}
              className="flex items-center gap-1 px-2.5 py-1.5 rounded-lg bg-slate-800 hover:bg-slate-700 text-slate-200 border border-slate-700 font-semibold"
              title="Sinkronisasi ulang daftar IP dari LibreNMS"
            >
              <RefreshCw size={13} className={loading ? 'animate-spin text-cyan-400' : ''} />
              <span className="hidden sm:inline">Refresh</span>
            </button>
            <button
              type="button"
              onClick={onClose}
              className="p-1.5 rounded-lg bg-slate-800 hover:bg-slate-700 text-slate-400 hover:text-white border border-slate-700"
            >
              <X size={15} />
            </button>
          </div>
        </div>

        {error && (
          <div className="mx-4 mt-2 p-2.5 rounded-xl bg-rose-950/60 border border-rose-700/60 text-rose-200 text-[11px]">
            {error}
          </div>
        )}

        {/* Main 2-Pane Layout */}
        <div className="flex-1 flex flex-col md:flex-row min-h-0">
          {/* Left Pane: Subnets */}
          <div className="w-full md:w-80 border-b md:border-b-0 md:border-r border-slate-800 flex flex-col min-h-0 bg-slate-950/40">
            <div className="p-3 border-b border-slate-800 space-y-2">
              <div className="relative">
                <Search size={13} className="absolute left-2.5 top-1/2 -translate-y-1/2 text-slate-500" />
                <input
                  type="text"
                  value={searchTerm}
                  onChange={(e) => setSearchTerm(e.target.value)}
                  placeholder="Cari CIDR, IP, atau perangkat..."
                  className="w-full pl-8 pr-2.5 py-1.5 bg-slate-950 border border-slate-700 focus:border-cyan-500 rounded-lg text-xs text-white placeholder-slate-500 focus:outline-none"
                />
              </div>

              <div className="flex items-center gap-1 flex-wrap text-[10px]">
                {[
                  { id: 'all', label: 'Semua' },
                  { id: 'public', label: 'Public' },
                  { id: 'ptp', label: 'PTP' },
                  { id: 'private', label: 'Private' },
                  { id: 'loopback', label: '/32' }
                ].map((cat) => (
                  <button
                    key={cat.id}
                    type="button"
                    onClick={() => setCategoryFilter(cat.id)}
                    className={`px-2 py-0.5 rounded-md font-semibold transition-colors ${
                      categoryFilter === cat.id
                        ? 'bg-cyan-600 text-white'
                        : 'bg-slate-800 text-slate-400 hover:text-slate-200'
                    }`}
                  >
                    {cat.label}
                  </button>
                ))}
              </div>

              <button
                type="button"
                onClick={() => {
                  setEditingSubnetOldCidr(null);
                  setEditingSubnetIsAuto(false);
                  setNewCidr('');
                  setNewSubnetDesc('');
                  setNewSubnetCategory('');
                  setShowAddSubnet((prev) => !prev);
                }}
                className="w-full flex items-center justify-center gap-1 py-1.5 rounded-lg bg-slate-800 hover:bg-slate-700 text-cyan-300 border border-slate-700 font-semibold text-[11px]"
              >
                <Plus size={12} /> Tambah Blok Subnet
              </button>

              {showAddSubnet && (
                <form onSubmit={handleAddSubnet} className="p-2 rounded-xl bg-slate-900 border border-cyan-500/40 space-y-1.5">
                  <div className="text-[10px] font-bold text-cyan-300">
                    {editingSubnetOldCidr ? `Edit Subnet (${editingSubnetOldCidr})` : 'Tambah Blok Subnet Baru'}
                  </div>
                  <input
                    type="text"
                    placeholder="CIDR (cth: 103.10.10.0/24)"
                    value={newCidr}
                    disabled={editingSubnetIsAuto}
                    onChange={(e) => setNewCidr(e.target.value)}
                    className="w-full bg-slate-950 border border-slate-700 rounded px-2 py-1 text-white font-mono focus:outline-none focus:border-cyan-400 disabled:opacity-60"
                  />
                  <input
                    type="text"
                    placeholder="Deskripsi (cth: Blok Public Korporat)"
                    value={newSubnetDesc}
                    onChange={(e) => setNewSubnetDesc(e.target.value)}
                    className="w-full bg-slate-950 border border-slate-700 rounded px-2 py-1 text-white focus:outline-none focus:border-cyan-400"
                  />
                  <select
                    value={newSubnetCategory}
                    onChange={(e) => setNewSubnetCategory(e.target.value)}
                    className="w-full bg-slate-950 border border-slate-700 rounded px-2 py-1 text-slate-200 focus:outline-none focus:border-cyan-400 text-[11px]"
                  >
                    <option value="">Kategori: Auto-deteksi</option>
                    <option value="public">Public</option>
                    <option value="ptp">PTP (/30-/31)</option>
                    <option value="private">Private</option>
                    <option value="loopback">Loopback (/32)</option>
                  </select>
                  <div className="flex justify-end gap-1">
                    <button
                      type="button"
                      onClick={() => {
                        setShowAddSubnet(false);
                        setEditingSubnetOldCidr(null);
                      }}
                      className="px-2 py-1 rounded bg-slate-800 text-slate-300 text-[10px]"
                    >
                      Batal
                    </button>
                    <button
                      type="submit"
                      className="px-2.5 py-1 rounded bg-cyan-600 text-white font-semibold text-[10px]"
                    >
                      Simpan
                    </button>
                  </div>
                </form>
              )}
            </div>

            <div className="flex-1 overflow-y-auto p-2 space-y-1">
              {filteredSubnets.length === 0 ? (
                <div className="py-8 text-center text-slate-500 text-[11px]">
                  {loading ? 'Memuat subnet...' : 'Tidak ada subnet cocok.'}
                </div>
              ) : (
                filteredSubnets.map((sub) => {
                  const isSelected = activeSubnet?.cidr === sub.cidr;
                  const barColor =
                    sub.utilizationPct >= 90
                      ? 'bg-rose-500'
                      : sub.utilizationPct >= 70
                      ? 'bg-amber-500'
                      : 'bg-emerald-500';
                  return (
                    <div
                      key={sub.cidr}
                      onClick={() => {
                        setSelectedCidr(sub.cidr);
                        setShowConflictsView(false);
                      }}
                      className={`p-2.5 rounded-xl border cursor-pointer transition-all ${
                        isSelected
                          ? 'bg-cyan-500/15 border-cyan-500/60 shadow-sm'
                          : 'bg-slate-900/60 border-slate-800 hover:border-slate-700'
                      }`}
                    >
                      <div className="flex items-center justify-between gap-1.5">
                        <span className="font-mono font-bold text-white truncate">{sub.cidr}</span>
                        <div className="flex items-center gap-1 shrink-0">
                          <span
                            className={`px-1.5 py-0.2 rounded text-[9px] font-bold uppercase ${
                              sub.category === 'public'
                                ? 'bg-emerald-950 text-emerald-300 border border-emerald-700/60'
                                : sub.category === 'ptp'
                                ? 'bg-sky-950 text-sky-300 border border-sky-700/60'
                                : 'bg-slate-800 text-slate-300 border border-slate-700'
                            }`}
                          >
                            {sub.category}
                          </span>
                          <button
                            type="button"
                            onClick={(e) => {
                              e.stopPropagation();
                              setEditingSubnetOldCidr(sub.cidr);
                              setEditingSubnetIsAuto(sub.source !== 'custom');
                              setNewCidr(sub.cidr);
                              setNewSubnetDesc(sub.description || '');
                              setNewSubnetCategory(sub.category || '');
                              setShowAddSubnet(true);
                            }}
                            className="text-slate-500 hover:text-cyan-300 p-0.5"
                            title="Edit deskripsi / kategori / CIDR subnet"
                          >
                            <Pencil size={11} />
                          </button>
                          {sub.source === 'custom' && (
                            <button
                              type="button"
                              onClick={(e) => {
                                e.stopPropagation();
                                handleDeleteSubnet(sub.cidr);
                              }}
                              className="text-slate-500 hover:text-rose-400 p-0.5"
                              title="Hapus blok subnet custom"
                            >
                              <Trash2 size={11} />
                            </button>
                          )}
                        </div>
                      </div>
                      {sub.description && (
                        <div className="text-[10px] text-slate-400 truncate mt-0.5">{sub.description}</div>
                      )}
                      <div className="mt-1.5 flex items-center gap-2">
                        <div className="flex-1 h-1.5 bg-slate-800 rounded-full overflow-hidden">
                          <div
                            className={`h-full rounded-full ${barColor}`}
                            style={{ width: `${Math.max(4, sub.utilizationPct)}%` }}
                          />
                        </div>
                        <span className="text-[10px] font-mono text-slate-300 shrink-0">
                          {sub.usedCount}/{sub.totalUsable}
                        </span>
                      </div>
                    </div>
                  );
                })
              )}
            </div>
          </div>

          {/* Right Pane: Conflict List or Subnet IP Table */}
          <div className="flex-1 flex flex-col min-h-0">
            {showConflictsView ? (
              <div className="flex-1 flex flex-col min-h-0">
                <div className="p-3.5 border-b border-slate-800 bg-rose-950/30 flex items-center justify-between gap-2">
                  <div className="flex items-center gap-2">
                    <AlertTriangle size={16} className="text-rose-400 shrink-0" />
                    <div>
                      <h4 className="font-bold text-sm text-rose-200">
                        Daftar Konflik / Duplikat IP ({snapshot.conflicts?.length || 0})
                      </h4>
                      <p className="text-[10px] text-rose-300/80">
                        Alamat IPv4 yang tercatat terpasang di 2 perangkat atau lebih secara bersamaan
                      </p>
                    </div>
                  </div>
                  <button
                    type="button"
                    onClick={() => setShowConflictsView(false)}
                    className="px-2.5 py-1 rounded-lg bg-slate-800 hover:bg-slate-700 text-slate-200 border border-slate-700 text-[11px] font-semibold"
                  >
                    Kembali ke Subnet
                  </button>
                </div>

                <div className="flex-1 overflow-y-auto p-3 space-y-2.5">
                  {(snapshot.conflicts || []).map((c) => (
                    <div
                      key={c.ip}
                      className="p-3 rounded-xl bg-rose-950/20 border border-rose-700/50 space-y-2"
                    >
                      <div className="flex items-center justify-between">
                        <span className="font-mono font-bold text-sm text-rose-300">{c.ip}</span>
                        <span className="px-2 py-0.5 rounded-full bg-rose-950 text-rose-200 border border-rose-700 text-[10px] font-semibold">
                          Dipakai di {c.usages.length} port/perangkat
                        </span>
                      </div>
                      <div className="space-y-1">
                        {c.usages.map((u, i) => (
                          <div
                            key={`${c.ip}-${i}`}
                            className="flex items-center justify-between gap-2 px-2.5 py-1.5 rounded-lg bg-slate-950/80 border border-slate-800"
                          >
                            <div className="min-w-0">
                              <span className="font-semibold text-white">{u.devName}</span>
                              <span className="text-slate-400 font-mono text-[10px] ml-2">
                                {u.ifName} • {u.cidr}
                              </span>
                            </div>
                            <div className="flex items-center gap-1 shrink-0">
                              <button
                                type="button"
                                onClick={() => {
                                  setSelectedCidr(u.cidr);
                                  setShowConflictsView(false);
                                }}
                                className="px-2 py-1 rounded bg-slate-800 hover:bg-slate-700 text-cyan-300 text-[10px] font-semibold"
                              >
                                Lihat Subnet
                              </button>
                              {u.devNodeId && (
                                <button
                                  type="button"
                                  onClick={() => handleJumpToNode(u.devNodeId)}
                                  className="p-1 rounded bg-slate-800 hover:bg-cyan-950 text-slate-300 hover:text-cyan-300 border border-slate-700"
                                  title="Fokus ke perangkat di kanvas"
                                >
                                  <Crosshair size={12} />
                                </button>
                              )}
                            </div>
                          </div>
                        ))}
                      </div>
                    </div>
                  ))}
                </div>
              </div>
            ) : !activeSubnet ? (
              <div className="flex-1 flex items-center justify-center text-slate-500">
                Pilih salah satu subnet di sebelah kiri untuk melihat alokasi IP.
              </div>
            ) : (
              <>
                <div className="p-3.5 border-b border-slate-800 bg-slate-900/80 flex items-center justify-between gap-2 flex-wrap">
                  <div>
                    <div className="flex items-center gap-2">
                      {activeSubnet.category === 'public' ? (
                        <Globe size={15} className="text-emerald-400" />
                      ) : (
                        <Lock size={15} className="text-slate-400" />
                      )}
                      <h4 className="font-mono font-bold text-base text-white">{activeSubnet.cidr}</h4>
                      <span className="px-2 py-0.5 rounded-full bg-slate-800 text-slate-300 text-[10px] font-mono">
                        {activeSubnet.freeCount} Free / {activeSubnet.totalUsable} Usable
                      </span>
                    </div>
                    <p className="text-[10px] text-slate-400 font-mono mt-0.5">
                      Network: {activeSubnet.networkIp} • Broadcast: {activeSubnet.broadcastIp}
                    </p>
                  </div>

                  <div className="flex items-center gap-1.5">
                    {nextFreeIp && (
                      <button
                        type="button"
                        onClick={() => {
                          setResIp(nextFreeIp);
                          setShowReserveIp(true);
                        }}
                        className="flex items-center gap-1 px-2.5 py-1.5 rounded-lg bg-emerald-500/15 hover:bg-emerald-500/25 text-emerald-300 border border-emerald-500/40 text-[11px] font-semibold"
                        title={`Gunakan IP kosong berikutnya: ${nextFreeIp}`}
                      >
                        <Sparkles size={12} />
                        <span>IP Kosong: {nextFreeIp}</span>
                      </button>
                    )}
                    <button
                      type="button"
                      onClick={() => {
                        if (!resIp && nextFreeIp) setResIp(nextFreeIp);
                        setShowReserveIp((prev) => !prev);
                      }}
                      className="flex items-center gap-1 px-2.5 py-1.5 rounded-lg bg-cyan-600 hover:bg-cyan-500 text-white text-[11px] font-semibold"
                    >
                      <Plus size={12} /> Reservasi IP
                    </button>
                  </div>
                </div>

                {showReserveIp && (
                  <form
                    onSubmit={handleSaveAllocation}
                    className="p-3 border-b border-slate-800 bg-cyan-950/20 flex flex-wrap items-center gap-2"
                  >
                    <input
                      type="text"
                      placeholder="IP Address"
                      value={resIp}
                      onChange={(e) => setResIp(e.target.value)}
                      className="w-36 bg-slate-950 border border-slate-700 rounded-lg px-2.5 py-1.5 text-white font-mono focus:outline-none focus:border-cyan-400"
                    />
                    <input
                      type="text"
                      placeholder="Pelanggan / Perangkat"
                      value={resLabel}
                      onChange={(e) => setResLabel(e.target.value)}
                      className="flex-1 min-w-[150px] bg-slate-950 border border-slate-700 rounded-lg px-2.5 py-1.5 text-white focus:outline-none focus:border-cyan-400"
                    />
                    <select
                      value={resStatus}
                      onChange={(e) => setResStatus(e.target.value)}
                      className="bg-slate-950 border border-slate-700 rounded-lg px-2 py-1.5 text-slate-200 focus:outline-none"
                    >
                      <option value="reserved">Reserved</option>
                      <option value="gateway">Gateway</option>
                      <option value="static">Static Customer</option>
                    </select>
                    <input
                      type="text"
                      placeholder="Catatan (opsional)"
                      value={resNotes}
                      onChange={(e) => setResNotes(e.target.value)}
                      className="w-40 bg-slate-950 border border-slate-700 rounded-lg px-2.5 py-1.5 text-white focus:outline-none focus:border-cyan-400"
                    />
                    <button
                      type="submit"
                      className="px-3 py-1.5 rounded-lg bg-cyan-600 hover:bg-cyan-500 text-white font-semibold"
                    >
                      Simpan
                    </button>
                    <button
                      type="button"
                      onClick={() => setShowReserveIp(false)}
                      className="px-2.5 py-1.5 rounded-lg bg-slate-800 text-slate-300"
                    >
                      Batal
                    </button>
                  </form>
                )}

                <div className="flex-1 overflow-y-auto p-3 space-y-1.5">
                  {activeSubnet.entries.length === 0 ? (
                    <div className="py-12 text-center text-slate-500 space-y-1">
                      <CheckCircle2 size={22} className="mx-auto text-emerald-500/60" />
                      <div>Belum ada IP terpakai atau reservasi di subnet ini.</div>
                    </div>
                  ) : (
                    activeSubnet.entries.map((entry) => {
                      const isConflict = (snapshot.conflicts || []).some((c) => c.ip === entry.ip);
                      return (
                        <div
                          key={entry.id}
                          className={`flex items-center justify-between gap-3 px-3 py-2 rounded-xl border ${
                            isConflict
                              ? 'bg-rose-950/30 border-rose-600/60'
                              : 'bg-slate-950/70 border-slate-800 hover:border-slate-700'
                          }`}
                        >
                          <div className="flex items-center gap-3 min-w-0">
                            <span className="font-mono font-bold text-cyan-300 w-32 shrink-0">
                              {entry.ip}/{entry.prefixLen}
                            </span>

                            <span
                              className={`px-1.5 py-0.5 rounded text-[9px] font-bold uppercase shrink-0 ${
                                entry.source === 'manual'
                                  ? 'bg-amber-950 text-amber-300 border border-amber-700/60'
                                  : 'bg-emerald-950 text-emerald-300 border border-emerald-700/60'
                              }`}
                            >
                              {entry.source === 'manual' ? entry.status : 'AUTO'}
                            </span>

                            <div className="min-w-0">
                              <div className="font-semibold text-white truncate">
                                {entry.devName}
                                {isConflict && (
                                  <span className="ml-2 text-[10px] text-rose-400 font-bold">
                                    (KONFLIK!)
                                  </span>
                                )}
                              </div>
                              <div className="text-[10px] text-slate-400 font-mono truncate">
                                {entry.ifName}
                                {entry.ifAlias ? ` • ${entry.ifAlias}` : ''}
                                {entry.notes ? ` • ${entry.notes}` : ''}
                              </div>
                            </div>
                          </div>

                          <div className="flex items-center gap-1 shrink-0">
                            <button
                              type="button"
                              onClick={() => {
                                setResIp(entry.ip);
                                setResLabel(entry.label || (entry.source === 'manual' ? entry.devName : ''));
                                setResStatus(entry.manualStatus || (entry.source === 'manual' ? entry.status : 'reserved'));
                                setResNotes(entry.notes || '');
                                setShowReserveIp(true);
                              }}
                              className="p-1.5 rounded-lg bg-slate-800 hover:bg-blue-950 text-slate-300 hover:text-blue-300 border border-slate-700"
                              title="Edit label / status / catatan IP ini"
                            >
                              <Pencil size={13} />
                            </button>
                            {entry.devNodeId && (
                              <button
                                type="button"
                                onClick={() => handleJumpToNode(entry.devNodeId)}
                                className="p-1.5 rounded-lg bg-slate-800 hover:bg-cyan-950 text-slate-300 hover:text-cyan-300 border border-slate-700"
                                title="Fokus ke perangkat di kanvas"
                              >
                                <Crosshair size={13} />
                              </button>
                            )}
                            {entry.source === 'manual' && (
                              <button
                                type="button"
                                onClick={() => handleRemoveAllocation(entry.ip)}
                                className="p-1.5 rounded-lg bg-slate-800 hover:bg-rose-950 text-slate-400 hover:text-rose-300 border border-slate-700"
                                title="Hapus reservasi IP manual"
                              >
                                <Trash2 size={13} />
                              </button>
                            )}
                          </div>
                        </div>
                      );
                    })
                  )}
                </div>
              </>
            )}
          </div>
        </div>
      </div>
    </div>
  );
};
