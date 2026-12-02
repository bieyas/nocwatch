import React, { memo } from 'react';
import { Handle, Position } from '@xyflow/react';
import { Globe, Trash2, Radio } from 'lucide-react';

export const InternetCloudNode = memo(({ id, data, isConnectable, selected }) => {
  const label = data.label || 'Internet / Upstream';
  const subtitle = data.notes || 'BGP Upstream Transit';

  return (
    <div
      className={`bg-slate-900/95 border-2 rounded-2xl shadow-2xl w-64 text-slate-100 overflow-hidden transition-all ${
        selected
          ? 'border-cyan-400 ring-2 ring-cyan-400/70 shadow-cyan-500/30'
          : 'border-emerald-400/70 shadow-emerald-950/50'
      }`}
    >
      {/* Header */}
      <div className="node-header-drag cursor-grab active:cursor-grabbing p-2.5 bg-gradient-to-r from-emerald-950/80 via-slate-900 to-cyan-950/70 border-b border-emerald-800/50 flex items-center justify-between">
        <div className="flex items-center gap-2 overflow-hidden">
          <div className="p-1.5 rounded-lg bg-emerald-500/20 text-emerald-300 border border-emerald-400/30 shrink-0">
            <Globe size={16} />
          </div>
          <div className="overflow-hidden">
            <div className="flex items-center gap-1.5">
              <h4 className="font-bold text-xs text-emerald-200 truncate">{label}</h4>
              <span className="text-[9px] px-1.5 py-0.2 rounded bg-emerald-500/20 text-emerald-300 border border-emerald-400/30 font-bold uppercase shrink-0">
                WAN
              </span>
            </div>
            <p className="text-[10px] text-slate-400 font-mono truncate">{subtitle}</p>
          </div>
        </div>

        {data.onDelete && (
          <button
            onClick={() => data.onDelete(id)}
            className="nodrag text-slate-500 hover:text-rose-400 p-1 transition-colors shrink-0"
            title="Hapus Node Internet Cloud"
          >
            <Trash2 size={13} />
          </button>
        )}
      </div>

      {/* Status strip */}
      <div className="nodrag px-3 py-1 bg-slate-950/70 border-b border-slate-800 flex items-center justify-between text-[9px] font-mono text-emerald-300/90">
        <span className="flex items-center gap-1">
          <Radio size={10} className="text-emerald-400 animate-pulse" />
          INTERNET GATEWAY
        </span>
        <span className="text-slate-400">3 Uplink Ports</span>
      </div>

      {/* Upstream Handoff Ports */}
      <div className="nodrag p-2 space-y-1.5">
        {[
          { id: 'port-uplink-1', label: 'Upstream 1 (eBGP / Transit)', tag: 'WAN-1' },
          { id: 'port-uplink-2', label: 'Upstream 2 (iBGP / PTP)', tag: 'WAN-2' },
          { id: 'port-uplink-3', label: 'Upstream 3 (Backup)', tag: 'WAN-3' }
        ].map((port) => (
          <div
            key={port.id}
            className="relative flex items-center justify-between px-2.5 py-1.5 rounded bg-slate-800/80 border border-slate-700 text-xs"
          >
            <Handle
              type="target"
              position={Position.Left}
              id={port.id}
              isConnectable={isConnectable}
              className="!w-2.5 !h-2.5 !bg-emerald-400 !border-2 !border-slate-900 !-left-2"
            />
            <span className="font-mono text-emerald-200 truncate text-[11px]">{port.label}</span>
            <span className="text-[9px] text-emerald-400 font-semibold shrink-0 ml-1">{port.tag}</span>
            <Handle
              type="source"
              position={Position.Right}
              id={port.id}
              isConnectable={isConnectable}
              className="!w-2.5 !h-2.5 !bg-emerald-400 !border-2 !border-slate-900 !-right-2"
            />
          </div>
        ))}
      </div>
    </div>
  );
});
