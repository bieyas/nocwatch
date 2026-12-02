import React, { useState, useEffect } from 'react';
import {
  X,
  Settings,
  Server,
  Key,
  Eye,
  EyeOff,
  CheckCircle2,
  AlertTriangle,
  RefreshCw,
  Save,
  Activity,
  ExternalLink,
  HelpCircle,
  ChevronDown,
  ChevronUp,
  ShieldCheck,
  Zap
} from 'lucide-react';

export const SettingsModal = ({ isOpen, onClose, onSaved }) => {
  const [url, setUrl] = useState('');
  const [token, setToken] = useState('');
  const [showToken, setShowToken] = useState(false);
  const [tokenMasked, setTokenMasked] = useState('');
  const [hasToken, setHasToken] = useState(false);

  // Connection status & feedback states
  const [loadingConfig, setLoadingConfig] = useState(true);
  const [status, setStatus] = useState({
    connected: false,
    deviceCount: 0,
    latencyMs: 0,
    message: ''
  });

  const [testing, setTesting] = useState(false);
  const [testResult, setTestResult] = useState(null); // { success: bool, message: string, deviceCount?: number, latencyMs?: number }

  const [saving, setSaving] = useState(false);
  const [saveResult, setSaveResult] = useState(null);

  const [showHelpGuide, setShowHelpGuide] = useState(false);

  // Fetch current settings on open
  useEffect(() => {
    if (!isOpen) return;

    let isMounted = true;
    setLoadingConfig(true);
    setTestResult(null);
    setSaveResult(null);

    fetch('/api/settings')
      .then((res) => res.json())
      .then((data) => {
        if (!isMounted) return;
        if (data.success && data.config) {
          setUrl(data.config.url || '');
          setTokenMasked(data.config.tokenMasked || '');
          setHasToken(data.config.hasToken || false);
          setToken(''); // Keep empty so user only types if replacing
          if (data.status) {
            setStatus(data.status);
          }
        }
      })
      .catch((err) => {
        if (isMounted) {
          setStatus({
            connected: false,
            deviceCount: 0,
            latencyMs: 0,
            message: 'Gagal memuat konfigurasi: ' + err.message
          });
        }
      })
      .finally(() => {
        if (isMounted) setLoadingConfig(false);
      });

    return () => {
      isMounted = false;
    };
  }, [isOpen]);

  if (!isOpen) return null;

  // Handle Test Connection
  const handleTestConnection = async (e) => {
    if (e) e.preventDefault();
    if (!url.trim()) {
      setTestResult({
        success: false,
        message: 'Mohon isi URL Server LibreNMS terlebih dahulu.'
      });
      return;
    }

    setTesting(true);
    setTestResult(null);
    setSaveResult(null);

    try {
      const res = await fetch('/api/settings/test', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          url: url.trim(),
          token: token.trim() || undefined // If blank, backend will use existing token
        })
      });

      const data = await res.json();
      setTestResult(data);

      if (data.success) {
        setStatus({
          connected: true,
          deviceCount: data.deviceCount || 0,
          latencyMs: data.latencyMs || 0,
          message: data.message
        });
      } else {
        setStatus((prev) => ({
          ...prev,
          connected: false,
          message: data.error || data.message
        }));
      }
    } catch (err) {
      setTestResult({
        success: false,
        message: 'Gagal menghubungi backend API: ' + err.message
      });
    } finally {
      setTesting(false);
    }
  };

  // Handle Save Settings
  const handleSaveSettings = async (e) => {
    e.preventDefault();
    if (!url.trim()) {
      setSaveResult({
        success: false,
        message: 'URL Server LibreNMS tidak boleh kosong.'
      });
      return;
    }

    setSaving(true);
    setSaveResult(null);
    setTestResult(null);

    try {
      const res = await fetch('/api/settings', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          url: url.trim(),
          token: token.trim() || undefined
        })
      });

      const data = await res.json();

      if (data.success) {
        setSaveResult({
          success: true,
          message: data.message || 'Pengaturan berhasil disimpan!'
        });
        if (data.config) {
          setUrl(data.config.url);
          setTokenMasked(data.config.tokenMasked);
          setHasToken(data.config.hasToken);
          setToken('');
        }
        // Notify parent to refresh topology
        if (onSaved) {
          setTimeout(() => {
            onSaved();
          }, 800);
        }
      } else {
        setSaveResult({
          success: false,
          message: data.error || 'Gagal menyimpan pengaturan.'
        });
      }
    } catch (err) {
      setSaveResult({
        success: false,
        message: 'Kesalahan jaringan: ' + err.message
      });
    } finally {
      setSaving(false);
    }
  };

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center p-3 sm:p-4 bg-black/75 backdrop-blur-md animate-in fade-in duration-200">
      <div 
        className="w-full max-w-lg bg-slate-900 border border-slate-800 rounded-2xl shadow-2xl overflow-hidden flex flex-col max-h-[90vh] text-slate-200 animate-in zoom-in-95 duration-200"
        onClick={(e) => e.stopPropagation()}
      >
        {/* Header */}
        <div className="px-5 py-4 border-b border-slate-800 flex items-center justify-between bg-slate-950/60">
          <div className="flex items-center gap-2.5">
            <div className="w-8 h-8 rounded-lg bg-gradient-to-tr from-cyan-600 to-blue-600 flex items-center justify-center text-white shadow-md shadow-cyan-500/20">
              <Settings size={18} />
            </div>
            <div>
              <h2 className="font-bold text-sm sm:text-base text-white">
                Pengaturan LibreNMS API
              </h2>
              <p className="text-[11px] text-slate-400">
                Konfigurasi host server dan kredensial API REST
              </p>
            </div>
          </div>
          <button
            onClick={onClose}
            className="w-8 h-8 rounded-lg flex items-center justify-center text-slate-400 hover:text-white hover:bg-slate-800 transition-colors"
          >
            <X size={18} />
          </button>
        </div>

        {/* Content Body */}
        <div className="p-5 overflow-y-auto space-y-4 text-xs sm:text-sm">
          {/* Live Status Badge */}
          <div className={`p-3 rounded-xl border flex items-center justify-between gap-3 ${
            status.connected 
              ? 'bg-emerald-950/30 border-emerald-800/60 text-emerald-300' 
              : 'bg-rose-950/30 border-rose-800/60 text-rose-300'
          }`}>
            <div className="flex items-center gap-2.5 min-w-0">
              <span className="relative flex h-2.5 w-2.5 shrink-0">
                <span className={`animate-ping absolute inline-flex h-full w-full rounded-full opacity-75 ${
                  status.connected ? 'bg-emerald-400' : 'bg-rose-400'
                }`}></span>
                <span className={`relative inline-flex rounded-full h-2.5 w-2.5 ${
                  status.connected ? 'bg-emerald-500' : 'bg-rose-500'
                }`}></span>
              </span>
              <div className="min-w-0">
                <div className="font-semibold text-white flex items-center gap-1.5 truncate">
                  <span>{status.connected ? 'Terhubung ke LibreNMS' : 'Tidak Terhubung'}</span>
                  {status.connected && (
                    <span className="text-[10px] px-1.5 py-0.5 rounded bg-emerald-900/60 text-emerald-200 border border-emerald-700/50">
                      {status.deviceCount} Perangkat
                    </span>
                  )}
                </div>
                <div className="text-[11px] text-slate-400 truncate">
                  {status.latencyMs > 0 && `Latency: ${status.latencyMs}ms • `}
                  {status.message || 'Belum ada status koneksi'}
                </div>
              </div>
            </div>

            <button
              type="button"
              onClick={handleTestConnection}
              disabled={testing || loadingConfig}
              className="px-2.5 py-1.5 rounded-lg bg-slate-800 hover:bg-slate-750 text-slate-200 text-xs font-medium border border-slate-700 flex items-center gap-1.5 shrink-0 transition-colors disabled:opacity-50"
              title="Ping ulang server"
            >
              <RefreshCw size={12} className={testing ? 'animate-spin text-cyan-400' : ''} />
              <span className="hidden sm:inline">Uji Ulang</span>
            </button>
          </div>

          {/* Form */}
          <form onSubmit={handleSaveSettings} className="space-y-4">
            {/* URL Input */}
            <div className="space-y-1.5">
              <label className="block text-xs font-semibold text-slate-300">
                URL Server LibreNMS
              </label>
              <div className="relative flex items-center">
                <div className="absolute left-3 text-slate-400 pointer-events-none">
                  <Server size={15} />
                </div>
                <input
                  type="url"
                  required
                  value={url}
                  onChange={(e) => setUrl(e.target.value)}
                  placeholder="https://librenms.fastkho.online"
                  className="w-full pl-9 pr-3 py-2 bg-slate-950/80 border border-slate-700 focus:border-cyan-500 rounded-xl text-slate-100 font-mono text-xs sm:text-sm placeholder-slate-500 outline-none transition-colors"
                />
              </div>
              <p className="text-[11px] text-slate-400">
                Alamat web LibreNMS Anda (contoh: <code className="text-cyan-400 font-mono">https://librenms.domain.com</code>).
              </p>
            </div>

            {/* API Token Input */}
            <div className="space-y-1.5">
              <div className="flex items-center justify-between">
                <label className="block text-xs font-semibold text-slate-300">
                  LibreNMS API Token
                </label>
                {hasToken && (
                  <span className="text-[10px] text-cyan-400 font-medium flex items-center gap-1">
                    <ShieldCheck size={12} />
                    Tersimpan ({tokenMasked})
                  </span>
                )}
              </div>
              <div className="relative flex items-center">
                <div className="absolute left-3 text-slate-400 pointer-events-none">
                  <Key size={15} />
                </div>
                <input
                  type={showToken ? 'text' : 'password'}
                  value={token}
                  onChange={(e) => setToken(e.target.value)}
                  placeholder={hasToken ? '•••••••••••••••••••••••••••••••• (Biarkan kosong jika tidak diubah)' : 'Masukkan 32 karakter token API'}
                  className="w-full pl-9 pr-10 py-2 bg-slate-950/80 border border-slate-700 focus:border-cyan-500 rounded-xl text-slate-100 font-mono text-xs sm:text-sm placeholder-slate-500 outline-none transition-colors"
                />
                <button
                  type="button"
                  onClick={() => setShowToken(!showToken)}
                  className="absolute right-3 text-slate-400 hover:text-slate-200 transition-colors"
                  title={showToken ? 'Sembunyikan Token' : 'Lihat Token'}
                >
                  {showToken ? <EyeOff size={15} /> : <Eye size={15} />}
                </button>
              </div>
              <p className="text-[11px] text-slate-400">
                Token otentikasi REST API LibreNMS dengan hak akses pembacaan perangkat.
              </p>
            </div>

            {/* Test Result Alert */}
            {testResult && (
              <div className={`p-3 rounded-xl border text-xs flex items-start gap-2.5 animate-in fade-in duration-150 ${
                testResult.success
                  ? 'bg-emerald-950/40 border-emerald-700/60 text-emerald-200'
                  : 'bg-rose-950/40 border-rose-700/60 text-rose-200'
              }`}>
                {testResult.success ? (
                  <CheckCircle2 size={16} className="text-emerald-400 shrink-0 mt-0.5" />
                ) : (
                  <AlertTriangle size={16} className="text-rose-400 shrink-0 mt-0.5" />
                )}
                <div className="flex-1">
                  <div className="font-semibold text-white">
                    {testResult.success ? 'Koneksi Berhasil!' : 'Koneksi Gagal'}
                  </div>
                  <div className="text-[11px] mt-0.5">
                    {testResult.message}
                    {testResult.latencyMs && (
                      <span className="ml-1 opacity-80 font-mono">({testResult.latencyMs}ms)</span>
                    )}
                  </div>
                </div>
              </div>
            )}

            {/* Save Result Alert */}
            {saveResult && (
              <div className={`p-3 rounded-xl border text-xs flex items-start gap-2.5 animate-in fade-in duration-150 ${
                saveResult.success
                  ? 'bg-cyan-950/40 border-cyan-700/60 text-cyan-200'
                  : 'bg-rose-950/40 border-rose-700/60 text-rose-200'
              }`}>
                {saveResult.success ? (
                  <CheckCircle2 size={16} className="text-cyan-400 shrink-0 mt-0.5" />
                ) : (
                  <AlertTriangle size={16} className="text-rose-400 shrink-0 mt-0.5" />
                )}
                <div className="flex-1">
                  <div className="font-semibold text-white">
                    {saveResult.success ? 'Berhasil Disimpan!' : 'Gagal Menyimpan'}
                  </div>
                  <div className="text-[11px] mt-0.5">
                    {saveResult.message}
                  </div>
                </div>
              </div>
            )}

            {/* Action Buttons */}
            <div className="pt-2 flex items-center justify-between gap-2 border-t border-slate-800">
              <button
                type="button"
                onClick={handleTestConnection}
                disabled={testing || saving || !url.trim()}
                className="px-3.5 py-2 rounded-xl bg-slate-800 hover:bg-slate-750 text-slate-200 border border-slate-700 font-medium text-xs flex items-center gap-1.5 transition-colors disabled:opacity-50"
              >
                <Activity size={14} className={testing ? 'animate-pulse text-cyan-400' : 'text-slate-400'} />
                <span>{testing ? 'Menguji...' : 'Uji Koneksi'}</span>
              </button>

              <div className="flex items-center gap-2">
                <button
                  type="button"
                  onClick={onClose}
                  className="px-3.5 py-2 rounded-xl bg-slate-800/80 hover:bg-slate-800 text-slate-300 font-medium text-xs transition-colors"
                >
                  Tutup
                </button>
                <button
                  type="submit"
                  disabled={saving || testing || !url.trim()}
                  className="px-4 py-2 rounded-xl bg-cyan-600 hover:bg-cyan-500 text-white font-semibold text-xs flex items-center gap-1.5 shadow-md shadow-cyan-600/30 transition-all disabled:opacity-50"
                >
                  <Save size={14} className={saving ? 'animate-pulse' : ''} />
                  <span>{saving ? 'Menyimpan...' : 'Simpan Perubahan'}</span>
                </button>
              </div>
            </div>
          </form>

          {/* Collapsible Tutorial / Help */}
          <div className="mt-4 pt-3 border-t border-slate-800/80">
            <button
              type="button"
              onClick={() => setShowHelpGuide(!showHelpGuide)}
              className="w-full flex items-center justify-between text-left text-slate-400 hover:text-cyan-300 transition-colors py-1"
            >
              <span className="flex items-center gap-1.5 font-medium text-[11px]">
                <HelpCircle size={13} className="text-cyan-400" />
                Cara Mendapatkan API Token LibreNMS?
              </span>
              {showHelpGuide ? <ChevronUp size={13} /> : <ChevronDown size={13} />}
            </button>

            {showHelpGuide && (
              <div className="mt-2.5 p-3 rounded-xl bg-slate-950/60 border border-slate-800/80 text-[11px] text-slate-300 space-y-2 animate-in fade-in duration-150">
                <ol className="list-decimal list-inside space-y-1 text-slate-400">
                  <li>Buka panel web <span className="text-white font-medium">LibreNMS</span> Anda dan login sebagai admin.</li>
                  <li>Di menu atas, pilih icon gear <span className="text-cyan-300 font-medium">Settings (⚙️) ➔ API ➔ API Tokens</span>.</li>
                  <li>Klik tombol <span className="text-emerald-400 font-medium">+ Create API Token</span>.</li>
                  <li>Beri deskripsi misalnya <code className="text-cyan-300 font-mono">NOC-Topology</code> dan klik Simpan.</li>
                  <li>Salin token string 32 digit yang muncul dan tempelkan ke kolom form di atas.</li>
                </ol>
                <div className="text-[10px] text-slate-500 pt-1 border-t border-slate-800">
                  💡 Tips: Token ini disimpan secara aman di file <code className="text-slate-400">backend/.env</code> lokal server Anda.
                </div>
              </div>
            )}
          </div>
        </div>
      </div>
    </div>
  );
};
