import React from 'react';
import {
  LayoutDashboard,
  Network,
  Radio,
  Gauge,
  AlertOctagon,
  Table2,
  Globe2,
  Repeat,
  Radar,
  Settings,
  PanelLeftClose,
  PanelLeftOpen,
} from 'lucide-react';

export const Sidebar = ({
  activePage,
  onSelectPage,
  collapsed,
  onToggleCollapse,
  badges = {},
  onOpenLoopDetector,
}) => {
  const sections = [
    {
      title: 'Monitoring Utama',
      items: [
        {
          id: 'topology',
          label: 'Topology Map',
          icon: Network,
          isPage: true,
          badge: badges.downDevices > 0 ? badges.downDevices : null,
          badgeColor: 'bg-rose-500 text-white',
        },
        {
          id: 'overview',
          label: 'Overview NOC',
          icon: LayoutDashboard,
          isPage: true,
        },
        {
          id: 'capacity',
          label: 'Traffic & Capacity',
          icon: Gauge,
          isPage: true,
        },
        {
          id: 'optical',
          label: 'SFP & Optical Audit',
          icon: Radio,
          isPage: true,
          badge: badges.opticalAlerts > 0 ? badges.opticalAlerts : null,
          badgeColor: 'bg-orange-500 text-slate-950',
        },
      ],
    },
    {
      title: 'Inventaris & Topologi',
      items: [
        {
          id: 'link-matrix',
          label: 'Link Matrix & VLAN',
          icon: Table2,
          isPage: true,
        },
        {
          id: 'ipam',
          label: 'IPAM Subnet',
          icon: Globe2,
          isPage: true,
        },
      ],
    },
    {
      title: 'Insiden & Diagnostik',
      items: [
        {
          id: 'incidents',
          label: 'Riwayat Insiden',
          icon: AlertOctagon,
          isPage: true,
        },
        {
          id: 'loop-trace',
          label: 'Loop & FDB Trace',
          icon: Radar,
          isPage: true,
        },
        {
          id: 'loop-tool',
          label: 'Deteksi Ring & Loop',
          icon: Repeat,
          isPage: false,
          badge: badges.suspectLoops > 0 ? badges.suspectLoops : null,
          badgeColor: 'bg-rose-500 text-white',
          onClick: onOpenLoopDetector,
        },
      ],
    },
  ];

  const renderItem = (item, isPage = true) => {
    const Icon = item.icon;
    const isActive = isPage && activePage === item.id;
    return (
      <button
        key={item.id}
        type="button"
        onClick={() => (isPage ? onSelectPage(item.id) : item.onClick?.())}
        title={collapsed ? item.label : undefined}
        className={`w-full flex items-center gap-2.5 px-2.5 py-2 rounded-xl text-xs font-medium transition-all relative group ${
          isActive
            ? 'bg-cyan-500/15 text-cyan-200 border border-cyan-500/40 shadow-sm'
            : 'text-slate-400 hover:text-slate-100 hover:bg-slate-800/70 border border-transparent'
        } ${collapsed ? 'justify-center' : 'justify-between'}`}
      >
        <div className="flex items-center gap-2.5 min-w-0">
          <Icon
            size={16}
            className={`shrink-0 ${isActive ? 'text-cyan-400' : 'text-slate-400 group-hover:text-slate-200'}`}
          />
          {!collapsed && <span className="truncate">{item.label}</span>}
        </div>
        {item.badge != null && (
          <span
            className={`${
              collapsed ? 'absolute -top-1 -right-1 px-1 min-w-[16px]' : 'px-1.5'
            } py-0.2 rounded-full text-[9px] font-bold text-center ${item.badgeColor || 'bg-slate-700 text-slate-200'}`}
          >
            {item.badge}
          </span>
        )}
      </button>
    );
  };

  return (
    <aside
      className={`hidden md:flex flex-col bg-slate-950 border-r border-slate-800/90 shrink-0 transition-all duration-200 z-30 ${
        collapsed ? 'w-14' : 'w-52'
      }`}
    >
      {/* Grouped Navigation Sections */}
      <div className="flex-1 overflow-y-auto p-2 space-y-3">
        {sections.map((section, idx) => (
          <div key={section.title} className={idx > 0 ? 'pt-2 border-t border-slate-800/80 space-y-1' : 'space-y-1'}>
            {!collapsed && (
              <div className="px-2 pt-0.5 pb-1 text-[10px] font-bold uppercase tracking-wider text-slate-500">
                {section.title}
              </div>
            )}
            {section.items.map((item) => renderItem(item, item.isPage))}
          </div>
        ))}
      </div>

      {/* Bottom Settings & Collapse */}
      <div className="p-2 border-t border-slate-800/80 space-y-1">
        {renderItem({ id: 'settings', label: 'Pengaturan', icon: Settings }, true)}
        <button
          type="button"
          onClick={onToggleCollapse}
          title={collapsed ? 'Perlebar Sidebar' : 'Kecilkan Sidebar'}
          className={`w-full flex items-center gap-2 px-2.5 py-2 rounded-xl text-xs text-slate-400 hover:text-slate-100 hover:bg-slate-800/70 transition ${
            collapsed ? 'justify-center' : 'justify-between'
          }`}
        >
          {!collapsed && <span className="text-[11px]">Perkecil Menu</span>}
          {collapsed ? <PanelLeftOpen size={15} /> : <PanelLeftClose size={15} />}
        </button>
      </div>
    </aside>
  );
};
