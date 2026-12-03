import React, { useEffect, useState } from 'react';
import { X } from 'lucide-react';

export const SubnetFormModal = ({ isOpen, editingSubnet, onClose, onSaved }) => {
  const [cidr, setCidr] = useState('');
  const [description, setDescription] = useState('');
  const [category, setCategory] = useState('');
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState('');

  useEffect(() => {
    if (!isOpen) return;
    setError('');
    if (editingSubnet) {
      setCidr(editingSubnet.cidr || '');
      setDescription(editingSubnet.description || '');
      setCategory(editingSubnet.category || '');
    } else {
      setCidr('');
      setDescription('');
      setCategory('');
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
  const [ip, setIp] = useState('');
  const [label, setLabel] = useState('');
  const [status, setStatus] = useState('reserved');
  const [notes, setNotes] = useState('');
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState('');

  useEffect(() => {
    if (!isOpen) return;
    setError('');
    setIp(initialIp || '');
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
      const res = await fetch(`/api/ipam/allocations/${encodeURIComponent(ip.trim())}`, {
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

        {error && (
          <div className="p-2 rounded-lg bg-rose-950/60 border border-rose-500/40 text-rose-200">{error}</div>
        )}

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
