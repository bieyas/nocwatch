/**
 * Hierarchical 3-Tier Layout Engine (Core -> Distribution -> Access)
 * Classifies network devices and aligns them into balanced enterprise swimlanes
 * with generous breathing room and multi-row sub-grids for high-density networks.
 */
export function calculateHierarchicalLayout(nodes, edges = [], isCompact = true, direction = 'vertical') {
  const tier1 = []; // Core / Gateway / Border
  const tier2 = []; // Distribution / Aggregation / Backbone / Branch
  const tier3 = []; // Access / OLT / Edge / Endpoints

  nodes.forEach(node => {
    if (node.type === 'internetCloud') {
      tier1.push(node);
      return;
    }
    if (node.type === 'mediaConverter') {
      tier3.push(node);
      return;
    }
    if (node.type === 'metroCloud') {
      tier2.push(node);
      return;
    }

    const name = (node.data?.sysName || node.data?.hostname || '').toLowerCase();
    const hardware = (node.data?.hardware || '').toLowerCase();
    const os = (node.data?.os || '').toLowerCase();
    const role = node.data?.deviceRole || null;

    if (role === 'olt' || role === 'probe') {
      tier3.push(node);
      return;
    }
    if (role === 'switch' || role === 'metro-e') {
      tier2.push(node);
      return;
    }

    // 1. Tier 1: CCR, x86 Core, RB5009, Core Border Gateways
    if (
      hardware.includes('ccr') || 
      hardware.includes('x86') || 
      hardware.includes('5009') || 
      name.includes('core') || 
      name.includes('border') || 
      name.includes('gateway') || 
      name.includes('gw') || 
      name.includes('dist aufa')
    ) {
      tier1.push(node);
    }
    // 2. Tier 3: OLT (ZTE/VSOL), SwOS (CSS Switches), Access Routers (RB750/760), Ping monitors
    else if (
      os.includes('zxa') || 
      hardware.includes('zxa') || 
      name.includes('zxan') || 
      name.includes('olt') || 
      os.includes('swos') || 
      hardware.includes('css') || 
      hardware.includes('750') || 
      hardware.includes('760') || 
      hardware.includes('hex') || 
      hardware.includes('hap') || 
      name.includes('gr3') || 
      os.includes('ping') || 
      os.includes('linux') || 
      name.includes('access')
    ) {
      tier3.push(node);
    }
    // 3. Tier 2: Distribution CRS Cloud Router Switches, RB4011, RB1100, Distribution branches
    else {
      tier2.push(node);
    }
  });

  // Fallback safety
  if (tier1.length === 0 && tier2.length > 0) {
    tier1.push(tier2.shift());
  }

  // Dimension & Anti-Overlap Calculation based on actual measured size or port density
  const HORIZONTAL_GAP = 160; // Generous horizontal gap for orthogonal/curved edges
  const VERTICAL_ROW_GAP = isCompact ? 90 : 120;
  const TIER_EXTRA_GAP = isCompact ? 130 : 180;
  const MAX_COLS_PER_ROW = 6;

  const estimateNodeSize = (node) => {
    const measuredW = Number(node.measured?.width || node.width || 0);
    const measuredH = Number(node.measured?.height || node.height || 0);
    if (measuredW > 0 && measuredH > 0) {
      return { w: measuredW, h: measuredH };
    }
    if (node.type === 'internetCloud' || node.type === 'metroCloud') {
      return { w: 220, h: 110 };
    }
    if (node.type === 'mediaConverter') {
      return { w: 240, h: 120 };
    }
    const portCount = Array.isArray(node.data?.ports) ? node.data.ports.length : 0;
    const estW = isCompact ? 340 : 380;
    const estH = isCompact ? 170 : Math.min(540, 175 + Math.min(portCount, 10) * 34);
    return { w: estW, h: estH };
  };

  // Layout function for a tier that wraps items into balanced centered sub-rows without overlap
  const layoutTier = (tierNodes, startY) => {
    if (!tierNodes.length) return { positioned: [], nextY: startY };

    const total = tierNodes.length;
    const cols = Math.min(total, MAX_COLS_PER_ROW);
    const numRows = Math.ceil(total / cols);
    const positioned = [];
    let currentY = startY;

    for (let r = 0; r < numRows; r++) {
      const rowStartIndex = r * cols;
      const rowNodes = tierNodes.slice(rowStartIndex, rowStartIndex + cols);

      const sizes = rowNodes.map(estimateNodeSize);
      const totalRowWidth =
        sizes.reduce((sum, s) => sum + s.w, 0) + (rowNodes.length - 1) * HORIZONTAL_GAP;
      const maxRowHeight = Math.max(...sizes.map((s) => s.h), 150);

      let cursorX = -(totalRowWidth / 2);
      rowNodes.forEach((node, idx) => {
        positioned.push({
          ...node,
          position: {
            x: Math.round(cursorX),
            y: Math.round(currentY)
          }
        });
        cursorX += sizes[idx].w + HORIZONTAL_GAP;
      });

      currentY += maxRowHeight + (r < numRows - 1 ? VERTICAL_ROW_GAP : TIER_EXTRA_GAP);
    }

    return { positioned, nextY: currentY };
  };

  // Horizontal layout function (Left -> Right): wraps items into balanced centered vertical sub-columns
  const layoutTierHorizontal = (tierNodes, startX) => {
    if (!tierNodes.length) return { positioned: [], nextX: startX };

    const MAX_ROWS_PER_COL = 5;
    const SUB_COL_GAP = 140;
    const TIER_X_GAP = 220;
    const VERTICAL_GAP = isCompact ? 70 : 100;

    const total = tierNodes.length;
    const rowsPerCol = Math.min(total, MAX_ROWS_PER_COL);
    const numCols = Math.ceil(total / rowsPerCol);
    const positioned = [];
    let currentX = startX;

    for (let c = 0; c < numCols; c++) {
      const colStartIndex = c * rowsPerCol;
      const colNodes = tierNodes.slice(colStartIndex, colStartIndex + rowsPerCol);

      const sizes = colNodes.map(estimateNodeSize);
      const totalColHeight =
        sizes.reduce((sum, s) => sum + s.h, 0) + (colNodes.length - 1) * VERTICAL_GAP;
      const maxColWidth = Math.max(...sizes.map((s) => s.w), 340);

      let cursorY = -(totalColHeight / 2);
      colNodes.forEach((node, idx) => {
        positioned.push({
          ...node,
          position: {
            x: Math.round(currentX),
            y: Math.round(cursorY)
          }
        });
        cursorY += sizes[idx].h + VERTICAL_GAP;
      });

      currentX += maxColWidth + (c < numCols - 1 ? SUB_COL_GAP : TIER_X_GAP);
    }

    return { positioned, nextX: currentX };
  };

  if (direction === 'horizontal') {
    const t1Res = layoutTierHorizontal(tier1, 80);
    const t2Res = layoutTierHorizontal(tier2, t1Res.nextX);
    const t3Res = layoutTierHorizontal(tier3, t2Res.nextX);
    return [
      ...t1Res.positioned,
      ...t2Res.positioned,
      ...t3Res.positioned
    ];
  }

  // Position Tier 1 (Core) starting at Y = 80
  const t1Result = layoutTier(tier1, 80);

  // Position Tier 2 (Distribution)
  const t2Result = layoutTier(tier2, t1Result.nextY);

  // Position Tier 3 (Access / OLT / Endpoints)
  const t3Result = layoutTier(tier3, t2Result.nextY);

  return [
    ...t1Result.positioned,
    ...t2Result.positioned,
    ...t3Result.positioned
  ];
}
