import { Position } from '@xyflow/react';
import { pickOuterSideForColumn } from './edgeCorridor';

/**
 * Compute the closest left/right exit & entry coordinates and Positions
 * based on the actual measured bounding boxes of sourceNode and targetNode.
 * Preserves exact vertical port Y coordinates (sourceY, targetY).
 */
export function getDynamicEdgeAnchors({
  sourceNode,
  targetNode,
  internalNodes = [],
  fallbackSourceX,
  fallbackSourceY,
  fallbackSourcePos,
  fallbackTargetX,
  fallbackTargetY,
  fallbackTargetPos
}) {
  if (!sourceNode?.internals?.positionAbsolute || !targetNode?.internals?.positionAbsolute) {
    return {
      sx: fallbackSourceX,
      sy: fallbackSourceY,
      sPos: fallbackSourcePos,
      tx: fallbackTargetX,
      ty: fallbackTargetY,
      tPos: fallbackTargetPos
    };
  }

  const srcPos = sourceNode.internals.positionAbsolute;
  const tgtPos = targetNode.internals.positionAbsolute;
  const srcW = sourceNode.measured?.width || 352;
  const tgtW = targetNode.measured?.width || 352;

  const srcLeft = srcPos.x;
  const srcRight = srcPos.x + srcW;
  const srcCenterX = srcPos.x + srcW / 2;

  const tgtLeft = tgtPos.x;
  const tgtRight = tgtPos.x + tgtW;
  const tgtCenterX = tgtPos.x + tgtW / 2;

  const sy = fallbackSourceY;
  const ty = fallbackTargetY;

  const horizontalGap = 24;

  // Case 1: Target is clearly to the right of Source -> Exit Right, Enter Left
  if (tgtLeft >= srcRight - horizontalGap) {
    return {
      sx: srcRight,
      sy,
      sPos: Position.Right,
      tx: tgtLeft,
      ty,
      tPos: Position.Left
    };
  }

  // Case 2: Target is clearly to the left of Source -> Exit Left, Enter Right
  if (srcLeft >= tgtRight - horizontalGap) {
    return {
      sx: srcLeft,
      sy,
      sPos: Position.Left,
      tx: tgtRight,
      ty,
      tPos: Position.Right
    };
  }

  // Case 3: Nodes overlap horizontally (e.g. stacked vertically) -> Least-congested outer C-bracket corridor
  const allBoxes = internalNodes
    .filter((n) => n?.internals?.positionAbsolute || n?.position)
    .map((n) => {
      const p = n.internals?.positionAbsolute || n.position;
      const w = n.measured?.width || 352;
      return { left: p.x, right: p.x + w, centerX: p.x + w / 2 };
    });

  const outerSide = pickOuterSideForColumn(
    { left: srcLeft, right: srcRight, centerX: srcCenterX },
    { left: tgtLeft, right: tgtRight, centerX: tgtCenterX },
    allBoxes
  );

  if (outerSide === 'right') {
    return {
      sx: srcRight,
      sy,
      sPos: Position.Right,
      tx: tgtRight,
      ty,
      tPos: Position.Right
    };
  }

  return {
    sx: srcLeft,
    sy,
    sPos: Position.Left,
    tx: tgtLeft,
    ty,
    tPos: Position.Left
  };
}
