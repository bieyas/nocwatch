import React, { useState } from 'react';
import {
  Route,
  X,
  Globe,
  ArrowRight,
  WifiOff,
  RotateCcw,
  CheckCircle2,
  AlertTriangle,
  Table2
} from 'lucide-react';

export const PacketPathPanel = ({
  trace,
  simulatedDownEdgeIds = new Set(),
  onToggleCutEdge,
  onResetCuts,
  onClose
}) => {
  const [showTable, setShowTable] = useState(false);

  if (!trace) return null;

  const {
    targetNode,
    sourceType,
    primaryPath,
    failoverPath,
    hasSimulatedCuts,
    isRerouted,
    isBlackout
  } = trace;

  const activeDisplayPath = hasSimulatedCuts ? failoverPath : primaryPath;
  const targetName = targetNode?.data?.sysName || targetNode?.data?.label || trace.targetNodeId;

  return (
    <div className="fixed bottom-5 left-1/2 -translate-x-1/2 z-40 w-[96%] max-w-4xl bg-slate-900/95 border-2 border-emerald-500/75 rounded-2xl shadow-2xl backdrop-blur-md text-xs text-slate-100 overflow-hidden animate-in slide-in-from-bottom duration-150">
      {/* Header */}
      <div className="px-4 py-2.5 bg-emerald-950/40 border-b border-emerald-800/50 flex items-center justify-between gap-2 flex-wrap">
        <div className="flex items-center gap-2 min-w-0">
          <Route size={16} className="text-emerald-400 shrink-0" />
          <span className="font-bold text-sm text-white truncate">
            Alur Paket Internet → {targetName}
          </span>
          <span className="px-2 py-0.5 rounded-full text-[10px] font-semibold bg-slate-800 text-slate-300 border border-slate-700">
            {sourceType === 'internetCloud'
              ? 'Sumber: Cloud Internet'
              : sourceType === 'bgpGateway'
              ? 'Sumber: BGP Gateway'
              : 'Sumber: Core Router'}
          </span>

          {isBlackout ? (
            <span className="px-2 py-0.5 rounded-full text-[10px] font-bold bg-rose-950 text-rose-200 border border-rose-500 flex items-center gap-1">
              <WifiOff size={11} /> PUTUS TOTAL (No Route)
            </span>
          ) : isRerouted ? (
            <span className="px-2 py-0.5 rounded-full text-[10px] font-bold bg-amber-950 text-amber-200 border border-amber-500 flex items-center gap-1">
              <AlertTriangle size={11} /> FAILOVER ({failoverPath.hops.length - 1} Hop)
            </span>
          ) : activeDisplayPath ? (
            <span className="px-2 py-0.5 rounded-full text-[10px] font-bold bg-emerald-950 text-emerald-200 border border-emerald-500 flex items-center gap-1">
              <CheckCircle2 size={11} /> Jalur Aktif ({activeDisplayPath.hops.length - 1} Hop)
            </span>
          ) : null}
        </div>

        <div className="flex items-center gap-1.5 shrink-0">
          {(activeDisplayPath || primaryPath) && (
            <button
              type="button"
              onClick={() => setShowTable((prev) => !prev)}
              className={`flex items-center gap-1 px-2.5 py-1 rounded-lg border text-[11px] font-semibold transition-colors ${
                showTable
                  ? 'bg-cyan-500/20 text-cyan-200 border-cyan-500/50'
                  : 'bg-slate-800 hover:bg-slate-700 text-slate-300 border-slate-700'
              }`}
              title="Tampilkan rincian hop-by-hop dalam bentuk tabel"
            >
              <Table2 size={12} />
              <span>{showTable ? 'Tutup Tabel' : 'Tabel Hop'}</span>
            </button>
          )}
          {hasSimulatedCuts && (
            <button
              type="button"
              onClick={onResetCuts}
              className="flex items-center gap-1 px-2.5 py-1 rounded-lg bg-slate-800 hover:bg-slate-700 text-amber-300 border border-amber-700/60 text-[11px] font-semibold"
              title="Pulihkan semua kabel yang disimulasikan putus"
            >
              <RotateCcw size={12} />
              <span>Reset Putus ({simulatedDownEdgeIds.size})</span>
            </button>
          )}
          <button
            type="button"
            onClick={onClose}
            className="p-1.5 rounded-lg bg-slate-800 hover:bg-rose-950 text-slate-300 hover:text-rose-300 border border-slate-700"
            title="Tutup Tracer Alur Paket"
          >
            <X size={13} />
          </button>
        </div>
      </div>

      {/* Hop-by-Hop Breadcrumb */}
      <div className="p-3 bg-slate-950/70 space-y-2">
        {!primaryPath ? (
          <div className="text-center py-3 text-rose-300">
            Tidak ditemukan jalur fisik aktif dari sumber Internet/BGP ke <span className="font-bold">{targetName}</span>.
            {sourceType !== 'internetCloud' && (
              <span className="block text-[11px] text-slate-400 mt-1">
                Tip: Tambahkan node <strong>+ Internet</strong> dan hubungkan ke port VLAN uplink (mis. VLAN-META-DMT-2710 &amp; 1-VLAN-PTP-JKT-1558).
              </span>
            )}
          </div>
        ) : (
          <>
            <div className="flex items-center gap-1.5 flex-wrap">
              {(activeDisplayPath || primaryPath).hops.map((hop, idx) => {
                const nodeName = hop.node?.data?.sysName || hop.node?.data?.label || hop.nodeId;
                const edge = hop.edgeFromPrev;
                const isCut = edge && simulatedDownEdgeIds.has(edge.id);
                const bgpCount = hop.node?.data?.bgpPeers?.length || 0;

                return (
                  <React.Fragment key={`${hop.nodeId}-${idx}`}>
                    {edge && (
                      <div className="flex items-center gap-1">
                        <ArrowRight
                          size={13}
                          className={
                            isRerouted
                              ? 'text-amber-400 shrink-0'
                              : 'text-emerald-400 shrink-0'
                          }
                        />
                        <button
                          type="button"
                          onClick={() => onToggleCutEdge?.(edge.id)}
                          className={`px-2 py-0.5 rounded-full border text-[10px] font-mono transition-colors flex items-center gap-1 ${
                            isCut
                              ? 'bg-rose-950 text-rose-200 border-rose-500 line-through'
                              : isRerouted
                              ? 'bg-amber-950/70 hover:bg-rose-950/70 text-amber-200 border-amber-600/60'
                              : 'bg-slate-800 hover:bg-rose-950/70 text-cyan-200 border-slate-700 hover:border-rose-500/70'
                          }`}
                          title="Klik untuk simulasi putus kabel/uplink ini dan lihat pengalihan jalur"
                        >
                          <span>
                            {edge.data?.sourceLabel || 'port'} ↔ {edge.data?.targetLabel || 'port'}
                          </span>
                          <WifiOff size={9} className="text-rose-400 opacity-75" />
                        </button>
                        <ArrowRight
                          size={13}
                          className={
                            isRerouted
                              ? 'text-amber-400 shrink-0'
                              : 'text-emerald-400 shrink-0'
                          }
                        />
                      </div>
                    )}

                    <div
                      className={`px-2.5 py-1 rounded-xl border font-semibold flex items-center gap-1.5 ${
                        hop.node?.type === 'internetCloud'
                          ? 'bg-emerald-950/80 border-emerald-500/70 text-emerald-200'
                          : idx === (activeDisplayPath || primaryPath).hops.length - 1
                          ? 'bg-cyan-950/80 border-cyan-400/70 text-cyan-200'
                          : 'bg-slate-800/90 border-slate-700 text-white'
                      }`}
                    >
                      {hop.node?.type === 'internetCloud' && (
                        <Globe size={11} className="text-emerald-400 shrink-0" />
                      )}
                      <span>{nodeName}</span>
                      {bgpCount > 0 && (
                        <span className="text-[9px] px-1 rounded bg-emerald-500/20 text-emerald-300 border border-emerald-500/40 font-mono">
                          BGP
                        </span>
                      )}
                    </div>
                  </React.Fragment>
                );
              })}
            </div>

            <div className="text-[10px] text-slate-400 flex items-center justify-between flex-wrap gap-2 pt-1 border-t border-slate-800/80">
              <span>
                💡 Klik pill kabel di atas <strong>atau klik kabel di kanvas</strong> untuk simulasi putus &amp; lihat failover.
              </span>
              {isRerouted && primaryPath && (
                <span className="text-amber-300 font-semibold">
                  Jalur utama ({primaryPath.hops.length - 1} hop) terputus → Dialihkan ke jalur cadangan ({failoverPath.hops.length - 1} hop)
                </span>
              )}
            </div>

            {showTable && (
              <div className="mt-2 max-h-44 overflow-y-auto rounded-xl border border-slate-800 bg-slate-900/80">
                <table className="w-full text-left border-collapse text-[11px]">
                  <thead className="bg-slate-950/90 text-slate-400 uppercase text-[9px] tracking-wider sticky top-0">
                    <tr>
                      <th className="px-2.5 py-1.5">Hop</th>
                      <th className="px-2.5 py-1.5">Perangkat</th>
                      <th className="px-2.5 py-1.5">Role / POP</th>
                      <th className="px-2.5 py-1.5">Link &amp; Port Masuk</th>
                      <th className="px-2.5 py-1.5">Media / Status</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-slate-800/70">
                    {(activeDisplayPath || primaryPath).hops.map((hop, idx) => {
                      const nodeName = hop.node?.data?.sysName || hop.node?.data?.label || hop.nodeId;
                      const role = (hop.node?.data?.deviceRole || hop.node?.type || 'node').toUpperCase();
                      const pop = hop.node?.data?.popGroup || '';
                      const edge = hop.edgeFromPrev;
                      const hs = edge?.data?.healthStatus || 'online';
                      return (
                        <tr key={`row-${hop.nodeId}-${idx}`} className="hover:bg-slate-800/40">
                          <td className="px-2.5 py-1.5 font-mono text-slate-400">#{idx}</td>
                          <td className="px-2.5 py-1.5 font-semibold text-slate-100">{nodeName}</td>
                          <td className="px-2.5 py-1.5 text-slate-300">
                            <span className="font-mono text-[10px]">{role}</span>
                            {pop ? <span className="ml-1 text-cyan-300">• {pop}</span> : null}
                          </td>
                          <td className="px-2.5 py-1.5 font-mono text-cyan-300">
                            {edge ? `${edge.data?.sourceLabel || 'port'} ↔ ${edge.data?.targetLabel || 'port'}` : 'Origin'}
                          </td>
                          <td className="px-2.5 py-1.5">
                            {edge ? (
                              <span className={`px-1.5 py-0.5 rounded text-[9px] font-bold uppercase ${
                                hs === 'offline'
                                  ? 'bg-rose-950 text-rose-300'
                                  : hs === 'degraded'
                                  ? 'bg-amber-950 text-amber-300'
                                  : 'bg-emerald-950 text-emerald-300'
                              }`}>
                                {(edge.data?.mediaType || 'link').toUpperCase()} • {hs}
                              </span>
                            ) : (
                              <span className="text-slate-500">-</span>
                            )}
                          </td>
                        </tr>
                      );
                    })}
                  </tbody>
                </table>
              </div>
            )}
          </>
        )}
      </div>
    </div>
  );
};
