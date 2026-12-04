import React, { memo, useRef } from 'react';
import { 
  getSmoothStepPath, 
  getBezierPath,
  EdgeLabelRenderer,
  useInternalNode,
  useInternalNodes,
  useReactFlow
} from '@xyflow/react';
import { Radio, Zap, Cable, Wifi, AlertTriangle, WifiOff, Cloud } from 'lucide-react';
import { getDynamicEdgeAnchors } from '../utils/edgeGeometry';
import { computeObstacleFreePath, buildWaypointPath } from '../utils/edgeRouter';

export const NetworkEdge = memo(({
  id,
  source,
  target,
  sourceX,
  sourceY,
  targetX,
  targetY,
  sourcePosition,
  targetPosition,
  style = {},
  data = {},
  selected
}) => {
  const {
    protocol = 'LLDP',
    sourceLabel = 'port',
    targetLabel = 'port',
    isManual = false,
    vlans = [],
    isOptical = false,
    opticalData = null,
    mediaType = 'copper',
    metroProvider = '',
    circuitId = '',
    committedMbps = null,
    label = '',
    showManualLabel = false,
    showTrafficHeatmap = false,
    traffic = null,
    routingStyle = null,
    globalRoutingMode = 'orthogonal',
    waypoints = [],
    onUpdateWaypoints,
    healthStatus = 'online', // 'online' | 'degraded' | 'offline' | 'admin_down'
    healthSummary = '',
    parallelIndex = 0,
    parallelTotal = 1,
    corridorCenterX = null,
    corridorOffsetX = 0,
    cBracketOffset = 32,
    isDimmed = false,
    isHighlighted = false,
    traceRole = null,
    onSelect
  } = data;

  const sourceNode = useInternalNode(source);
  const targetNode = useInternalNode(target);
  const internalNodes = useInternalNodes();
  const { screenToFlowPosition } = useReactFlow();
  const latestWaypointsRef = useRef(waypoints);
  latestWaypointsRef.current = waypoints;

  // Dynamically pick closest left/right side of each node so cables never wrap awkwardly
  const { sx, sy, sPos, tx, ty, tPos } = getDynamicEdgeAnchors({
    sourceNode,
    targetNode,
    internalNodes,
    fallbackSourceX: sourceX,
    fallbackSourceY: sourceY,
    fallbackSourcePos: sourcePosition,
    fallbackTargetX: targetX,
    fallbackTargetY: targetY,
    fallbackTargetPos: targetPosition
  });

  // Calculate curvature and offset if there are multiple parallel edges between the same devices
  const offsetDistance = parallelTotal > 1 ? (parallelIndex - (parallelTotal - 1) / 2) * 28 : 0;
  const effectiveRouting = routingStyle || globalRoutingMode || 'orthogonal';

  // Priority: 1. Custom Waypoints -> 2. Obstacle-Aware Detour -> 3. Standard Bezier/SmoothStep
  const customWaypointPath =
    waypoints && waypoints.length > 0
      ? buildWaypointPath({
          sx,
          sy,
          sPos,
          tx,
          ty,
          tPos,
          waypoints,
          offsetDistance,
          routingMode: effectiveRouting
        })
      : null;

  const obstacleAvoided = customWaypointPath
    ? null
    : computeObstacleFreePath({
        sx,
        sy,
        sPos,
        tx,
        ty,
        tPos,
        sourceId: source,
        targetId: target,
        internalNodes,
        offsetDistance,
        corridorOffsetX,
        routingMode: effectiveRouting
      });

  const routed = customWaypointPath || obstacleAvoided;

  const [edgePath, labelX, labelY] = routed
    ? [routed.path, routed.labelX, routed.labelY]
    : effectiveRouting === 'curve'
    ? getBezierPath({
        sourceX: sx,
        sourceY: sy + offsetDistance,
        sourcePosition: sPos,
        targetX: tx,
        targetY: ty + offsetDistance,
        targetPosition: tPos,
        curvature: 0.32
      })
    : getSmoothStepPath({
        sourceX: sx,
        sourceY: sy + offsetDistance,
        sourcePosition: sPos,
        targetX: tx,
        targetY: ty + offsetDistance,
        targetPosition: tPos,
        borderRadius: 16,
        centerX: corridorCenterX ?? undefined,
        offset: sPos === tPos ? cBracketOffset + Math.abs(offsetDistance) : 24 + Math.abs(offsetDistance)
      });

  // Determine media + health styling
  let strokeColor = '#3b82f6'; // default blue
  let glowColor = 'rgba(59, 130, 246, 0.4)';

  if (healthStatus === 'offline') {
    strokeColor = '#f43f5e'; // Rose Red for Cut / Offline
    glowColor = 'rgba(244, 63, 94, 0.7)';
  } else if (healthStatus === 'degraded') {
    strokeColor = '#f97316'; // Orange for Degraded (weak dBm / CRC / speed drop)
    glowColor = 'rgba(249, 115, 22, 0.6)';
  } else if (healthStatus === 'admin_down') {
    strokeColor = '#475569'; // Slate for Admin Down
    glowColor = 'rgba(71, 85, 105, 0.3)';
  } else if (showTrafficHeatmap && traffic) {
    if (traffic.trafficTier === 'saturated') {
      strokeColor = '#ec4899'; // Pink/Magenta >= 90%
      glowColor = 'rgba(236, 72, 153, 0.7)';
    } else if (traffic.trafficTier === 'high') {
      strokeColor = '#f97316'; // Orange 70-89%
      glowColor = 'rgba(249, 115, 22, 0.6)';
    } else if (traffic.trafficTier === 'moderate') {
      strokeColor = '#eab308'; // Yellow 40-69%
      glowColor = 'rgba(234, 179, 8, 0.5)';
    } else {
      strokeColor = '#10b981'; // Emerald < 40%
      glowColor = 'rgba(16, 185, 129, 0.4)';
    }
  } else if (mediaType === 'metro-e') {
    strokeColor = '#38bdf8'; // Sky Blue for Metro-E Partner Circuits
    glowColor = 'rgba(56, 189, 248, 0.55)';
  } else if (mediaType === 'wireless') {
    strokeColor = '#a855f7'; // Purple for Wireless/Radio links
    glowColor = 'rgba(168, 85, 247, 0.5)';
  } else if (isOptical || mediaType === 'fiber') {
    strokeColor = '#f59e0b'; // Amber / Yellow for Optical Fiber
    glowColor = 'rgba(245, 158, 11, 0.5)';
  } else if (protocol === 'lldp' || protocol === 'mndp') {
    strokeColor = '#10b981'; // Emerald for auto-discovered trunks
    glowColor = 'rgba(16, 185, 129, 0.5)';
  }

  const isEdgeActive = isHighlighted || selected;

  // Active / Selected / Packet Trace overrides
  if (traceRole === 'cut') {
    strokeColor = '#f43f5e';
    glowColor = 'rgba(244, 63, 94, 0.8)';
  } else if (traceRole === 'failover') {
    strokeColor = '#f59e0b';
    glowColor = 'rgba(245, 158, 11, 0.8)';
  } else if (traceRole === 'primary') {
    strokeColor = '#10b981';
    glowColor = 'rgba(16, 185, 129, 0.85)';
  } else if (isEdgeActive) {
    strokeColor = '#06b6d4'; // Bright Neon Cyan
    glowColor = 'rgba(6, 182, 212, 0.8)';
  }

  const isHealthyFlow = healthStatus === 'online' || healthStatus === 'degraded';
  const strokeWidth = traceRole
    ? 5
    : isEdgeActive
    ? 4
    : healthStatus === 'offline' || healthStatus === 'degraded'
    ? 3
    : showTrafficHeatmap && traffic
    ? traffic.trafficTier === 'saturated'
      ? 4.2
      : traffic.trafficTier === 'high'
      ? 3.6
      : traffic.trafficTier === 'moderate'
      ? 3.0
      : 2.2
    : isOptical
    ? 2.8
    : 2.2;

  const dashPattern =
    healthStatus === 'offline'
      ? '6,5'
      : healthStatus === 'admin_down'
      ? '4,4'
      : mediaType === 'metro-e'
      ? '10,4,3,4'
      : mediaType === 'wireless'
      ? '3,5'
      : isManual
      ? '7,4'
      : undefined;

  const showAlertPill = !isEdgeActive && !isDimmed && (healthStatus === 'offline' || healthStatus === 'degraded');
  const showTrafficPill =
    !isEdgeActive &&
    !showAlertPill &&
    !isDimmed &&
    showTrafficHeatmap &&
    traffic?.trafficLabel &&
    (traffic?.utilizationPct >= 1 || (traffic?.peakBps ?? traffic?.maxBps ?? 0) > 0);
  const showMetroPill = !isEdgeActive && !showAlertPill && !showTrafficPill && !isDimmed && mediaType === 'metro-e';
  const showCustomPill = !isEdgeActive && !showAlertPill && !showTrafficPill && !showMetroPill && !isDimmed && isManual && showManualLabel && label;

  const handleClick = (e) => {
    e.stopPropagation();
    if (onSelect) {
      onSelect(id);
    }
  };

  const handleDoubleClick = (e) => {
    e.stopPropagation();
    if (!onUpdateWaypoints) return;
    if (onSelect) onSelect(id);
    const flowPt = screenToFlowPosition({ x: e.clientX, y: e.clientY });
    const next = [...(waypoints || []), { x: Math.round(flowPt.x), y: Math.round(flowPt.y) }];
    onUpdateWaypoints(id, next, true);
  };

  const handleWaypointMouseDown = (idx, e) => {
    e.stopPropagation();
    e.preventDefault();
    if (!onUpdateWaypoints) return;

    const onMouseMove = (moveEvt) => {
      const flowPt = screenToFlowPosition({ x: moveEvt.clientX, y: moveEvt.clientY });
      const next = (latestWaypointsRef.current || []).map((wp, i) =>
        i === idx ? { x: Math.round(flowPt.x), y: Math.round(flowPt.y) } : wp
      );
      latestWaypointsRef.current = next;
      onUpdateWaypoints(id, next, false);
    };

    const onMouseUp = () => {
      window.removeEventListener('mousemove', onMouseMove);
      window.removeEventListener('mouseup', onMouseUp);
      onUpdateWaypoints(id, latestWaypointsRef.current || [], true);
    };

    window.addEventListener('mousemove', onMouseMove);
    window.addEventListener('mouseup', onMouseUp);
  };

  const handleDeleteWaypoint = (idx, e) => {
    e.stopPropagation();
    e.preventDefault();
    if (!onUpdateWaypoints) return;
    const next = (waypoints || []).filter((_, i) => i !== idx);
    onUpdateWaypoints(id, next, true);
  };

  return (
    <>
      {/* Invisible wider interaction path for effortless mouse clicking without jitter */}
      <path
        d={edgePath}
        fill="none"
        stroke="transparent"
        strokeWidth={24}
        className="cursor-pointer"
        onClick={handleClick}
        onDoubleClick={handleDoubleClick}
      />

      {/* Outer Glow Path when selected, active, offline, or degraded */}
      {(isEdgeActive || healthStatus === 'offline' || healthStatus === 'degraded') && !isDimmed && (
        <path
          d={edgePath}
          fill="none"
          stroke={strokeColor}
          strokeWidth={strokeWidth + 5}
          strokeOpacity={isEdgeActive ? 0.45 : 0.25}
          className="transition-all duration-300 pointer-events-none"
          style={{ filter: 'blur(4px)' }}
        />
      )}

      {/* Main Visible Cable Path */}
      <path
        id={id}
        d={edgePath}
        fill="none"
        stroke={isDimmed ? '#334155' : strokeColor}
        strokeWidth={isDimmed ? 1.2 : strokeWidth}
        strokeDasharray={dashPattern}
        strokeOpacity={isDimmed ? 0.15 : healthStatus === 'admin_down' ? 0.55 : 1}
        className={`transition-all duration-300 cursor-pointer ${!isDimmed && isHealthyFlow ? 'animated-cable' : ''}`}
        style={{
          ...style,
          filter: !isDimmed && (isEdgeActive || healthStatus === 'offline') ? `drop-shadow(0 0 8px ${glowColor})` : undefined
        }}
        onClick={handleClick}
      />

      {/* Compact Alert Pill when cable is Offline or Degraded */}
      {showAlertPill && (
        <EdgeLabelRenderer>
          <div
            style={{
              position: 'absolute',
              transform: `translate(-50%, -50%) translate(${labelX}px,${labelY}px)`,
              pointerEvents: 'all'
            }}
            onClick={handleClick}
            className="z-20 cursor-pointer select-none"
            title={healthSummary || 'Klik untuk melihat detail gangguan kabel'}
          >
            <div
              className={`flex items-center gap-1 px-2 py-0.5 rounded-full text-[10px] font-bold border shadow-lg backdrop-blur transition-transform hover:scale-105 ${
                healthStatus === 'offline'
                  ? 'bg-rose-950/95 border-rose-500 text-rose-200 shadow-rose-500/30'
                  : 'bg-amber-950/95 border-orange-500 text-amber-200 shadow-orange-500/30'
              }`}
            >
              {healthStatus === 'offline' ? (
                <>
                  <WifiOff size={10} className="text-rose-400 shrink-0" />
                  <span>PUTUS</span>
                </>
              ) : (
                <>
                  <AlertTriangle size={10} className="text-orange-400 shrink-0" />
                  <span>
                    {opticalData?.rxPower != null && opticalData.rxPower !== 0 && opticalData.rxPower < -20
                      ? `${opticalData.rxPower} dBm`
                      : 'DEGRADASI'}
                  </span>
                </>
              )}
            </div>
          </div>
        </EdgeLabelRenderer>
      )}

      {/* Compact Traffic Utilization Pill in Heatmap Mode */}
      {showTrafficPill && (
        <EdgeLabelRenderer>
          <div
            style={{
              position: 'absolute',
              transform: `translate(-50%, -50%) translate(${labelX}px,${labelY}px)`,
              pointerEvents: 'all'
            }}
            onClick={handleClick}
            className="z-20 cursor-pointer select-none"
            title={`Utilisasi kapasitas: ${traffic.utilizationPct}%`}
          >
            <div
              className={`px-2 py-0.5 rounded-full text-[10px] font-mono font-bold border shadow-md backdrop-blur ${
                traffic.trafficTier === 'saturated'
                  ? 'bg-pink-950/95 border-pink-500 text-pink-200'
                  : traffic.trafficTier === 'high'
                  ? 'bg-orange-950/95 border-orange-500 text-orange-200'
                  : traffic.trafficTier === 'moderate'
                  ? 'bg-yellow-950/95 border-yellow-500 text-yellow-200'
                  : 'bg-slate-900/90 border-emerald-700/80 text-emerald-300'
              }`}
            >
              {traffic.trafficLabel}
            </div>
          </div>
        </EdgeLabelRenderer>
      )}

      {/* Metro-E Partner Pill */}
      {showMetroPill && (
        <EdgeLabelRenderer>
          <div
            style={{
              position: 'absolute',
              transform: `translate(-50%, -50%) translate(${labelX}px,${labelY}px)`,
              pointerEvents: 'all'
            }}
            onClick={handleClick}
            className="z-20 cursor-pointer select-none"
            title={`Metro-E${metroProvider ? ` • ${metroProvider}` : ''}${circuitId ? ` (${circuitId})` : ''}`}
          >
            <div className="flex items-center gap-1 px-2 py-0.5 rounded-full text-[10px] font-semibold border shadow-md backdrop-blur bg-sky-950/90 border-sky-400/60 text-sky-200 hover:border-cyan-300">
              <Cloud size={10} className="text-sky-400 shrink-0" />
              <span className="truncate max-w-[150px]">
                Metro-E{metroProvider ? ` · ${metroProvider}` : ''}{committedMbps ? ` (${committedMbps >= 1000 ? `${committedMbps / 1000}G` : `${committedMbps}M`})` : ''}
              </span>
            </div>
          </div>
        </EdgeLabelRenderer>
      )}

      {/* Subtle Label Pill in Manual Layer when custom label is defined */}
      {showCustomPill && (
        <EdgeLabelRenderer>
          <div
            style={{
              position: 'absolute',
              transform: `translate(-50%, -50%) translate(${labelX}px,${labelY}px)`,
              pointerEvents: 'all'
            }}
            onClick={handleClick}
            className="z-20 cursor-pointer select-none"
            title={`${label} (${sourceLabel} ↔ ${targetLabel})`}
          >
            <div className="flex items-center gap-1 px-2 py-0.5 rounded-full text-[10px] font-semibold border shadow-md backdrop-blur bg-slate-900/90 border-slate-700 text-slate-200 hover:border-cyan-400">
              {mediaType === 'wireless' ? (
                <Wifi size={10} className="text-purple-400 shrink-0" />
              ) : isOptical ? (
                <Radio size={10} className="text-amber-400 shrink-0" />
              ) : (
                <Cable size={10} className="text-blue-400 shrink-0" />
              )}
              <span className="truncate max-w-[140px]">{label}</span>
            </div>
          </div>
        </EdgeLabelRenderer>
      )}

      {/* Draggable Custom Waypoint Handles when edge is active/selected */}
      {isEdgeActive && !isDimmed && waypoints && waypoints.length > 0 && (
        <EdgeLabelRenderer>
          {waypoints.map((wp, idx) => (
            <div
              key={`${id}-wp-${idx}`}
              style={{
                position: 'absolute',
                transform: `translate(-50%, -50%) translate(${wp.x}px, ${wp.y}px)`,
                pointerEvents: 'all'
              }}
              onMouseDown={(e) => handleWaypointMouseDown(idx, e)}
              onDoubleClick={(e) => handleDeleteWaypoint(idx, e)}
              onContextMenu={(e) => handleDeleteWaypoint(idx, e)}
              className="z-40 w-4 h-4 rounded-full bg-cyan-400 border-2 border-slate-950 shadow-[0_0_10px_#06b6d4] cursor-grab active:cursor-grabbing hover:scale-125 transition-transform flex items-center justify-center"
              title="Geser titik tekukan • Klik 2x / klik kanan untuk hapus"
            >
              <span className="w-1.5 h-1.5 rounded-full bg-slate-950 pointer-events-none" />
            </div>
          ))}
        </EdgeLabelRenderer>
      )}

      {/* Floating Center Edge Pill - Shown when active/selected */}
      {isEdgeActive && (
        <EdgeLabelRenderer>
          <div
            style={{
              position: 'absolute',
              transform: `translate(-50%, -50%) translate(${labelX}px,${labelY}px)`,
              pointerEvents: 'all'
            }}
            onClick={handleClick}
            className="z-30 cursor-pointer select-none animate-in fade-in zoom-in-95 duration-150"
            title="Klik untuk melihat detail & telemetri kabel ini"
          >
            <div
              className="flex items-center gap-1.5 px-3 py-1.5 rounded-full text-[11px] font-mono font-bold border shadow-2xl backdrop-blur transition-all duration-200 bg-slate-900 border-cyan-400 text-cyan-300 shadow-cyan-500/40 ring-2 ring-cyan-500/60"
            >
              {healthStatus === 'offline' ? (
                <WifiOff size={12} className="text-rose-400 shrink-0" />
              ) : healthStatus === 'degraded' ? (
                <AlertTriangle size={12} className="text-orange-400 shrink-0" />
              ) : mediaType === 'metro-e' ? (
                <Cloud size={12} className="text-sky-400 shrink-0" />
              ) : mediaType === 'wireless' ? (
                <Wifi size={12} className="text-purple-400 shrink-0" />
              ) : isOptical ? (
                <Radio size={12} className="text-amber-400 shrink-0" />
              ) : isManual ? (
                <Cable size={12} className="text-blue-400 shrink-0" />
              ) : (
                <Zap size={12} className="text-emerald-400 shrink-0" />
              )}

              <span className="truncate max-w-[220px]">
                {label ? `${label} · ` : ''}{sourceLabel} ↔ {targetLabel}
              </span>

              {healthStatus === 'offline' && (
                <span className="text-[9px] px-1.5 py-0.5 rounded font-bold bg-rose-950 text-rose-300 border border-rose-700">
                  PUTUS
                </span>
              )}
              {healthStatus === 'degraded' && (
                <span className="text-[9px] px-1.5 py-0.5 rounded font-bold bg-amber-950 text-orange-300 border border-orange-700">
                  DEGRADASI
                </span>
              )}

              {opticalData?.rxPower != null && opticalData.rxPower !== 0 && (
                <span className={`text-[9px] px-1.5 py-0.5 rounded font-semibold ${
                  opticalData.opticalStatus === 'critical' ? 'bg-rose-950 text-rose-300 border border-rose-800' :
                  opticalData.opticalStatus === 'warning' ? 'bg-amber-950 text-amber-300 border border-amber-800' :
                  'bg-emerald-950 text-emerald-300 border border-emerald-800'
                }`}>
                  {opticalData.rxPower} dBm
                </span>
              )}
            </div>
          </div>
        </EdgeLabelRenderer>
      )}
    </>
  );
});
