import React, { useState, useEffect, useMemo } from 'react';
import {
  X,
  Layers,
  Search,
  Check,
  Router as RouterIcon,
  Network,
  Zap,
  Cloud,
  Server,
  Trash2,
  Plus
} from 'lucide-react';

export const TopologyManagerModal = ({
  isOpen,
  mode = 'create', // 'create' | 'edit'
  onClose,
  availableDevices = [],
  editingTopology = null,
  activeTopologyId = 'default',
  onSaved,
  onDeleted
}) => {
  const [name, setName] = useState('');
  const [description, setDescription] = useState('');
  const [topoMode, setTopoMode] = useState('custom'); // 'custom' | 'all'
  const [selectedIds, setSelectedIds] = useState(() => new Set());
  const [copyFromCurrent, setCopyFromCurrent] = useState(false);
  const [searchTerm, setSearchTerm] = useState('');
  const [roleFilter, setRoleFilter] = useState('all');
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState('');

  useEffect(() => {
    if (!isOpen) return;
    setError('');
    setSaving(false);
    setSearchTerm('');
    setRoleFilter('all');

    if (mode === 'edit' && editingTopology) {
      setName(editingTopology.name || '');
      setDescription(editingTopology.description || '');
      setTopoMode(editingTopology.mode || 'custom');
      setSelectedIds(new Set((editingTopology.includedDeviceIds || []).map(String)));
      setCopyFromCurrent(false);
    } else {
      setName('');
      setDescription('');
      setTopoMode('custom');
      setSelectedIds(new Set());
      setCopyFromCurrent(false);
    }
  }, [isOpen, mode, editingTopology]);

  const filteredDevices = useMemo(() => {
    const q = searchTerm.trim().toLowerCase();
    return [...availableDevices]
      .filter((d) => {
        if (roleFilter !== 'all' && d.deviceRole !== roleFilter) return false;
        if (!q) return true;
        return (
          (d.sysName || '').toLowerCase().includes(q) ||
          (d.hostname || '').toLowerCase().includes(q) ||
          (d.hardware || '').toLowerCase().includes(q)
        );
      })
      .sort((a, b) => (a.sysName || '').localeCompare(b.sysName || ''));
  }, [availableDevices, searchTerm, roleFilter]);

  if (!isOpen) return null;

  const isDefaultEdit = mode === 'edit' && editingTopology?.id === 'default';

  const toggleDevice = (devId) => {
    setSelectedIds((prev) => {
      const next = new Set(prev);
      if (next.has(devId)) next.delete(devId);
      else next.add(devId);
      return next;
    });
  };

  const selectAllFiltered = () => {
    setSelectedIds((prev) => {
      const next = new Set(prev);
      filteredDevices.forEach((d) => next.add(d.id));
      return next;
    });
  };

  const handleSubmit = async (e) => {
    e.preventDefault();
    if (!name.trim()) {
      setError('Nama topologi wajib diisi.');
      return;
    }
    if (topoMode === 'custom' && selectedIds.size === 0) {
      setError('Pilih minimal 1 perangkat dari LibreNMS (atau ubah ke mode Semua Device).');
      return;
    }

    setSaving(true);
    setError('');
    try {
      const isEdit = mode === 'edit' && editingTopology;
      const url = isEdit
        ? `/api/topologies/${encodeURIComponent(editingTopology.id)}`
        : '/api/topologies';
      const method = isEdit ? 'PUT' : 'POST';

      const payload = {
        name: name.trim(),
        description: description.trim(),
        mode: isDefaultEdit ? 'all' : topoMode,
        includedDeviceIds: topoMode === 'custom' ? Array.from(selectedIds) : [],
        ...(!isEdit && copyFromCurrent ? { copyFromId: activeTopologyId } : {})
      };

      const res = await fetch(url, {
        method,
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(payload)
      });
      const json = await res.json();
      if (!res.ok || !json.success) throw new Error(json.error || 'Gagal menyimpan topologi');

      onSaved?.(json.topology, json.topologies);
      onClose();
    } catch (err) {
      setError(err.message);
    } finally {
      setSaving(false);
    }
  };

  const handleDelete = async () => {
    if (!editingTopology || editingTopology.id === 'default') return;
    setSaving(true);
    try {
      const res = await fetch(`/api/topologies/${encodeURIComponent(editingTopology.id)}`, {
        method: 'DELETE'
      });
      const json = await res.json();
      if (!res.ok || !json.success) throw new Error(json.error || 'Gagal menghapus topologi');
      onDeleted?.(editingTopology.id, json.topologies);
      onClose();
    } catch (err) {
      setError(err.message);
    } finally {
      setSaving(false);
    }
  };

  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center p-3 sm:p-4 bg-slate-950/80 backdrop-blur-sm animate-in fade-in duration-150"
      onClick={onClose}
    >
      <div
        className="w-full max-w-2xl bg-slate-900 border border-slate-700 rounded-2xl shadow-2xl overflow-hidden text-xs text-slate-200 flex flex-col max-h-[88vh]"
        onClick={(e) => e.stopPropagation()}
      >
        {/* Header */}
        <div className="px-4 py-3 border-b border-slate-800 bg-slate-950/70 flex items-center justify-between">
          <div className="flex items-center gap-2.5">
            <div className="p-2 rounded-xl bg-cyan-500/15 text-cyan-400 border border-cyan-500/30">
              <Layers size={16} />
            </div>
            <div>
              <h3 className="font-bold text-sm text-white">
                {mode === 'edit' ? `Kelola Topologi: ${editingTopology?.name}` : 'Buat Topologi Baru'}
              </h3>
              <p className="text-[11px] text-slate-400">
                Pilih perangkat LibreNMS mana saja yang ditampilkan di kanvas ini
              </p>
            </div>
          </div>
          <button
            type="button"
            onClick={onClose}
            className="p-1.5 rounded-lg bg-slate-800 hover:bg-slate-700 text-slate-400 hover:text-white border border-slate-700"
          >
            <X size={15} />
          </button>
        </div>

        <form onSubmit={handleSubmit} className="flex-1 flex flex-col min-h-0">
          <div className="p-4 space-y-3 overflow-y-auto flex-1">
            {error && (
              <div className="p-2.5 rounded-xl bg-rose-950/60 border border-rose-700/60 text-rose-200">
                {error}
              </div>
            )}

            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
              <div>
                <label className="block text-[11px] font-semibold text-slate-300 mb-1">
                  Nama Topologi
                </label>
                <input
                  type="text"
                  value={name}
                  onChange={(e) => setName(e.target.value)}
                  placeholder="cth: POP Mojoagung / Backbone BGP"
                  className="w-full bg-slate-950 border border-slate-700 focus:border-cyan-500 rounded-lg px-3 py-2 text-xs text-white placeholder-slate-500 focus:outline-none"
                />
              </div>
              <div>
                <label className="block text-[11px] font-semibold text-slate-300 mb-1">
                  Deskripsi (Opsional)
                </label>
                <input
                  type="text"
                  value={description}
                  onChange={(e) => setDescription(e.target.value)}
                  placeholder="cth: Area distribusi Metro-E Bilqis"
                  className="w-full bg-slate-950 border border-slate-700 focus:border-cyan-500 rounded-lg px-3 py-2 text-xs text-white placeholder-slate-500 focus:outline-none"
                />
              </div>
            </div>

            {!isDefaultEdit && (
              <div className="flex items-center gap-2 flex-wrap">
                <button
                  type="button"
                  onClick={() => setTopoMode('custom')}
                  className={`px-3 py-1.5 rounded-lg border font-semibold transition-colors ${
                    topoMode === 'custom'
                      ? 'bg-cyan-600 text-white border-cyan-400'
                      : 'bg-slate-800 text-slate-300 border-slate-700'
                  }`}
                >
                  Pilih Device Tertentu ({selectedIds.size})
                </button>
                <button
                  type="button"
                  onClick={() => setTopoMode('all')}
                  className={`px-3 py-1.5 rounded-lg border font-semibold transition-colors ${
                    topoMode === 'all'
                      ? 'bg-cyan-600 text-white border-cyan-400'
                      : 'bg-slate-800 text-slate-300 border-slate-700'
                  }`}
                >
                  Semua Device LibreNMS ({availableDevices.length})
                </button>

                {mode === 'create' && (
                  <label className="flex items-center gap-1.5 text-[11px] text-slate-300 ml-auto cursor-pointer">
                    <input
                      type="checkbox"
                      checked={copyFromCurrent}
                      onChange={(e) => setCopyFromCurrent(e.target.checked)}
                      className="rounded border-slate-600 bg-slate-950 text-cyan-500"
                    />
                    <span>Salin posisi &amp; link manual saat ini</span>
                  </label>
                )}
              </div>
            )}

            {/* LibreNMS Device Picker */}
            {topoMode === 'custom' && !isDefaultEdit && (
              <div className="border border-slate-800 rounded-xl bg-slate-950/60 overflow-hidden flex flex-col">
                <div className="p-2.5 border-b border-slate-800 space-y-2">
                  <div className="flex items-center gap-2">
                    <div className="relative flex-1">
                      <Search size={13} className="absolute left-2.5 top-1/2 -translate-y-1/2 text-slate-500" />
                      <input
                        type="text"
                        value={searchTerm}
                        onChange={(e) => setSearchTerm(e.target.value)}
                        placeholder="Cari nama device, IP, atau hardware..."
                        className="w-full pl-8 pr-2.5 py-1.5 bg-slate-900 border border-slate-700 focus:border-cyan-500 rounded-lg text-xs text-white placeholder-slate-500 focus:outline-none"
                      />
                    </div>
                    <button
                      type="button"
                      onClick={selectAllFiltered}
                      className="px-2.5 py-1.5 rounded-lg bg-slate-800 hover:bg-slate-700 text-cyan-300 border border-slate-700 text-[11px] font-semibold shrink-0"
                    >
                      Pilih Terfilter
                    </button>
                    <button
                      type="button"
                      onClick={() => setSelectedIds(new Set())}
                      className="px-2 py-1.5 rounded-lg bg-slate-800 hover:bg-slate-700 text-slate-400 border border-slate-700 text-[11px] shrink-0"
                    >
                      Kosongkan
                    </button>
                  </div>

                  <div className="flex items-center gap-1 flex-wrap text-[10px]">
                    {[
                      { id: 'all', label: 'Semua' },
                      { id: 'router', label: 'Router' },
                      { id: 'switch', label: 'CRS/Switch' },
                      { id: 'metro-e', label: 'Metro-E' },
                      { id: 'olt', label: 'OLT' },
                      { id: 'server', label: 'Server' }
                    ].map((r) => (
                      <button
                        key={r.id}
                        type="button"
                        onClick={() => setRoleFilter(r.id)}
                        className={`px-2 py-0.5 rounded font-semibold ${
                          roleFilter === r.id
                            ? 'bg-cyan-600 text-white'
                            : 'bg-slate-800 text-slate-400 hover:text-slate-200'
                        }`}
                      >
                        {r.label}
                      </button>
                    ))}
                  </div>
                </div>

                <div className="max-h-60 overflow-y-auto p-2 grid grid-cols-1 sm:grid-cols-2 gap-1.5">
                  {filteredDevices.map((dev) => {
                    const checked = selectedIds.has(dev.id);
                    return (
                      <button
                        key={dev.id}
                        type="button"
                        onClick={() => toggleDevice(dev.id)}
                        className={`flex items-center justify-between gap-2 px-2.5 py-2 rounded-lg border text-left transition-colors ${
                          checked
                            ? 'bg-cyan-500/15 border-cyan-500/60 text-white'
                            : 'bg-slate-900/70 border-slate-800 hover:border-slate-700 text-slate-300'
                        }`}
                      >
                        <div className="flex items-center gap-2 min-w-0">
                          <div className="shrink-0">
                            {dev.deviceRole === 'switch' ? (
                              <Network size={13} className="text-teal-300" />
                            ) : dev.deviceRole === 'metro-e' ? (
                              <Cloud size={13} className="text-sky-400" />
                            ) : dev.deviceRole === 'olt' ? (
                              <Zap size={13} className="text-amber-400" />
                            ) : dev.deviceRole === 'server' ? (
                              <Server size={13} className="text-purple-400" />
                            ) : (
                              <RouterIcon size={13} className="text-blue-400" />
                            )}
                          </div>
                          <div className="min-w-0">
                            <div className="font-semibold truncate text-[11px]">{dev.sysName}</div>
                            <div className="text-[10px] text-slate-500 font-mono truncate">
                              {dev.hostname}
                            </div>
                          </div>
                        </div>

                        <div
                          className={`w-4 h-4 rounded border flex items-center justify-center shrink-0 ${
                            checked
                              ? 'bg-cyan-500 border-cyan-400 text-slate-950'
                              : 'border-slate-600 bg-slate-950'
                          }`}
                        >
                          {checked && <Check size={11} strokeWidth={3} />}
                        </div>
                      </button>
                    );
                  })}
                </div>
              </div>
            )}
          </div>

          {/* Footer */}
          <div className="px-4 py-3 border-t border-slate-800 bg-slate-950/70 flex items-center justify-between gap-2">
            <div>
              {mode === 'edit' && editingTopology && editingTopology.id !== 'default' && (
                <button
                  type="button"
                  onClick={handleDelete}
                  disabled={saving}
                  className="flex items-center gap-1 px-3 py-1.5 rounded-lg bg-rose-950/70 hover:bg-rose-900 text-rose-300 border border-rose-700/60 font-semibold"
                >
                  <Trash2 size={13} /> Hapus Topologi
                </button>
              )}
            </div>
            <div className="flex items-center gap-2">
              <button
                type="button"
                onClick={onClose}
                className="px-3 py-1.5 rounded-lg bg-slate-800 hover:bg-slate-700 text-slate-300 border border-slate-700 font-semibold"
              >
                Batal
              </button>
              <button
                type="submit"
                disabled={saving}
                className="flex items-center gap-1 px-4 py-1.5 rounded-lg bg-cyan-600 hover:bg-cyan-500 text-white font-semibold disabled:opacity-50"
              >
                <Plus size={13} />
                <span>{saving ? 'Menyimpan...' : mode === 'edit' ? 'Simpan Perubahan' : 'Buat Topologi'}</span>
              </button>
            </div>
          </div>
        </form>
      </div>
    </div>
  );
};
