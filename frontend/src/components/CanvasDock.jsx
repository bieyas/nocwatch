import React, { useState, useRef, useEffect } from 'react';
import {
  LayoutGrid,
  Flame,
  Spline,
  BoxSelect,
  PlusCircle,
  Cloud,
  Check,
  X,
  Globe
} from 'lucide-react';

export const CanvasDock = ({
  viewMode = 'compact',
  onToggleViewMode,
  showTrafficHeatmap = false,
  onToggleTrafficHeatmap,
  edgeRoutingMode = 'orthogonal',
  onToggleEdgeRouting,
  groupSelectMode = false,
  onToggleGroupSelect,
  onOpenManualLinkModal,
  onAddConverter,
  onAddMetroCloud,
  onAddInternetCloud
}) => {
  const [showMetroPopover, setShowMetroPopover] = useState(false);
  const [metroName, setMetroName] = useState('Bilqis');
  const popoverRef = useRef(null);
  const inputRef = useRef(null);

  useEffect(() => {
    if (!showMetroPopover) return;
    setTimeout(() => inputRef.current?.focus(), 20);
    const handleOutside = (e) => {
      if (popoverRef.current && !popoverRef.current.contains(e.target)) {
        setShowMetroPopover(false);
      }
    };
    document.addEventListener('mousedown', handleOutside);
    return () => document.removeEventListener('mousedown', handleOutside);
  }, [showMetroPopover]);

  const handleConfirmMetro = (e) => {
    e?.preventDefault();
    const trimmed = metroName.trim();
    if (!trimmed) return;
    onAddMetroCloud?.(trimmed);
    setShowMetroPopover(false);
    setMetroName('Bilqis');
  };

  return (
    <div className="hidden lg:flex items-center gap-1.5 px-2.5 py-1.5 rounded-2xl bg-slate-900/95 border border-slate-700/80 shadow-2xl backdrop-blur-md text-xs select-none w-max whitespace-nowrap">
      {/* Group 1: View Controls */}
      <button
        type="button"
        onClick={onToggleViewMode}
        className={`flex items-center gap-1.5 px-2.5 py-1.5 rounded-xl border font-medium transition-colors whitespace-nowrap shrink-0 ${
          viewMode === 'detailed'
            ? 'bg-cyan-500/15 text-cyan-300 border-cyan-500/40'
            : 'bg-slate-800/80 text-slate-200 border-slate-700/80 hover:bg-slate-700/80'
        }`}
        title={viewMode === 'compact' ? 'Mode Ringkas (NOC). Klik untuk Mode Detail Port.' : 'Mode Detail Port. Klik untuk Mode Ringkas.'}
      >
        <LayoutGrid size={13} className={viewMode === 'compact' ? 'text-cyan-400' : 'text-cyan-300'} />
        <span>{viewMode === 'compact' ? 'Ringkas' : 'Detail'}</span>
      </button>

      <button
        type="button"
        onClick={onToggleTrafficHeatmap}
        className={`flex items-center gap-1.5 px-2.5 py-1.5 rounded-xl border font-medium transition-colors ${
          showTrafficHeatmap
            ? 'bg-orange-500/20 text-orange-300 border-orange-500/50 shadow-sm shadow-orange-500/20'
            : 'bg-slate-800/80 text-slate-300 border-slate-700/80 hover:bg-slate-700/80'
        }`}
        title="Tampilkan Heatmap Beban Trafik & Persentase Utilisasi Kapasitas di Kabel"
      >
        <Flame size={13} className={showTrafficHeatmap ? 'text-orange-400' : 'text-slate-400'} />
        <span>Heatmap</span>
      </button>

      <button
        type="button"
        onClick={onToggleEdgeRouting}
        className={`flex items-center gap-1.5 px-2.5 py-1.5 rounded-xl border font-medium transition-colors ${
          edgeRoutingMode === 'curve'
            ? 'bg-cyan-500/20 text-cyan-300 border-cyan-500/50'
            : 'bg-slate-800/80 text-slate-300 border-slate-700/80 hover:bg-slate-700/80'
        }`}
        title={edgeRoutingMode === 'curve' ? 'Model Garis: Curve (Bezier). Klik untuk Siku.' : 'Model Garis: Siku (Orthogonal). Klik untuk Curve.'}
      >
        <Spline size={13} className={edgeRoutingMode === 'curve' ? 'text-cyan-400' : 'text-slate-400'} />
        <span>{edgeRoutingMode === 'curve' ? 'Curve' : 'Siku'}</span>
      </button>

      <div className="w-px h-5 bg-slate-700/80 mx-1" />

      {/* Group 2: Canvas Edit & Add Controls */}
      <button
        type="button"
        onClick={onToggleGroupSelect}
        className={`flex items-center gap-1.5 px-2.5 py-1.5 rounded-xl border font-medium transition-colors whitespace-nowrap shrink-0 ${
          groupSelectMode
            ? 'bg-cyan-500/25 text-cyan-200 border-cyan-400/70 shadow-sm shadow-cyan-500/20'
            : 'bg-slate-800/80 text-slate-300 border-slate-700/80 hover:bg-slate-700/80'
        }`}
        title={groupSelectMode
          ? 'Mode Pilih Grup AKTIF: Drag di kanvas untuk kotak seleksi (klik kanan/tengah untuk geser kanvas)'
          : 'Aktifkan Mode Pilih Grup (atau tahan Shift + Drag di kanvas)'}
      >
        <BoxSelect size={13} className={groupSelectMode ? 'text-cyan-300' : 'text-slate-400'} />
        <span>{groupSelectMode ? 'Pilih Grup ON' : 'Pilih Grup'}</span>
      </button>

      <button
        type="button"
        onClick={onOpenManualLinkModal}
        className="flex items-center gap-1.5 px-2.5 py-1.5 rounded-xl bg-blue-500/15 hover:bg-blue-500/25 text-blue-300 border border-blue-500/35 font-medium transition-colors whitespace-nowrap shrink-0"
        title="Buat sambungan kabel manual antar port"
      >
        <PlusCircle size={13} className="text-blue-400 shrink-0" />
        <span>Link</span>
      </button>

      <button
        type="button"
        onClick={onAddConverter}
        className="flex items-center gap-1.5 px-2.5 py-1.5 rounded-xl bg-amber-500/15 hover:bg-amber-500/25 text-amber-300 border border-amber-500/35 font-medium transition-colors whitespace-nowrap shrink-0"
        title="Tambah Media Converter FO Box ke kanvas"
      >
        <PlusCircle size={13} className="text-amber-400 shrink-0" />
        <span>Converter</span>
      </button>

      {onAddMetroCloud && (
        <div className="relative shrink-0" ref={popoverRef}>
          <button
            type="button"
            onClick={() => setShowMetroPopover(prev => !prev)}
            className="flex items-center gap-1.5 px-2.5 py-1.5 rounded-xl bg-sky-500/15 hover:bg-sky-500/25 text-sky-300 border border-sky-500/35 font-medium transition-colors whitespace-nowrap"
            title="Tambah Node Mitra Cloud Metro-E (mis. Bilqis)"
          >
            <Cloud size={13} className="text-sky-400 shrink-0" />
            <span>Metro-E</span>
          </button>

          {showMetroPopover && (
            <form
              onSubmit={handleConfirmMetro}
              className="absolute right-0 bottom-full mb-2 w-64 p-3 rounded-xl bg-slate-900 border border-sky-500/50 shadow-2xl z-50 space-y-2 animate-in fade-in zoom-in-95 duration-150"
            >
              <div className="flex items-center justify-between">
                <span className="text-[11px] font-bold text-sky-300 flex items-center gap-1.5">
                  <Cloud size={12} /> Tambah Mitra Metro-E
                </span>
                <button
                  type="button"
                  onClick={() => setShowMetroPopover(false)}
                  className="text-slate-500 hover:text-slate-300"
                >
                  <X size={13} />
                </button>
              </div>
              <input
                ref={inputRef}
                type="text"
                value={metroName}
                onChange={(e) => setMetroName(e.target.value)}
                onKeyDown={(e) => e.key === 'Escape' && setShowMetroPopover(false)}
                placeholder="Nama Mitra (mis. Bilqis)"
                className="w-full bg-slate-950 border border-slate-700 focus:border-sky-400 rounded-lg px-2.5 py-1.5 text-xs text-white placeholder-slate-500 focus:outline-none"
              />
              <div className="flex items-center justify-end gap-1.5">
                <button
                  type="button"
                  onClick={() => setShowMetroPopover(false)}
                  className="px-2.5 py-1 rounded-lg bg-slate-800 hover:bg-slate-700 text-slate-300 text-[11px]"
                >
                  Batal
                </button>
                <button
                  type="submit"
                  className="flex items-center gap-1 px-2.5 py-1 rounded-lg bg-sky-600 hover:bg-sky-500 text-white font-semibold text-[11px]"
                >
                  <Check size={12} /> Tambah
                </button>
              </div>
            </form>
          )}
        </div>
      )}
      {onAddInternetCloud && (
        <button
          type="button"
          onClick={onAddInternetCloud}
          className="flex items-center gap-1.5 px-2.5 py-1.5 rounded-xl bg-emerald-500/15 hover:bg-emerald-500/25 text-emerald-300 border border-emerald-500/35 font-medium transition-colors whitespace-nowrap shrink-0"
          title="Tambah Node Cloud Internet / Upstream Gateway ke kanvas"
        >
          <Globe size={13} className="text-emerald-400 shrink-0" />
          <span>Internet</span>
        </button>
      )}
    </div>
  );
};
