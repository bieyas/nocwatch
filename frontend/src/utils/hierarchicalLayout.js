/**
 * Hierarchical 3-Tier Layout Engine (Core -> Distribution -> Access)
 * Classifies network devices and aligns them into balanced enterprise swimlanes
 * with generous breathing room and multi-row sub-grids for high-density networks.
 */
export function calculateHierarchicalLayout(nodes, edges = [], isCompact = true) {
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

  // Dimension Constants based on View Mode
  const NODE_WIDTH = 340;
  const HORIZONTAL_GAP = 160; // 160px gap gives ample breathing room for curves
  const SUB_ROW_GAP = isCompact ? 260 : 580; // 260px in compact mode, 580px in detail mode
  const TIER_GAP = isCompact ? 320 : 700;    // 320px in compact mode, 700px in detail mode
  const MAX_COLS_PER_ROW = 6;                // Up to 6 devices per sub-row before wrapping

  const PITCH_X = NODE_WIDTH + HORIZONTAL_GAP;

  // Layout function for a tier that neatly wraps items into balanced centered sub-rows
  const layoutTier = (tierNodes, startY) => {
    if (!tierNodes.length) return { positioned: [], nextY: startY };

    const total = tierNodes.length;
    // Determine number of columns (max 6)
    const cols = Math.min(total, MAX_COLS_PER_ROW);
    const numRows = Math.ceil(total / cols);
    const positioned = [];

    for (let r = 0; r < numRows; r++) {
      const rowStartIndex = r * cols;
      const rowNodes = tierNodes.slice(rowStartIndex, rowStartIndex + cols);
      const rowCount = rowNodes.length;
      
      const rowWidth = rowCount * NODE_WIDTH + (rowCount - 1) * HORIZONTAL_GAP;
      const rowStartX = -(rowWidth / 2); // Centered at X = 0
      const currentY = startY + r * SUB_ROW_GAP;

      rowNodes.forEach((node, c) => {
        positioned.push({
          ...node,
          position: {
            x: Math.round(rowStartX + c * PITCH_X),
            y: currentY
          }
        });
      });
    }

    const nextY = startY + (numRows - 1) * SUB_ROW_GAP + TIER_GAP;
    return { positioned, nextY };
  };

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
