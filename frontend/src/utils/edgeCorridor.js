/**
 * Enterprise Corridor & Lane Allocator for Topology Edges.
 *
 * Groups cross-column edges that traverse the same horizontal gutter and
 * same-column C-bracket edges that share an outer margin, then assigns
 * monotonically ordered lane offsets so orthogonal segments never stack
 * on top of each other or cross unnecessarily.
 */

const DEFAULT_NODE_WIDTH = 352;
const DEFAULT_NODE_HEIGHT = 180;
const HORIZONTAL_GAP = 24;
const CORRIDOR_BUCKET_PX = 160;
const LANE_SPACING_PX = 16;
const C_BRACKET_BASE_OFFSET = 32;
const C_BRACKET_STEP_PX = 18;

function getNodeBox(node) {
  const pos = node?.position || node?.internals?.positionAbsolute || { x: 0, y: 0 };
  const w = node?.measured?.width || node?.width || DEFAULT_NODE_WIDTH;
  const h = node?.measured?.height || node?.height || DEFAULT_NODE_HEIGHT;
  return {
    left: pos.x,
    right: pos.x + w,
    centerX: pos.x + w / 2,
    top: pos.y,
    bottom: pos.y + h,
    centerY: pos.y + h / 2
  };
}

/**
 * Determine least-congested outer side ('left' | 'right') for two horizontally overlapping nodes.
 */
export function pickOuterSideForColumn(srcBox, tgtBox, allBoxes) {
  const colLeft = Math.min(srcBox.left, tgtBox.left);
  const colRight = Math.max(srcBox.right, tgtBox.right);
  let leftNeighbors = 0;
  let rightNeighbors = 0;

  for (const box of allBoxes) {
    if (box.right <= colLeft + HORIZONTAL_GAP) leftNeighbors++;
    else if (box.left >= colRight - HORIZONTAL_GAP) rightNeighbors++;
  }

  if (leftNeighbors !== rightNeighbors) {
    return leftNeighbors > rightNeighbors ? 'right' : 'left';
  }
  return tgtBox.centerX >= srcBox.centerX ? 'right' : 'left';
}

/**
 * Compute per-edge corridor lane metadata:
 *   Map<edgeId, { corridorCenterX: number | null, corridorOffsetX: number, cBracketOffset: number }>
 */
export function computeEdgeCorridorLanes(edges, nodes) {
  const result = new Map();
  if (!edges || edges.length === 0 || !nodes || nodes.length === 0) return result;

  const nodeBoxMap = new Map();
  const allBoxes = [];
  for (const n of nodes) {
    const box = getNodeBox(n);
    nodeBoxMap.set(n.id, box);
    allBoxes.push(box);
  }

  const crossCorridors = new Map();
  const bracketCorridors = new Map();

  for (const e of edges) {
    const src = nodeBoxMap.get(e.source);
    const tgt = nodeBoxMap.get(e.target);
    if (!src || !tgt) continue;

    // Cross-column: Left -> Right or Right -> Left
    if (tgt.left >= src.right - HORIZONTAL_GAP) {
      const gutterLeft = src.right;
      const gutterRight = tgt.left;
      const key = `LR:${Math.round(gutterLeft / CORRIDOR_BUCKET_PX)}:${Math.round(gutterRight / CORRIDOR_BUCKET_PX)}`;
      if (!crossCorridors.has(key)) crossCorridors.set(key, []);
      crossCorridors.get(key).push({
        edge: e,
        gutterLeft,
        gutterRight,
        srcY: src.centerY,
        tgtY: tgt.centerY
      });
    } else if (src.left >= tgt.right - HORIZONTAL_GAP) {
      const gutterLeft = tgt.right;
      const gutterRight = src.left;
      const key = `LR:${Math.round(gutterLeft / CORRIDOR_BUCKET_PX)}:${Math.round(gutterRight / CORRIDOR_BUCKET_PX)}`;
      if (!crossCorridors.has(key)) crossCorridors.set(key, []);
      crossCorridors.get(key).push({
        edge: e,
        gutterLeft,
        gutterRight,
        srcY: tgt.centerY,
        tgtY: src.centerY
      });
    } else {
      // Same-column C-bracket
      const side = pickOuterSideForColumn(src, tgt, allBoxes);
      const colAnchor = side === 'right' ? Math.max(src.right, tgt.right) : Math.min(src.left, tgt.left);
      const key = `C:${side}:${Math.round(colAnchor / CORRIDOR_BUCKET_PX)}`;
      if (!bracketCorridors.has(key)) bracketCorridors.set(key, []);
      bracketCorridors.get(key).push({
        edge: e,
        span: Math.abs(tgt.centerY - src.centerY),
        topY: Math.min(src.centerY, tgt.centerY)
      });
    }
  }

  // Assign monotonically ordered vertical-channel X coordinates within each cross-column corridor
  for (const group of crossCorridors.values()) {
    if (group.length <= 1) continue;

    // River-routing sort: edges going higher up turn earlier (leftmost), edges going lower turn earlier on bottom fan
    group.sort((a, b) => {
      const aMid = (a.srcY + a.tgtY) / 2;
      const bMid = (b.srcY + b.tgtY) / 2;
      if (Math.abs(aMid - bMid) > 8) return aMid - bMid;
      const aDelta = a.tgtY - a.srcY;
      const bDelta = b.tgtY - b.srcY;
      if (Math.abs(aDelta - bDelta) > 8) return aDelta - bDelta;
      return String(a.edge.id).localeCompare(String(b.edge.id));
    });

    const n = group.length;
    for (let i = 0; i < n; i++) {
      const item = group[i];
      const rawOffset = (i - (n - 1) / 2) * LANE_SPACING_PX;
      const gutterWidth = Math.max(0, item.gutterRight - item.gutterLeft);
      const maxSafeHalf = Math.max(8, gutterWidth / 2 - 24);
      const clampedOffset = Math.max(-maxSafeHalf, Math.min(maxSafeHalf, rawOffset));
      const corridorCenterX = (item.gutterLeft + item.gutterRight) / 2 + clampedOffset;

      result.set(item.edge.id, {
        corridorCenterX,
        corridorOffsetX: clampedOffset,
        cBracketOffset: C_BRACKET_BASE_OFFSET
      });
    }
  }

  // Assign staggered outward offsets for same-column C-brackets (shorter spans stay inner, longer spans outer)
  for (const group of bracketCorridors.values()) {
    group.sort((a, b) => {
      if (Math.abs(a.span - b.span) > 8) return a.span - b.span;
      if (Math.abs(a.topY - b.topY) > 8) return a.topY - b.topY;
      return String(a.edge.id).localeCompare(String(b.edge.id));
    });

    for (let i = 0; i < group.length; i++) {
      const item = group[i];
      const existing = result.get(item.edge.id) || {
        corridorCenterX: null,
        corridorOffsetX: 0
      };
      result.set(item.edge.id, {
        ...existing,
        cBracketOffset: C_BRACKET_BASE_OFFSET + i * C_BRACKET_STEP_PX
      });
    }
  }

  return result;
}
