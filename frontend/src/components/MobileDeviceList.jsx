import React, { useState } from 'react';
import { 
  Search, 
  Router as RouterIcon, 
  Server, 
  Zap, 
  Globe, 
  Link2, 
  Radio, 
  ChevronRight,
  MapPin,
  AlertTriangle
} from 'lucide-react';

export const MobileDeviceList = ({ 
  devices = [], 
  edges = [], 
  onSelectDevice, 
  onFocusDeviceOnMap 
}) => {
  const [searchTerm, setSearchTerm] = useState('');
  const [filterType, setFilterType] = useState('all'); // 'all' | 'mikrotik' | 'olt' | 'warning'

  const filteredDevices = devices.filter(d => {
    // Media converter custom nodes
    if (d.type === 'mediaConverter') {
      if (filterType !== 'all') return false;
      if (searchTerm) {
        return (d.data?.label || '').toLowerCase().includes(searchTerm.toLowerCase());
      }
      return true;
    }

    const { sysName, hostname, hardware, ports = [] } = d.data || {};
    
    // Type filter
    if (filterType === 'mikrotik' && !d.data?.isMikrotik) return false;
    if (filterType === 'olt' && !d.data?.isOLT) return false;
    if (filterType === 'warning') {
      const hasWarning = ports.some(p => p.optical?.opticalStatus === 'warning' || p.optical?.opticalStatus === 'critical');
      if (!hasWarning) return false;
    }

    // Search term
    if (searchTerm) {
      const term = searchTerm.toLowerCase();
      const matchName = (sysName || '').toLowerCase().includes(term);
      const matchHost = (hostname || '').toLowerCase().includes(term);
      const matchHw = (hardware || '').toLowerCase().includes(term);
      const matchPort = ports.some(p => (p.ifName || '').toLowerCase().includes(term) || (p.ifAlias || '').toLowerCase().includes(term));
      return matchName || matchHost || matchHw || matchPort;
    }

    return true;
  });

  return (
    <div className="w-full h-full flex flex-col bg-[#080c14] text-slate-100 overflow-hidden">
      {/* Search & Filter Header */}
      <div className="p-3 bg-slate-900 border-b border-slate-800 space-y-2 shrink-0">
        <div className="relative">
          <Search size={15} className="absolute left-3 top-1/2 -translate-y-1/2 text-slate-400" />
          <input
            type="text"
            placeholder="Cari router, IP, port, atau model..."
            value={searchTerm}
            onChange={(e) => setSearchTerm(e.target.value)}
            className="w-full pl-9 pr-3 py-2 bg-slate-950 border border-slate-700 rounded-xl text-xs text-slate-100 placeholder-slate-500 focus:outline-none focus:border-cyan-500 transition-colors"
          />
        </div>

        {/* Quick Filter Chips */}
        <div className="flex items-center gap-1.5 overflow-x-auto pb-0.5 text-[11px] no-scrollbar">
          <button
            onClick={() => setFilterType('all')}
            className={`px-3 py-1 rounded-full font-medium shrink-0 transition-colors ${
              filterType === 'all' 
                ? 'bg-cyan-500 text-slate-950 font-semibold' 
                : 'bg-slate-800 text-slate-400 border border-slate-700'
            }`}
          >
            Semua ({devices.length})
          </button>
          <button
            onClick={() => setFilterType('mikrotik')}
            className={`px-3 py-1 rounded-full font-medium shrink-0 transition-colors ${
              filterType === 'mikrotik' 
                ? 'bg-blue-500 text-white font-semibold' 
                : 'bg-slate-800 text-slate-400 border border-slate-700'
            }`}
          >
            MikroTik
          </button>
          <button
            onClick={() => setFilterType('olt')}
            className={`px-3 py-1 rounded-full font-medium shrink-0 transition-colors ${
              filterType === 'olt' 
                ? 'bg-amber-500 text-slate-950 font-semibold' 
                : 'bg-slate-800 text-slate-400 border border-slate-700'
            }`}
          >
            OLT
          </button>
          <button
            onClick={() => setFilterType('warning')}
            className={`px-3 py-1 rounded-full font-medium shrink-0 flex items-center gap-1 transition-colors ${
              filterType === 'warning' 
                ? 'bg-rose-500 text-white font-semibold' 
                : 'bg-slate-800 text-rose-400 border border-rose-900/50'
            }`}
          >
            <AlertTriangle size={12} /> Redaman Drop
          </button>
        </div>
      </div>

      {/* Device Cards Scroll View */}
      <div className="flex-1 overflow-y-auto p-3 space-y-3 pb-24">
        {filteredDevices.length === 0 ? (
          <div className="text-center py-12 text-slate-500 text-xs">
            Tidak ada perangkat yang sesuai pencarian
          </div>
        ) : (
          filteredDevices.map(dev => {
            if (dev.type === 'mediaConverter') {
              return (
                <div 
                  key={dev.id}
                  onClick={() => onFocusDeviceOnMap(dev)}
                  className="p-3 rounded-xl bg-slate-900/90 border-2 border-amber-500/40 hover:border-amber-400 text-xs flex items-center justify-between"
                >
                  <div className="flex items-center gap-2.5">
                    <div className="p-2 rounded-lg bg-amber-500/20 text-amber-400 font-bold">FO</div>
                    <div>
                      <h4 className="font-bold text-amber-200">{dev.data?.label || 'Converter FO'}</h4>
                      <p className="text-[10px] text-slate-400">Media Converter 1G (RJ45 ↔ SC/LC)</p>
                    </div>
                  </div>
                  <ChevronRight size={16} className="text-slate-500" />
                </div>
              );
            }

            const { sysName, hostname, hardware, status, isMikrotik, isOLT, ports = [] } = dev.data || {};
            const isUp = status === 'up';

            // Find connected links for this device
            const deviceLinks = edges.filter(e => e.source === dev.id || e.target === dev.id);

            // Find optical warnings
            const opticalWarnings = ports.filter(p => p.optical?.opticalStatus === 'warning' || p.optical?.opticalStatus === 'critical');
            const mainSfp = ports.find(p => p.optical?.rxPower != null);

            return (
              <div 
                key={dev.id}
                className="p-3.5 rounded-xl bg-slate-900/90 border border-slate-800 hover:border-cyan-500/60 shadow-lg space-y-3 transition-all"
              >
                {/* Header */}
                <div className="flex items-start justify-between gap-2">
                  <div className="flex items-center gap-2.5 overflow-hidden">
                    <div className={`p-2 rounded-lg shrink-0 ${
                      isMikrotik ? 'bg-blue-600/30 text-blue-400 border border-blue-500/30' : 
                      isOLT ? 'bg-amber-600/30 text-amber-400 border border-amber-500/30' : 
                      'bg-purple-600/30 text-purple-400 border border-purple-500/30'
                    }`}>
                      {isMikrotik ? <RouterIcon size={20} /> : isOLT ? <Zap size={20} /> : <Server size={20} />}
                    </div>
                    <div className="overflow-hidden">
                      <div className="flex items-center gap-1.5">
                        <h4 className="font-bold text-sm text-white truncate">{sysName}</h4>
                        <span className={`w-2 h-2 rounded-full shrink-0 ${isUp ? 'bg-emerald-400 shadow-[0_0_6px_#34d399]' : 'bg-rose-500'}`} />
                      </div>
                      <p className="text-[11px] text-slate-400 font-mono truncate">{hostname}</p>
                    </div>
                  </div>

                  <span className="text-[10px] px-2 py-0.5 rounded bg-slate-800 border border-slate-700 text-slate-300 font-medium shrink-0">
                    {hardware || 'RouterOS'}
                  </span>
                </div>

                {/* Highlights: Links & Optical Info */}
                <div className="grid grid-cols-2 gap-2 text-[11px]">
                  {/* Links Summary */}
                  <div className="p-2 rounded-lg bg-slate-950/60 border border-slate-800/80 flex items-center gap-1.5">
                    <Link2 size={13} className="text-emerald-400 shrink-0" />
                    <span className="text-slate-400">Links:</span>
                    <span className="font-semibold text-white">{deviceLinks.length} aktif</span>
                  </div>

                  {/* Optical Power Summary */}
                  <div className="p-2 rounded-lg bg-slate-950/60 border border-slate-800/80 flex items-center gap-1.5">
                    <Radio size={13} className="text-amber-400 shrink-0" />
                    {mainSfp ? (
                      <span className={`font-mono font-semibold ${
                        mainSfp.optical?.opticalStatus === 'warning' ? 'text-amber-300' : 'text-emerald-300'
                      }`}>
                        RX: {mainSfp.optical?.rxPower} dBm
                      </span>
                    ) : (
                      <span className="text-slate-500 font-mono">No SFP</span>
                    )}
                  </div>
                </div>

                {/* Warning notice if optical drops */}
                {opticalWarnings.length > 0 && (
                  <div className="px-2.5 py-1.5 rounded-lg bg-amber-950/40 border border-amber-500/40 text-[10px] text-amber-300 flex items-center gap-1.5">
                    <AlertTriangle size={12} className="shrink-0" />
                    <span>{opticalWarnings.length} Port redaman tinggi (&gt; -20 dBm)</span>
                  </div>
                )}

                {/* Action Buttons */}
                <div className="pt-2 border-t border-slate-800/80 flex items-center gap-2">
                  <button
                    onClick={() => onSelectDevice(dev)}
                    className="flex-1 py-1.5 px-3 rounded-lg bg-slate-800 hover:bg-slate-750 text-slate-200 text-xs font-medium flex items-center justify-center gap-1 transition-colors"
                  >
                    <span>Detail & Ports</span>
                    <ChevronRight size={13} />
                  </button>

                  <button
                    onClick={() => onFocusDeviceOnMap(dev)}
                    className="py-1.5 px-3 rounded-lg bg-cyan-600/20 hover:bg-cyan-600/30 text-cyan-300 border border-cyan-500/30 text-xs font-medium flex items-center gap-1 transition-colors"
                    title="Lihat posisi di peta"
                  >
                    <MapPin size={13} />
                    <span>Peta</span>
                  </button>
                </div>
              </div>
            );
          })
        )}
      </div>
    </div>
  );
};
