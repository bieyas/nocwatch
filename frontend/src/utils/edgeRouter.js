import { Position } from '@xyflow/react';

/**
 * Check if an axis-aligned segment (x1,y1)-(x2,y2) intersects a box { left, right, top, bottom }.
 */
function segmentIntersectsBox(x1, y1, x2, y2, box) {
  const minX = Math.min(x1, x2);
  const maxX = Math.max(x1, x2);
  const minY = Math.min(y1, y2);
  const maxY = Math.max(y1, y2);

  // Strict interior overlap (touching boundary is allowed)
  return maxX > box.left && minX < box.right && maxY > box.top && minY < box.bottom;
}

/**
 * Liang-Barsky line-box intersection for general diagonal chords (used for Bezier curve check).
 */
function chordIntersectsBox(x1, y1, x2, y2, box) {
  const dx = x2 - x1;
  const dy = y2 - y1;
  let t0 = 0;
  let t1 = 1;

  const checks = [
    [-dx, x1 - box.left],
    [dx, box.right - x1],
    [-dy, y1 - box.top],
    [dy, box.bottom - y1]
  ];

  for (const [p, q] of checks) {
    if (p === 0) {
      if (q <= 0) return false;
    } else {
      const r = q / p;
      if (p < 0) {
        if (r > t1) return false;
        if (r > t0) t0 = r;
      } else {
        if (r < t0) return false;
        if (r < t1) t1 = r;
      }
    }
  }
  return t0 < t1;
}

/**
 * Remove collinear intermediate points to keep SVG paths minimal and crisp.
 */
function simplifyOrthogonalPoints(pts) {
  if (pts.length <= 2) return pts;
  const out = [pts[0]];
  for (let i = 1; i < pts.length - 1; i++) {
    const prev = out[out.length - 1];
    const curr = pts[i];
    const next = pts[i + 1];
    const sameX = Math.abs(prev.x - curr.x) < 0.5 && Math.abs(curr.x - next.x) < 0.5;
    const sameY = Math.abs(prev.y - curr.y) < 0.5 && Math.abs(curr.y - next.y) < 0.5;
    if (!sameX && !sameY) {
      out.push(curr);
    }
  }
  out.push(pts[pts.length - 1]);
  return out;
}

/**
 * Convert orthogonal polyline points into a smooth rounded SVG path (`Q` corners).
 */
export function pointsToRoundedSvgPath(points, borderRadius = 14) {
  const pts = simplifyOrthogonalPoints(points);
  if (pts.length < 2) return { path: '', labelX: 0, labelY: 0 };

  let d = `M ${pts[0].x} ${pts[0].y}`;
  for (let i = 1; i < pts.length - 1; i++) {
    const prev = pts[i - 1];
    const curr = pts[i];
    const next = pts[i + 1];

    const v1x = curr.x - prev.x;
    const v1y = curr.y - prev.y;
    const len1 = Math.hypot(v1x, v1y);

    const v2x = next.x - curr.x;
    const v2y = next.y - curr.y;
    const len2 = Math.hypot(v2x, v2y);

    if (len1 < 1 || len2 < 1) {
      d += ` L ${curr.x} ${curr.y}`;
      continue;
    }

    const r = Math.min(borderRadius, len1 / 2, len2 / 2);
    const p1x = curr.x - (v1x / len1) * r;
    const p1y = curr.y - (v1y / len1) * r;
    const p2x = curr.x + (v2x / len2) * r;
    const p2y = curr.y + (v2y / len2) * r;

    d += ` L ${p1x} ${p1y} Q ${curr.x} ${curr.y} ${p2x} ${p2y}`;
  }

  const last = pts[pts.length - 1];
  d += ` L ${last.x} ${last.y}`;

  const { labelX, labelY } = getPathMidpoint(pts);
  return { path: d, labelX, labelY };
}

/**
 * Convert polyline points into a smooth organic SVG curve (`Q` midpoint spline).
 */
export function pointsToSmoothCurvePath(points) {
  const pts = simplifyOrthogonalPoints(points);
  if (pts.length < 2) return { path: '', labelX: 0, labelY: 0 };
  if (pts.length === 2) {
    return {
      path: `M ${pts[0].x} ${pts[0].y} L ${pts[1].x} ${pts[1].y}`,
      labelX: (pts[0].x + pts[1].x) / 2,
      labelY: (pts[0].y + pts[1].y) / 2
    };
  }

  let d = `M ${pts[0].x} ${pts[0].y}`;
  for (let i = 1; i < pts.length - 1; i++) {
    const curr = pts[i];
    const next = pts[i + 1];
    const midX = (curr.x + next.x) / 2;
    const midY = (curr.y + next.y) / 2;
    d += ` Q ${curr.x} ${curr.y} ${midX} ${midY}`;
  }
  const last = pts[pts.length - 1];
  d += ` L ${last.x} ${last.y}`;

  const { labelX, labelY } = getPathMidpoint(pts);
  return { path: d, labelX, labelY };
}

/**
 * Find midpoint along the longest segment (ideal placement for edge pills).
 */
function getPathMidpoint(pts) {
  let bestLen = -1;
  let labelX = (pts[0].x + pts[pts.length - 1].x) / 2;
  let labelY = (pts[0].y + pts[pts.length - 1].y) / 2;

  for (let i = 0; i < pts.length - 1; i++) {
    const len = Math.hypot(pts[i + 1].x - pts[i].x, pts[i + 1].y - pts[i].y);
    if (len > bestLen) {
      bestLen = len;
      labelX = (pts[i].x + pts[i + 1].x) / 2;
      labelY = (pts[i].y + pts[i + 1].y) / 2;
    }
  }
  return { labelX, labelY };
}

/**
 * Deduplicate sorted numeric coordinates within a small tolerance.
 */
function uniqueSorted(arr, tol = 4) {
  const sorted = [...arr].sort((a, b) => a - b);
  const res = [];
  for (const val of sorted) {
    if (res.length === 0 || Math.abs(val - res[res.length - 1]) > tol) {
      res.push(val);
    }
  }
  return res;
}

/**
 * Compute an obstacle-free path if any non-endpoint node blocks the direct route.
 * Returns `{ path, labelX, labelY }` if detour is needed, or `null` if path is clear.
 */
export function computeObstacleFreePath({
  sx,
  sy,
  sPos,
  tx,
  ty,
  tPos,
  sourceId,
  targetId,
  internalNodes = [],
  offsetDistance = 0,
  corridorOffsetX = 0,
  routingMode = 'orthogonal'
}) {
  if (!internalNodes || internalNodes.length <= 2) return null;

  const padding = 22;
  const stub = 26 + Math.abs(offsetDistance) * 0.5;
  const startX = sPos === Position.Right ? sx + stub : sx - stub;
  const endX = tPos === Position.Right ? tx + stub : tx - stub;
  const adjSy = sy + offsetDistance;
  const adjTy = ty + offsetDistance;

  // Build bounding boxes of all potential obstacle nodes (excluding source & target)
  const allBoxes = [];
  for (const n of internalNodes) {
    if (n.id === sourceId || n.id === targetId) continue;
    const pos = n.internals?.positionAbsolute || n.position;
    if (!pos) continue;
    const w = n.measured?.width || 352;
    const h = n.measured?.height || 120;
    allBoxes.push({
      left: pos.x - padding,
      right: pos.x + w + padding,
      top: pos.y - padding,
      bottom: pos.y + h + padding
    });
  }

  if (allBoxes.length === 0) return null;

  // 1. Check if standard path is already completely obstacle-free
  if (routingMode === 'curve') {
    const blocked = allBoxes.some((box) => chordIntersectsBox(startX, adjSy, endX, adjTy, box));
    if (!blocked) return null;
  } else {
    const minX = Math.min(startX, endX);
    const maxX = Math.max(startX, endX);
    const midX = Math.max(minX, Math.min(maxX, (startX + endX) / 2 + corridorOffsetX));
    const segs =
      sPos === tPos
        ? [
            [startX, adjSy, sPos === Position.Right ? Math.max(startX, endX) : Math.min(startX, endX), adjSy],
            [sPos === Position.Right ? Math.max(startX, endX) : Math.min(startX, endX), adjSy, sPos === Position.Right ? Math.max(startX, endX) : Math.min(startX, endX), adjTy],
            [sPos === Position.Right ? Math.max(startX, endX) : Math.min(startX, endX), adjTy, endX, adjTy]
          ]
        : [
            [startX, adjSy, midX, adjSy],
            [midX, adjSy, midX, adjTy],
            [midX, adjTy, endX, adjTy]
          ];

    const blocked = segs.some(([x1, y1, x2, y2]) =>
      allBoxes.some((box) => segmentIntersectsBox(x1, y1, x2, y2, box))
    );
    if (!blocked) return null;
  }

  // 2. Filter to obstacles inside an expanded search corridor
  const margin = 260;
  const regionLeft = Math.min(startX, endX) - margin;
  const regionRight = Math.max(startX, endX) + margin;
  const regionTop = Math.min(adjSy, adjTy) - margin;
  const regionBottom = Math.max(adjSy, adjTy) + margin;

  const boxes = allBoxes.filter(
    (b) => b.right >= regionLeft && b.left <= regionRight && b.bottom >= regionTop && b.top <= regionBottom
  );

  if (boxes.length === 0) return null;

  // 3. Build orthogonal visibility grid (X & Y lines around obstacle corridors)
  const laneShift = offsetDistance * 0.45;
  const xsRaw = [startX, endX, (startX + endX) / 2];
  const ysRaw = [adjSy, adjTy];

  for (const b of boxes) {
    xsRaw.push(b.left + laneShift, b.right + laneShift);
    ysRaw.push(b.top + laneShift, b.bottom + laneShift);
  }

  const xs = uniqueSorted(xsRaw);
  const ys = uniqueSorted(ysRaw);

  const findNearestIdx = (arr, val) => {
    let best = 0;
    let minD = Infinity;
    for (let i = 0; i < arr.length; i++) {
      const d = Math.abs(arr[i] - val);
      if (d < minD) {
        minD = d;
        best = i;
      }
    }
    return best;
  };

  const sIx = findNearestIdx(xs, startX);
  const sIy = findNearestIdx(ys, adjSy);
  const eIx = findNearestIdx(xs, endX);
  const eIy = findNearestIdx(ys, adjTy);

  // 4. A* search with turn penalty to find shortest, fewest-bend obstacle-free route
  const turnPenalty = 75;
  const dirs = [
    [1, 0],
    [-1, 0],
    [0, 1],
    [0, -1]
  ];

  // State key: ix * 10000 + iy * 10 + dirIdx (dirIdx 4 = initial)
  const encode = (ix, iy, dir) => ix * 10000 + iy * 10 + dir;
  const dist = new Map();
  const prev = new Map();
  const pq = [];

  const h = (ix, iy) => Math.abs(xs[ix] - xs[eIx]) + Math.abs(ys[iy] - ys[eIy]);

  const startKey = encode(sIx, sIy, 4);
  dist.set(startKey, 0);
  pq.push({ ix: sIx, iy: sIy, dir: 4, g: 0, f: h(sIx, sIy) });

  let goalKey = null;
  const maxIter = 2500;
  let iter = 0;

  while (pq.length > 0 && iter++ < maxIter) {
    // Pop lowest f
    let bestIdx = 0;
    for (let i = 1; i < pq.length; i++) {
      if (pq[i].f < pq[bestIdx].f) bestIdx = i;
    }
    const curr = pq.splice(bestIdx, 1)[0];
    const currKey = encode(curr.ix, curr.iy, curr.dir);

    if (curr.ix === eIx && curr.iy === eIy) {
      goalKey = currKey;
      break;
    }

    if (curr.g > (dist.get(currKey) ?? Infinity)) continue;

    for (let dIdx = 0; dIdx < 4; dIdx++) {
      const nix = curr.ix + dirs[dIdx][0];
      const niy = curr.iy + dirs[dIdx][1];
      if (nix < 0 || nix >= xs.length || niy < 0 || niy >= ys.length) continue;

      const x1 = xs[curr.ix];
      const y1 = ys[curr.iy];
      const x2 = xs[nix];
      const y2 = ys[niy];

      // Skip if segment cuts through any obstacle
      if (boxes.some((b) => segmentIntersectsBox(x1, y1, x2, y2, b))) continue;

      const stepCost = Math.abs(x2 - x1) + Math.abs(y2 - y1);
      const bendCost = curr.dir !== 4 && curr.dir !== dIdx ? turnPenalty : 0;
      const ng = curr.g + stepCost + bendCost;
      const nextKey = encode(nix, niy, dIdx);

      if (ng < (dist.get(nextKey) ?? Infinity)) {
        dist.set(nextKey, ng);
        prev.set(nextKey, currKey);
        pq.push({ ix: nix, iy: niy, dir: dIdx, g: ng, f: ng + h(nix, niy) });
      }
    }
  }

  if (!goalKey) return null; // Fallback cleanly if completely boxed in

  // Reconstruct points
  const routePts = [];
  let trace = goalKey;
  while (trace != null) {
    const ix = Math.floor(trace / 10000);
    const iy = Math.floor((trace % 10000) / 10);
    routePts.push({ x: xs[ix], y: ys[iy] });
    trace = prev.get(trace);
  }
  routePts.reverse();

  const fullPoints = [
    { x: sx, y: adjSy },
    { x: startX, y: adjSy },
    ...routePts,
    { x: endX, y: adjTy },
    { x: tx, y: adjTy }
  ];

  return routingMode === 'curve'
    ? pointsToSmoothCurvePath(fullPoints)
    : pointsToRoundedSvgPath(fullPoints, 14);
}

/**
 * Build an SVG path passing through user-defined custom waypoints.
 */
export function buildWaypointPath({
  sx,
  sy,
  sPos,
  tx,
  ty,
  tPos,
  waypoints = [],
  offsetDistance = 0,
  routingMode = 'orthogonal'
}) {
  if (!waypoints || waypoints.length === 0) return null;

  const stub = 22;
  const startX = sPos === Position.Right ? sx + stub : sx - stub;
  const endX = tPos === Position.Right ? tx + stub : tx - stub;
  const adjSy = sy + offsetDistance;
  const adjTy = ty + offsetDistance;

  const fullPoints = [
    { x: sx, y: adjSy },
    { x: startX, y: adjSy },
    ...waypoints.map((w) => ({ x: w.x, y: w.y })),
    { x: endX, y: adjTy },
    { x: tx, y: adjTy }
  ];

  return routingMode === 'curve'
    ? pointsToSmoothCurvePath(fullPoints)
    : pointsToRoundedSvgPath(fullPoints, 14);
}
