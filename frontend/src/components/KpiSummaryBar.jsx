import React, { useMemo, useState } from 'react';
import {
  Activity,
  AlertTriangle,
  ChevronDown,
  ChevronUp,
  Cpu,
  Gauge,
  Network,
  Radio,
  Repeat,
  ServerCrash,
} from 'lucide-react';

function formatBps(bps = 0) {
  if (bps >= 1e9) return `${(bps / 1e9).toFixed(2)} Gbps`;
  if (bps >= 1e6) return `${(bps / 1e6).toFixed(1)} Mbps`;
  if (bps >= 1e3) return `${Math.round(bps / 1e3)} Kbps`;
  return `${Math.round(bps)} bps`;
}

export const KpiSummaryBar = ({
  nodes = [],
  edges = [],
  activeTopo = null,
  showTrafficHeatmap = false,
  onFocusDevice,
  onSelectEdge,
  onToggleTrafficHeatmap,
  onOpenWatchlist,
  selectedPop = null,
  onSelectPop,
  loopAnalysis = null,
  onOpenLoopDetector,
}) => {
  const [collapsed, setCollapsed] = useState(false);

  const stats = useMemo(() => {
    const deviceNodes = nodes.filter((n) => n.type === 'deviceNode' || !n.type);
    const upDevices = [];
    const downDevices = [];
    let rootCauseDown = 0;
    let isolatedDown = 0;

    let opticalTotal = 0;
    let opticalAlertCount = 0;
    let worstOptical = null; // { node, portName, rxPower }

    const popCounts = new Map();

    for (const node of deviceNodes) {
      const popName = (node.data?.popGroup || '').trim();
      if (popName) {
        popCounts.set(popName, (popCounts.get(popName) || 0) + 1);
      }
      const isUp = node.data?.status === 'up';
      if (isUp) {
        upDevices.push(node);
      } else {
        downDevices.push(node);
        if (node.data?.isDownstreamIsolated) isolatedDown += 1;
        else rootCauseDown += 1;
      }

      const ports = node.data?.ports || [];
      for (const p of ports) {
        const opt = p?.optical;
        if (!opt || opt.rxPower == null || opt.rxPower === 0) continue;
        opticalTotal += 1;
        const rx = Number(opt.rxPower);
        const drop = opt.prevRxPower != null && opt.prevRxPower !== 0 ? Number(opt.prevRxPower) - rx : 0;
        if (rx < -20 || drop >= 3.5) {
          opticalAlertCount += 1;
        }
        if (!worstOptical || rx < worstOptical.rxPower) {
          worstOptical = {
            node,
            portName: p.ifName || p.ifDescr || 'SFP',
            rxPower: rx,
          };
        }
      }
    }

    let onlineLinks = 0;
    let degradedLinks = 0;
    let offlineLinks = 0;
    let firstDegradedEdge = null;
    let firstOfflineEdge = null;

    let peakEdge = null;
    let peakUtil = -1;
    let peakRateEdge = null;
    let peakRateBps = 0;
    let totalTrafficBps = 0;

    for (const edge of edges) {
      const hs = edge.data?.healthStatus || 'online';
      if (hs === 'offline') {
        offlineLinks += 1;
        if (!firstOfflineEdge) firstOfflineEdge = edge;
      } else if (hs === 'degraded') {
        degradedLinks += 1;
        if (!firstDegradedEdge) firstDegradedEdge = edge;
      } else if (hs === 'online') {
        onlineLinks += 1;
      }

      const traffic = edge.data?.traffic;
      if (traffic) {
        const util = Number(traffic.utilizationPct || 0);
        const rateBps = Number(traffic.peakBps ?? traffic.maxBps ?? 0);
        totalTrafficBps += rateBps;
        if (util > peakUtil) {
          peakUtil = util;
          peakEdge = edge;
        }
        if (rateBps > peakRateBps) {
          peakRateBps = rateBps;
          peakRateEdge = edge;
        }
      }
    }

    return {
      totalDevices: deviceNodes.length,
      upCount: upDevices.length,
      downCount: downDevices.length,
      rootCauseDown,
      isolatedDown,
      firstDownDevice: downDevices[0] || null,
      totalLinks: edges.length,
      onlineLinks,
      degradedLinks,
      offlineLinks,
      worstProblemEdge: firstOfflineEdge || firstDegradedEdge || null,
      opticalTotal,
      opticalAlertCount,
      worstOptical,
      peakEdge: peakEdge || peakRateEdge,
      peakUtil: peakUtil >= 0 ? peakUtil : 0,
      peakRateBps,
      totalTrafficBps,
      popList: Array.from(popCounts.entries()),
    };
  }, [nodes, edges]);

  if (collapsed) {
    return (
      <div className="bg-slate-950/90 border-b border-slate-800/80 px-4 py-1 flex items-center justify-between text-[11px] text-slate-300 z-20 shrink-0">
        <div className="flex items-center gap-3">
          <span className="font-semibold text-cyan-300 flex items-center gap-1.5">
            <Activity size={12} />
            {activeTopo?.name || 'Topologi'}
          </span>
          <span className="text-emerald-400 font-mono">{stats.upCount}/{stats.totalDevices} UP</span>
          {stats.downCount > 0 && (
            <span className="text-rose-400 font-mono">{stats.downCount} DOWN</span>
          )}
          {(stats.degradedLinks + stats.offlineLinks) > 0 && (
            <span className="text-amber-400 font-mono">
              {stats.offlineLinks + stats.degradedLinks} Link Bermasalah
            </span>
          )}
          {stats.opticalAlertCount > 0 && (
            <span className="text-orange-400 font-mono">{stats.opticalAlertCount} SFP Alert</span>
          )}
        </div>
        <button
          type="button"
          onClick={() => setCollapsed(false)}
          className="flex items-center gap-1 text-slate-400 hover:text-slate-200 px-1.5 py-0.5 rounded hover:bg-slate-800/80"
          title="Tampilkan KPI Dashboard Bar"
        >
          <span>KPI</span>
          <ChevronDown size={13} />
        </button>
      </div>
    );
  }

  return (
    <div className="bg-slate-950/95 border-b border-slate-800/90 px-4 py-1.5 flex items-center justify-between gap-2 z-20 shrink-0 backdrop-blur overflow-x-auto">
      <div className="flex items-center gap-2 min-w-0">
        {/* Device Health Pill */}
        <button
          type="button"
          onClick={() => stats.firstDownDevice && onFocusDevice?.(stats.firstDownDevice)}
          disabled={!stats.firstDownDevice}
          title={
            stats.firstDownDevice
              ? `Klik untuk fokus ke perangkat DOWN (${stats.firstDownDevice.data?.sysName || stats.firstDownDevice.id})`
              : 'Semua perangkat pada topologi ini online'
          }
          className={`flex items-center gap-2 px-2.5 py-1 rounded-lg border text-xs transition shrink-0 ${
            stats.downCount > 0
              ? 'bg-rose-950/50 border-rose-500/40 text-rose-200 hover:bg-rose-900/50 cursor-pointer'
              : 'bg-slate-900/90 border-slate-800 text-slate-300 cursor-default'
          }`}
        >
          {stats.downCount > 0 ? (
            <ServerCrash size={13} className="text-rose-400 shrink-0" />
          ) : (
            <Cpu size={13} className="text-emerald-400 shrink-0" />
          )}
          <span className="text-slate-400">Device:</span>
          <span className="font-bold font-mono text-emerald-400">{stats.upCount} UP</span>
          {stats.downCount > 0 && (
            <span className="font-bold font-mono text-rose-400">
              / {stats.downCount} DOWN
              {stats.rootCauseDown > 0 && stats.isolatedDown > 0
                ? ` (${stats.rootCauseDown} root)`
                : ''}
            </span>
          )}
        </button>

        {/* Link Health Pill */}
        <button
          type="button"
          onClick={() => stats.worstProblemEdge && onSelectEdge?.(stats.worstProblemEdge)}
          disabled={!stats.worstProblemEdge}
          title={
            stats.worstProblemEdge
              ? 'Klik untuk inspeksi link bermasalah'
              : 'Seluruh link dalam kondisi normal'
          }
          className={`flex items-center gap-2 px-2.5 py-1 rounded-lg border text-xs transition shrink-0 ${
            stats.offlineLinks > 0
              ? 'bg-rose-950/40 border-rose-500/40 text-rose-200 hover:bg-rose-900/50 cursor-pointer'
              : stats.degradedLinks > 0
              ? 'bg-amber-950/40 border-amber-500/40 text-amber-200 hover:bg-amber-900/50 cursor-pointer'
              : 'bg-slate-900/90 border-slate-800 text-slate-300 cursor-default'
          }`}
        >
          <Network size={13} className={stats.offlineLinks > 0 ? 'text-rose-400' : stats.degradedLinks > 0 ? 'text-amber-400' : 'text-cyan-400'} />
          <span className="text-slate-400">Link:</span>
          <span className="font-bold font-mono text-slate-200">{stats.onlineLinks} OK</span>
          {stats.degradedLinks > 0 && (
            <span className="font-bold font-mono text-amber-400">• {stats.degradedLinks} Degradasi</span>
          )}
          {stats.offlineLinks > 0 && (
            <span className="font-bold font-mono text-rose-400">• {stats.offlineLinks} Putus</span>
          )}
        </button>

        {/* Optical SFP Alert Pill */}
        <button
          type="button"
          onClick={() => stats.worstOptical?.node && onFocusDevice?.(stats.worstOptical.node)}
          disabled={!stats.worstOptical?.node}
          title={
            stats.worstOptical
              ? `Redaman terendah: ${stats.worstOptical.node.data?.sysName || ''} ${stats.worstOptical.portName} (${stats.worstOptical.rxPower} dBm)`
              : 'Belum ada sensor optik SFP terdeteksi'
          }
          className={`flex items-center gap-2 px-2.5 py-1 rounded-lg border text-xs transition shrink-0 ${
            stats.opticalAlertCount > 0
              ? 'bg-orange-950/40 border-orange-500/40 text-orange-200 hover:bg-orange-900/50 cursor-pointer'
              : 'bg-slate-900/90 border-slate-800 text-slate-300 hover:bg-slate-800/80'
          }`}
        >
          {stats.opticalAlertCount > 0 ? (
            <AlertTriangle size={13} className="text-orange-400 shrink-0" />
          ) : (
            <Radio size={13} className="text-teal-400 shrink-0" />
          )}
          <span className="text-slate-400">Optik:</span>
          {stats.opticalAlertCount > 0 ? (
            <span className="font-bold font-mono text-orange-300">
              {stats.opticalAlertCount} Alert ({stats.worstOptical?.rxPower} dBm)
            </span>
          ) : (
            <span className="font-mono text-slate-200">
              {stats.opticalTotal} SFP Normal
            </span>
          )}
        </button>

        {/* Peak Traffic & Utilization Pill */}
        <button
          type="button"
          onClick={() => {
            if (!showTrafficHeatmap && onToggleTrafficHeatmap) {
              onToggleTrafficHeatmap();
            } else if (stats.peakEdge && onSelectEdge) {
              onSelectEdge(stats.peakEdge);
            }
          }}
          title={
            stats.peakEdge
              ? `Peak utilisasi ${stats.peakUtil.toFixed(1)}% (${stats.peakEdge.data?.traffic?.trafficLabel || ''}). Klik untuk ${showTrafficHeatmap ? 'inspeksi link' : 'aktifkan Heatmap'}.`
              : 'Klik untuk toggle Bandwidth Heatmap'
          }
          className={`flex items-center gap-2 px-2.5 py-1 rounded-lg border text-xs transition shrink-0 cursor-pointer ${
            showTrafficHeatmap
              ? 'bg-cyan-950/50 border-cyan-500/50 text-cyan-100 hover:bg-cyan-900/50'
              : 'bg-slate-900/90 border-slate-800 text-slate-300 hover:bg-slate-800/80'
          }`}
        >
          <Gauge size={13} className={stats.peakUtil >= 80 ? 'text-rose-400' : stats.peakUtil >= 50 ? 'text-amber-400' : 'text-cyan-400'} />
          <span className="text-slate-400">Peak:</span>
          <span className={`font-bold font-mono ${stats.peakUtil >= 80 ? 'text-rose-400' : stats.peakUtil >= 50 ? 'text-amber-300' : 'text-cyan-300'}`}>
            {stats.peakRateBps > 0 ? `${formatBps(stats.peakRateBps)} (${stats.peakUtil.toFixed(1)}%)` : `${stats.peakUtil.toFixed(1)}%`}
          </span>
          {stats.totalTrafficBps > 0 && (
            <span className="hidden xl:inline text-[11px] text-slate-400 font-mono">
              • Σ {formatBps(stats.totalTrafficBps)}
            </span>
          )}
        </button>

        {/* Ring & Suspect Loop Pill */}
        {onOpenLoopDetector && loopAnalysis && (
          <button
            type="button"
            onClick={onOpenLoopDetector}
            title="Klik untuk membuka Detektor Ring Topologi & Suspect Loop"
            className={`flex items-center gap-1.5 px-2.5 py-1 rounded-lg border text-xs transition shrink-0 cursor-pointer ${
              loopAnalysis.suspectLoopCount > 0
                ? 'bg-rose-950/50 border-rose-500/50 text-rose-200 hover:bg-rose-900/50'
                : 'bg-slate-900/90 border-slate-800 text-slate-300 hover:border-cyan-500/40'
            }`}
          >
            <Repeat size={13} className={loopAnalysis.suspectLoopCount > 0 ? 'text-rose-400' : 'text-cyan-400'} />
            <span className="text-slate-400">Loop:</span>
            {loopAnalysis.suspectLoopCount > 0 ? (
              <span className="font-bold font-mono text-rose-300">
                {loopAnalysis.suspectLoopCount} Suspect
              </span>
            ) : (
              <span className="font-mono text-slate-200">
                {loopAnalysis.redundantRingCount} Ring
              </span>
            )}
          </button>
        )}

        {/* POP / Area Quick Filter Pills */}
        {stats.popList.length > 0 && onSelectPop && (
          <div className="flex items-center gap-1 pl-1 border-l border-slate-800 shrink-0">
            {stats.popList.map(([popName, count]) => {
              const active = selectedPop === popName;
              return (
                <button
                  key={popName}
                  type="button"
                  onClick={() => onSelectPop(popName)}
                  className={`px-2 py-1 rounded-lg border text-[11px] font-semibold transition shrink-0 ${
                    active
                      ? 'bg-cyan-500/25 border-cyan-400 text-cyan-100'
                      : 'bg-slate-900 border-slate-800 text-slate-300 hover:border-cyan-500/40'
                  }`}
                  title={`Filter / sorot area ${popName}`}
                >
                  {popName} ({count})
                </button>
              );
            })}
          </div>
        )}
      </div>

      {/* Right Workspace Badge, Watchlist Shortcuts & Collapse */}
      <div className="flex items-center gap-2 shrink-0">
        {onOpenWatchlist && (
          <div className="flex items-center gap-1">
            <button
              type="button"
              onClick={() => onOpenWatchlist('optical')}
              className="px-2 py-1 rounded-lg bg-slate-900 hover:bg-orange-950/50 border border-slate-800 hover:border-orange-500/40 text-[11px] font-semibold text-orange-300 flex items-center gap-1 transition"
              title="Buka Quick Drawer SFP / DOM Watchlist"
            >
              <Radio size={11} />
              <span className="hidden xl:inline">Watchlist</span>
            </button>
            <button
              type="button"
              onClick={() => onOpenWatchlist('traffic')}
              className="px-2 py-1 rounded-lg bg-slate-900 hover:bg-cyan-950/50 border border-slate-800 hover:border-cyan-500/40 text-[11px] font-semibold text-cyan-300 flex items-center gap-1 transition"
              title="Buka Quick Drawer Top Traffic"
            >
              <Activity size={11} />
              <span className="hidden xl:inline">Traffic</span>
            </button>
          </div>
        )}
        <button
          type="button"
          onClick={() => setCollapsed(true)}
          className="p-1 rounded-md text-slate-400 hover:text-slate-200 hover:bg-slate-800 transition"
          title="Sembunyikan KPI Bar"
        >
          <ChevronUp size={14} />
        </button>
      </div>
    </div>
  );
};
