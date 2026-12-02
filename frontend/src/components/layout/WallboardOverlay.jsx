import React from 'react';
import {
  ChevronLeft,
  ChevronRight,
  Monitor,
  Pause,
  Play,
  X,
} from 'lucide-react';

export const WallboardOverlay = ({
  currentLabel = 'Topology Map',
  nextLabel = null,
  secondsLeft = 0,
  isPaused = false,
  hasCycle = false,
  onTogglePause,
  onPrev,
  onNext,
  onExit,
}) => {
  return (
    <div className="fixed top-3 right-3 z-40 flex items-center gap-2 px-3 py-1.5 rounded-2xl bg-slate-900/90 border border-cyan-500/50 shadow-2xl backdrop-blur-md text-xs">
      <Monitor size={14} className="text-cyan-400 shrink-0" />
      <div className="flex items-center gap-2">
        <span className="font-bold text-cyan-200">{currentLabel}</span>
        {hasCycle && (
          <span className="text-[11px] font-mono px-2 py-0.5 rounded-full bg-slate-950/90 border border-slate-700 text-slate-300">
            {isPaused ? 'Jeda' : `${nextLabel ? `→ ${nextLabel} ` : ''}(${secondsLeft}s)`}
          </span>
        )}
      </div>

      {hasCycle && (
        <div className="flex items-center gap-1 pl-1 border-l border-slate-700">
          <button
            type="button"
            onClick={onPrev}
            className="p-1 rounded-lg bg-slate-800 hover:bg-slate-700 text-slate-300"
            title="Slide sebelumnya"
          >
            <ChevronLeft size={13} />
          </button>
          <button
            type="button"
            onClick={onTogglePause}
            className="p-1 rounded-lg bg-slate-800 hover:bg-slate-700 text-cyan-300"
            title={isPaused ? 'Lanjutkan Auto-Cycle' : 'Jeda Auto-Cycle'}
          >
            {isPaused ? <Play size={13} /> : <Pause size={13} />}
          </button>
          <button
            type="button"
            onClick={onNext}
            className="p-1 rounded-lg bg-slate-800 hover:bg-slate-700 text-slate-300"
            title="Slide berikutnya"
          >
            <ChevronRight size={13} />
          </button>
        </div>
      )}

      <button
        type="button"
        onClick={onExit}
        className="ml-1 px-2 py-1 rounded-lg bg-slate-800 hover:bg-rose-950 text-slate-200 hover:text-rose-200 border border-slate-700 text-[11px] flex items-center gap-1"
        title="Keluar dari NOC Wall Mode (Esc)"
      >
        <X size={12} />
        <span>Keluar</span>
      </button>
    </div>
  );
};
