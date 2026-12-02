import React, { memo } from 'react';
import { Handle, Position } from '@xyflow/react';
import { Repeat, Trash2 } from 'lucide-react';

export const MediaConverterNode = memo(({ id, data, isConnectable, selected }) => {
  const label = data.label || 'Converter FO';

  return (
    <div className={`bg-slate-900 border-2 rounded-xl shadow-xl w-64 text-slate-100 overflow-hidden transition-all ${
      selected ? 'border-cyan-400 ring-2 ring-cyan-400/70 shadow-cyan-500/30' : 'border-amber-500/60'
    }`}>
      {/* Header */}
      <div className="node-header-drag cursor-grab active:cursor-grabbing p-2.5 bg-gradient-to-r from-amber-950/60 to-slate-900 border-b border-amber-900/40 flex items-center justify-between">
        <div className="flex items-center gap-2">
          <div className="p-1 rounded bg-amber-500/20 text-amber-400">
            <Repeat size={14} />
          </div>
          <div>
            <h4 className="font-bold text-xs text-amber-200">{label}</h4>
            <p className="text-[10px] text-slate-400 font-mono">10/100/1000M FO Media Conv</p>
          </div>
        </div>

        {data.onDelete && (
          <button 
            onClick={() => data.onDelete(id)}
            className="nodrag text-slate-500 hover:text-rose-400 p-1 transition-colors"
            title="Remove Converter"
          >
            <Trash2 size={13} />
          </button>
        )}
      </div>

      {/* LED indicators */}
      <div className="nodrag px-3 py-1.5 bg-slate-950/60 border-b border-slate-800 flex items-center justify-around text-[9px] font-mono text-slate-400">
        <span className="flex items-center gap-1">
          <span className="w-1.5 h-1.5 rounded-full bg-emerald-400 shadow-[0_0_4px_#34d399]" /> PWR
        </span>
        <span className="flex items-center gap-1">
          <span className="w-1.5 h-1.5 rounded-full bg-emerald-400 shadow-[0_0_4px_#34d399]" /> FX
        </span>
        <span className="flex items-center gap-1">
          <span className="w-1.5 h-1.5 rounded-full bg-emerald-400 shadow-[0_0_4px_#34d399]" /> TX
        </span>
      </div>

      {/* Ports */}
      <div className="nodrag p-2 space-y-2">
        {/* Port 1: RJ45 / Ethernet */}
        <div className="relative flex items-center justify-between px-2.5 py-1.5 rounded bg-slate-800/80 border border-slate-700 text-xs">
          <Handle
            type="target"
            position={Position.Left}
            id="port-rj45"
            isConnectable={isConnectable}
            className="!w-2.5 !h-2.5 !bg-blue-400 !border-2 !border-slate-900 !-left-2"
          />
          <span className="font-mono text-slate-300">RJ45 (Ethernet)</span>
          <span className="text-[10px] text-blue-400 font-semibold">1G UTP</span>
          <Handle
            type="source"
            position={Position.Right}
            id="port-rj45"
            isConnectable={isConnectable}
            className="!w-2.5 !h-2.5 !bg-blue-400 !border-2 !border-slate-900 !-right-2"
          />
        </div>

        {/* Port 2: Optical Fiber */}
        <div className="relative flex items-center justify-between px-2.5 py-1.5 rounded bg-slate-800/80 border border-slate-700 text-xs">
          <Handle
            type="target"
            position={Position.Left}
            id="port-optical"
            isConnectable={isConnectable}
            className="!w-2.5 !h-2.5 !bg-amber-400 !border-2 !border-slate-900 !-left-2"
          />
          <span className="font-mono text-amber-300">Optical (Fiber FO)</span>
          <span className="text-[10px] text-amber-400 font-semibold">SC/LC</span>
          <Handle
            type="source"
            position={Position.Right}
            id="port-optical"
            isConnectable={isConnectable}
            className="!w-2.5 !h-2.5 !bg-amber-400 !border-2 !border-slate-900 !-right-2"
          />
        </div>
      </div>
    </div>
  );
});
