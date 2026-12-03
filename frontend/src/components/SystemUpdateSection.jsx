import React, { useCallback, useEffect, useState } from 'react';
import {
  CheckCircle2,
  DownloadCloud,
  GitBranch,
  RefreshCw,
  Terminal,
} from 'lucide-react';

export const SystemUpdateSection = () => {
  const [info, setInfo] = useState(null);
  const [checking, setChecking] = useState(false);
  const [updating, setUpdating] = useState(false);
  const [showLogs, setShowLogs] = useState(false);
  const [error, setError] = useState('');
  const [restartedReady, setRestartedReady] = useState(false);
  const [preUpdateCommit, setPreUpdateCommit] = useState(null);

  const fetchStatus = useCallback(async (checkRemote = false) => {
    if (checkRemote) setChecking(true);
    setError('');
    try {
      const res = await fetch(
        checkRemote ? '/api/system/update-status?check=1' : '/api/system/update-status'
      );
      const json = await res.json();
      if (!res.ok || !json.success) throw new Error(json.error || 'Gagal membaca status update');
      setInfo(json);
      if (json.updateInProgress) setUpdating(true);
      return json;
    } catch (err) {
      setError(err.message);
      return null;
    } finally {
      if (checkRemote) setChecking(false);
    }
  }, []);

  useEffect(() => {
    fetchStatus(false);
  }, [fetchStatus]);

  useEffect(() => {
    if (!updating) return;
    const timer = setInterval(async () => {
      try {
        const res = await fetch('/api/system/update-status');
        if (!res.ok) return;
        const json = await res.json();
        setInfo(json);
        const logDone =
          (json.logTail || '').includes('[deploy] Update complete.') ||
          (json.logTail || '').includes('[deploy] Already up to date');
        const commitChanged =
          preUpdateCommit && json.localCommit && json.localCommit !== preUpdateCommit;

        if (commitChanged || (!json.updateInProgress && logDone)) {
          setUpdating(false);
          setRestartedReady(true);
        }
      } catch {
        // Server is restarting via PM2 — keep polling
      }
    }, 2500);
    return () => clearInterval(timer);
  }, [updating, preUpdateCommit]);

  const handleStartUpdate = async () => {
    if (
      !window.confirm(
        'Jalankan ./deploy.sh sekarang? Server akan pull dari GitHub (main), build ulang frontend, dan restart PM2.'
      )
    ) {
      return;
    }
    setError('');
    setRestartedReady(false);
    setPreUpdateCommit(info?.localCommit || null);
    setShowLogs(true);
    setUpdating(true);
    try {
      const res = await fetch('/api/system/update', { method: 'POST' });
      const json = await res.json();
      if (!res.ok || !json.success) {
        setUpdating(false);
        throw new Error(json.error || 'Gagal memulai update');
      }
    } catch (err) {
      setUpdating(false);
      setError(err.message);
    }
  };

  return (
    <section className="p-4 rounded-2xl bg-slate-900/90 border border-slate-800 space-y-3">
      <div className="flex items-center justify-between gap-2 flex-wrap">
        <div className="flex items-center gap-2">
          <DownloadCloud size={16} className="text-cyan-400" />
          <h2 className="text-sm font-bold text-white">Update Sistem (GitHub Production)</h2>
        </div>

        <div className="flex items-center gap-2">
          <button
            type="button"
            onClick={() => fetchStatus(true)}
            disabled={checking || updating}
            className="px-3 py-1.5 rounded-lg bg-slate-800 hover:bg-slate-700 text-slate-200 border border-slate-700 text-xs font-semibold flex items-center gap-1.5 disabled:opacity-50"
          >
            <RefreshCw size={12} className={checking ? 'animate-spin text-cyan-400' : ''} />
            <span>{checking ? 'Memeriksa...' : 'Cek Update'}</span>
          </button>

          {info?.supportsSelfUpdate && (
            <button
              type="button"
              onClick={handleStartUpdate}
              disabled={updating}
              className="px-3 py-1.5 rounded-lg bg-cyan-600 hover:bg-cyan-500 text-white text-xs font-semibold flex items-center gap-1.5 disabled:opacity-50"
            >
              <DownloadCloud size={13} />
              <span>{updating ? 'Mengupdate...' : 'Update Sekarang'}</span>
            </button>
          )}
        </div>
      </div>

      {/* Version & Remote Status */}
      <div className="p-3 rounded-xl bg-slate-950 border border-slate-800 flex items-center justify-between gap-3 flex-wrap text-xs">
        <div className="flex items-center gap-2 flex-wrap">
          <GitBranch size={14} className="text-cyan-400 shrink-0" />
          <span className="text-slate-400">Branch:</span>
          <span className="font-mono font-bold text-white">{info?.branch || '...'}</span>
          <span className="text-slate-600">•</span>
          <span className="text-slate-400">Commit:</span>
          <span className="font-mono text-cyan-300">{info?.localCommit || '...'}</span>
        </div>

        <div className="text-[11px]">
          {info?.remoteCommit ? (
            info.hasUpdate ? (
              <span className="px-2 py-0.5 rounded bg-amber-950/70 border border-amber-500/50 text-amber-200 font-semibold">
                Tersedia {info.behindCount} update baru ({info.remoteCommit})
              </span>
            ) : (
              <span className="px-2 py-0.5 rounded bg-emerald-950/60 border border-emerald-500/40 text-emerald-300 font-semibold inline-flex items-center gap-1">
                <CheckCircle2 size={11} /> Sudah versi terbaru
              </span>
            )
          ) : info && !info.supportsSelfUpdate ? (
            <span className="text-slate-500">
              Self-update aktif di server Linux production (`deploy.sh`)
            </span>
          ) : (
            <span className="text-slate-500">Klik &quot;Cek Update&quot; untuk memeriksa GitHub</span>
          )}
        </div>
      </div>

      {restartedReady && (
        <div className="p-3 rounded-xl bg-emerald-950/50 border border-emerald-500/50 text-emerald-200 text-xs flex items-center justify-between gap-2">
          <span>Update selesai dan server sudah aktif kembali!</span>
          <button
            type="button"
            onClick={() => window.location.reload()}
            className="px-3 py-1 rounded-lg bg-emerald-600 hover:bg-emerald-500 text-white font-semibold"
          >
            Muat Ulang Halaman
          </button>
        </div>
      )}

      {(error || info?.checkError) && (
        <div className="p-2.5 rounded-xl bg-rose-950/50 border border-rose-500/40 text-rose-200 text-xs">
          {error || info?.checkError}
        </div>
      )}

      {/* Deploy Log Toggle */}
      {(info?.logTail || showLogs) && (
        <div className="space-y-1.5">
          <button
            type="button"
            onClick={() => setShowLogs((prev) => !prev)}
            className="text-[11px] text-slate-400 hover:text-cyan-300 flex items-center gap-1"
          >
            <Terminal size={12} />
            <span>{showLogs ? 'Sembunyikan Log Deploy' : 'Lihat Log Deploy Terakhir'}</span>
          </button>
          {showLogs && (
            <pre className="p-3 rounded-xl bg-black/70 border border-slate-800 text-[11px] font-mono text-slate-300 max-h-48 overflow-y-auto whitespace-pre-wrap">
              {info?.logTail || 'Menunggu output ./deploy.sh...'}
            </pre>
          )}
        </div>
      )}
    </section>
  );
};
