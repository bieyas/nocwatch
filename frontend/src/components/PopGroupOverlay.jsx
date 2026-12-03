import React, { useMemo } from 'react';
import { useViewport } from '@xyflow/react';

const POP_PALETTE = [
  { border: 'border-cyan-500/40', bg: 'bg-cyan-500/[0.04]', badge: 'bg-cyan-950/90 text-cyan-200 border-cyan-500/50' },
  { border: 'border-emerald-500/40', bg: 'bg-emerald-500/[0.04]', badge: 'bg-emerald-950/90 text-emerald-200 border-emerald-500/50' },
  { border: 'border-sky-500/40', bg: 'bg-sky-500/[0.04]', badge: 'bg-sky-950/90 text-sky-200 border-sky-500/50' },
  { border: 'border-amber-500/40', bg: 'bg-amber-500/[0.04]', badge: 'bg-amber-950/90 text-amber-200 border-amber-500/50' },
  { border: 'border-purple-500/40', bg: 'bg-purple-500/[0.04]', badge: 'bg-purple-950/90 text-purple-200 border-purple-500/50' },
];

export const PopGroupOverlay = ({ nodes = [], selectedPop = null }) => {
  const { x, y, zoom } = useViewport();

  const groups = useMemo(() => {
    const map = new Map();
    for (const n of nodes) {
      const pop = (n.data?.popGroup || '').trim();
      if (!pop) continue;
      if (!map.has(pop)) map.set(pop, []);
      map.get(pop).push(n);
    }

    const result = [];
    let idx = 0;
    for (const [name, list] of map.entries()) {
      let minX = Infinity;
      let minY = Infinity;
      let maxX = -Infinity;
      let maxY = -Infinity;
      let upCount = 0;
      let downCount = 0;

      for (const node of list) {
        const nx = node.position?.x ?? 0;
        const ny = node.position?.y ?? 0;
        const nw = Number(node.measured?.width || node.width || 340);
        const nh = Number(node.measured?.height || node.height || 200);
        if (nx < minX) minX = nx;
        if (ny < minY) minY = ny;
        if (nx + nw > maxX) maxX = nx + nw;
        if (ny + nh > maxY) maxY = ny + nh;

        if (node.data?.status === 'up') upCount += 1;
        else downCount += 1;
      }

      const padX = 28;
      const padTop = 44;
      const padBottom = 24;
      result.push({
        name,
        x: minX - padX,
        y: minY - padTop,
        width: Math.max(200, maxX - minX + padX * 2),
        height: Math.max(140, maxY - minY + padTop + padBottom),
        total: list.length,
        upCount,
        downCount,
        palette: POP_PALETTE[idx % POP_PALETTE.length],
      });
      idx += 1;
    }
    return result;
  }, [nodes]);

  if (groups.length === 0) return null;

  return (
    <div
      className="pointer-events-none absolute inset-0 overflow-hidden z-0"
      aria-hidden="true"
    >
      <div
        style={{
          transform: `translate(${x}px, ${y}px) scale(${zoom})`,
          transformOrigin: '0 0',
        }}
        className="relative w-0 h-0"
      >
        {groups.map((g) => {
          const dimmed = selectedPop && selectedPop !== g.name;
          return (
            <div
              key={g.name}
              style={{
                left: `${g.x}px`,
                top: `${g.y}px`,
                width: `${g.width}px`,
                height: `${g.height}px`,
              }}
              className={`absolute rounded-2xl border-2 border-dashed transition-opacity ${g.palette.border} ${g.palette.bg} ${
                dimmed ? 'opacity-25' : 'opacity-100'
              }`}
            >
              <div className="px-3 pt-2 flex items-center justify-between gap-2">
                <span className={`px-2 py-0.5 rounded-md border text-[11px] font-bold tracking-wide ${g.palette.badge}`}>
                  {g.name} ({g.total})
                </span>
                <span className="text-[10px] font-mono text-slate-300 bg-slate-950/70 px-1.5 py-0.5 rounded border border-slate-800">
                  {g.upCount} UP{g.downCount > 0 ? ` • ${g.downCount} DOWN` : ''}
                </span>
              </div>
            </div>
          );
        })}
      </div>
    </div>
  );
};
