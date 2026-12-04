import React, { useEffect, useMemo, useState } from 'react';
import { Scissors, X } from 'lucide-react';
import { findAvailableChildPrefixes } from '../../utils/ipamUtils';

export const SubnetFormModal = ({ isOpen, editingSubnet, onClose, onSaved }) => {
  const [cidr, setCidr] = useState('');
  const [description, setDescription] = useState('');
  const [category, setCategory] = useState('');
  const [vrf, setVrf] = useState('global');
  const [vlanId, setVlanId] = useState('');
  const [role, setRole] = useState('');
  const [site, setSite] = useState('');
  const [isContainer, setIsContainer] = useState(false);
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState('');

  useEffect(() => {
    if (!isOpen) return;
    setError('');
    if (editingSubnet) {
      setCidr(editingSubnet.cidr || '');
      setDescription(editingSubnet.description || '');
      setCategory(editingSubnet.category || '');
      setVrf(editingSubnet.vrf || 'global');
      setVlanId(editingSubnet.vlanId != null ? String(editingSubnet.vlanId) : '');
      setRole(editingSubnet.role || '');
      setSite(editingSubnet.site || '');
      setIsContainer(Boolean(editingSubnet.isContainer));
    } else {
      setCidr('');
      setDescription('');
      setCategory('');
      setVrf('global');
      setVlanId('');
      setRole('');
      setSite('');
      setIsContainer(false);
    }
  }, [isOpen, editingSubnet]);

  if (!isOpen) return null;

  const isAuto = editingSubnet?.source && editingSubnet.source !== 'manual';

  const handleSubmit = async (e) => {
    e.preventDefault();
    setSaving(true);
    setError('');
    try {
      const res = await fetch('/api/ipam/subnets', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          cidr: cidr.trim(),
          oldCidr: editingSubnet?.cidr || undefined,
          description: description.trim(),
          ...(category ? { category } : {}),
          vrf: vrf.trim() || 'global',
          vlanId: vlanId.trim() !== '' ? Number(vlanId) : null,
          role: role.trim(),
          site: site.trim(),
          isContainer,
        }),
      });
      const json = await res.json();
      if (!res.ok || !json.success) throw new Error(json.error || 'Gagal menyimpan subnet');
      onSaved?.(json.subnet.cidr);
      onClose();
    } catch (err) {
      setError(err.message);
    } finally {
      setSaving(false);
    }
  };

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-slate-950/80 backdrop-blur-sm" onClick={onClose}>
      <form
        onSubmit={handleSubmit}
        onClick={(e) => e.stopPropagation()}
        className="w-full max-w-md bg-slate-900 border border-slate-700 rounded-2xl p-4 space-y-3 text-xs text-slate-200 shadow-2xl"
      >
        <div className="flex items-center justify-between pb-2 border-b border-slate-800">
          <h3 className="font-bold text-sm text-white">
            {editingSubnet ? 'Edit Subnet' : 'Tambah Blok Subnet Baru'}
          </h3>
          <button type="button" onClick={onClose} className="p-1 text-slate-400 hover:text-white">
            <X size={15} />
          </button>
        </div>

        {error && (
          <div className="p-2 rounded-lg bg-rose-950/60 border border-rose-500/40 text-rose-200">{error}</div>
        )}

        <div>
          <label className="block text-[11px] text-slate-400 mb-1">Blok CIDR</label>
          <input
            type="text"
            value={cidr}
            disabled={isAuto}
            onChange={(e) => setCidr(e.target.value)}
            placeholder="Contoh: 103.10.10.0/24"
            className="w-full px-3 py-2 rounded-xl bg-slate-950 border border-slate-800 font-mono text-white disabled:opacity-60"
            required
          />
        </div>

        <div>
          <label className="block text-[11px] text-slate-400 mb-1">Deskripsi / Peruntukan</label>
          <input
            type="text"
            value={description}
            onChange={(e) => setDescription(e.target.value)}
            placeholder="Contoh: Blok IP Public PPPoE Mojoagung"
            className="w-full px-3 py-2 rounded-xl bg-slate-950 border border-slate-800 text-white"
          />
        </div>

        <div>
          <label className="block text-[11px] text-slate-400 mb-1">Kategori</label>
          <select
            value={category}
            onChange={(e) => setCategory(e.target.value)}
            className="w-full px-3 py-2 rounded-xl bg-slate-950 border border-slate-800 text-white"
          >
            <option value="">Otomatis</option>
            <option value="public">Public</option>
            <option value="private">Private / CGNAT</option>
            <option value="ptp">Point-to-Point (/30-/31)</option>
            <option value="loopback">Loopback (/32)</option>
          </select>
        </div>

        <div className="grid grid-cols-2 gap-2">
          <div>
            <label className="block text-[11px] text-slate-400 mb-1">VRF</label>
            <input
              type="text"
              value={vrf}
              onChange={(e) => setVrf(e.target.value)}
              placeholder="global"
              className="w-full px-3 py-2 rounded-xl bg-slate-950 border border-slate-800 font-mono text-white"
            />
          </div>
          <div>
            <label className="block text-[11px] text-slate-400 mb-1">VLAN ID (Opsional)</label>
            <input
              type="number"
              min="1"
              max="4094"
              value={vlanId}
              onChange={(e) => setVlanId(e.target.value)}
              placeholder="Contoh: 211"
              className="w-full px-3 py-2 rounded-xl bg-slate-950 border border-slate-800 font-mono text-white"
            />
          </div>
        </div>

        <div className="grid grid-cols-2 gap-2">
          <div>
            <label className="block text-[11px] text-slate-400 mb-1">Role</label>
            <select
              value={role}
              onChange={(e) => setRole(e.target.value)}
              className="w-full px-3 py-2 rounded-xl bg-slate-950 border border-slate-800 text-white"
            >
              <option value="">Umum</option>
              <option value="infra">Infrastructure</option>
              <option value="ptp">PtP Backbone</option>
              <option value="loopback">Loopback</option>
              <option value="oam">OAM / Management</option>
              <option value="pool">PPPoE / DHCP Pool</option>
              <option value="customer">Customer</option>
            </select>
          </div>
          <div>
            <label className="block text-[11px] text-slate-400 mb-1">Site / POP</label>
            <input
              type="text"
              value={site}
              onChange={(e) => setSite(e.target.value)}
              placeholder="Contoh: POP Taras"
              className="w-full px-3 py-2 rounded-xl bg-slate-950 border border-slate-800 text-white"
            />
          </div>
        </div>

        <label className="flex items-center gap-2 p-2.5 rounded-xl bg-slate-950/70 border border-slate-800 cursor-pointer">
          <input
            type="checkbox"
            checked={isContainer}
            onChange={(e) => setIsContainer(e.target.checked)}
            className="rounded border-slate-700 bg-slate-900 text-cyan-500"
          />
          <div>
            <div className="text-slate-200 font-semibold">Container / Parent Aggregate</div>
            <div className="text-[10px] text-slate-400">
              Tandai sebagai blok induk (mis. /22 atau /24) yang menampung child subnet (/29, /30).
            </div>
          </div>
        </label>

        <div className="flex justify-end gap-2 pt-2">
          <button type="button" onClick={onClose} className="px-3 py-1.5 rounded-lg bg-slate-800 text-slate-300">
            Batal
          </button>
          <button
            type="submit"
            disabled={saving}
            className="px-4 py-1.5 rounded-lg bg-cyan-600 hover:bg-cyan-500 text-white font-semibold disabled:opacity-50"
          >
            {saving ? 'Menyimpan...' : 'Simpan'}
          </button>
        </div>
      </form>
    </div>
  );
};

export const ReserveIpModal = ({ isOpen, initialIp = '', cidr = '', onClose, onSaved }) => {
  const [mode, setMode] = useState('single'); // 'single' | 'range'
  const [ip, setIp] = useState('');
  const [endIp, setEndIp] = useState('');
  const [label, setLabel] = useState('');
  const [status, setStatus] = useState('reserved');
  const [notes, setNotes] = useState('');
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState('');

  useEffect(() => {
    if (!isOpen) return;
    setError('');
    setMode('single');
    setIp(initialIp || '');
    setEndIp('');
    setLabel('');
    setStatus('reserved');
    setNotes('');
  }, [isOpen, initialIp]);

  if (!isOpen) return null;

  const handleSubmit = async (e) => {
    e.preventDefault();
    setSaving(true);
    setError('');
    try {
      const res = mode === 'range'
        ? await fetch('/api/ipam/allocations/range', {
            method: 'POST',
            headers: { 'Content-Type': 'application/json' },
            body: JSON.stringify({
              startIp: ip.trim(),
              endIp: endIp.trim(),
              cidr,
              label: label.trim(),
              status,
              notes: notes.trim(),
            }),
          })
        : await fetch(`/api/ipam/allocations/${encodeURIComponent(ip.trim())}`, {
            method: 'PUT',
            headers: { 'Content-Type': 'application/json' },
            body: JSON.stringify({
              cidr,
              label: label.trim(),
              status,
              notes: notes.trim(),
            }),
          });
      const json = await res.json();
      if (!res.ok || !json.success) throw new Error(json.error || 'Gagal menyimpan reservasi IP');
      onSaved?.();
      onClose();
    } catch (err) {
      setError(err.message);
    } finally {
      setSaving(false);
    }
  };

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-slate-950/80 backdrop-blur-sm" onClick={onClose}>
      <form
        onSubmit={handleSubmit}
        onClick={(e) => e.stopPropagation()}
        className="w-full max-w-md bg-slate-900 border border-slate-700 rounded-2xl p-4 space-y-3 text-xs text-slate-200 shadow-2xl"
      >
        <div className="flex items-center justify-between pb-2 border-b border-slate-800">
          <h3 className="font-bold text-sm text-white">Reserve / Tandai Alamat IP</h3>
          <button type="button" onClick={onClose} className="p-1 text-slate-400 hover:text-white">
            <X size={15} />
          </button>
        </div>

        {/* Single vs Range Mode Toggle */}
        <div className="grid grid-cols-2 gap-1 p-1 rounded-xl bg-slate-950 border border-slate-800">
          <button
            type="button"
            onClick={() => setMode('single')}
            className={`py-1.5 rounded-lg text-[11px] font-semibold transition ${
              mode === 'single' ? 'bg-cyan-500/20 text-cyan-200' : 'text-slate-400 hover:text-slate-200'
            }`}
          >
            Single IP
          </button>
          <button
            type="button"
            onClick={() => setMode('range')}
            className={`py-1.5 rounded-lg text-[11px] font-semibold transition ${
              mode === 'range' ? 'bg-cyan-500/20 text-cyan-200' : 'text-slate-400 hover:text-slate-200'
            }`}
          >
            Range / Pool (Bulk)
          </button>
        </div>

        {error && (
          <div className="p-2 rounded-lg bg-rose-950/60 border border-rose-500/40 text-rose-200">{error}</div>
        )}

        {mode === 'single' ? (
          <div>
            <label className="block text-[11px] text-slate-400 mb-1">Alamat IPv4</label>
            <input
              type="text"
              value={ip}
              onChange={(e) => setIp(e.target.value)}
              placeholder="Contoh: 103.10.10.2"
              className="w-full px-3 py-2 rounded-xl bg-slate-950 border border-slate-800 font-mono text-white"
              required
            />
          </div>
        ) : (
          <div className="grid grid-cols-2 gap-2">
            <div>
              <label className="block text-[11px] text-slate-400 mb-1">Start IP</label>
              <input
                type="text"
                value={ip}
                onChange={(e) => setIp(e.target.value)}
                placeholder="103.10.10.10"
                className="w-full px-3 py-2 rounded-xl bg-slate-950 border border-slate-800 font-mono text-white"
                required
              />
            </div>
            <div>
              <label className="block text-[11px] text-slate-400 mb-1">End IP (maks 512)</label>
              <input
                type="text"
                value={endIp}
                onChange={(e) => setEndIp(e.target.value)}
                placeholder="103.10.10.100"
                className="w-full px-3 py-2 rounded-xl bg-slate-950 border border-slate-800 font-mono text-white"
                required
              />
            </div>
          </div>
        )}

        <div>
          <label className="block text-[11px] text-slate-400 mb-1">Label / Peruntukan</label>
          <input
            type="text"
            value={label}
            onChange={(e) => setLabel(e.target.value)}
            placeholder="Contoh: Gateway OLT Mojoagung"
            className="w-full px-3 py-2 rounded-xl bg-slate-950 border border-slate-800 text-white"
            required
          />
        </div>

        <div>
          <label className="block text-[11px] text-slate-400 mb-1">Status</label>
          <select
            value={status}
            onChange={(e) => setStatus(e.target.value)}
            className="w-full px-3 py-2 rounded-xl bg-slate-950 border border-slate-800 text-white"
          >
            <option value="reserved">Reserved</option>
            <option value="gateway">Gateway</option>
            <option value="dhcp">DHCP Pool</option>
          </select>
        </div>

        <div>
          <label className="block text-[11px] text-slate-400 mb-1">Catatan (Opsional)</label>
          <input
            type="text"
            value={notes}
            onChange={(e) => setNotes(e.target.value)}
            placeholder="Catatan teknis atau tiket..."
            className="w-full px-3 py-2 rounded-xl bg-slate-950 border border-slate-800 text-white"
          />
        </div>

        <div className="flex justify-end gap-2 pt-2">
          <button type="button" onClick={onClose} className="px-3 py-1.5 rounded-lg bg-slate-800 text-slate-300">
            Batal
          </button>
          <button
            type="submit"
            disabled={saving}
            className="px-4 py-1.5 rounded-lg bg-cyan-600 hover:bg-cyan-500 text-white font-semibold disabled:opacity-50"
          >
            {saving ? 'Menyimpan...' : 'Simpan'}
          </button>
        </div>
      </form>
    </div>
  );
};

export const CarvePrefixModal = ({ isOpen, parentSubnet, allSubnets = [], onClose, onSaved }) => {
  const [targetPrefixLen, setTargetPrefixLen] = useState(30);
  const [selectedCidr, setSelectedCidr] = useState('');
  const [description, setDescription] = useState('');
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState('');

  const allowedPrefixLengths = useMemo(() => {
    if (!parentSubnet) return [];
    const list = [];
    for (let p = parentSubnet.prefixLen + 1; p <= 31; p += 1) {
      list.push(p);
    }
    return list;
  }, [parentSubnet]);

  useEffect(() => {
    if (!isOpen || !parentSubnet) return;
    setError('');
    const defaultTarget = Math.min(30, parentSubnet.prefixLen + 2 <= 31 ? parentSubnet.prefixLen + 2 : parentSubnet.prefixLen + 1);
    setTargetPrefixLen(defaultTarget);
    setDescription('');
  }, [isOpen, parentSubnet]);

  const candidates = useMemo(() => {
    if (!isOpen || !parentSubnet) return [];
    return findAvailableChildPrefixes(parentSubnet, allSubnets, targetPrefixLen, 12);
  }, [isOpen, parentSubnet, allSubnets, targetPrefixLen]);

  useEffect(() => {
    setSelectedCidr(candidates[0]?.cidr || '');
  }, [candidates]);

  if (!isOpen || !parentSubnet) return null;

  const handleSubmit = async (e) => {
    e.preventDefault();
    if (!selectedCidr) return;
    setSaving(true);
    setError('');
    try {
      const res = await fetch('/api/ipam/subnets', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          cidr: selectedCidr,
          description: description.trim(),
          category: targetPrefixLen >= 30 ? 'ptp' : parentSubnet.category,
        }),
      });
      const json = await res.json();
      if (!res.ok || !json.success) throw new Error(json.error || 'Gagal memecah prefix');
      onSaved?.(json.subnet.cidr);
      onClose();
    } catch (err) {
      setError(err.message);
    } finally {
      setSaving(false);
    }
  };

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-slate-950/80 backdrop-blur-sm" onClick={onClose}>
      <form
        onSubmit={handleSubmit}
        onClick={(e) => e.stopPropagation()}
        className="w-full max-w-lg bg-slate-900 border border-slate-700 rounded-2xl p-4 space-y-3 text-xs text-slate-200 shadow-2xl"
      >
        <div className="flex items-center justify-between pb-2 border-b border-slate-800">
          <h3 className="font-bold text-sm text-white flex items-center gap-2">
            <Scissors size={15} className="text-cyan-400" />
            <span>Pecah / Carve Child Prefix dari {parentSubnet.cidr}</span>
          </h3>
          <button type="button" onClick={onClose} className="p-1 text-slate-400 hover:text-white">
            <X size={15} />
          </button>
        </div>

        {error && (
          <div className="p-2 rounded-lg bg-rose-950/60 border border-rose-500/40 text-rose-200">{error}</div>
        )}

        <div>
          <label className="block text-[11px] text-slate-400 mb-1">Ukuran Prefix Target (VLSM)</label>
          <select
            value={targetPrefixLen}
            onChange={(e) => setTargetPrefixLen(Number(e.target.value))}
            className="w-full px-3 py-2 rounded-xl bg-slate-950 border border-slate-800 text-white font-mono"
          >
            {allowedPrefixLengths.map((p) => {
              const size = 2 ** (32 - p);
              const usable = p === 31 ? 2 : Math.max(1, size - 2);
              return (
                <option key={p} value={p}>
                  /{p} ({usable} usable IP, {size} total)
                </option>
              );
            })}
          </select>
        </div>

        <div>
          <label className="block text-[11px] text-slate-400 mb-1">
            Blok Kosong Tersedia ({candidates.length} ditemukan)
          </label>
          {candidates.length === 0 ? (
            <div className="p-3 rounded-xl bg-amber-950/40 border border-amber-500/40 text-amber-200">
              Tidak ada blok /{targetPrefixLen} kosong yang bebas dari IP/child subnet di dalam {parentSubnet.cidr}.
            </div>
          ) : (
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-1.5 max-h-44 overflow-y-auto p-1">
              {candidates.map((c) => {
                const active = selectedCidr === c.cidr;
                return (
                  <button
                    key={c.cidr}
                    type="button"
                    onClick={() => setSelectedCidr(c.cidr)}
                    className={`text-left p-2 rounded-xl border transition ${
                      active
                        ? 'bg-cyan-500/20 border-cyan-500/60 text-cyan-100'
                        : 'bg-slate-950 border-slate-800 text-slate-300 hover:border-slate-700'
                    }`}
                  >
                    <div className="font-mono font-bold text-xs">{c.cidr}</div>
                    <div className="text-[10px] text-slate-400 font-mono">
                      {c.firstUsable} – {c.lastUsable} ({c.totalUsable} IP)
                    </div>
                  </button>
                );
              })}
            </div>
          )}
        </div>

        <div>
          <label className="block text-[11px] text-slate-400 mb-1">Deskripsi / Peruntukan Child Subnet</label>
          <input
            type="text"
            value={description}
            onChange={(e) => setDescription(e.target.value)}
            placeholder="Contoh: PtP Link POP Taras - Client X"
            className="w-full px-3 py-2 rounded-xl bg-slate-950 border border-slate-800 text-white"
            required
          />
        </div>

        <div className="flex justify-end gap-2 pt-2">
          <button type="button" onClick={onClose} className="px-3 py-1.5 rounded-lg bg-slate-800 text-slate-300">
            Batal
          </button>
          <button
            type="submit"
            disabled={saving || !selectedCidr}
            className="px-4 py-1.5 rounded-lg bg-cyan-600 hover:bg-cyan-500 text-white font-semibold disabled:opacity-50"
          >
            {saving ? 'Membuat...' : `Buat ${selectedCidr || 'Prefix'}`}
          </button>
        </div>
      </form>
    </div>
  );
};
