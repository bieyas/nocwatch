import React, { useCallback, useEffect, useState } from 'react';
import {
  AlertTriangle,
  CheckCircle2,
  DownloadCloud,
  GitBranch,
  RefreshCw,
  Terminal,
  X,
} from 'lucide-react';

export const SystemUpdateSection = () => {
  const [info, setInfo] = useState(null);
  const [checking, setChecking] = useState(false);
  const [updating, setUpdating] = useState(false);
  const [confirmOpen, setConfirmOpen] = useState(false);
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

  const executeUpdate = async () => {
    setConfirmOpen(false);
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
              onClick={() => setConfirmOpen(true)}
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

      {/* Custom Update Confirmation Modal */}
      {confirmOpen && (
        <div
          className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-slate-950/80 backdrop-blur-sm"
          onClick={() => setConfirmOpen(false)}
        >
          <div
            onClick={(e) => e.stopPropagation()}
            className="w-full max-w-md bg-slate-900 border border-slate-700 rounded-2xl p-5 space-y-4 text-xs text-slate-200 shadow-2xl"
          >
            <div className="flex items-start justify-between gap-3">
              <div className="flex items-center gap-2.5">
                <div className="p-2 rounded-xl bg-amber-500/15 border border-amber-500/40 text-amber-300">
                  <AlertTriangle size={18} />
                </div>
                <div>
                  <h3 className="text-sm font-bold text-white">Konfirmasi Update Aplikasi</h3>
                  <p className="text-[11px] text-slate-400">
                    Menjalankan <code className="text-cyan-300">./deploy.sh</code> di server production
                  </p>
                </div>
              </div>
              <button
                type="button"
                onClick={() => setConfirmOpen(false)}
                className="p-1 text-slate-400 hover:text-white"
              >
                <X size={16} />
              </button>
            </div>

            <div className="p-3 rounded-xl bg-slate-950 border border-slate-800 space-y-1.5">
              <div className="flex justify-between">
                <span className="text-slate-400">Branch aktif</span>
                <span className="font-mono font-semibold text-white">{info?.branch || 'main'}</span>
              </div>
              <div className="flex justify-between">
                <span className="text-slate-400">Commit saat ini</span>
                <span className="font-mono text-cyan-300">{info?.localCommit || '-'}</span>
              </div>
              {info?.remoteCommit && (
                <div className="flex justify-between">
                  <span className="text-slate-400">Target GitHub</span>
                  <span className="font-mono text-amber-300">
                    {info.remoteCommit}
                    {info.behindCount > 0 ? ` (+${info.behindCount} commit)` : ''}
                  </span>
                </div>
              )}
            </div>

            <div className="text-[11px] text-slate-300 space-y-1 leading-relaxed">
              <p>Proses update akan melakukan:</p>
              <ul className="list-disc pl-4 text-slate-400 space-y-0.5">
                <li>Pull kode terbaru dari GitHub (<code className="text-slate-200">main</code>)</li>
                <li>Install dependensi &amp; build ulang frontend produksi</li>
                <li>Restart proses PM2 (dashboard akan terputus beberapa detik)</li>
              </ul>
            </div>

            <div className="flex items-center justify-end gap-2 pt-1">
              <button
                type="button"
                onClick={() => setConfirmOpen(false)}
                className="px-3.5 py-2 rounded-xl bg-slate-800 hover:bg-slate-700 text-slate-200 font-semibold"
              >
                Batal
              </button>
              <button
                type="button"
                onClick={executeUpdate}
                className="px-4 py-2 rounded-xl bg-cyan-600 hover:bg-cyan-500 text-white font-semibold flex items-center gap-1.5"
              >
                <DownloadCloud size={14} />
                <span>Ya, Update Sekarang</span>
              </button>
            </div>
          </div>
        </div>
      )}
    </section>
  );
};
