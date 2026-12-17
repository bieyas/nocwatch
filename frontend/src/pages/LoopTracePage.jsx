import React, { useState, useEffect, useCallback } from 'react';
import {
  Repeat,
  Search,
  RefreshCw,
  Radio,
  AlertTriangle,
  CheckCircle2,
  Terminal,
  Copy,
  Check,
  Crosshair,
  Clock,
  Layers,
  ShieldAlert,
  HelpCircle,
  Trash2,
  X,
} from 'lucide-react';

function formatTime(iso) {
  if (!iso) return '-';
  const d = new Date(iso);
  if (Number.isNaN(d.getTime())) return String(iso);
  return d.toLocaleString('id-ID', {
    day: '2-digit',
    month: 'short',
    hour: '2-digit',
    minute: '2-digit',
    second: '2-digit',
  });
}

export const LoopTracePage = ({ nodes = [], onFocusDeviceOnTopology }) => {
  const [activeTab, setActiveTab] = useState('history'); // 'history' | 'fdb' | 'syslog'
  const [showSetupGuide, setShowSetupGuide] = useState(false);
  const [copiedCmd, setCopiedCmd] = useState(false);
  const [clearModalOpen, setClearModalOpen] = useState(false);
  const [clearing, setClearing] = useState(false);

  // Loop Analysis State
  const [analysis, setAnalysis] = useState(null);
  const [analysisLoading, setAnalysisLoading] = useState(false);
  const [analysisError, setAnalysisError] = useState('');

  // FDB Trace State
  const [macInput, setMacInput] = useState('');
  const [traceResult, setTraceResult] = useState(null);
  const [traceLoading, setTraceLoading] = useState(false);
  const [traceError, setTraceError] = useState('');

  // Raw Syslog State
  const [syslogEvents, setSyslogEvents] = useState([]);
  const [syslogStatus, setSyslogStatus] = useState(null);
  const [syslogCategory, setSyslogCategory] = useState('');
  const [syslogSearch, setSyslogSearch] = useState('');
  const [syslogLoading, setSyslogLoading] = useState(false);

  const loadLoopAnalysis = useCallback(async (forceRefresh = false) => {
    setAnalysisLoading(true);
    setAnalysisError('');
    try {
      const qs = forceRefresh ? '?limit=50&refresh=1' : '?limit=50';
      const res = await fetch(`/api/syslog/loop-analysis${qs}`);
      const data = await res.json();
      if (!res.ok) throw new Error(data.error || `HTTP ${res.status}`);
      setAnalysis(data);
      if (data.status) setSyslogStatus(data.status);
    } catch (err) {
      setAnalysisError(err.message || 'Gagal memuat analisis loop');
    } finally {
      setAnalysisLoading(false);
    }
  }, []);

  const loadSyslogEvents = useCallback(async () => {
    setSyslogLoading(true);
    try {
      const params = new URLSearchParams({ limit: '100' });
      if (syslogCategory) params.set('category', syslogCategory);
      if (syslogSearch.trim()) params.set('search', syslogSearch.trim());
      const res = await fetch(`/api/syslog/events?${params.toString()}`);
      const data = await res.json();
      if (res.ok) {
        setSyslogEvents(Array.isArray(data.events) ? data.events : []);
        if (data.status) setSyslogStatus(data.status);
      }
    } catch {
      // ignore transient error
    } finally {
      setSyslogLoading(false);
    }
  }, [syslogCategory, syslogSearch]);

  const runFdbTrace = useCallback(async (query, forceRefresh = false) => {
    const clean = String(query || '').trim();
    if (!clean) return;
    setTraceLoading(true);
    setTraceError('');
    try {
      const params = new URLSearchParams({ mac: clean, limit: '100' });
      if (forceRefresh) params.set('refresh', '1');
      const res = await fetch(`/api/syslog/fdb-trace?${params.toString()}`);
      const data = await res.json();
      if (!res.ok) throw new Error(data.error || `HTTP ${res.status}`);
      setTraceResult(data);
    } catch (err) {
      setTraceError(err.message || 'Gagal melacak MAC di FDB');
      setTraceResult(null);
    } finally {
      setTraceLoading(false);
    }
  }, []);

  useEffect(() => {
    loadLoopAnalysis(false);
  }, [loadLoopAnalysis]);

  useEffect(() => {
    if (activeTab === 'syslog') {
      loadSyslogEvents();
    }
  }, [activeTab, loadSyslogEvents]);

  const handleJumpToFdbTrace = (mac) => {
    if (!mac) return;
    setMacInput(mac);
    setActiveTab('fdb');
    runFdbTrace(mac, false);
  };

  const handleFocusDevice = (deviceId) => {
    if (!deviceId || !onFocusDeviceOnTopology) return;
    const found = nodes.find(
      (n) =>
        n.data?.deviceId === deviceId ||
        n.data?.device_id === deviceId ||
        String(n.id) === `dev-${deviceId}` ||
        String(n.id) === String(deviceId)
    );
    if (found) {
      onFocusDeviceOnTopology(found);
    }
  };

  const serverHostHint = typeof window !== 'undefined' ? window.location.hostname : '<IP-SERVER-NOCWATCH>';
  const mikrotikCmd = `/system logging action add name=nocwatch target=remote remote=${serverHostHint} remote-port=${syslogStatus?.port || 5514}\n/system logging add topics=interface,warning action=nocwatch`;

  const copyCommand = async () => {
    let copied = false;
    try {
      if (window.isSecureContext && navigator.clipboard?.writeText) {
        await navigator.clipboard.writeText(mikrotikCmd);
        copied = true;
      }
    } catch {
      copied = false;
    }

    if (!copied) {
      try {
        const ta = document.createElement('textarea');
        ta.value = mikrotikCmd;
        ta.setAttribute('readonly', '');
        ta.style.position = 'fixed';
        ta.style.top = '-9999px';
        ta.style.left = '-9999px';
        document.body.appendChild(ta);
        ta.focus();
        ta.select();
        ta.setSelectionRange(0, mikrotikCmd.length);
        copied = document.execCommand('copy');
        document.body.removeChild(ta);
      } catch {
        copied = false;
      }
    }

    if (copied) {
      setCopiedCmd(true);
      setTimeout(() => setCopiedCmd(false), 2000);
    }
  };

  const handleClearLogs = async (category = '') => {
    setClearing(true);
    try {
      const url = category ? `/api/syslog/events?category=${encodeURIComponent(category)}` : '/api/syslog/events';
      const res = await fetch(url, { method: 'DELETE' });
      const data = await res.json();
      if (!res.ok || !data.success) throw new Error(data.error || 'Gagal membersihkan log');
      if (data.status) setSyslogStatus(data.status);
      setClearModalOpen(false);
      await Promise.all([loadLoopAnalysis(false), loadSyslogEvents()]);
    } catch (err) {
      setAnalysisError(err.message || 'Gagal membersihkan log syslog');
      setClearModalOpen(false);
    } finally {
      setClearing(false);
    }
  };

  const status = analysis?.status || syslogStatus;
  const fdbCache = analysis?.fdbCache || traceResult?.fdbCache;

  return (
    <div className="h-full w-full overflow-y-auto bg-slate-950 text-slate-100 p-4 md:p-6">
      <div className="max-w-7xl mx-auto space-y-4">
        {/* Header Bar */}
        <div className="flex flex-col lg:flex-row lg:items-center justify-between gap-3 bg-slate-900/70 border border-slate-800 rounded-2xl p-4">
          <div className="flex items-start gap-3">
            <div className="p-2.5 rounded-xl bg-rose-500/15 border border-rose-500/30 text-rose-400 shrink-0">
              <Repeat size={20} />
            </div>
            <div>
              <h1 className="text-lg font-bold text-slate-100 flex items-center gap-2">
                Loop History & FDB Trace
              </h1>
              <p className="text-xs text-slate-400 mt-0.5">
                Korelasi syslog <code className="text-cyan-300">loop_protect</code> MikroTik dengan tabel FDB LibreNMS untuk melacak port pemantul.
              </p>
            </div>
          </div>

          <div className="flex flex-wrap items-center gap-2">
            {/* Syslog Status Pill */}
            <div
              className={`flex items-center gap-1.5 px-2.5 py-1.5 rounded-xl text-xs font-medium border ${
                status?.listening
                  ? 'bg-emerald-500/10 border-emerald-500/30 text-emerald-300'
                  : 'bg-rose-500/10 border-rose-500/30 text-rose-300'
              }`}
            >
              <Radio size={13} className={status?.listening ? 'animate-pulse' : ''} />
              <span>
                Syslog UDP :{status?.port || 5514} {status?.listening ? 'AKTIF' : 'OFFLINE'}
              </span>
            </div>

            {fdbCache?.count != null && (
              <div className="px-2.5 py-1.5 rounded-xl text-xs bg-slate-800/80 border border-slate-700 text-slate-300">
                FDB Cache: <span className="font-semibold text-cyan-300">{fdbCache.count.toLocaleString()}</span> MAC
              </div>
            )}

            <button
              type="button"
              onClick={() => setShowSetupGuide((v) => !v)}
              className="flex items-center gap-1.5 px-3 py-1.5 rounded-xl text-xs font-medium bg-slate-800 hover:bg-slate-700 border border-slate-700 text-slate-200 transition-colors"
            >
              <HelpCircle size={14} className="text-cyan-400" />
              Setup MikroTik
            </button>

            <button
              type="button"
              onClick={() => {
                if (activeTab === 'history') loadLoopAnalysis(true);
                else if (activeTab === 'fdb' && macInput.trim()) runFdbTrace(macInput, true);
                else loadSyslogEvents();
              }}
              disabled={analysisLoading || traceLoading || syslogLoading}
              className="flex items-center gap-1.5 px-3 py-1.5 rounded-xl text-xs font-medium bg-cyan-500/15 hover:bg-cyan-500/25 border border-cyan-500/40 text-cyan-200 transition-colors disabled:opacity-50"
            >
              <RefreshCw
                size={14}
                className={analysisLoading || traceLoading || syslogLoading ? 'animate-spin' : ''}
              />
              Refresh FDB
            </button>

            <button
              type="button"
              onClick={() => setClearModalOpen(true)}
              disabled={!status?.totalStored}
              className="flex items-center gap-1.5 px-3 py-1.5 rounded-xl text-xs font-medium bg-rose-950/60 hover:bg-rose-900/70 border border-rose-700/60 text-rose-200 transition-colors disabled:opacity-40"
              title="Bersihkan log simulasi / syslog tersimpan"
            >
              <Trash2 size={14} />
              Bersihkan Log
            </button>
          </div>
        </div>

        {/* Collapsible MikroTik Setup Guide */}
        {showSetupGuide && (
          <div className="bg-slate-900/80 border border-cyan-500/30 rounded-2xl p-4 space-y-2.5">
            <div className="flex items-center justify-between gap-2">
              <div className="flex items-center gap-2 text-xs font-semibold text-cyan-300">
                <Terminal size={15} />
                <span>Perintah RouterOS untuk Mengirim Syslog ke NOCWatch (UDP {status?.port || 5514})</span>
              </div>
              <button
                type="button"
                onClick={copyCommand}
                className="flex items-center gap-1 px-2.5 py-1 rounded-lg text-[11px] bg-slate-800 hover:bg-slate-700 border border-slate-700 text-slate-200"
              >
                {copiedCmd ? <Check size={12} className="text-emerald-400" /> : <Copy size={12} />}
                {copiedCmd ? 'Disalin' : 'Salin CLI'}
              </button>
            </div>
            <pre className="text-[11px] font-mono bg-slate-950 border border-slate-800 rounded-xl p-3 text-slate-200 overflow-x-auto">
              {mikrotikCmd}
            </pre>
            <p className="text-[11px] text-slate-400">
              Pastikan firewall mengizinkan UDP port {status?.port || 5514} menuju server NOCWatch. Total syslog tersimpan saat ini:{' '}
              <span className="text-slate-200 font-semibold">{status?.totalStored ?? 0}</span> ({status?.loopProtectCount ?? 0} event loop_protect).
            </p>
          </div>
        )}

        {/* Tabs */}
        <div className="flex items-center gap-2 border-b border-slate-800 pb-2">
          <button
            type="button"
            onClick={() => setActiveTab('history')}
            className={`px-3.5 py-2 rounded-xl text-xs font-semibold transition-colors flex items-center gap-2 ${
              activeTab === 'history'
                ? 'bg-cyan-500/15 text-cyan-200 border border-cyan-500/40'
                : 'text-slate-400 hover:text-slate-200 hover:bg-slate-900'
            }`}
          >
            <ShieldAlert size={14} />
            History Loop & Pemantul
            {analysis?.totalEvents > 0 && (
              <span className="px-1.5 py-0.5 rounded-full text-[10px] bg-rose-500/20 text-rose-300 border border-rose-500/40">
                {analysis.totalEvents}
              </span>
            )}
          </button>

          <button
            type="button"
            onClick={() => setActiveTab('fdb')}
            className={`px-3.5 py-2 rounded-xl text-xs font-semibold transition-colors flex items-center gap-2 ${
              activeTab === 'fdb'
                ? 'bg-cyan-500/15 text-cyan-200 border border-cyan-500/40'
                : 'text-slate-400 hover:text-slate-200 hover:bg-slate-900'
            }`}
          >
            <Search size={14} />
            FDB MAC Trace
          </button>

          <button
            type="button"
            onClick={() => setActiveTab('syslog')}
            className={`px-3.5 py-2 rounded-xl text-xs font-semibold transition-colors flex items-center gap-2 ${
              activeTab === 'syslog'
                ? 'bg-cyan-500/15 text-cyan-200 border border-cyan-500/40'
                : 'text-slate-400 hover:text-slate-200 hover:bg-slate-900'
            }`}
          >
            <Layers size={14} />
            Semua Syslog
            {status?.totalStored > 0 && (
              <span className="px-1.5 py-0.5 rounded-full text-[10px] bg-slate-800 text-slate-300">
                {status.totalStored}
              </span>
            )}
          </button>
        </div>

        {/* TAB 1: LOOP HISTORY & REFLECTOR CORRELATION */}
        {activeTab === 'history' && (
          <div className="space-y-4">
            {analysisError && (
              <div className="p-3 rounded-xl bg-rose-500/10 border border-rose-500/30 text-xs text-rose-300">
                {analysisError}
              </div>
            )}

            {analysisLoading && !analysis ? (
              <div className="p-8 text-center text-xs text-slate-400 bg-slate-900/50 border border-slate-800 rounded-2xl">
                Memuat korelasi syslog & tabel FDB LibreNMS...
              </div>
            ) : !analysis || analysis.totalEvents === 0 ? (
              <div className="p-8 text-center bg-slate-900/50 border border-slate-800 rounded-2xl space-y-3">
                <CheckCircle2 size={28} className="mx-auto text-emerald-400" />
                <div className="text-sm font-semibold text-slate-200">
                  Belum ada insiden <code className="text-cyan-300">loop_protect</code> yang tercatat
                </div>
                <p className="text-xs text-slate-400 max-w-xl mx-auto">
                  Listener Syslog UDP port <span className="text-slate-200 font-semibold">{status?.port || 5514}</span> sedang aktif.
                  Begitu ada router/switch MikroTik mengirim log <em>loop detected</em>, NOCWatch akan otomatis mengkorelasikan{' '}
                  <code className="text-cyan-300">originMac</code> ke tabel FDB LibreNMS untuk menunjuk port pemantulnya.
                </p>
                <div className="pt-1 flex items-center justify-center gap-2">
                  <button
                    type="button"
                    onClick={() => setActiveTab('fdb')}
                    className="px-3.5 py-2 rounded-xl text-xs font-semibold bg-cyan-500/15 hover:bg-cyan-500/25 border border-cyan-500/40 text-cyan-200"
                  >
                    Coba FDB MAC Trace Manual
                  </button>
                  <button
                    type="button"
                    onClick={() => setShowSetupGuide(true)}
                    className="px-3.5 py-2 rounded-xl text-xs font-medium bg-slate-800 hover:bg-slate-700 border border-slate-700 text-slate-200"
                  >
                    Lihat Setup MikroTik
                  </button>
                </div>
              </div>
            ) : (
              <>
                {/* Hotspots Pemantul */}
                <div className="space-y-2.5">
                  <h2 className="text-xs font-bold uppercase tracking-wider text-slate-400">
                    Kandidat Pemantul (Hotspot MAC)
                  </h2>
                  <div className="grid grid-cols-1 md:grid-cols-2 gap-3">
                    {analysis.hotspots.map((hs, idx) => {
                      const origin = hs.likelyOrigin;
                      return (
                        <div
                          key={hs.originMac || idx}
                          className="bg-slate-900/70 border border-slate-800 rounded-2xl p-4 space-y-2.5"
                        >
                          <div className="flex items-start justify-between gap-2">
                            <div>
                              <div className="flex items-center gap-2 flex-wrap">
                                <span className="font-mono text-sm font-bold text-amber-300">
                                  {hs.originMac || 'MAC tidak diketahui'}
                                </span>
                                <span className="px-2 py-0.5 rounded-full text-[10px] font-semibold bg-rose-500/20 text-rose-300 border border-rose-500/30">
                                  {hs.count}x loop
                                </span>
                                {hs.diagnosisType === 'cross_vlan_leak' && (
                                  <span className="px-2 py-0.5 rounded-full text-[10px] font-semibold bg-purple-500/20 text-purple-200 border border-purple-500/40">
                                    Cross-VLAN Leak
                                  </span>
                                )}
                                {hs.diagnosisType === 'qinq_reflection' && (
                                  <span className="px-2 py-0.5 rounded-full text-[10px] font-semibold bg-sky-500/20 text-sky-200 border border-sky-500/40">
                                    Pantulan QinQ 0x88a8
                                  </span>
                                )}
                              </div>
                              {hs.ownerInfo && (
                                <div className="text-[11px] text-cyan-300 mt-0.5">
                                  Pemilik MAC: <span className="font-semibold">{hs.ownerInfo.deviceName}</span> ({hs.ownerInfo.portName})
                                </div>
                              )}
                              <div className="text-[11px] text-slate-400 mt-0.5 flex items-center gap-1.5">
                                <Clock size={11} />
                                Terakhir: {formatTime(hs.lastSeenAt)}
                              </div>
                            </div>

                            {hs.originMac && (
                              <button
                                type="button"
                                onClick={() => handleJumpToFdbTrace(hs.originMac)}
                                className="px-2.5 py-1 rounded-lg text-[11px] font-medium bg-cyan-500/15 hover:bg-cyan-500/25 border border-cyan-500/40 text-cyan-200 shrink-0"
                              >
                                Lacak FDB
                              </button>
                            )}
                          </div>

                          <div className="text-xs text-slate-200 bg-slate-950/70 border border-slate-800 rounded-xl p-2.5">
                            {hs.verdict}
                          </div>

                          <div className="flex flex-wrap gap-1.5 text-[11px]">
                            <span className="px-2 py-0.5 rounded-md bg-slate-800 text-slate-300">
                              Pelapor: {hs.reporters.join(', ')}
                            </span>
                            {hs.rxInterfaces.length > 0 && (
                              <span className="px-2 py-0.5 rounded-md bg-slate-800 text-slate-300">
                                RX If: {hs.rxInterfaces.join(', ')}
                              </span>
                            )}
                            {origin && (
                              <span
                                className={`px-2 py-0.5 rounded-md border ${
                                  origin.isTrunk
                                    ? 'bg-amber-500/10 border-amber-500/30 text-amber-300'
                                    : 'bg-emerald-500/10 border-emerald-500/30 text-emerald-300'
                                }`}
                              >
                                {origin.isTrunk ? 'Trunk LLDP' : 'Port Akses'} • VLAN {origin.vlanId ?? '-'}
                              </span>
                            )}
                          </div>
                        </div>
                      );
                    })}
                  </div>
                </div>

                {/* Timeline Events */}
                <div className="space-y-2.5">
                  <h2 className="text-xs font-bold uppercase tracking-wider text-slate-400">
                    Timeline Kejadian Loop ({analysis.events.length})
                  </h2>
                  <div className="bg-slate-900/70 border border-slate-800 rounded-2xl divide-y divide-slate-800/80">
                    {analysis.events.map((ev) => (
                      <div key={ev.id} className="p-3.5 space-y-1.5">
                        <div className="flex flex-wrap items-center justify-between gap-2">
                          <div className="flex items-center gap-2 text-xs">
                            <AlertTriangle size={14} className="text-rose-400 shrink-0" />
                            <span className="font-semibold text-slate-100">{ev.reporter?.deviceName}</span>
                            <span className="text-slate-500">({ev.sourceIp})</span>
                            {ev.parsed?.rxInterface && (
                              <span className="px-2 py-0.5 rounded-md bg-slate-800 text-cyan-300 font-mono text-[11px]">
                                rx: {ev.parsed.rxInterface}
                              </span>
                            )}
                            {ev.parsed?.originMac && (
                              <button
                                type="button"
                                onClick={() => handleJumpToFdbTrace(ev.parsed.originMac)}
                                className="px-2 py-0.5 rounded-md bg-amber-500/15 hover:bg-amber-500/25 border border-amber-500/30 text-amber-300 font-mono text-[11px]"
                              >
                                origin: {ev.parsed.originMac}
                              </button>
                            )}
                          </div>
                          <span className="text-[11px] text-slate-400">{formatTime(ev.receivedAt)}</span>
                        </div>
                        <div className="text-xs text-emerald-300/90">{ev.verdict}</div>
                        <div className="text-[11px] font-mono text-slate-400 break-all">{ev.message}</div>
                      </div>
                    ))}
                  </div>
                </div>
              </>
            )}
          </div>
        )}

        {/* TAB 2: FDB MAC TRACE */}
        {activeTab === 'fdb' && (
          <div className="space-y-4">
            <form
              onSubmit={(e) => {
                e.preventDefault();
                runFdbTrace(macInput, false);
              }}
              className="flex flex-col sm:flex-row gap-2 bg-slate-900/70 border border-slate-800 rounded-2xl p-4"
            >
              <div className="relative flex-1">
                <Search size={15} className="absolute left-3 top-1/2 -translate-y-1/2 text-slate-400" />
                <input
                  type="text"
                  value={macInput}
                  onChange={(e) => setMacInput(e.target.value)}
                  placeholder="Masukkan MAC address atau sebagian hex (contoh: 00:0a:f7:39:90:12 atau 399012)"
                  className="w-full pl-9 pr-3 py-2 rounded-xl bg-slate-950 border border-slate-700 text-xs text-slate-100 placeholder:text-slate-500 focus:outline-none focus:border-cyan-500 font-mono"
                />
              </div>
              <button
                type="submit"
                disabled={traceLoading || !macInput.trim()}
                className="px-4 py-2 rounded-xl text-xs font-semibold bg-cyan-500 hover:bg-cyan-400 text-slate-950 transition-colors disabled:opacity-50 shrink-0"
              >
                {traceLoading ? 'Melacak...' : 'Lacak di FDB'}
              </button>
            </form>

            {traceError && (
              <div className="p-3 rounded-xl bg-rose-500/10 border border-rose-500/30 text-xs text-rose-300">
                {traceError}
              </div>
            )}

            {traceResult && (
              <div className="space-y-3">
                {/* MAC Owner Banner if MAC belongs to a known device port */}
                {traceResult.owners?.length > 0 && (
                  <div className="p-3 rounded-2xl bg-cyan-950/40 border border-cyan-500/40 text-xs flex flex-wrap items-center justify-between gap-2">
                    <div>
                      <span className="text-cyan-300 font-semibold">Pemilik Asli MAC {traceResult.formattedMac}: </span>
                      <span className="text-white font-bold">
                        {traceResult.owners[0].deviceName} : {traceResult.owners[0].portName}
                      </span>
                      {traceResult.owners.length > 1 && (
                        <span className="text-slate-400 ml-1">
                          (+{traceResult.owners.length - 1} interface VLAN/bridge pada perangkat yang sama)
                        </span>
                      )}
                    </div>
                    {onFocusDeviceOnTopology && (
                      <button
                        type="button"
                        onClick={() => handleFocusDevice(traceResult.owners[0].deviceId)}
                        className="px-2.5 py-1 rounded-lg bg-slate-800 hover:bg-slate-700 border border-slate-700 text-cyan-300 text-[11px] font-semibold"
                      >
                        Fokus Pemilik
                      </button>
                    )}
                  </div>
                )}

                {/* Summary Card */}
                <div className="grid grid-cols-1 md:grid-cols-4 gap-3">
                  <div className="bg-slate-900/70 border border-slate-800 rounded-2xl p-3.5">
                    <div className="text-[11px] text-slate-400">Total Kecocokan FDB</div>
                    <div className="text-xl font-bold text-slate-100 mt-0.5">{traceResult.summary.totalMatches}</div>
                    <div className="text-[11px] text-slate-500">di {traceResult.summary.uniqueDevices} perangkat</div>
                  </div>
                  <div className="bg-slate-900/70 border border-slate-800 rounded-2xl p-3.5">
                    <div className="text-[11px] text-slate-400">Kandidat Port Akses</div>
                    <div className="text-xl font-bold text-emerald-400 mt-0.5">
                      {traceResult.summary.edgeCandidateCount}
                    </div>
                    <div className="text-[11px] text-slate-500">non-trunk / edge port</div>
                  </div>
                  <div className="bg-slate-900/70 border border-slate-800 rounded-2xl p-3.5 md:col-span-2">
                    <div className="text-[11px] text-slate-400">Kandidat Asal Utama (Likely Origin)</div>
                    {traceResult.summary.likelyOrigin ? (
                      <div className="mt-1 flex items-center justify-between gap-2">
                        <div>
                          <div className="text-sm font-bold text-cyan-300">
                            {traceResult.summary.likelyOrigin.deviceName} : {traceResult.summary.likelyOrigin.portName}
                          </div>
                          <div className="text-[11px] text-slate-400">
                            VLAN {traceResult.summary.likelyOrigin.vlanId ? traceResult.summary.likelyOrigin.vlanId : 'Default / -'} •{' '}
                            {traceResult.summary.likelyOrigin.isTrunk ? 'Trunk LLDP' : 'Port Akses / Edge'}
                          </div>
                        </div>
                        {onFocusDeviceOnTopology && (
                          <button
                            type="button"
                            onClick={() => handleFocusDevice(traceResult.summary.likelyOrigin.deviceId)}
                            className="flex items-center gap-1 px-2.5 py-1.5 rounded-xl text-[11px] font-medium bg-slate-800 hover:bg-slate-700 border border-slate-700 text-slate-200 shrink-0"
                          >
                            <Crosshair size={12} className="text-cyan-400" />
                            Peta
                          </button>
                        )}
                      </div>
                    ) : (
                      <div className="text-xs text-slate-500 mt-1">Tidak ada kecocokan di tabel FDB.</div>
                    )}
                  </div>
                </div>

                {/* Matches Table */}
                {traceResult.matches.length > 0 && (
                  <div className="bg-slate-900/70 border border-slate-800 rounded-2xl overflow-hidden">
                    <div className="overflow-x-auto">
                      <table className="w-full text-left text-xs">
                        <thead className="bg-slate-950/70 text-[11px] uppercase text-slate-400 border-b border-slate-800">
                          <tr>
                            <th className="px-4 py-2.5">Perangkat</th>
                            <th className="px-4 py-2.5">Port</th>
                            <th className="px-4 py-2.5">Tipe</th>
                            <th className="px-4 py-2.5">VLAN</th>
                            <th className="px-4 py-2.5">MAC</th>
                            <th className="px-4 py-2.5">Update FDB</th>
                            <th className="px-4 py-2.5 text-right">Aksi</th>
                          </tr>
                        </thead>
                        <tbody className="divide-y divide-slate-800/70">
                          {traceResult.matches.map((m, i) => (
                            <tr key={`${m.fdbId || i}-${m.portId}`} className="hover:bg-slate-800/30">
                              <td className="px-4 py-2.5 font-medium text-slate-100">{m.deviceName}</td>
                              <td className="px-4 py-2.5">
                                <div className="font-mono text-cyan-300">{m.portName}</div>
                                {m.portAlias && <div className="text-[10px] text-slate-400">{m.portAlias}</div>}
                              </td>
                              <td className="px-4 py-2.5">
                                {m.isTrunk ? (
                                  <span className="px-2 py-0.5 rounded-md text-[10px] bg-amber-500/10 border border-amber-500/30 text-amber-300">
                                    Trunk → {m.lldpNeighbor?.deviceName}
                                  </span>
                                ) : (
                                  <span className="px-2 py-0.5 rounded-md text-[10px] bg-emerald-500/10 border border-emerald-500/30 text-emerald-300">
                                    Port Akses / Edge
                                  </span>
                                )}
                              </td>
                              <td className="px-4 py-2.5 font-mono text-slate-300">
                                {m.vlanId ? m.vlanId : <span className="text-slate-500">Default / -</span>}
                              </td>
                              <td className="px-4 py-2.5 font-mono text-slate-200">{m.mac}</td>
                              <td className="px-4 py-2.5 text-slate-400">{formatTime(m.updatedAt)}</td>
                              <td className="px-4 py-2.5 text-right">
                                {onFocusDeviceOnTopology && (
                                  <button
                                    type="button"
                                    onClick={() => handleFocusDevice(m.deviceId)}
                                    className="px-2 py-1 rounded-lg text-[11px] bg-slate-800 hover:bg-slate-700 text-slate-200"
                                  >
                                    Fokus
                                  </button>
                                )}
                              </td>
                            </tr>
                          ))}
                        </tbody>
                      </table>
                    </div>
                  </div>
                )}
              </div>
            )}
          </div>
        )}

        {/* TAB 3: ALL SYSLOG EVENTS */}
        {activeTab === 'syslog' && (
          <div className="space-y-3">
            <div className="flex flex-col sm:flex-row gap-2 bg-slate-900/70 border border-slate-800 rounded-2xl p-3">
              <select
                value={syslogCategory}
                onChange={(e) => setSyslogCategory(e.target.value)}
                className="px-3 py-2 rounded-xl bg-slate-950 border border-slate-700 text-xs text-slate-200"
              >
                <option value="">Semua Kategori</option>
                <option value="loop_protect">loop_protect</option>
                <option value="interface">interface</option>
                <option value="bridge_stp">bridge_stp</option>
                <option value="system">system</option>
              </select>
              <input
                type="text"
                value={syslogSearch}
                onChange={(e) => setSyslogSearch(e.target.value)}
                placeholder="Filter IP, hostname, atau isi pesan..."
                className="flex-1 px-3 py-2 rounded-xl bg-slate-950 border border-slate-700 text-xs text-slate-100 placeholder:text-slate-500"
              />
              <button
                type="button"
                onClick={loadSyslogEvents}
                className="px-3.5 py-2 rounded-xl text-xs font-medium bg-slate-800 hover:bg-slate-700 border border-slate-700 text-slate-200"
              >
                Filter
              </button>
            </div>

            <div className="bg-slate-900/70 border border-slate-800 rounded-2xl overflow-hidden">
              {syslogEvents.length === 0 ? (
                <div className="p-6 text-center text-xs text-slate-400">
                  Belum ada log syslog yang masuk pada filter ini.
                </div>
              ) : (
                <div className="divide-y divide-slate-800/70 max-h-[540px] overflow-y-auto">
                  {syslogEvents.map((ev) => (
                    <div key={ev.id} className="p-3 text-xs space-y-1">
                      <div className="flex items-center justify-between gap-2">
                        <div className="flex items-center gap-2">
                          <span className="px-2 py-0.5 rounded-md text-[10px] font-semibold bg-slate-800 text-cyan-300">
                            {ev.category}
                          </span>
                          <span className="font-semibold text-slate-200">{ev.hostTag || ev.sourceIp}</span>
                          <span className="text-slate-500">{ev.sourceIp}</span>
                        </div>
                        <span className="text-[11px] text-slate-400">{formatTime(ev.receivedAt)}</span>
                      </div>
                      <div className="font-mono text-[11px] text-slate-300 break-all">{ev.message}</div>
                    </div>
                  ))}
                </div>
              )}
            </div>
          </div>
        )}
      </div>

      {/* Clear Syslog Confirmation Modal */}
      {clearModalOpen && (
        <div
          className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-slate-950/80 backdrop-blur-sm"
          onClick={() => !clearing && setClearModalOpen(false)}
        >
          <div
            onClick={(e) => e.stopPropagation()}
            className="w-full max-w-md bg-slate-900 border border-slate-700 rounded-2xl p-5 space-y-4 text-xs text-slate-200 shadow-2xl"
          >
            <div className="flex items-start justify-between gap-3">
              <div className="flex items-center gap-2.5">
                <div className="p-2 rounded-xl bg-rose-500/15 border border-rose-500/40 text-rose-300">
                  <Trash2 size={18} />
                </div>
                <div>
                  <h3 className="text-sm font-bold text-white">Bersihkan Log Syslog &amp; Loop</h3>
                  <p className="text-[11px] text-slate-400">
                    Total tersimpan: {status?.totalStored ?? 0} log ({status?.loopProtectCount ?? 0} loop_protect)
                  </p>
                </div>
              </div>
              <button
                type="button"
                disabled={clearing}
                onClick={() => setClearModalOpen(false)}
                className="p-1 text-slate-400 hover:text-white"
              >
                <X size={16} />
              </button>
            </div>

            <p className="text-[11px] text-slate-300 leading-relaxed">
              Pilih apakah ingin menghapus hanya hasil deteksi/simulasi <code className="text-cyan-300">loop_protect</code> atau seluruh log syslog yang tersimpan di server.
            </p>

            <div className="flex flex-col sm:flex-row items-stretch sm:items-center justify-end gap-2 pt-1">
              <button
                type="button"
                disabled={clearing}
                onClick={() => setClearModalOpen(false)}
                className="px-3.5 py-2 rounded-xl bg-slate-800 hover:bg-slate-700 text-slate-200 font-semibold"
              >
                Batal
              </button>
              {(status?.loopProtectCount ?? 0) > 0 && (
                <button
                  type="button"
                  disabled={clearing}
                  onClick={() => handleClearLogs('loop_protect')}
                  className="px-3.5 py-2 rounded-xl bg-amber-600 hover:bg-amber-500 text-slate-950 font-bold disabled:opacity-50"
                >
                  {clearing ? 'Menghapus...' : 'Hapus Loop Protect Saja'}
                </button>
              )}
              <button
                type="button"
                disabled={clearing}
                onClick={() => handleClearLogs('')}
                className="px-3.5 py-2 rounded-xl bg-rose-600 hover:bg-rose-500 text-white font-semibold disabled:opacity-50"
              >
                {clearing ? 'Menghapus...' : 'Hapus Semua Log'}
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
};
