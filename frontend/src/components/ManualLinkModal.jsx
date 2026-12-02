import React, { useState, useEffect, useMemo, useRef } from 'react';
import {
  X,
  Cable,
  Radio,
  Wifi,
  ArrowRightLeft,
  Save,
  AlertCircle,
  CheckCircle2,
  Server,
  Cloud
} from 'lucide-react';

export const ManualLinkModal = ({
  isOpen,
  onClose,
  nodes = [],
  editingEdge = null,
  initialConnection = null,
  onSave
}) => {
  const [sourceNodeId, setSourceNodeId] = useState('');
  const [sourceHandle, setSourceHandle] = useState('');
  const [targetNodeId, setTargetNodeId] = useState('');
  const [targetHandle, setTargetHandle] = useState('');
  const [mediaType, setMediaType] = useState('fiber');
  const [label, setLabel] = useState('');
  const [notes, setNotes] = useState('');
  const [metroProvider, setMetroProvider] = useState('');
  const [circuitId, setCircuitId] = useState('');
  const [committedMbps, setCommittedMbps] = useState('');
  const [vlanTransport, setVlanTransport] = useState('');
  const [showAllPorts, setShowAllPorts] = useState(false);
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState('');
  const userPickedMediaRef = useRef(false);

  // Sort nodes alphabetically (Device nodes & Media Converters)
  const sortedNodes = useMemo(() => {
    return [...nodes]
      .filter(n => !n.data?.isPingProbe && n.data?.os !== 'ping')
      .sort((a, b) => {
        const nameA = (a.data?.sysName || a.data?.label || a.id).toLowerCase();
        const nameB = (b.data?.sysName || b.data?.label || b.id).toLowerCase();
        return nameA.localeCompare(nameB);
      });
  }, [nodes]);

  // Helper to get selectable ports for a node
  const getPortsForNode = (nodeId) => {
    const node = nodes.find(n => n.id === nodeId);
    if (!node) return [];

    if (node.type === 'mediaConverter') {
      return [
        { handleId: 'port-rj45', label: 'RJ45 (Ethernet 1G)', isPhysical: true, isUp: true, speed: '1G' },
        { handleId: 'port-optical', label: 'Optical (Fiber FO SC/LC)', isPhysical: true, isUp: true, speed: '1G' }
      ];
    }
    if (node.type === 'metroCloud') {
      return [
        { handleId: 'port-handoff-a', label: 'Handoff A (Site 1)', isPhysical: true, isUp: true, speed: 'NNI/UNI' },
        { handleId: 'port-handoff-b', label: 'Handoff B (Site 2)', isPhysical: true, isUp: true, speed: 'NNI/UNI' }
      ];
    }
    if (node.type === 'internetCloud') {
      return [
        { handleId: 'port-uplink-1', label: 'Upstream 1 (eBGP / Transit)', isPhysical: true, isUp: true, speed: 'WAN' },
        { handleId: 'port-uplink-2', label: 'Upstream 2 (iBGP / PTP)', isPhysical: true, isUp: true, speed: 'WAN' },
        { handleId: 'port-uplink-3', label: 'Upstream 3 (Backup)', isPhysical: true, isUp: true, speed: 'WAN' }
      ];
    }

    const ports = node.data?.ports || [];
    const filtered = showAllPorts ? ports : ports.filter(p => p.isPhysical);

    return filtered.map(p => ({
      handleId: `port-${p.port_id}`,
      label: p.ifName,
      alias: p.ifAlias && p.ifAlias !== p.ifName ? p.ifAlias : '',
      isPhysical: p.isPhysical,
      isUp: p.ifOperStatus === 'up',
      speed: p.ifSpeed >= 10000000000 ? '10G' : p.ifSpeed >= 1000000000 ? '1G' : p.ifSpeed >= 100000000 ? '100M' : ''
    }));
  };

  const sourcePorts = useMemo(() => getPortsForNode(sourceNodeId), [sourceNodeId, nodes, showAllPorts]);
  const targetPorts = useMemo(() => getPortsForNode(targetNodeId), [targetNodeId, nodes, showAllPorts]);

  const sortedNodesRef = useRef(sortedNodes);
  sortedNodesRef.current = sortedNodes;

  // Initialize form ONLY when modal opens or editingEdge changes (never on background telemetry poll)
  useEffect(() => {
    if (!isOpen) return;
    setError('');
    setSaving(false);
    userPickedMediaRef.current = !!editingEdge;

    if (editingEdge) {
      setSourceNodeId(editingEdge.source || '');
      setSourceHandle(editingEdge.sourceHandle || '');
      setTargetNodeId(editingEdge.target || '');
      setTargetHandle(editingEdge.targetHandle || '');
      setMediaType(editingEdge.data?.mediaType || (editingEdge.data?.isOptical ? 'fiber' : 'copper'));
      setLabel(editingEdge.data?.label || '');
      setNotes(editingEdge.data?.notes || '');
      setMetroProvider(editingEdge.data?.metroProvider || '');
      setCircuitId(editingEdge.data?.circuitId || '');
      setCommittedMbps(editingEdge.data?.committedMbps ? String(editingEdge.data.committedMbps) : '');
      setVlanTransport(editingEdge.data?.vlanTransport || '');
      setShowAllPorts(true);
    } else if (initialConnection) {
      setSourceNodeId(initialConnection.source || '');
      setSourceHandle(initialConnection.sourceHandle || '');
      setTargetNodeId(initialConnection.target || '');
      setTargetHandle(initialConnection.targetHandle || '');
      setMediaType('fiber');
      setLabel('');
      setNotes('');
      setMetroProvider('');
      setCircuitId('');
      setCommittedMbps('');
      setVlanTransport('');
      setShowAllPorts(false);
    } else {
      const initialNodes = sortedNodesRef.current;
      setSourceNodeId(initialNodes[0]?.id || '');
      setSourceHandle('');
      setTargetNodeId(initialNodes[1]?.id || initialNodes[0]?.id || '');
      setTargetHandle('');
      setMediaType('fiber');
      setLabel('');
      setNotes('');
      setMetroProvider('');
      setCircuitId('');
      setCommittedMbps('');
      setVlanTransport('');
      setShowAllPorts(false);
    }
  }, [isOpen, editingEdge, initialConnection]);

  // Auto-enable all ports (including VLANs) when connecting to an Internet Cloud node
  useEffect(() => {
    if (!isOpen) return;
    const srcNode = sortedNodesRef.current.find(n => n.id === sourceNodeId);
    const tgtNode = sortedNodesRef.current.find(n => n.id === targetNodeId);
    if (srcNode?.type === 'internetCloud' || tgtNode?.type === 'internetCloud') {
      setShowAllPorts(true);
    }
  }, [sourceNodeId, targetNodeId, isOpen]);

  // Auto-select first port if handle is empty or missing on node switch
  useEffect(() => {
    if (!isOpen) return;
    if (sourcePorts.length > 0 && !sourcePorts.some(p => p.handleId === sourceHandle)) {
      setSourceHandle(sourcePorts[0].handleId);
    }
  }, [sourceNodeId, sourcePorts, sourceHandle, isOpen]);

  useEffect(() => {
    if (!isOpen) return;
    if (targetPorts.length > 0 && !targetPorts.some(p => p.handleId === targetHandle)) {
      setTargetHandle(targetPorts[0].handleId);
    }
  }, [targetNodeId, targetPorts, targetHandle, isOpen]);

  // Auto-infer media type when selecting port/Metro-E node on creation (unless user already picked a media type)
  useEffect(() => {
    if (editingEdge || !isOpen || userPickedMediaRef.current) return;
    const srcNode = sortedNodesRef.current.find(n => n.id === sourceNodeId);
    const tgtNode = sortedNodesRef.current.find(n => n.id === targetNodeId);
    if (srcNode?.type === 'metroCloud' || tgtNode?.type === 'metroCloud') {
      setMediaType('metro-e');
      if (!metroProvider) {
        setMetroProvider(srcNode?.data?.provider || tgtNode?.data?.provider || '');
      }
      return;
    }
    const sp = sourcePorts.find(p => p.handleId === sourceHandle);
    const tp = targetPorts.find(p => p.handleId === targetHandle);
    const sLabel = (sp?.label || '').toLowerCase();
    const tLabel = (tp?.label || '').toLowerCase();
    if (sLabel.includes('sfp') || sLabel.includes('optical') || tLabel.includes('sfp') || tLabel.includes('optical')) {
      setMediaType('fiber');
    } else if (sLabel.includes('ether') || tLabel.includes('ether') || sLabel.includes('rj45') || tLabel.includes('rj45')) {
      setMediaType('copper');
    }
  }, [sourceNodeId, targetNodeId, sourceHandle, targetHandle, editingEdge, isOpen]);

  if (!isOpen) return null;

  const handleSubmit = async (e) => {
    e.preventDefault();
    setError('');

    if (!sourceNodeId || !targetNodeId) {
      setError('Pilih perangkat asal dan perangkat tujuan.');
      return;
    }
    if (!sourceHandle || !targetHandle) {
      setError('Pilih port asal dan port tujuan.');
      return;
    }
    if (sourceNodeId === targetNodeId && sourceHandle === targetHandle) {
      setError('Port asal dan port tujuan tidak boleh sama persis.');
      return;
    }

    const sp = sourcePorts.find(p => p.handleId === sourceHandle);
    const tp = targetPorts.find(p => p.handleId === targetHandle);

    const edgePayload = {
      id: editingEdge?.id || `manual-edge-${Date.now()}`,
      source: sourceNodeId,
      sourceHandle,
      target: targetNodeId,
      targetHandle,
      type: 'networkEdge',
      animated: true,
      data: {
        ...(editingEdge?.data || {}),
        protocol: 'manual',
        isManual: true,
        isPhysicalLink: true,
        isOptical: mediaType === 'fiber' || mediaType === 'metro-e',
        mediaType,
        label: label.trim(),
        notes: notes.trim(),
        metroProvider: mediaType === 'metro-e' ? metroProvider.trim() : '',
        circuitId: mediaType === 'metro-e' ? circuitId.trim() : '',
        committedMbps: mediaType === 'metro-e' && Number(committedMbps) > 0 ? Number(committedMbps) : null,
        vlanTransport: mediaType === 'metro-e' ? vlanTransport.trim() : '',
        sourceLabel: sp?.label || sourceHandle.replace(/^port-/, ''),
        targetLabel: tp?.label || targetHandle.replace(/^port-/, '')
      }
    };

    setSaving(true);
    try {
      await onSave(edgePayload, !!editingEdge);
      onClose();
    } catch (err) {
      setError(err.message || 'Gagal menyimpan link manual.');
    } finally {
      setSaving(false);
    }
  };

  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center p-3 sm:p-4 bg-slate-950/80 backdrop-blur-sm animate-in fade-in duration-200"
      onClick={onClose}
    >
      <div
        className="w-full max-w-xl bg-slate-900 border border-slate-700 rounded-2xl shadow-2xl overflow-hidden flex flex-col max-h-[90vh]"
        onClick={(e) => e.stopPropagation()}
      >
        {/* Header */}
        <div className="px-5 py-4 border-b border-slate-800 flex items-center justify-between bg-slate-850/90">
          <div className="flex items-center gap-3">
            <div className="w-9 h-9 rounded-xl bg-blue-500/15 border border-blue-500/30 flex items-center justify-center text-blue-400">
              <Cable size={18} />
            </div>
            <div>
              <h2 className="text-sm sm:text-base font-bold text-white">
                {editingEdge ? 'Edit Link Kabel Manual' : 'Tambah Link Kabel Manual'}
              </h2>
              <p className="text-xs text-slate-400">
                Hubungkan port fisik antar router, switch, OLT, atau Converter FO
              </p>
            </div>
          </div>

          <button
            onClick={onClose}
            className="w-8 h-8 rounded-lg text-slate-400 hover:text-white hover:bg-slate-800 flex items-center justify-center transition-colors"
          >
            <X size={18} />
          </button>
        </div>

        {/* Form */}
        <form onSubmit={handleSubmit} className="p-5 space-y-4 overflow-y-auto text-xs">
          {error && (
            <div className="p-3 rounded-xl bg-rose-950/70 border border-rose-700/70 text-rose-200 flex items-center gap-2">
              <AlertCircle size={15} className="text-rose-400 shrink-0" />
              <span>{error}</span>
            </div>
          )}

          {/* Endpoints Grid */}
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
            {/* Source */}
            <div className="bg-slate-950/70 border border-slate-800 rounded-xl p-3 space-y-2.5">
              <div className="text-[11px] font-bold uppercase tracking-wider text-emerald-400 flex items-center gap-1.5">
                <Server size={12} /> Perangkat Asal (A)
              </div>

              <div>
                <label className="block text-[11px] text-slate-400 mb-1">Router / Switch / Node</label>
                <select
                  value={sourceNodeId}
                  onChange={(e) => setSourceNodeId(e.target.value)}
                  className="w-full bg-slate-900 border border-slate-700 focus:border-cyan-500 rounded-lg px-2.5 py-2 text-xs text-white focus:outline-none"
                >
                  {sortedNodes.map(n => (
                    <option key={n.id} value={n.id}>
                      {n.data?.sysName || n.data?.label || n.id} {n.data?.ip ? `(${n.data.ip})` : ''}
                    </option>
                  ))}
                </select>
              </div>

              <div>
                <label className="block text-[11px] text-slate-400 mb-1">Port Asal</label>
                <select
                  value={sourceHandle}
                  onChange={(e) => setSourceHandle(e.target.value)}
                  className="w-full bg-slate-900 border border-slate-700 focus:border-cyan-500 rounded-lg px-2.5 py-2 text-xs font-mono text-emerald-300 focus:outline-none"
                >
                  {sourcePorts.length === 0 ? (
                    <option value="">Tidak ada port tersedia</option>
                  ) : (
                    sourcePorts.map(p => (
                      <option key={p.handleId} value={p.handleId}>
                        {p.isUp ? '🟢' : '⚫'} {p.label} {p.speed ? `[${p.speed}]` : ''} {p.alias ? `- ${p.alias}` : ''}
                      </option>
                    ))
                  )}
                </select>
              </div>
            </div>

            {/* Target */}
            <div className="bg-slate-950/70 border border-slate-800 rounded-xl p-3 space-y-2.5">
              <div className="text-[11px] font-bold uppercase tracking-wider text-cyan-400 flex items-center gap-1.5">
                <ArrowRightLeft size={12} /> Perangkat Tujuan (B)
              </div>

              <div>
                <label className="block text-[11px] text-slate-400 mb-1">Router / Switch / Node</label>
                <select
                  value={targetNodeId}
                  onChange={(e) => setTargetNodeId(e.target.value)}
                  className="w-full bg-slate-900 border border-slate-700 focus:border-cyan-500 rounded-lg px-2.5 py-2 text-xs text-white focus:outline-none"
                >
                  {sortedNodes.map(n => (
                    <option key={n.id} value={n.id}>
                      {n.data?.sysName || n.data?.label || n.id} {n.data?.ip ? `(${n.data.ip})` : ''}
                    </option>
                  ))}
                </select>
              </div>

              <div>
                <label className="block text-[11px] text-slate-400 mb-1">Port Tujuan</label>
                <select
                  value={targetHandle}
                  onChange={(e) => setTargetHandle(e.target.value)}
                  className="w-full bg-slate-900 border border-slate-700 focus:border-cyan-500 rounded-lg px-2.5 py-2 text-xs font-mono text-cyan-300 focus:outline-none"
                >
                  {targetPorts.length === 0 ? (
                    <option value="">Tidak ada port tersedia</option>
                  ) : (
                    targetPorts.map(p => (
                      <option key={p.handleId} value={p.handleId}>
                        {p.isUp ? '🟢' : '⚫'} {p.label} {p.speed ? `[${p.speed}]` : ''} {p.alias ? `- ${p.alias}` : ''}
                      </option>
                    ))
                  )}
                </select>
              </div>
            </div>
          </div>

          {/* Toggle Show All Ports */}
          <label className="flex items-center gap-2 text-[11px] text-slate-400 cursor-pointer select-none">
            <input
              type="checkbox"
              checked={showAllPorts}
              onChange={(e) => setShowAllPorts(e.target.checked)}
              className="rounded border-slate-700 bg-slate-900 text-cyan-500 focus:ring-cyan-500"
            />
            <span>Tampilkan semua port (termasuk interface VLAN / Bridge)</span>
          </label>

          {/* Media Type Selector */}
          <div>
            <label className="block text-[11px] font-semibold text-slate-300 mb-1.5">
              Jenis Media Transmisi
            </label>
            <div className="grid grid-cols-2 sm:grid-cols-4 gap-2">
              <button
                type="button"
                onClick={() => { userPickedMediaRef.current = true; setMediaType('fiber'); }}
                className={`flex items-center justify-center gap-1.5 py-2 px-3 rounded-xl border font-semibold transition-all ${
                  mediaType === 'fiber'
                    ? 'bg-amber-500/20 text-amber-300 border-amber-500/70 shadow-sm shadow-amber-500/20'
                    : 'bg-slate-950/60 text-slate-400 border-slate-800 hover:border-slate-700'
                }`}
              >
                <Radio size={14} /> Fiber Optic
              </button>

              <button
                type="button"
                onClick={() => { userPickedMediaRef.current = true; setMediaType('copper'); }}
                className={`flex items-center justify-center gap-1.5 py-2 px-3 rounded-xl border font-semibold transition-all ${
                  mediaType === 'copper'
                    ? 'bg-blue-500/20 text-blue-300 border-blue-500/70 shadow-sm shadow-blue-500/20'
                    : 'bg-slate-950/60 text-slate-400 border-slate-800 hover:border-slate-700'
                }`}
              >
                <Cable size={14} /> UTP / Cat6
              </button>

              <button
                type="button"
                onClick={() => { userPickedMediaRef.current = true; setMediaType('wireless'); }}
                className={`flex items-center justify-center gap-1.5 py-2 px-3 rounded-xl border font-semibold transition-all ${
                  mediaType === 'wireless'
                    ? 'bg-purple-500/20 text-purple-300 border-purple-500/70 shadow-sm shadow-purple-500/20'
                    : 'bg-slate-950/60 text-slate-400 border-slate-800 hover:border-slate-700'
                }`}
              >
                <Wifi size={14} /> Wireless
              </button>

              <button
                type="button"
                onClick={() => { userPickedMediaRef.current = true; setMediaType('metro-e'); }}
                className={`flex items-center justify-center gap-1.5 py-2 px-3 rounded-xl border font-semibold transition-all ${
                  mediaType === 'metro-e'
                    ? 'bg-sky-500/20 text-sky-300 border-sky-400/80 shadow-sm shadow-sky-500/20'
                    : 'bg-slate-950/60 text-slate-400 border-slate-800 hover:border-slate-700'
                }`}
              >
                <Cloud size={14} /> Metro-E
              </button>
            </div>
          </div>

          {/* Metro-E Partner Metadata */}
          {mediaType === 'metro-e' && (
            <div className="p-3 rounded-xl bg-sky-950/30 border border-sky-500/30 space-y-2.5">
              <div className="flex items-center gap-1.5 text-[11px] font-bold text-sky-300">
                <Cloud size={13} /> Detail Sirkuit Mitra Metro-E
              </div>
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5">
                <div>
                  <label className="block text-[10px] font-semibold text-slate-300 mb-1">
                    Mitra / Vendor Metro-E
                  </label>
                  <input
                    type="text"
                    placeholder="cth: Bilqis, Telkom, Biznet"
                    value={metroProvider}
                    onChange={(e) => setMetroProvider(e.target.value)}
                    className="w-full bg-slate-950 border border-slate-700 focus:border-sky-400 rounded-lg px-2.5 py-1.5 text-xs text-white placeholder-slate-500 focus:outline-none"
                  />
                </div>
                <div>
                  <label className="block text-[10px] font-semibold text-slate-300 mb-1">
                    Circuit ID / SID
                  </label>
                  <input
                    type="text"
                    placeholder="cth: BLQ-ME-1042"
                    value={circuitId}
                    onChange={(e) => setCircuitId(e.target.value)}
                    className="w-full bg-slate-950 border border-slate-700 focus:border-sky-400 rounded-lg px-2.5 py-1.5 text-xs text-white placeholder-slate-500 focus:outline-none font-mono"
                  />
                </div>
                <div>
                  <label className="block text-[10px] font-semibold text-slate-300 mb-1">
                    Kapasitas Kontrak CIR (Mbps)
                  </label>
                  <input
                    type="number"
                    min="1"
                    placeholder="cth: 1000 (untuk 1G)"
                    value={committedMbps}
                    onChange={(e) => setCommittedMbps(e.target.value)}
                    className="w-full bg-slate-950 border border-slate-700 focus:border-sky-400 rounded-lg px-2.5 py-1.5 text-xs text-white placeholder-slate-500 focus:outline-none font-mono"
                  />
                </div>
                <div>
                  <label className="block text-[10px] font-semibold text-slate-300 mb-1">
                    VLAN Transport / QinQ
                  </label>
                  <input
                    type="text"
                    placeholder="cth: VLAN 201"
                    value={vlanTransport}
                    onChange={(e) => setVlanTransport(e.target.value)}
                    className="w-full bg-slate-950 border border-slate-700 focus:border-sky-400 rounded-lg px-2.5 py-1.5 text-xs text-white placeholder-slate-500 focus:outline-none font-mono"
                  />
                </div>
              </div>
            </div>
          )}

          {/* Label & Notes */}
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
            <div>
              <label className="block text-[11px] font-semibold text-slate-300 mb-1">
                Label Jalur (Opsional)
              </label>
              <input
                type="text"
                placeholder="cth: Backbone Utama 10G"
                value={label}
                onChange={(e) => setLabel(e.target.value)}
                className="w-full bg-slate-950 border border-slate-700 focus:border-cyan-500 rounded-lg px-3 py-2 text-xs text-white placeholder-slate-500 focus:outline-none"
              />
            </div>

            <div>
              <label className="block text-[11px] font-semibold text-slate-300 mb-1">
                Catatan Teknis (Opsional)
              </label>
              <input
                type="text"
                placeholder="cth: Core 1-2 via Tiang Barat"
                value={notes}
                onChange={(e) => setNotes(e.target.value)}
                className="w-full bg-slate-950 border border-slate-700 focus:border-cyan-500 rounded-lg px-3 py-2 text-xs text-white placeholder-slate-500 focus:outline-none"
              />
            </div>
          </div>

          {/* Actions */}
          <div className="pt-2 border-t border-slate-800 flex items-center justify-end gap-2">
            <button
              type="button"
              onClick={onClose}
              className="px-4 py-2 rounded-xl bg-slate-800 hover:bg-slate-700 text-slate-300 font-semibold transition-colors"
            >
              Batal
            </button>
            <button
              type="submit"
              disabled={saving}
              className="flex items-center gap-1.5 px-4 py-2 rounded-xl bg-blue-600 hover:bg-blue-500 text-white font-semibold shadow-lg shadow-blue-600/25 transition-all disabled:opacity-50"
            >
              <Save size={14} />
              <span>{saving ? 'Menyimpan...' : editingEdge ? 'Simpan Perubahan' : 'Buat Link Manual'}</span>
            </button>
          </div>
        </form>
      </div>
    </div>
  );
};
