export function ipToInt(ip) {
  const parts = String(ip || '').trim().split('.').map(Number);
  if (parts.length !== 4 || parts.some((n) => Number.isNaN(n))) return 0;
  return ((parts[0] << 24) >>> 0) + ((parts[1] << 16) >>> 0) + ((parts[2] << 8) >>> 0) + (parts[3] >>> 0);
}

export function intToIp(num) {
  return [(num >>> 24) & 255, (num >>> 16) & 255, (num >>> 8) & 255, num & 255].join('.');
}

export function findNextFreeIp(subnet) {
  if (!subnet) return null;
  const usedSet = new Set((subnet.entries || []).map((e) => e.ip));
  const netInt = ipToInt(subnet.networkIp);
  const bcastInt = ipToInt(subnet.broadcastIp);
  const start = subnet.prefixLen >= 31 ? netInt : netInt + 1;
  const end = subnet.prefixLen >= 31 ? bcastInt : bcastInt - 1;

  for (let cur = start; cur <= end; cur += 1) {
    const candidate = intToIp(cur >>> 0);
    if (!usedSet.has(candidate)) {
      return candidate;
    }
  }
  return null;
}

export function detectSubnetOverlaps(subnets = []) {
  const ranges = subnets.map((s) => ({
    cidr: s.cidr,
    start: ipToInt(s.networkIp),
    end: ipToInt(s.broadcastIp),
  }));

  const overlappingCidrs = new Set();
  for (let i = 0; i < ranges.length; i += 1) {
    for (let j = i + 1; j < ranges.length; j += 1) {
      const a = ranges[i];
      const b = ranges[j];
      if (a.start <= b.end && b.start <= a.end) {
        overlappingCidrs.add(a.cidr);
        overlappingCidrs.add(b.cidr);
      }
    }
  }
  return overlappingCidrs;
}

export function exportSubnetCsv(subnet) {
  if (!subnet) return;
  const header = ['IP', 'Status', 'Device / Label', 'Interface', 'Catatan'];
  const lines = [header.join(',')];
  for (const e of subnet.entries || []) {
    const row = [
      e.ip,
      e.status || 'active',
      e.devName || e.label || '',
      e.ifName || '',
      e.notes || e.ifAlias || '',
    ].map((v) => `"${String(v).replace(/"/g, '""')}"`);
    lines.push(row.join(','));
  }

  const blob = new Blob([lines.join('\n')], { type: 'text/csv;charset=utf-8;' });
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url;
  a.download = `ipam-${subnet.cidr.replace('/', '_')}.csv`;
  a.click();
  URL.revokeObjectURL(url);
}
