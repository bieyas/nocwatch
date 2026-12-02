import React, { useState } from 'react';
import {
  AlertTriangle,
  WifiOff,
  ChevronDown,
  ChevronUp,
  CheckCircle2,
  ServerCrash,
  GitBranch,
  ArrowRight,
  Cloud
} from 'lucide-react';

export const CableAlertBanner = ({
  edges = [],
  nodes = [],
  onSelectEdge,
  onSelectDevice
}) => {
  const [expanded, setExpanded] = useState(false);

  const nodeNameMap = new Map();
  nodes.forEach((n) => {
    nodeNameMap.set(n.id, n.data?.sysName || n.data?.label || n.id);
  });

  // Collect offline & degraded edges (prioritize physical & manual links to avoid VLAN spam)
  const relevantEdges = edges.filter((e) => e.data?.isPhysicalLink !== false);
  const offlineEdges = relevantEdges.filter((e) => e.data?.healthStatus === 'offline');
  const degradedEdges = relevantEdges.filter((e) => e.data?.healthStatus === 'degraded');

  // Group affected Metro-E circuits by partner/provider (e.g. Bilqis)
  const affectedMetroPartners = new Map();
  [...offlineEdges, ...degradedEdges].forEach((e) => {
    if (e.data?.mediaType === 'metro-e' && e.data?.metroProvider) {
      const p = e.data.metroProvider;
      affectedMetroPartners.set(p, (affectedMetroPartners.get(p) || 0) + 1);
    }
  });

  // Collect offline infra devices (exclude ping probes)
  const downDevices = nodes.filter(
    (n) => n.type === 'deviceNode' && !n.data?.isPingProbe && n.data?.os !== 'ping' && n.data?.status !== 'up'
  );

  const totalAlerts = offlineEdges.length + degradedEdges.length + downDevices.length;

  if (totalAlerts === 0) {
    return (
      <div className="hidden sm:flex items-center gap-1.5 px-3 py-1.5 rounded-xl bg-emerald-950/75 border border-emerald-700/50 text-emerald-300 text-[11px] font-semibold backdrop-blur shadow-lg">
        <CheckCircle2 size={13} className="text-emerald-400 shrink-0" />
        <span>Semua Kabel Fisik Sehat ({relevantEdges.length})</span>
      </div>
    );
  }

  return (
    <div className="max-w-sm sm:max-w-md bg-slate-900/95 border border-slate-700/90 rounded-xl shadow-2xl backdrop-blur-md overflow-hidden text-xs">
      {/* Compact Header Pill */}
      <button
        type="button"
        onClick={() => setExpanded((prev) => !prev)}
        className="w-full px-3 py-2 flex items-center justify-between gap-2.5 hover:bg-slate-800/70 transition-colors text-left"
        title="Klik untuk melihat daftar kabel bermasalah & analisis induk"
      >
        <div className="flex items-center gap-2 flex-wrap">
          {offlineEdges.length > 0 && (
            <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-full bg-rose-950/90 text-rose-300 border border-rose-700/70 font-bold text-[11px]">
              <WifiOff size={11} className="text-rose-400" />
              {offlineEdges.length} Putus
            </span>
          )}
          {degradedEdges.length > 0 && (
            <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-full bg-amber-950/90 text-amber-300 border border-amber-700/70 font-bold text-[11px]">
              <AlertTriangle size={11} className="text-amber-400" />
              {degradedEdges.length} Degradasi
            </span>
          )}
          {downDevices.length > 0 && (
            <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-full bg-rose-900/40 text-rose-200 border border-rose-700/50 font-semibold text-[11px]">
              <ServerCrash size={11} className="text-rose-400" />
              {downDevices.length} Node Down
            </span>
          )}
          {Array.from(affectedMetroPartners.entries()).map(([provider, count]) => (
            <span key={provider} className="inline-flex items-center gap-1 px-2 py-0.5 rounded-full bg-sky-950/90 text-sky-300 border border-sky-600/60 font-semibold text-[11px]">
              <Cloud size={11} className="text-sky-400" />
              Mitra {provider} ({count})
            </span>
          ))}
        </div>

        <span className="text-slate-400 shrink-0">
          {expanded ? <ChevronUp size={14} /> : <ChevronDown size={14} />}
        </span>
      </button>

      {/* Expanded Incident List */}
      {expanded && (
        <div className="border-t border-slate-800 max-h-72 overflow-y-auto p-2 space-y-1.5 bg-slate-950/70">
          {/* Offline Cables */}
          {offlineEdges.map((edge) => {
            const srcName = nodeNameMap.get(edge.source) || edge.source;
            const tgtName = nodeNameMap.get(edge.target) || edge.target;
            return (
              <button
                key={edge.id}
                type="button"
                onClick={() => {
                  onSelectEdge?.(edge);
                  setExpanded(false);
                }}
                className="w-full p-2 rounded-lg bg-rose-950/35 hover:bg-rose-950/60 border border-rose-800/50 text-left transition-colors group"
              >
                <div className="flex items-center justify-between gap-2">
                  <span className="font-bold text-rose-200 truncate">
                    {srcName} ↔ {tgtName}
                  </span>
                  <span className="text-[9px] font-mono font-bold px-1.5 py-0.2 rounded bg-rose-900 text-rose-200 shrink-0">
                    PUTUS
                  </span>
                </div>
                <div className="text-[10px] text-rose-300/90 mt-0.5 flex items-center justify-between gap-2">
                  <span className="truncate">{edge.data?.healthSummary || 'Link Down'}</span>
                  <ArrowRight size={11} className="shrink-0 opacity-60 group-hover:opacity-100" />
                </div>
              </button>
            );
          })}

          {/* Degraded Cables */}
          {degradedEdges.map((edge) => {
            const srcName = nodeNameMap.get(edge.source) || edge.source;
            const tgtName = nodeNameMap.get(edge.target) || edge.target;
            return (
              <button
                key={edge.id}
                type="button"
                onClick={() => {
                  onSelectEdge?.(edge);
                  setExpanded(false);
                }}
                className="w-full p-2 rounded-lg bg-amber-950/35 hover:bg-amber-950/60 border border-amber-800/50 text-left transition-colors group"
              >
                <div className="flex items-center justify-between gap-2">
                  <span className="font-bold text-amber-200 truncate">
                    {srcName} ↔ {tgtName}
                  </span>
                  <span className="text-[9px] font-mono font-bold px-1.5 py-0.2 rounded bg-amber-900 text-amber-200 shrink-0">
                    DEGRADASI
                  </span>
                </div>
                <div className="text-[10px] text-amber-300/90 mt-0.5 flex items-center justify-between gap-2">
                  <span className="truncate">{edge.data?.healthSummary || 'Sinyal/Error Warning'}</span>
                  <ArrowRight size={11} className="shrink-0 opacity-60 group-hover:opacity-100" />
                </div>
              </button>
            );
          })}

          {/* Down Devices with Parent Dependency Root-Cause Analysis */}
          {downDevices.map((dev) => {
            const dep = dev.data?.dependencyInfo;
            const isIsolated = dep?.isDownstreamIsolated;
            const downstreamCount = dep?.downstreamCount || 0;
            return (
              <button
                key={dev.id}
                type="button"
                onClick={() => {
                  onSelectDevice?.(dev);
                  setExpanded(false);
                }}
                className="w-full p-2 rounded-lg bg-slate-900/90 hover:bg-slate-800 border border-slate-700/80 text-left transition-colors"
              >
                <div className="flex items-center justify-between gap-2">
                  <span className="font-bold text-white truncate">
                    {dev.data?.sysName || dev.id}
                  </span>
                  <span className={`text-[9px] font-mono font-bold px-1.5 py-0.2 rounded shrink-0 ${
                    isIsolated
                      ? 'bg-purple-950 text-purple-300 border border-purple-700'
                      : 'bg-rose-950 text-rose-300 border border-rose-700'
                  }`}>
                    {isIsolated ? 'TERISOLASI' : 'ROOT CAUSE'}
                  </span>
                </div>
                <div className="text-[10px] text-slate-400 mt-0.5 flex items-center gap-1">
                  <GitBranch size={10} className="shrink-0 text-cyan-400" />
                  {isIsolated ? (
                    <span className="truncate">Induk mati: {dep.rootCauseParentName}</span>
                  ) : downstreamCount > 0 ? (
                    <span>{downstreamCount} perangkat anak di bawahnya terdampak</span>
                  ) : (
                    <span>{dev.data?.ip} tidak merespons (induk sehat / top-level)</span>
                  )}
                </div>
              </button>
            );
          })}
        </div>
      )}
    </div>
  );
};
