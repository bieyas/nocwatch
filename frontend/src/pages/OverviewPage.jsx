import React, { useEffect, useMemo, useState } from 'react';
import {
  Activity,
  AlertTriangle,
  ArrowUpRight,
  BellRing,
  Cpu,
  Gauge,
  HardDrive,
  MapPin,
  Network,
  Radio,
  ServerCrash,
  Thermometer,
  Wrench,
  Zap,
} from 'lucide-react';

function formatBps(bps = 0) {
  if (bps >= 1e9) return `${(bps / 1e9).toFixed(2)} Gbps`;
  if (bps >= 1e6) return `${(bps / 1e6).toFixed(1)} Mbps`;
  if (bps >= 1e3) return `${Math.round(bps / 1e3)} Kbps`;
  return `${Math.round(bps)} bps`;
}

export const OverviewPage = ({
  nodes = [],
  edges = [],
  activeTopo = null,
  onOpenTopology,
  onFocusDeviceOnTopology,
  onSelectEdgeOnTopology,
}) => {
  const [libreAlerts, setLibreAlerts] = useState([]);

  useEffect(() => {
    let active = true;
    fetch('/api/topology/alerts')
      .then((r) => r.json())
      .then((json) => {
        if (active && Array.isArray(json?.alerts)) {
          setLibreAlerts(json.alerts);
        }
      })
      .catch(() => {});
    return () => {
      active = false;
    };
  }, []);

  const summary = useMemo(() => {
    const deviceNodes = nodes.filter((n) => !n.type || n.type === 'deviceNode');
    const upDevices = deviceNodes.filter((n) => n.data?.status === 'up');
    const downDevices = deviceNodes.filter((n) => n.data?.status !== 'up');

    const maintenanceNodes = deviceNodes.filter((n) => n.data?.maintenanceMode);
    const maintenanceEdges = edges.filter((e) => e.data?.maintenanceMode);

    const opticalPorts = [];
    const popMap = new Map();

    for (const node of deviceNodes) {
      const pop = (node.data?.popGroup || '').trim();
      if (pop) {
        if (!popMap.has(pop)) popMap.set(pop, { name: pop, total: 0, up: 0, down: 0 });
        const entry = popMap.get(pop);
        entry.total += 1;
        if (node.data?.status === 'up') entry.up += 1;
        else entry.down += 1;
      }

      for (const port of node.data?.ports || []) {
        const opt = port?.optical;
        if (!opt || opt.rxPower == null || opt.rxPower === 0) continue;
        opticalPorts.push({
          id: `${node.id}-${port.port_id}`,
          node,
          devName: node.data?.sysName || node.data?.hostname || node.id,
          portName: port.ifName || port.ifDescr || 'SFP',
          rxPower: Number(opt.rxPower),
          txPower: opt.txPower != null ? Number(opt.txPower) : null,
        });
      }
    }

    opticalPorts.sort((a, b) => a.rxPower - b.rxPower);
    const opticalAlerts = opticalPorts.filter((p) => p.rxPower < -20);

    const nodeNameMap = new Map(nodes.map((n) => [n.id, n.data?.sysName || n.data?.hostname || n.id]));
    const trafficLinks = edges
      .filter((e) => e.data?.traffic && ((e.data.traffic.peakBps ?? e.data.traffic.maxBps ?? 0) > 0 || e.data.traffic.utilizationPct > 0))
      .map((e) => ({
        edge: e,
        srcName: nodeNameMap.get(e.source) || e.source,
        tgtName: nodeNameMap.get(e.target) || e.target,
        util: Number(e.data.traffic.utilizationPct || 0),
        label: e.data.traffic.trafficLabel || '',
        maxBps: Number(e.data.traffic.peakBps ?? e.data.traffic.maxBps ?? 0),
      }))
      .sort((a, b) => b.util - a.util);

    const degradedEdges = edges.filter((e) => e.data?.healthStatus === 'degraded').length;
    const offlineEdges = edges.filter((e) => e.data?.healthStatus === 'offline').length;
    const topPeakLink = trafficLinks[0] || null;

    const hwDevices = deviceNodes
      .filter((n) => n.data?.hardwareHealth && n.data.hardwareHealth.maxTemp != null)
      .map((n) => ({
        node: n,
        name: n.data?.label || n.data?.hostname || n.id,
        hw: n.data.hardwareHealth,
      }))
      .sort((a, b) => Number(b.hw.maxTemp) - Number(a.hw.maxTemp));

    const tempAlerts = deviceNodes.filter(
      (n) => n.data?.hardwareHealth?.tempStatus && n.data.hardwareHealth.tempStatus !== 'normal'
    );
    const voltageAlerts = deviceNodes.filter(
      (n) => n.data?.hardwareHealth?.voltageStatus && n.data.hardwareHealth.voltageStatus !== 'normal'
    );
    const rxLossDevices = deviceNodes.filter((n) => (n.data?.hardwareHealth?.rxLossCount || 0) > 0);
    const hardwareAlertCount = tempAlerts.length + voltageAlerts.length + rxLossDevices.length;

    // RouterOS version & hardware model inventory
    const rosMap = new Map();
    const hwModelMap = new Map();
    let mikrotikCount = 0;

    for (const n of deviceNodes) {
      if (n.data?.isPingProbe || n.data?.os === 'ping') continue;
      const devName = n.data?.sysName || n.data?.label || n.id;
      const isRos = n.data?.os === 'routeros' || n.data?.isMikrotik;
      if (isRos) {
        mikrotikCount += 1;
        const ver = (n.data?.version || '').trim() || 'Tidak Terdeteksi';
        if (!rosMap.has(ver)) rosMap.set(ver, { version: ver, count: 0, sampleNodes: [] });
        const entry = rosMap.get(ver);
        entry.count += 1;
        if (entry.sampleNodes.length < 4) entry.sampleNodes.push({ id: n.id, name: devName, node: n });
      }

      const model = (n.data?.hardware || '').trim();
      if (model) {
        const osTag = n.data?.os || 'unknown';
        const key = `${model}::${osTag}`;
        if (!hwModelMap.has(key)) hwModelMap.set(key, { model, os: osTag, count: 0 });
        hwModelMap.get(key).count += 1;
      }
    }

    const routerOsVersions = Array.from(rosMap.values()).sort((a, b) => b.count - a.count);
    const dominantRosVersion = routerOsVersions.find((v) => v.version !== 'Tidak Terdeteksi')?.version || '';
    const hardwareModels = Array.from(hwModelMap.values()).sort((a, b) => b.count - a.count).slice(0, 8);

    return {
      totalDevices: deviceNodes.length,
      upCount: upDevices.length,
      downDevices,
      totalLinks: edges.length,
      degradedEdges,
      offlineEdges,
      opticalAlerts,
      topWorstOptical: opticalPorts.slice(0, 6),
      topTrafficLinks: trafficLinks.slice(0, 6),
      peakUtil: topPeakLink?.util || 0,
      peakLinkBps: topPeakLink?.maxBps || 0,
      peakLinkName: topPeakLink ? `${topPeakLink.srcName} ↔ ${topPeakLink.tgtName}` : '',
      popList: Array.from(popMap.values()),
      maintenanceNodes,
      maintenanceEdges,
      hottestDevices: hwDevices.slice(0, 6),
      tempAlerts,
      voltageAlerts,
      rxLossDevices,
      hardwareAlertCount,
      mikrotikCount,
      routerOsVersions,
      dominantRosVersion,
      hardwareModels,
    };
  }, [nodes, edges]);

  return (
    <div className="flex-1 h-full overflow-y-auto bg-slate-950 p-4 md:p-6 space-y-5">
      {/* Header */}
      <div className="flex items-center justify-between gap-3 flex-wrap">
        <div>
          <h1 className="text-lg font-bold text-white flex items-center gap-2">
            <Activity size={20} className="text-cyan-400" />
            <span>NOC Overview Dashboard</span>
          </h1>
          <p className="text-xs text-slate-400 mt-0.5">
            Topologi aktif: <span className="text-cyan-300 font-semibold">{activeTopo?.name || 'Topologi Utama'}</span>
          </p>
        </div>
        <button
          type="button"
          onClick={onOpenTopology}
          className="px-3.5 py-2 rounded-xl bg-cyan-600 hover:bg-cyan-500 text-white text-xs font-semibold flex items-center gap-1.5 shadow-lg transition"
        >
          <Network size={14} />
          <span>Buka Peta Topologi</span>
          <ArrowUpRight size={13} />
        </button>
      </div>

      {/* KPI Cards */}
      <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-3">
        <div className="p-4 rounded-2xl bg-slate-900/90 border border-slate-800 space-y-1">
          <div className="flex items-center justify-between text-xs text-slate-400">
            <span>Perangkat Aktif</span>
            {summary.downDevices.length > 0 ? (
              <ServerCrash size={16} className="text-rose-400" />
            ) : (
              <Cpu size={16} className="text-emerald-400" />
            )}
          </div>
          <div className="text-2xl font-bold font-mono text-white">
            {summary.upCount} <span className="text-sm text-slate-500">/ {summary.totalDevices}</span>
          </div>
          <div className="text-[11px]">
            {summary.downDevices.length > 0 ? (
              <span className="text-rose-400 font-semibold">{summary.downDevices.length} perangkat DOWN</span>
            ) : (
              <span className="text-emerald-400">Semua perangkat online</span>
            )}
          </div>
        </div>

        <div className="p-4 rounded-2xl bg-slate-900/90 border border-slate-800 space-y-1">
          <div className="flex items-center justify-between text-xs text-slate-400">
            <span>Kesehatan Link</span>
            <Network size={16} className="text-cyan-400" />
          </div>
          <div className="text-2xl font-bold font-mono text-white">{summary.totalLinks}</div>
          <div className="text-[11px] flex items-center gap-2">
            {summary.offlineEdges > 0 && <span className="text-rose-400 font-semibold">{summary.offlineEdges} Putus</span>}
            {summary.degradedEdges > 0 && <span className="text-amber-400 font-semibold">{summary.degradedEdges} Degradasi</span>}
            {summary.offlineEdges === 0 && summary.degradedEdges === 0 && (
              <span className="text-emerald-400">Semua link normal</span>
            )}
          </div>
        </div>

        <div className="p-4 rounded-2xl bg-slate-900/90 border border-slate-800 space-y-1">
          <div className="flex items-center justify-between text-xs text-slate-400">
            <span>Alert Optik (SFP)</span>
            <Radio size={16} className={summary.opticalAlerts.length > 0 ? 'text-orange-400' : 'text-teal-400'} />
          </div>
          <div className="text-2xl font-bold font-mono text-white">{summary.opticalAlerts.length}</div>
          <div className="text-[11px] text-slate-400">
            {summary.topWorstOptical[0]
              ? `Terendah: ${summary.topWorstOptical[0].rxPower} dBm`
              : 'Belum ada sensor optik'}
          </div>
        </div>

        <div className="p-4 rounded-2xl bg-slate-900/90 border border-slate-800 space-y-1">
          <div className="flex items-center justify-between text-xs text-slate-400">
            <span>Peak Traffic Link</span>
            <Gauge size={16} className="text-cyan-400" />
          </div>
          <div className="text-2xl font-bold font-mono text-white">{summary.peakUtil.toFixed(1)}%</div>
          <div className="text-[11px] text-slate-400 font-mono truncate" title={summary.peakLinkName}>
            {summary.peakLinkBps > 0
              ? `${formatBps(summary.peakLinkBps)} • ${summary.peakLinkName}`
              : 'Belum ada trafik aktif'}
          </div>
        </div>
      </div>

      {/* POP Health Row */}
      {summary.popList.length > 0 && (
        <div className="p-4 rounded-2xl bg-slate-900/80 border border-slate-800 space-y-3">
          <div className="text-xs font-bold uppercase tracking-wider text-slate-300 flex items-center gap-1.5">
            <MapPin size={14} className="text-cyan-400" />
            <span>Kesehatan per POP / Area</span>
          </div>
          <div className="grid grid-cols-1 sm:grid-cols-2 md:grid-cols-4 gap-2.5">
            {summary.popList.map((pop) => (
              <div
                key={pop.name}
                className="p-3 rounded-xl bg-slate-950 border border-slate-800 flex items-center justify-between"
              >
                <div>
                  <div className="text-xs font-bold text-white">{pop.name}</div>
                  <div className="text-[11px] text-slate-400">{pop.total} perangkat</div>
                </div>
                <div className="text-right font-mono text-xs">
                  <div className="text-emerald-400">{pop.up} UP</div>
                  {pop.down > 0 && <div className="text-rose-400">{pop.down} DOWN</div>}
                </div>
              </div>
            ))}
          </div>
        </div>
      )}

      {/* Two-column lists: Top Worst SFP & Top Utilized Links */}
      <div className="grid grid-cols-1 lg:grid-cols-2 gap-4">
        {/* Top Worst SFP */}
        <div className="p-4 rounded-2xl bg-slate-900/80 border border-slate-800 space-y-3">
          <div className="flex items-center justify-between">
            <h2 className="text-xs font-bold uppercase tracking-wider text-orange-300 flex items-center gap-1.5">
              <AlertTriangle size={14} />
              <span>Redaman SFP Terburuk</span>
            </h2>
          </div>
          {summary.topWorstOptical.length === 0 ? (
            <p className="text-xs text-slate-500 py-4 text-center">Belum ada data optik SFP.</p>
          ) : (
            <div className="space-y-2">
              {summary.topWorstOptical.map((item) => (
                <div
                  key={item.id}
                  className="p-2.5 rounded-xl bg-slate-950 border border-slate-800 flex items-center justify-between gap-2 text-xs"
                >
                  <div className="min-w-0">
                    <div className="font-bold text-slate-100 truncate">{item.devName}</div>
                    <div className="text-[11px] font-mono text-amber-300 truncate">{item.portName}</div>
                  </div>
                  <div className="flex items-center gap-2 shrink-0">
                    <span
                      className={`font-mono font-bold px-2 py-0.5 rounded border text-[11px] ${
                        item.rxPower <= -24
                          ? 'bg-rose-950/70 border-rose-500/50 text-rose-300'
                          : item.rxPower < -20
                          ? 'bg-amber-950/70 border-amber-500/50 text-amber-300'
                          : 'bg-emerald-950/60 border-emerald-500/40 text-emerald-300'
                      }`}
                    >
                      RX {item.rxPower} dBm
                    </span>
                    <button
                      type="button"
                      onClick={() => onFocusDeviceOnTopology?.(item.node)}
                      className="px-2 py-1 rounded-lg bg-slate-800 hover:bg-cyan-900/60 text-cyan-300 text-[11px] font-semibold"
                    >
                      Lihat di Peta
                    </button>
                  </div>
                </div>
              ))}
            </div>
          )}
        </div>

        {/* Top Utilized Links */}
        <div className="p-4 rounded-2xl bg-slate-900/80 border border-slate-800 space-y-3">
          <div className="flex items-center justify-between">
            <h2 className="text-xs font-bold uppercase tracking-wider text-cyan-300 flex items-center gap-1.5">
              <Gauge size={14} />
              <span>Top Utilized Links</span>
            </h2>
          </div>
          {summary.topTrafficLinks.length === 0 ? (
            <p className="text-xs text-slate-500 py-4 text-center">Belum ada telemetry trafik link aktif.</p>
          ) : (
            <div className="space-y-2">
              {summary.topTrafficLinks.map((item) => (
                <button
                  key={item.edge.id}
                  type="button"
                  onClick={() => onSelectEdgeOnTopology?.(item.edge)}
                  className="w-full text-left p-2.5 rounded-xl bg-slate-950 border border-slate-800 hover:border-cyan-500/40 transition flex items-center justify-between gap-2 text-xs"
                >
                  <div className="min-w-0">
                    <div className="font-bold text-slate-100 truncate">
                      {item.srcName} ↔ {item.tgtName}
                    </div>
                    <div className="text-[11px] font-mono text-slate-400">{item.label}</div>
                  </div>
                  <span className="font-mono font-bold text-cyan-300 shrink-0">
                    {item.util.toFixed(1)}%
                  </span>
                </button>
              ))}
            </div>
          )}
        </div>
      </div>

      {/* Hardware, Power Health & LibreNMS Active Alerts */}
      <div className="grid grid-cols-1 lg:grid-cols-2 gap-4">
        <div className="p-4 rounded-2xl bg-slate-900/80 border border-slate-800 space-y-3">
          <div className="flex items-center justify-between">
            <h2 className="text-xs font-bold uppercase tracking-wider text-amber-300 flex items-center gap-1.5">
              <Thermometer size={14} />
              <span>Kesehatan Hardware &amp; Daya POP</span>
            </h2>
            <span className="text-[11px] font-mono text-slate-400">
              {summary.hardwareAlertCount > 0
                ? `${summary.hardwareAlertCount} peringatan`
                : 'Semua sensor normal'}
            </span>
          </div>

          {summary.hottestDevices.length === 0 ? (
            <p className="text-xs text-slate-500 py-4 text-center">Belum ada data sensor suhu/tegangan.</p>
          ) : (
            <div className="space-y-2">
              {summary.hottestDevices.map((d) => (
                <button
                  key={d.node.id}
                  type="button"
                  onClick={() => onFocusDeviceOnTopology?.(d.node)}
                  className="w-full text-left p-2.5 rounded-xl bg-slate-950 border border-slate-800 hover:border-cyan-500/40 transition flex items-center justify-between gap-2 text-xs"
                >
                  <div className="min-w-0">
                    <div className="font-bold text-slate-100 truncate">{d.name}</div>
                    <div className="text-[11px] text-slate-400 font-mono">
                      {d.hw.tempDescr || 'Suhu'}
                      {d.hw.psuVoltage != null ? ` • PSU ${d.hw.psuVoltage}V` : ''}
                      {d.hw.powerWatts != null ? ` • ${d.hw.powerWatts}W` : ''}
                    </div>
                  </div>
                  <div className="flex items-center gap-1.5 shrink-0 font-mono">
                    {d.hw.psuVoltage != null && d.hw.voltageStatus !== 'normal' && (
                      <span className="px-1.5 py-0.5 rounded bg-rose-950 border border-rose-700 text-rose-300 text-[10px] font-bold flex items-center gap-0.5">
                        <Zap size={10} /> {d.hw.psuVoltage}V
                      </span>
                    )}
                    <span
                      className={`px-2 py-0.5 rounded border text-[11px] font-bold ${
                        d.hw.tempStatus === 'critical'
                          ? 'bg-rose-950 text-rose-300 border-rose-700'
                          : d.hw.tempStatus === 'warning'
                          ? 'bg-amber-950 text-amber-300 border-amber-700'
                          : 'bg-slate-900 text-cyan-300 border-slate-700'
                      }`}
                    >
                      {d.hw.maxTemp}°C
                    </span>
                  </div>
                </button>
              ))}
            </div>
          )}
        </div>

        <div className="p-4 rounded-2xl bg-slate-900/80 border border-slate-800 space-y-3">
          <div className="flex items-center justify-between">
            <h2 className="text-xs font-bold uppercase tracking-wider text-rose-300 flex items-center gap-1.5">
              <BellRing size={14} />
              <span>LibreNMS Active Alerts ({libreAlerts.length})</span>
            </h2>
          </div>

          {libreAlerts.length === 0 ? (
            <p className="text-xs text-slate-500 py-4 text-center">Tidak ada alert aktif dari LibreNMS.</p>
          ) : (
            <div className="space-y-2 max-h-60 overflow-y-auto pr-1">
              {libreAlerts.slice(0, 8).map((a) => {
                const targetNode = nodes.find((n) => n.id === a.devNodeId);
                return (
                  <button
                    key={a.id}
                    type="button"
                    onClick={() => targetNode && onFocusDeviceOnTopology?.(targetNode)}
                    className="w-full text-left p-2.5 rounded-xl bg-slate-950 border border-slate-800 hover:border-rose-500/40 transition flex items-center justify-between gap-2 text-xs"
                  >
                    <div className="min-w-0">
                      <div className="font-bold text-slate-100 truncate">{a.deviceName}</div>
                      <div className="text-[11px] text-slate-400 truncate">
                        {a.rule} {a.timestamp ? `• ${a.timestamp}` : ''}
                      </div>
                    </div>
                    <span
                      className={`px-2 py-0.5 rounded text-[10px] font-bold uppercase border shrink-0 ${
                        a.severity === 'critical'
                          ? 'bg-rose-950 text-rose-300 border-rose-700'
                          : 'bg-amber-950 text-amber-300 border-amber-700'
                      }`}
                    >
                      {a.severity}
                    </span>
                  </button>
                );
              })}
            </div>
          )}
        </div>
      </div>

      {/* RouterOS Audit & Hardware Inventory */}
      <div className="grid grid-cols-1 lg:grid-cols-2 gap-4">
        <div className="p-4 rounded-2xl bg-slate-900/80 border border-slate-800 space-y-3">
          <div className="flex items-center justify-between gap-2">
            <h2 className="text-xs font-bold uppercase tracking-wider text-cyan-300 flex items-center gap-1.5">
              <Cpu size={14} />
              <span>Audit Versi RouterOS ({summary.mikrotikCount} MikroTik)</span>
            </h2>
            {summary.dominantRosVersion && (
              <span className="text-[11px] font-mono text-emerald-300 bg-emerald-950/60 border border-emerald-700/60 px-2 py-0.5 rounded">
                Mayoritas: v{summary.dominantRosVersion}
              </span>
            )}
          </div>

          {summary.routerOsVersions.length === 0 ? (
            <p className="text-xs text-slate-500 py-4 text-center">Belum ada data versi RouterOS dari LibreNMS.</p>
          ) : (
            <div className="space-y-2 max-h-60 overflow-y-auto pr-1">
              {summary.routerOsVersions.map((v) => {
                const isDominant = summary.dominantRosVersion && v.version === summary.dominantRosVersion;
                const pct = summary.mikrotikCount > 0 ? Math.round((v.count / summary.mikrotikCount) * 100) : 0;
                return (
                  <div
                    key={v.version}
                    className="p-2.5 rounded-xl bg-slate-950 border border-slate-800 space-y-1.5 text-xs"
                  >
                    <div className="flex items-center justify-between gap-2">
                      <div className="flex items-center gap-2 min-w-0">
                        <span className="font-mono font-bold text-slate-100 truncate">
                          {v.version === 'Tidak Terdeteksi' ? v.version : `RouterOS ${v.version}`}
                        </span>
                        <span
                          className={`px-1.5 py-0.5 rounded text-[10px] font-bold border ${
                            isDominant
                              ? 'bg-emerald-950 text-emerald-300 border-emerald-700'
                              : v.version === 'Tidak Terdeteksi'
                              ? 'bg-slate-900 text-slate-400 border-slate-700'
                              : 'bg-amber-950 text-amber-300 border-amber-700'
                          }`}
                        >
                          {isDominant ? 'Standar' : v.version === 'Tidak Terdeteksi' ? 'N/A' : 'Berbeda'}
                        </span>
                      </div>
                      <span className="font-mono text-slate-300 shrink-0">
                        {v.count} unit ({pct}%)
                      </span>
                    </div>
                    <div className="w-full h-1.5 rounded-full bg-slate-900 overflow-hidden">
                      <div
                        className={`h-full rounded-full ${isDominant ? 'bg-emerald-500' : 'bg-amber-500'}`}
                        style={{ width: `${Math.max(4, pct)}%` }}
                      />
                    </div>
                    {!isDominant && v.sampleNodes.length > 0 && (
                      <div className="flex flex-wrap gap-1 pt-0.5">
                        {v.sampleNodes.map((sn) => (
                          <button
                            key={sn.id}
                            type="button"
                            onClick={() => onFocusDeviceOnTopology?.(sn.node)}
                            className="text-[10px] px-1.5 py-0.5 rounded bg-slate-900 hover:bg-cyan-950 text-slate-300 hover:text-cyan-300 border border-slate-800 transition"
                          >
                            {sn.name}
                          </button>
                        ))}
                        {v.count > v.sampleNodes.length && (
                          <span className="text-[10px] text-slate-500 self-center">
                            +{v.count - v.sampleNodes.length} lainnya
                          </span>
                        )}
                      </div>
                    )}
                  </div>
                );
              })}
            </div>
          )}
        </div>

        <div className="p-4 rounded-2xl bg-slate-900/80 border border-slate-800 space-y-3">
          <div className="flex items-center justify-between gap-2">
            <h2 className="text-xs font-bold uppercase tracking-wider text-indigo-300 flex items-center gap-1.5">
              <HardDrive size={14} />
              <span>Inventaris Model Hardware (Top {summary.hardwareModels.length})</span>
            </h2>
          </div>

          {summary.hardwareModels.length === 0 ? (
            <p className="text-xs text-slate-500 py-4 text-center">Belum ada metadata model hardware.</p>
          ) : (
            <div className="space-y-2 max-h-60 overflow-y-auto pr-1">
              {summary.hardwareModels.map((hm) => (
                <div
                  key={`${hm.model}-${hm.os}`}
                  className="p-2.5 rounded-xl bg-slate-950 border border-slate-800 flex items-center justify-between gap-2 text-xs"
                >
                  <div className="min-w-0">
                    <div className="font-bold text-slate-100 truncate">{hm.model}</div>
                    <div className="text-[10px] font-mono text-slate-400 uppercase">{hm.os}</div>
                  </div>
                  <span className="px-2 py-0.5 rounded bg-indigo-950/70 border border-indigo-700/60 text-indigo-200 font-mono text-[11px] font-bold shrink-0">
                    {hm.count} unit
                  </span>
                </div>
              ))}
            </div>
          )}
        </div>
      </div>

      {/* Active Maintenance Summary */}
      {(summary.maintenanceNodes.length > 0 || summary.maintenanceEdges.length > 0) && (
        <div className="p-4 rounded-2xl bg-amber-950/25 border border-amber-600/40 space-y-2">
          <div className="text-xs font-bold uppercase tracking-wider text-amber-300 flex items-center gap-1.5">
            <Wrench size={14} />
            <span>Sedang Under Maintenance ({summary.maintenanceNodes.length + summary.maintenanceEdges.length})</span>
          </div>
          <div className="flex flex-wrap gap-2 text-xs">
            {summary.maintenanceNodes.map((n) => (
              <span key={n.id} className="px-2.5 py-1 rounded-lg bg-amber-950/60 border border-amber-500/40 text-amber-200">
                {n.data?.sysName || n.id}
                {n.data?.maintenanceNote ? ` — ${n.data.maintenanceNote}` : ''}
              </span>
            ))}
            {summary.maintenanceEdges.map((e) => (
              <span key={e.id} className="px-2.5 py-1 rounded-lg bg-amber-950/60 border border-amber-500/40 text-amber-200">
                Link {e.data?.sourceLabel || 'port'} ↔ {e.data?.targetLabel || 'port'}
                {e.data?.maintenanceNote ? ` — ${e.data.maintenanceNote}` : ''}
              </span>
            ))}
          </div>
        </div>
      )}
    </div>
  );
};
