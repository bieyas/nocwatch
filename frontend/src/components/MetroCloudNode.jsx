import React, { memo } from 'react';
import { Handle, Position } from '@xyflow/react';
import { Cloud, Trash2, ShieldCheck } from 'lucide-react';

export const MetroCloudNode = memo(({ id, data, isConnectable, selected }) => {
  const label = data.label || 'Metro-E Partner';
  const provider = data.provider || 'Mitra Metro-E';
  const slaNote = data.notes || 'L2 Transit / QinQ';

  return (
    <div className={`bg-slate-900/95 border-2 rounded-2xl shadow-xl w-64 text-slate-100 overflow-hidden transition-all ${
      selected ? 'border-cyan-400 ring-2 ring-cyan-400/70 shadow-cyan-500/30' : 'border-sky-400/70 shadow-sky-950/50'
    }`}>
      {/* Header */}
      <div className="node-header-drag cursor-grab active:cursor-grabbing p-2.5 bg-gradient-to-r from-sky-950/80 via-slate-900 to-indigo-950/60 border-b border-sky-800/50 flex items-center justify-between">
        <div className="flex items-center gap-2 overflow-hidden">
          <div className="p-1.5 rounded-lg bg-sky-500/20 text-sky-300 border border-sky-400/30 shrink-0">
            <Cloud size={15} />
          </div>
          <div className="overflow-hidden">
            <div className="flex items-center gap-1.5">
              <h4 className="font-bold text-xs text-sky-200 truncate">{label}</h4>
              <span className="text-[9px] px-1.5 py-0.2 rounded bg-sky-500/20 text-sky-300 border border-sky-400/30 font-bold uppercase shrink-0">
                METRO-E
              </span>
            </div>
            <p className="text-[10px] text-slate-400 font-mono truncate">
              {provider} • {slaNote}
            </p>
          </div>
        </div>

        {data.onDelete && (
          <button
            onClick={() => data.onDelete(id)}
            className="nodrag text-slate-500 hover:text-rose-400 p-1 transition-colors shrink-0"
            title="Hapus Node Mitra Metro-E"
          >
            <Trash2 size={13} />
          </button>
        )}
      </div>

      {/* Status strip */}
      <div className="nodrag px-3 py-1 bg-slate-950/70 border-b border-slate-800 flex items-center justify-between text-[9px] font-mono text-sky-300/90">
        <span className="flex items-center gap-1">
          <ShieldCheck size={10} className="text-sky-400" />
          PROVIDER CLOUD
        </span>
        <span className="text-slate-400">2 Handoff Ports</span>
      </div>

      {/* Handoff Ports */}
      <div className="nodrag p-2 space-y-1.5">
        <div className="relative flex items-center justify-between px-2.5 py-1.5 rounded bg-slate-800/80 border border-slate-700 text-xs">
          <Handle
            type="target"
            position={Position.Left}
            id="port-handoff-a"
            isConnectable={isConnectable}
            className="!w-2.5 !h-2.5 !bg-sky-400 !border-2 !border-slate-900 !-left-2"
          />
          <span className="font-mono text-sky-200">Handoff A (Site 1)</span>
          <span className="text-[10px] text-sky-400 font-semibold">NNI/UNI</span>
          <Handle
            type="source"
            position={Position.Right}
            id="port-handoff-a"
            isConnectable={isConnectable}
            className="!w-2.5 !h-2.5 !bg-sky-400 !border-2 !border-slate-900 !-right-2"
          />
        </div>

        <div className="relative flex items-center justify-between px-2.5 py-1.5 rounded bg-slate-800/80 border border-slate-700 text-xs">
          <Handle
            type="target"
            position={Position.Left}
            id="port-handoff-b"
            isConnectable={isConnectable}
            className="!w-2.5 !h-2.5 !bg-sky-400 !border-2 !border-slate-900 !-left-2"
          />
          <span className="font-mono text-sky-200">Handoff B (Site 2)</span>
          <span className="text-[10px] text-sky-400 font-semibold">NNI/UNI</span>
          <Handle
            type="source"
            position={Position.Right}
            id="port-handoff-b"
            isConnectable={isConnectable}
            className="!w-2.5 !h-2.5 !bg-sky-400 !border-2 !border-slate-900 !-right-2"
          />
        </div>
      </div>
    </div>
  );
});
