import React from 'react';
import { AlertTriangle, Search, Star } from 'lucide-react';

const CATEGORY_TABS = [
  { id: 'all', label: 'Semua' },
  { id: 'favorites', label: '★ Favorit' },
  { id: 'public', label: 'Public' },
  { id: 'private', label: 'Private' },
  { id: 'ptp', label: 'PTP' },
  { id: 'loopback', label: 'Loopback' },
  { id: 'conflicts', label: 'Konflik' },
];

export const SubnetSidebarList = ({
  subnets = [],
  selectedCidr,
  onSelectCidr,
  searchTerm,
  onChangeSearch,
  categoryFilter,
  onChangeCategory,
  favoriteCidrs = [],
  onToggleFavorite,
  conflictIpsSet,
  overlappingCidrsSet,
}) => {
  const favSet = new Set(favoriteCidrs);

  return (
    <div className="w-full lg:w-80 xl:w-96 border-b lg:border-b-0 lg:border-r border-slate-800 bg-slate-950/50 flex flex-col shrink-0">
      {/* Search & Category Filters */}
      <div className="p-3 border-b border-slate-800 space-y-2.5">
        <div className="relative">
          <Search size={14} className="absolute left-3 top-1/2 -translate-y-1/2 text-slate-500" />
          <input
            type="text"
            value={searchTerm}
            onChange={(e) => onChangeSearch(e.target.value)}
            placeholder="Cari CIDR, IP, device, atau label..."
            className="w-full pl-9 pr-3 py-1.5 rounded-xl bg-slate-900 border border-slate-800 text-xs text-slate-100 placeholder-slate-500 focus:outline-none focus:border-cyan-500"
          />
        </div>

        <div className="flex items-center gap-1 flex-wrap">
          {CATEGORY_TABS.map((tab) => {
            const active = categoryFilter === tab.id;
            return (
              <button
                key={tab.id}
                type="button"
                onClick={() => onChangeCategory(tab.id)}
                className={`px-2 py-1 rounded-lg text-[10px] font-semibold border transition ${
                  active
                    ? tab.id === 'favorites'
                      ? 'bg-amber-500/20 border-amber-400 text-amber-200'
                      : 'bg-cyan-500/20 border-cyan-500/60 text-cyan-200'
                    : 'bg-slate-900 border-slate-800 text-slate-400 hover:text-slate-200'
                }`}
              >
                {tab.label}
              </button>
            );
          })}
        </div>
      </div>

      {/* Subnet List */}
      <div className="flex-1 overflow-y-auto p-2.5 space-y-1.5 max-h-64 lg:max-h-none">
        {subnets.length === 0 ? (
          <div className="py-10 text-center text-xs text-slate-500">
            {categoryFilter === 'favorites'
              ? 'Belum ada subnet favorit. Klik ikon ★ pada subnet untuk menandainya.'
              : 'Tidak ada subnet yang cocok dengan filter.'}
          </div>
        ) : (
          subnets.map((s) => {
            const isSelected = s.cidr === selectedCidr;
            const isFav = favSet.has(s.cidr);
            const hasConflict = (s.entries || []).some((e) => conflictIpsSet.has(e.ip));
            const hasOverlap = overlappingCidrsSet.has(s.cidr);

            const barColor =
              s.utilizationPct >= 85
                ? 'bg-rose-500'
                : s.utilizationPct >= 60
                ? 'bg-amber-400'
                : 'bg-cyan-400';

            return (
              <div
                key={s.cidr}
                onClick={() => onSelectCidr(s.cidr)}
                className={`p-2.5 rounded-xl border cursor-pointer transition ${
                  isSelected
                    ? 'bg-cyan-950/40 border-cyan-500/60 shadow-sm'
                    : 'bg-slate-900/80 border-slate-800 hover:border-slate-700'
                }`}
              >
                <div className="flex items-center justify-between gap-2">
                  <div className="flex items-center gap-1.5 min-w-0">
                    <button
                      type="button"
                      onClick={(e) => {
                        e.stopPropagation();
                        onToggleFavorite(s.cidr);
                      }}
                      title={isFav ? 'Hapus dari favorit' : 'Tandai subnet favorit'}
                      className={`p-0.5 rounded transition shrink-0 ${
                        isFav ? 'text-amber-400 hover:text-amber-300' : 'text-slate-600 hover:text-amber-300'
                      }`}
                    >
                      <Star size={13} fill={isFav ? 'currentColor' : 'none'} />
                    </button>
                    <span className="font-mono font-bold text-xs text-white truncate">
                      {s.parentCidr ? `↳ ${s.cidr}` : s.cidr}
                    </span>
                  </div>

                  <div className="flex items-center gap-1 shrink-0">
                    {(hasConflict || hasOverlap) && (
                      <AlertTriangle
                        size={12}
                        className="text-rose-400"
                        title={hasConflict ? 'Ada konflik IP' : 'Overlap dengan subnet lain'}
                      />
                    )}
                    {(s.isContainer || (s.childCidrs && s.childCidrs.length > 0)) && (
                      <span className="text-[9px] uppercase px-1.5 py-0.5 rounded bg-indigo-500/20 border border-indigo-500/40 text-indigo-300 font-semibold">
                        Container
                      </span>
                    )}
                    {s.vrf && s.vrf !== 'global' && (
                      <span className="text-[9px] px-1.5 py-0.5 rounded bg-purple-500/20 border border-purple-500/40 text-purple-200 font-mono">
                        {s.vrf}
                      </span>
                    )}
                    {s.vlanId != null && (
                      <span className="text-[9px] px-1.5 py-0.5 rounded bg-emerald-500/15 border border-emerald-500/30 text-emerald-300 font-mono">
                        V{s.vlanId}
                      </span>
                    )}
                    <span className="text-[9px] uppercase px-1.5 py-0.5 rounded bg-slate-800 text-slate-300 font-semibold">
                      {s.category}
                    </span>
                  </div>
                </div>

                {s.description && (
                  <div className="text-[11px] text-slate-400 truncate mt-0.5 pl-5">
                    {s.description}
                  </div>
                )}

                <div className="mt-2 pl-5 space-y-1">
                  <div className="w-full h-1.5 rounded-full bg-slate-800 overflow-hidden">
                    <div
                      className={`h-full rounded-full ${barColor}`}
                      style={{ width: `${Math.min(100, Math.max(2, s.utilizationPct))}%` }}
                    />
                  </div>
                  <div className="flex items-center justify-between text-[10px] font-mono text-slate-400">
                    <span>
                      {s.usedCount} / {s.totalUsable} terpakai
                    </span>
                    <span className="text-slate-300">{s.utilizationPct}%</span>
                  </div>
                </div>
              </div>
            );
          })
        )}
      </div>
    </div>
  );
};
