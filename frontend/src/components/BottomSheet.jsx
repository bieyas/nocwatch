import React, { useState } from 'react';
import { 
  X, 
  Router as RouterIcon, 
  Server, 
  Zap, 
  Globe, 
  Copy, 
  Check, 
  ExternalLink, 
  Link2, 
  Radio, 
  Activity,
  Layers,
  ChevronRight,
  Network
} from 'lucide-react';

export const BottomSheet = ({ device, onClose, onFocusDevice, edges = [], allDevices = [], librenmsUrl = '' }) => {
  const [copied, setCopied] = useState(false);
  const [portFilter, setPortFilter] = useState('all'); // 'all' | 'physical' | 'linked'

  if (!device) return null;

  const cleanLibreUrl = (librenmsUrl || '').replace(/\/+$/, '');

  const {
    sysName,
    hostname,
    hardware,
    version,
    status,
    isMikrotik,
    isOLT,
    ports = [],
    connectedPortIds = []
  } = device.data;

  const connectedSet = new Set(connectedPortIds.map(String));
  const isUp = status === 'up';

  // Find all active links for this device
  const deviceNodeId = device.id;
  const activeLinks = edges.filter(e => e.source === deviceNodeId || e.target === deviceNodeId).map(e => {
    const isSource = e.source === deviceNodeId;
    const localHandle = isSource ? e.sourceHandle : e.targetHandle;
    const remoteDevId = isSource ? e.target : e.source;
    const remoteHandle = isSource ? e.targetHandle : e.sourceHandle;
    const remoteDev = allDevices.find(d => d.id === remoteDevId);

    const localPortId = localHandle?.replace(/^port-/, '');
    const remotePortId = remoteHandle?.replace(/^port-/, '');

    const localPort = ports.find(p => String(p.port_id) === String(localPortId));
    const remotePort = remoteDev?.data?.ports?.find(p => String(p.port_id) === String(remotePortId));

    return {
      id: e.id,
      localPortName: localPort?.ifName || e.data?.sourceLabel || 'port',
      remoteDevName: remoteDev?.data?.sysName || remoteDevId,
      remotePortName: remotePort?.ifName || e.data?.targetLabel || 'port',
      protocol: e.data?.protocol || 'LLDP',
      isManual: e.data?.isManual,
      optical: localPort?.optical
    };
  });

  const handleCopyIp = () => {
    if (hostname) {
      navigator.clipboard.writeText(hostname);
      setCopied(true);
      setTimeout(() => setCopied(false), 2000);
    }
  };

  const filteredPorts = ports.filter(p => {
    if (portFilter === 'physical') return p.isPhysical;
    if (portFilter === 'linked') return connectedSet.has(String(p.port_id));
    return true;
  });

  return (
    <div className="fixed inset-0 z-50 flex flex-col justify-end bg-black/60 backdrop-blur-sm transition-opacity animate-in fade-in duration-200">
      {/* Backdrop tap to close */}
      <div className="flex-1" onClick={onClose} />

      {/* Sheet Container */}
      <div className="w-full max-h-[85vh] bg-slate-900 border-t-2 border-slate-700 rounded-t-2xl shadow-2xl flex flex-col overflow-hidden text-slate-100 animate-in slide-in-from-bottom duration-300">
        {/* Grab Handle */}
        <div className="w-full flex items-center justify-center pt-2 pb-1" onClick={onClose}>
          <div className="w-12 h-1.5 bg-slate-600 rounded-full" />
        </div>

        {/* Sheet Header */}
        <div className="p-4 border-b border-slate-800 flex items-start justify-between gap-3">
          <div className="flex items-center gap-3 overflow-hidden">
            <div className={`p-2.5 rounded-xl shrink-0 ${
              device.data?.deviceRole === 'switch' ? 'bg-teal-600/30 text-teal-300 border border-teal-500/40' :
              isMikrotik ? 'bg-blue-600/30 text-blue-400 border border-blue-500/30' : 
              isOLT ? 'bg-amber-600/30 text-amber-400 border border-amber-500/30' : 
              'bg-purple-600/30 text-purple-400 border border-purple-500/30'
            }`}>
              {device.data?.deviceRole === 'switch' ? <Network size={24} /> : isMikrotik ? <RouterIcon size={24} /> : isOLT ? <Zap size={24} /> : <Server size={24} />}
            </div>
            <div className="overflow-hidden">
              <div className="flex items-center gap-2">
                <h3 className="font-bold text-base text-white truncate">{sysName}</h3>
                <span className={`px-1.5 py-0.5 rounded text-[9px] font-bold uppercase border ${
                  device.data?.deviceRole === 'switch' ? 'bg-teal-950 text-teal-300 border-teal-500/40' :
                  device.data?.deviceRole === 'olt' ? 'bg-amber-950 text-amber-300 border-amber-500/40' :
                  'bg-blue-950 text-blue-300 border-blue-500/40'
                }`}>
                  {device.data?.deviceRole === 'switch' ? 'SWITCH' : (device.data?.deviceRole || (isOLT ? 'OLT' : isMikrotik ? 'ROUTER' : 'SERVER')).toUpperCase()}
                </span>
                <span className={`px-2 py-0.5 rounded-full text-[10px] font-semibold uppercase ${
                  isUp ? 'bg-emerald-950 text-emerald-300 border border-emerald-500/40' : 'bg-rose-950 text-rose-300 border border-rose-500/40'
                }`}>
                  {status}
                </span>
              </div>
              <div className="flex items-center gap-2 mt-0.5 text-xs text-slate-400 font-mono">
                <span className="flex items-center gap-1">
                  <Globe size={12} /> {hostname}
                </span>
                <button 
                  onClick={handleCopyIp} 
                  className="text-slate-500 hover:text-slate-300 p-0.5"
                  title="Copy IP"
                >
                  {copied ? <Check size={12} className="text-emerald-400" /> : <Copy size={12} />}
                </button>
              </div>
              <p className="text-[11px] text-slate-400 truncate mt-0.5">
                {hardware || 'RouterOS'} {version ? `• ${version.split(' ')[0]}` : ''}
              </p>
            </div>
          </div>

          <button 
            onClick={onClose}
            className="p-1.5 rounded-lg bg-slate-800 hover:bg-slate-700 text-slate-400 hover:text-white transition-colors"
          >
            <X size={18} />
          </button>
        </div>

        {/* Action Bar */}
        <div className="px-4 py-2.5 bg-slate-950/80 border-b border-slate-800 flex items-center justify-between gap-2 text-xs">
          <button
            onClick={() => {
              if (onFocusDevice) onFocusDevice(device);
              onClose();
            }}
            className="flex-1 py-1.5 px-3 rounded-lg bg-cyan-600/20 text-cyan-300 border border-cyan-500/30 hover:bg-cyan-600/30 font-medium flex items-center justify-center gap-1.5 transition-colors"
          >
            <Activity size={14} />
            <span>Sorot di Peta</span>
          </button>

          {cleanLibreUrl && device.data?.deviceId && (
            <a
              href={`${cleanLibreUrl}/device/device=${device.data.deviceId}/`}
              target="_blank"
              rel="noopener noreferrer"
              className="flex-1 py-1.5 px-3 rounded-lg bg-slate-800 text-slate-300 border border-slate-700 hover:bg-slate-750 font-medium flex items-center justify-center gap-1.5 transition-colors"
            >
              <ExternalLink size={14} />
              <span>Buka LibreNMS</span>
            </a>
          )}
        </div>

        {/* Scrollable Content */}
        <div className="flex-1 overflow-y-auto p-4 space-y-4">
          {/* Active Links / Port-to-Port section */}
          <div>
            <h4 className="text-xs font-semibold text-slate-400 uppercase tracking-wider mb-2 flex items-center gap-1.5">
              <Link2 size={13} className="text-emerald-400" />
              Koneksi Link Aktif ({activeLinks.length})
            </h4>

            {activeLinks.length === 0 ? (
              <div className="p-3 rounded-lg bg-slate-950/60 border border-slate-800 text-xs text-slate-500 text-center">
                Belum ada link LLDP atau manual terhubung
              </div>
            ) : (
              <div className="space-y-2">
                {activeLinks.map(link => (
                  <div key={link.id} className="p-2.5 rounded-lg bg-slate-800/80 border border-slate-700 text-xs space-y-1">
                    <div className="flex items-center justify-between font-mono">
                      <span className="font-semibold text-emerald-300">{link.localPortName}</span>
                      <span className="text-slate-500 text-[10px]">────────►</span>
                      <span className="font-semibold text-cyan-300">{link.remoteDevName} [{link.remotePortName}]</span>
                    </div>

                    <div className="flex items-center justify-between text-[11px] text-slate-400 pt-1 border-t border-slate-700/60">
                      <span className="text-[10px] uppercase text-slate-500 font-semibold">{link.protocol}</span>
                      {link.optical && link.optical.rxPower != null && (
                        <span className={`font-mono text-[10px] px-1.5 py-0.2 rounded font-semibold ${
                          link.optical.opticalStatus === 'critical' ? 'bg-rose-950 text-rose-300' :
                          link.optical.opticalStatus === 'warning' ? 'bg-amber-950 text-amber-300' : 'bg-emerald-950 text-emerald-300'
                        }`}>
                          RX: {link.optical.rxPower} dBm
                        </span>
                      )}
                    </div>
                  </div>
                ))}
              </div>
            )}
          </div>

          {/* All Ports Section */}
          <div>
            <div className="flex items-center justify-between mb-2">
              <h4 className="text-xs font-semibold text-slate-400 uppercase tracking-wider flex items-center gap-1.5">
                <Layers size={13} className="text-cyan-400" />
                Daftar Port ({filteredPorts.length})
              </h4>

              {/* Filter Pills */}
              <div className="flex items-center gap-1 text-[10px]">
                <button
                  onClick={() => setPortFilter('all')}
                  className={`px-2 py-0.5 rounded font-medium transition-colors ${
                    portFilter === 'all' ? 'bg-cyan-500/20 text-cyan-300 border border-cyan-500/40' : 'text-slate-400'
                  }`}
                >
                  Semua
                </button>
                <button
                  onClick={() => setPortFilter('physical')}
                  className={`px-2 py-0.5 rounded font-medium transition-colors ${
                    portFilter === 'physical' ? 'bg-cyan-500/20 text-cyan-300 border border-cyan-500/40' : 'text-slate-400'
                  }`}
                >
                  Fisik
                </button>
                <button
                  onClick={() => setPortFilter('linked')}
                  className={`px-2 py-0.5 rounded font-medium transition-colors ${
                    portFilter === 'linked' ? 'bg-cyan-500/20 text-cyan-300 border border-cyan-500/40' : 'text-slate-400'
                  }`}
                >
                  Linked
                </button>
              </div>
            </div>

            <div className="space-y-1.5 max-h-60 overflow-y-auto pr-1">
              {filteredPorts.map(port => {
                const isPortUp = port.ifOperStatus === 'up';
                const isSfp = (port.ifName || '').toLowerCase().includes('sfp');
                const isConnected = connectedSet.has(String(port.port_id));
                const opt = port.optical;

                return (
                  <div 
                    key={port.port_id} 
                    className={`p-2 rounded-lg border text-xs flex items-center justify-between ${
                      isConnected ? 'bg-emerald-950/20 border-emerald-500/30' : 'bg-slate-800/60 border-slate-800'
                    }`}
                  >
                    <div className="flex items-center gap-2 overflow-hidden pr-2">
                      <span className={`w-2 h-2 rounded-full shrink-0 ${
                        isPortUp ? 'bg-emerald-400 shadow-[0_0_6px_#34d399]' : 'bg-slate-600'
                      }`} />
                      <div className="truncate">
                        <div className="flex items-center gap-1.5">
                          <span className={`font-mono font-medium ${isSfp ? 'text-amber-300' : isConnected ? 'text-emerald-300' : 'text-slate-200'}`}>
                            {port.ifName}
                          </span>
                          {isSfp && (
                            <span className="text-[9px] px-1 bg-amber-500/20 text-amber-300 rounded border border-amber-500/30">
                              SFP
                            </span>
                          )}
                          {isConnected && (
                            <span className="text-[9px] px-1 bg-emerald-500/20 text-emerald-300 rounded border border-emerald-500/30 font-semibold">
                              LINK
                            </span>
                          )}
                        </div>
                        {port.ifAlias && port.ifAlias !== port.ifName && (
                          <p className="text-[10px] text-slate-400 truncate">{port.ifAlias}</p>
                        )}
                      </div>
                    </div>

                    {/* SFP dBm or Speed */}
                    <div className="text-right shrink-0">
                      {opt && opt.rxPower != null ? (
                        <div className={`font-mono text-[10px] font-semibold px-1.5 py-0.2 rounded ${
                          opt.opticalStatus === 'critical' ? 'bg-rose-950 text-rose-300' :
                          opt.opticalStatus === 'warning' ? 'bg-amber-950 text-amber-300' : 'bg-emerald-950 text-emerald-300'
                        }`}>
                          {opt.rxPower} dBm
                        </div>
                      ) : (
                        <span className="font-mono text-[10px] text-slate-400">
                          {port.ifSpeed >= 1000000000 ? '1G' : port.ifSpeed >= 100000000 ? '100M' : ''}
                        </span>
                      )}
                    </div>
                  </div>
                );
              })}
            </div>
          </div>
        </div>
      </div>
    </div>
  );
};
