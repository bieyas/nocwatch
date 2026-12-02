import React, { useState } from 'react';
import { 
  X, 
  Search, 
  Radio, 
  Cable, 
  Zap, 
  ArrowRightLeft, 
  Layers, 
  Maximize2,
  Route,
  Activity,
  Wifi,
  AlertTriangle,
  Flame,
  Cloud,
  Eye,
  EyeOff
} from 'lucide-react';

export const LinkMatrixModal = ({ 
  isOpen, 
  onClose, 
  edges = [], 
  nodes = [], 
  onSelectLink,
  onRestoreHiddenEdge
}) => {
  const [searchTerm, setSearchTerm] = useState('');
  const [filterType, setFilterType] = useState('all'); // 'all' | 'physical' | 'optical' | 'logical' | 'alerts' | 'manual'
  const [sortByTraffic, setSortByTraffic] = useState(false);

  if (!isOpen) return null;

  // Build node lookup map for quick access
  const nodeMap = new Map();
  nodes.forEach(n => {
    nodeMap.set(n.id, n.data?.sysName || n.data?.label || n.id);
  });

  const alertEdgesCount = edges.filter(
    e => !e.data?.hidden && (e.data?.healthStatus === 'offline' || e.data?.healthStatus === 'degraded')
  ).length;
  const hiddenEdgesCount = edges.filter(e => e.data?.hidden).length;

  const filteredEdges = edges.filter(e => {
    const data = e.data || {};
    const srcName = nodeMap.get(e.source) || e.source;
    const tgtName = nodeMap.get(e.target) || e.target;
    const srcPort = data.sourceLabel || '';
    const tgtPort = data.targetLabel || '';
    const vlans = (data.vlans || []).join(' ');

    // Type filter
    if (filterType === 'hidden') {
      if (!data.hidden) return false;
    } else if (data.hidden) {
      return false;
    }
    if (filterType === 'alerts' && data.healthStatus !== 'offline' && data.healthStatus !== 'degraded') return false;
    if (filterType === 'physical' && data.isPhysicalLink === false) return false;
    if (filterType === 'logical' && data.isPhysicalLink !== false) return false;
    if (filterType === 'optical' && !data.isOptical) return false;
    if (filterType === 'manual' && !data.isManual) return false;
    if (filterType === 'copper' && data.isOptical) return false;

    // Search query
    if (searchTerm) {
      const term = searchTerm.toLowerCase();
      const matchSrc = srcName.toLowerCase().includes(term);
      const matchTgt = tgtName.toLowerCase().includes(term);
      const matchSrcPort = srcPort.toLowerCase().includes(term);
      const matchTgtPort = tgtPort.toLowerCase().includes(term);
      const matchVlan = vlans.toLowerCase().includes(term);
      const matchLabel = (data.label || '').toLowerCase().includes(term);
      return matchSrc || matchTgt || matchSrcPort || matchTgtPort || matchVlan || matchLabel;
    }

    return true;
  });

  const sortedEdges = sortByTraffic
    ? [...filteredEdges].sort((a, b) => (b.data?.traffic?.utilizationPct || 0) - (a.data?.traffic?.utilizationPct || 0))
    : filteredEdges;

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center p-3 sm:p-4 bg-slate-950/80 backdrop-blur-sm animate-in fade-in duration-200">
      <div 
        className="w-full max-w-3xl bg-slate-900 border border-slate-700 rounded-2xl shadow-2xl overflow-hidden flex flex-col max-h-[85vh]"
        onClick={(e) => e.stopPropagation()}
      >
        {/* Header */}
        <div className="px-5 py-4 border-b border-slate-800 flex items-center justify-between bg-slate-850/90">
          <div className="flex items-center gap-3">
            <div className="w-9 h-9 rounded-xl bg-cyan-500/15 border border-cyan-500/30 flex items-center justify-center text-cyan-400 shadow-inner">
              <ArrowRightLeft size={18} />
            </div>
            <div>
              <h2 className="text-sm sm:text-base font-bold text-white flex items-center gap-2">
                Daftar Kabel & Koneksi Jaringan
                <span className="text-[10px] font-mono px-2 py-0.5 rounded-full bg-cyan-950 text-cyan-300 border border-cyan-800">
                  {edges.length} Total Links
                </span>
              </h2>
              <p className="text-xs text-slate-400">
                Pilih kabel untuk langsung memusatkan layar dan memeriksa telemetri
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

        {/* Filter Bar */}
        <div className="p-4 bg-slate-950/60 border-b border-slate-800 flex flex-wrap items-center justify-between gap-3">
          <div className="relative flex-1 min-w-[200px]">
            <Search size={14} className="absolute left-3 top-1/2 -translate-y-1/2 text-slate-500" />
            <input
              type="text"
              placeholder="Cari router, port (sfp1, ether2), atau nomor VLAN..."
              value={searchTerm}
              onChange={(e) => setSearchTerm(e.target.value)}
              className="w-full bg-slate-900 border border-slate-700 hover:border-slate-600 focus:border-cyan-500 rounded-lg pl-9 pr-3 py-1.5 text-xs text-white placeholder-slate-500 focus:outline-none transition-colors"
            />
          </div>

          <div className="flex items-center gap-1.5 text-xs flex-wrap">
            <button
              onClick={() => setFilterType('all')}
              className={`px-2.5 py-1 rounded-lg font-medium transition-colors ${
                filterType === 'all' ? 'bg-cyan-600 text-white' : 'bg-slate-800 text-slate-400 hover:text-slate-200'
              }`}
            >
              Semua ({edges.length})
            </button>
            <button
              onClick={() => setFilterType('physical')}
              className={`px-2.5 py-1 rounded-lg font-medium transition-colors flex items-center gap-1 ${
                filterType === 'physical' ? 'bg-cyan-600 text-white' : 'bg-slate-800 text-slate-400 hover:text-slate-200'
              }`}
            >
              <Cable size={12} /> Fisik Saja
            </button>
            <button
              onClick={() => setFilterType('optical')}
              className={`px-2.5 py-1 rounded-lg font-medium transition-colors flex items-center gap-1 ${
                filterType === 'optical' ? 'bg-amber-600 text-white' : 'bg-slate-800 text-slate-400 hover:text-slate-200'
              }`}
            >
              <Radio size={12} /> Fiber Optic
            </button>
            <button
              onClick={() => setFilterType('logical')}
              className={`px-2.5 py-1 rounded-lg font-medium transition-colors flex items-center gap-1 ${
                filterType === 'logical' ? 'bg-purple-600 text-white' : 'bg-slate-800 text-slate-400 hover:text-slate-200'
              }`}
            >
              <Route size={12} /> VLAN Trunk
            </button>
            <button
              onClick={() => setFilterType('alerts')}
              className={`px-2.5 py-1 rounded-lg font-medium transition-colors flex items-center gap-1 ${
                filterType === 'alerts'
                  ? 'bg-rose-600 text-white'
                  : alertEdgesCount > 0
                  ? 'bg-rose-950/70 text-rose-300 border border-rose-800/80 hover:bg-rose-900/70'
                  : 'bg-slate-800 text-slate-400 hover:text-slate-200'
              }`}
            >
              <AlertTriangle size={12} /> Gangguan ({alertEdgesCount})
            </button>
            <button
              onClick={() => setFilterType('manual')}
              className={`px-2.5 py-1 rounded-lg font-medium transition-colors flex items-center gap-1 ${
                filterType === 'manual' ? 'bg-blue-600 text-white' : 'bg-slate-800 text-slate-400 hover:text-slate-200'
              }`}
            >
              Manual
            </button>
            <button
              onClick={() => setFilterType('hidden')}
              className={`px-2.5 py-1 rounded-lg font-medium transition-colors flex items-center gap-1 ${
                filterType === 'hidden'
                  ? 'bg-slate-600 text-white'
                  : hiddenEdgesCount > 0
                  ? 'bg-slate-800 text-amber-300 border border-amber-700/50 hover:text-white'
                  : 'bg-slate-800 text-slate-400 hover:text-slate-200'
              }`}
            >
              <EyeOff size={12} /> Disembunyikan ({hiddenEdgesCount})
            </button>
            <button
              onClick={() => setSortByTraffic((prev) => !prev)}
              className={`px-2.5 py-1 rounded-lg font-medium transition-colors flex items-center gap-1 border ${
                sortByTraffic
                  ? 'bg-orange-600 text-white border-orange-500'
                  : 'bg-slate-800 text-orange-300 border-slate-700 hover:border-orange-500/50'
              }`}
              title="Urutkan dari beban trafik tertinggi (bottleneck)"
            >
              <Flame size={12} /> Trafik Tertinggi
            </button>
          </div>
        </div>

        {/* Link List */}
        <div className="p-4 overflow-y-auto space-y-2.5 flex-1">
          {sortedEdges.length === 0 ? (
            <div className="text-center py-10 text-slate-500 text-xs">
              Tidak ada kabel yang sesuai dengan kriteria pencarian.
            </div>
          ) : (
            sortedEdges.map(e => {
              const data = e.data || {};
              const srcName = nodeMap.get(e.source) || e.source;
              const tgtName = nodeMap.get(e.target) || e.target;
              const isOptical = data.isOptical;
              const isManual = data.isManual;
              const opt = data.opticalData;
              const vlans = data.vlans || [];

              return (
                <div
                  key={e.id}
                  onClick={() => {
                    onSelectLink(e);
                    onClose();
                  }}
                  className="group bg-slate-950/70 hover:bg-slate-850 border border-slate-800 hover:border-cyan-500/60 rounded-xl p-3 flex flex-col sm:flex-row sm:items-center justify-between gap-3 cursor-pointer transition-all duration-150 shadow-sm"
                >
                  {/* Endpoints */}
                  <div className="flex items-center gap-3 min-w-0 flex-1">
                    <div className={`w-8 h-8 rounded-lg flex items-center justify-center shrink-0 ${
                      data.mediaType === 'metro-e' ? 'bg-sky-500/20 text-sky-300 border border-sky-400/50' :
                      data.mediaType === 'wireless' ? 'bg-purple-500/20 text-purple-400 border border-purple-500/40' :
                      isOptical ? 'bg-amber-500/20 text-amber-400 border border-amber-500/40' :
                      isManual ? 'bg-blue-500/20 text-blue-400 border border-blue-500/40' :
                      'bg-emerald-500/20 text-emerald-400 border border-emerald-500/40'
                    }`}>
                      {data.mediaType === 'metro-e' ? <Cloud size={15} /> : data.mediaType === 'wireless' ? <Wifi size={15} /> : isOptical ? <Radio size={15} /> : isManual ? <Cable size={15} /> : <Zap size={15} />}
                    </div>

                    <div className="min-w-0 flex-1">
                      <div className="flex items-center gap-2 flex-wrap text-xs">
                        {data.mediaType === 'metro-e' && (
                          <span className="px-1.5 py-0.2 rounded bg-sky-950 text-sky-300 border border-sky-600/60 text-[10px] font-semibold">
                            Metro-E{data.metroProvider ? ` · ${data.metroProvider}` : ''}
                          </span>
                        )}
                        {data.label && (
                          <span className="px-1.5 py-0.2 rounded bg-blue-950 text-blue-300 border border-blue-800 text-[10px] font-semibold">
                            {data.label}
                          </span>
                        )}
                        {/* Source */}
                        <span className="font-bold text-white truncate max-w-[150px]" title={srcName}>
                          {srcName}
                        </span>
                        <span className="font-mono text-[10px] px-1.5 py-0.2 bg-emerald-950 text-emerald-300 rounded border border-emerald-800 font-semibold">
                          {data.sourceLabel}
                        </span>

                        <ArrowRightLeft size={12} className="text-slate-500 shrink-0" />

                        {/* Target */}
                        <span className="font-bold text-white truncate max-w-[150px]" title={tgtName}>
                          {tgtName}
                        </span>
                        <span className="font-mono text-[10px] px-1.5 py-0.2 bg-cyan-950 text-cyan-300 rounded border border-cyan-800 font-semibold">
                          {data.targetLabel}
                        </span>
                      </div>

                      {/* Health Status, Optical DDM & Protocol */}
                      <div className="mt-1 flex items-center gap-2 text-[10px] text-slate-400 flex-wrap">
                        {data.healthStatus === 'offline' ? (
                          <span className="font-mono font-bold px-1.5 py-0.2 rounded bg-rose-950 text-rose-300 border border-rose-700">
                            PUTUS
                          </span>
                        ) : data.healthStatus === 'degraded' ? (
                          <span className="font-mono font-bold px-1.5 py-0.2 rounded bg-amber-950 text-orange-300 border border-orange-700">
                            DEGRADASI
                          </span>
                        ) : data.healthStatus === 'admin_down' ? (
                          <span className="font-mono font-bold px-1.5 py-0.2 rounded bg-slate-800 text-slate-400 border border-slate-700">
                            ADMIN DOWN
                          </span>
                        ) : (
                          <span className="font-mono font-bold px-1.5 py-0.2 rounded bg-emerald-950/70 text-emerald-300 border border-emerald-800/70">
                            ONLINE
                          </span>
                        )}

                        <span className="font-mono uppercase px-1 rounded bg-slate-900 border border-slate-800">
                          {data.protocol || 'LLDP'}
                        </span>

                        {opt?.rxPower != null && opt.rxPower !== 0 && (
                          <span className={`font-mono font-bold px-1.5 rounded ${
                            opt.opticalStatus === 'critical' ? 'bg-rose-950 text-rose-300 border border-rose-800' :
                            opt.opticalStatus === 'warning' ? 'bg-amber-950 text-amber-300 border border-amber-800' :
                            'bg-emerald-950 text-emerald-300 border border-emerald-800'
                          }`}>
                            RX {opt.rxPower} dBm
                          </span>
                        )}

                        {data.healthStatus !== 'online' && data.healthSummary && (
                          <span className="text-amber-300/90 truncate max-w-[260px]" title={data.healthSummary}>
                            • {data.healthSummary}
                          </span>
                        )}

                        {vlans.length > 0 && (
                          <span className="text-purple-300 font-mono">
                            • {vlans.length} VLANs
                          </span>
                        )}

                        {data.traffic && data.traffic.capacityBps > 0 && (
                          <span className="inline-flex items-center gap-1.5 font-mono ml-auto">
                            <span className="w-14 h-1.5 bg-slate-800 rounded-full overflow-hidden inline-block">
                              <span
                                className={`block h-full rounded-full ${
                                  data.traffic.trafficTier === 'saturated' ? 'bg-pink-500' :
                                  data.traffic.trafficTier === 'high' ? 'bg-orange-500' :
                                  data.traffic.trafficTier === 'moderate' ? 'bg-yellow-400' :
                                  'bg-emerald-500'
                                }`}
                                style={{ width: `${Math.min(100, Math.max(4, data.traffic.utilizationPct))}%` }}
                              />
                            </span>
                            <span className={`font-bold ${
                              data.traffic.trafficTier === 'saturated' ? 'text-pink-400' :
                              data.traffic.trafficTier === 'high' ? 'text-orange-400' :
                              data.traffic.trafficTier === 'moderate' ? 'text-yellow-300' :
                              'text-emerald-400'
                            }`}>
                              {data.traffic.trafficLabel || `${data.traffic.utilizationPct}%`}
                            </span>
                          </span>
                        )}
                      </div>
                    </div>
                  </div>

                  {/* Right Button: Restore or Focus */}
                  <div className="shrink-0 flex items-center justify-end gap-1.5">
                    {data.hidden && onRestoreHiddenEdge ? (
                      <button
                        type="button"
                        onClick={(ev) => {
                          ev.stopPropagation();
                          onRestoreHiddenEdge(e.id);
                        }}
                        className="flex items-center gap-1.5 px-3 py-1.5 rounded-lg bg-emerald-600/20 hover:bg-emerald-600 text-emerald-300 hover:text-white border border-emerald-500/40 text-xs font-semibold transition-colors"
                        title="Tampilkan kembali link ini ke kanvas"
                      >
                        <Eye size={13} />
                        <span>Pulihkan</span>
                      </button>
                    ) : (
                      <button
                        className="flex items-center gap-1.5 px-3 py-1.5 rounded-lg bg-slate-800 group-hover:bg-cyan-600 text-slate-300 group-hover:text-white text-xs font-semibold transition-colors"
                      >
                        <Maximize2 size={12} />
                        <span>Fokus di Peta</span>
                      </button>
                    )}
                  </div>
                </div>
              );
            })
          )}
        </div>
      </div>
    </div>
  );
};
