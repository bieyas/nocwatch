import React from 'react';
import {
  CheckCircle2,
  LayoutDashboard,
  Layers,
  Network,
  Plus,
  Server,
  Settings,
  Sliders,
  Monitor
} from 'lucide-react';
import { SystemUpdateSection } from '../components/SystemUpdateSection';

export const SettingsPage = ({
  defaultLandingPage = 'topology',
  onChangeDefaultLandingPage,
  sidebarCollapsed = false,
  onToggleSidebarCollapse,
  globalViewMode = 'compact',
  onToggleViewMode,
  topologies = [],
  activeTopologyId = 'default',
  onSelectTopology,
  onCreateTopology,
  onManageTopology,
  onOpenLibreNmsModal,
  wallboardConfig = { enabledCycle: true, intervalSeconds: 30, includeOverview: true, cycleTopologyIds: [] },
  onChangeWallboardConfig,
  onEnterWallboard,
}) => {
  return (
    <div className="flex-1 h-full overflow-y-auto bg-slate-950 p-4 md:p-6">
      <div className="max-w-4xl mx-auto space-y-6">
        {/* Header */}
        <div>
          <h1 className="text-lg font-bold text-white flex items-center gap-2">
            <Settings size={20} className="text-cyan-400" />
            <span>Pengaturan NOCWatch</span>
          </h1>
          <p className="text-xs text-slate-400 mt-0.5">
            Atur halaman awal saat aplikasi dibuka, preferensi tampilan, koneksi LibreNMS, dan workspace topologi.
          </p>
        </div>

        {/* 1. Default Landing Page */}
        <section className="p-4 rounded-2xl bg-slate-900/90 border border-slate-800 space-y-3">
          <div className="flex items-center gap-2">
            <Sliders size={16} className="text-cyan-400" />
            <h2 className="text-sm font-bold text-white">Halaman Awal (Default Landing Page)</h2>
          </div>
          <p className="text-xs text-slate-400">
            Pilih halaman yang langsung tampil saat NOCWatch pertama kali dibuka di browser ini.
          </p>

          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3 pt-1">
            <button
              type="button"
              onClick={() => onChangeDefaultLandingPage?.('topology')}
              className={`p-3.5 rounded-xl border text-left transition flex items-start justify-between gap-2 ${
                defaultLandingPage === 'topology'
                  ? 'bg-cyan-500/15 border-cyan-500/60 text-white'
                  : 'bg-slate-950 border-slate-800 text-slate-300 hover:border-slate-700'
              }`}
            >
              <div className="space-y-1">
                <div className="flex items-center gap-2 font-bold text-xs">
                  <Network size={15} className="text-cyan-400" />
                  <span>Topology Map (Default)</span>
                </div>
                <p className="text-[11px] text-slate-400">
                  Langsung masuk ke kanvas topologi interaktif dengan Sidebar di kiri.
                </p>
              </div>
              {defaultLandingPage === 'topology' && (
                <CheckCircle2 size={16} className="text-cyan-400 shrink-0" />
              )}
            </button>

            <button
              type="button"
              onClick={() => onChangeDefaultLandingPage?.('overview')}
              className={`p-3.5 rounded-xl border text-left transition flex items-start justify-between gap-2 ${
                defaultLandingPage === 'overview'
                  ? 'bg-cyan-500/15 border-cyan-500/60 text-white'
                  : 'bg-slate-950 border-slate-800 text-slate-300 hover:border-slate-700'
              }`}
            >
              <div className="space-y-1">
                <div className="flex items-center gap-2 font-bold text-xs">
                  <LayoutDashboard size={15} className="text-emerald-400" />
                  <span>Overview NOC Dashboard</span>
                </div>
                <p className="text-[11px] text-slate-400">
                  Langsung masuk ke ringkasan KPI, kesehatan POP, redaman SFP, dan top trafik.
                </p>
              </div>
              {defaultLandingPage === 'overview' && (
                <CheckCircle2 size={16} className="text-cyan-400 shrink-0" />
              )}
            </button>
          </div>
        </section>

        {/* 2. Tampilan & Ergonomi */}
        <section className="p-4 rounded-2xl bg-slate-900/90 border border-slate-800 space-y-3">
          <h2 className="text-sm font-bold text-white">Preferensi Tampilan</h2>
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3 text-xs">
            <div className="p-3 rounded-xl bg-slate-950 border border-slate-800 flex items-center justify-between gap-3">
              <div>
                <div className="font-semibold text-slate-200">Mode Sidebar Kiri</div>
                <div className="text-[11px] text-slate-400">
                  {sidebarCollapsed ? 'Ramping (ikon saja)' : 'Lebar (ikon + label)'}
                </div>
              </div>
              <button
                type="button"
                onClick={onToggleSidebarCollapse}
                className="px-3 py-1.5 rounded-lg bg-slate-800 hover:bg-slate-700 text-cyan-300 font-semibold border border-slate-700"
              >
                {sidebarCollapsed ? 'Perlebar' : 'Perkecil'}
              </button>
            </div>

            <div className="p-3 rounded-xl bg-slate-950 border border-slate-800 flex items-center justify-between gap-3">
              <div>
                <div className="font-semibold text-slate-200">Mode Node Topologi</div>
                <div className="text-[11px] text-slate-400">
                  {globalViewMode === 'compact' ? 'Ringkas (NOC)' : 'Detail Port (SFP & Drag)'}
                </div>
              </div>
              <button
                type="button"
                onClick={onToggleViewMode}
                className="px-3 py-1.5 rounded-lg bg-slate-800 hover:bg-slate-700 text-cyan-300 font-semibold border border-slate-700"
              >
                Ganti Mode
              </button>
            </div>
          </div>
        </section>

        {/* 3. Koneksi LibreNMS */}
        <section className="p-4 rounded-2xl bg-slate-900/90 border border-slate-800 flex items-center justify-between gap-4 flex-wrap">
          <div className="space-y-1">
            <div className="flex items-center gap-2 text-sm font-bold text-white">
              <Server size={16} className="text-cyan-400" />
              <span>Integrasi Server LibreNMS</span>
            </div>
            <p className="text-xs text-slate-400">
              Ubah URL server LibreNMS, API Token, atau uji latensi koneksi secara langsung.
            </p>
          </div>
          <button
            type="button"
            onClick={onOpenLibreNmsModal}
            className="px-3.5 py-2 rounded-xl bg-cyan-600 hover:bg-cyan-500 text-white text-xs font-semibold transition"
          >
            Konfigurasi LibreNMS
          </button>
        </section>

        {/* 4. Manajemen Workspace Topologi */}
        <section className="p-4 rounded-2xl bg-slate-900/90 border border-slate-800 space-y-3">
          <div className="flex items-center justify-between gap-2 flex-wrap">
            <div className="flex items-center gap-2">
              <Layers size={16} className="text-cyan-400" />
              <h2 className="text-sm font-bold text-white">Workspace Topologi ({topologies.length})</h2>
            </div>
            <button
              type="button"
              onClick={onCreateTopology}
              className="px-3 py-1.5 rounded-lg bg-slate-800 hover:bg-cyan-900/60 text-cyan-300 border border-slate-700 hover:border-cyan-500/50 text-xs font-semibold flex items-center gap-1.5"
            >
              <Plus size={13} />
              <span>Buat Topologi Baru</span>
            </button>
          </div>

          <div className="space-y-2">
            {topologies.map((topo) => {
              const isActive = topo.id === activeTopologyId;
              return (
                <div
                  key={topo.id}
                  className={`p-3 rounded-xl border flex items-center justify-between gap-3 text-xs ${
                    isActive
                      ? 'bg-cyan-950/30 border-cyan-500/40'
                      : 'bg-slate-950 border-slate-800'
                  }`}
                >
                  <div className="min-w-0">
                    <div className="font-bold text-white flex items-center gap-2">
                      <span className="truncate">{topo.name}</span>
                      <span className="text-[10px] px-1.5 py-0.5 rounded bg-slate-800 text-slate-300 font-mono">
                        {topo.mode === 'custom' ? `${topo.includedDeviceIds?.length || 0} device` : 'Semua Device'}
                      </span>
                    </div>
                  </div>
                  <div className="flex items-center gap-1.5 shrink-0">
                    {!isActive && (
                      <button
                        type="button"
                        onClick={() => onSelectTopology?.(topo.id)}
                        className="px-2.5 py-1 rounded-lg bg-slate-800 hover:bg-slate-700 text-slate-200 font-semibold"
                      >
                        Aktifkan
                      </button>
                    )}
                    {topo.mode === 'custom' && (
                      <button
                        type="button"
                        onClick={() => onManageTopology?.(topo)}
                        className="px-2.5 py-1 rounded-lg bg-slate-800 hover:bg-cyan-900/50 text-cyan-300 border border-slate-700 font-semibold"
                      >
                        Kelola Device
                      </button>
                    )}
                  </div>
                </div>
              );
            })}
          </div>
        </section>

        {/* 5. NOC TV Wallboard Auto-Cycle */}
        <section className="p-4 rounded-2xl bg-slate-900/90 border border-slate-800 space-y-3">
          <div className="flex items-center justify-between gap-2 flex-wrap">
            <div className="flex items-center gap-2">
              <Monitor size={16} className="text-cyan-400" />
              <h2 className="text-sm font-bold text-white">NOC TV Wallboard Auto-Cycle</h2>
            </div>
            {onEnterWallboard && (
              <button
                type="button"
                onClick={onEnterWallboard}
                className="px-3 py-1.5 rounded-lg bg-cyan-600 hover:bg-cyan-500 text-white text-xs font-semibold flex items-center gap-1.5"
              >
                <Monitor size={13} />
                <span>Jalankan Wallboard Sekarang</span>
              </button>
            )}
          </div>
          <p className="text-xs text-slate-400">
            Putar otomatis antar topologi &amp; Overview Dashboard saat masuk ke mode TV Wallboard (layar penuh NOC).
          </p>

          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3 text-xs">
            <label className="p-3 rounded-xl bg-slate-950 border border-slate-800 flex items-center justify-between gap-3 cursor-pointer">
              <div>
                <div className="font-semibold text-slate-200">Aktifkan Auto-Cycle</div>
                <div className="text-[11px] text-slate-400">Berpindah slide otomatis di Wallboard</div>
              </div>
              <input
                type="checkbox"
                checked={Boolean(wallboardConfig.enabledCycle)}
                onChange={(e) =>
                  onChangeWallboardConfig?.({ ...wallboardConfig, enabledCycle: e.target.checked })
                }
                className="w-4 h-4 rounded border-slate-600 bg-slate-900 text-cyan-500"
              />
            </label>

            <label className="p-3 rounded-xl bg-slate-950 border border-slate-800 flex items-center justify-between gap-3 cursor-pointer">
              <div>
                <div className="font-semibold text-slate-200">Sertakan Overview NOC</div>
                <div className="text-[11px] text-slate-400">Tampilkan ringkasan KPI dalam rotasi</div>
              </div>
              <input
                type="checkbox"
                checked={Boolean(wallboardConfig.includeOverview)}
                onChange={(e) =>
                  onChangeWallboardConfig?.({ ...wallboardConfig, includeOverview: e.target.checked })
                }
                className="w-4 h-4 rounded border-slate-600 bg-slate-900 text-cyan-500"
              />
            </label>
          </div>

          <div className="p-3 rounded-xl bg-slate-950 border border-slate-800 flex items-center justify-between gap-3 flex-wrap text-xs">
            <span className="font-semibold text-slate-200">Durasi per Slide</span>
            <div className="flex items-center gap-1.5">
              {[15, 30, 45, 60].map((sec) => (
                <button
                  key={sec}
                  type="button"
                  onClick={() => onChangeWallboardConfig?.({ ...wallboardConfig, intervalSeconds: sec })}
                  className={`px-2.5 py-1 rounded-lg font-mono border transition ${
                    Number(wallboardConfig.intervalSeconds || 30) === sec
                      ? 'bg-cyan-500/20 border-cyan-500/60 text-cyan-200'
                      : 'bg-slate-900 border-slate-800 text-slate-400 hover:text-slate-200'
                  }`}
                >
                  {sec}d
                </button>
              ))}
            </div>
          </div>

          <div className="space-y-1.5">
            <div className="text-[11px] font-semibold text-slate-300">
              Topologi dalam Rotasi (kosongkan semua = putar seluruh topologi):
            </div>
            <div className="flex flex-wrap gap-2">
              {topologies.map((topo) => {
                const selectedIds = wallboardConfig.cycleTopologyIds || [];
                const checked = selectedIds.includes(topo.id);
                return (
                  <button
                    key={topo.id}
                    type="button"
                    onClick={() => {
                      const nextIds = checked
                        ? selectedIds.filter((id) => id !== topo.id)
                        : [...selectedIds, topo.id];
                      onChangeWallboardConfig?.({ ...wallboardConfig, cycleTopologyIds: nextIds });
                    }}
                    className={`px-2.5 py-1 rounded-lg border text-xs font-semibold transition ${
                      checked
                        ? 'bg-cyan-500/20 border-cyan-400 text-cyan-200'
                        : 'bg-slate-950 border-slate-800 text-slate-400 hover:text-slate-200'
                    }`}
                  >
                    {checked ? '✓ ' : ''}{topo.name}
                  </button>
                );
              })}
            </div>
          </div>
        </section>

        {/* 6. Update Sistem (Production Self-Update) */}
        <SystemUpdateSection />
      </div>
    </div>
  );
};
