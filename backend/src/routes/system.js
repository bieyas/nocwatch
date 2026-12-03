import express from 'express';
import fs from 'fs';
import fsp from 'fs/promises';
import path from 'path';
import { execFile, spawn } from 'child_process';
import { promisify } from 'util';
import { fileURLToPath } from 'url';

const execFileAsync = promisify(execFile);

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);
const APP_ROOT = path.resolve(__dirname, '../../..');
const DATA_DIR = path.resolve(__dirname, '../../data');
const DEPLOY_LOG = path.join(DATA_DIR, 'deploy.log');
const DEPLOY_SCRIPT = path.join(APP_ROOT, 'deploy.sh');

export const systemRouter = express.Router();

let updateInProgress = false;

async function runGit(args, timeout = 8000) {
  const { stdout } = await execFileAsync('git', args, {
    cwd: APP_ROOT,
    timeout,
  });
  return String(stdout || '').trim();
}

async function readDeployLogTail(maxLines = 35) {
  try {
    const content = await fsp.readFile(DEPLOY_LOG, 'utf-8');
    const lines = content.split(/\r?\n/);
    return lines.slice(-maxLines).join('\n').trim();
  } catch {
    return '';
  }
}

/**
 * GET /api/system/update-status?check=1
 * Returns current git commit/branch, remote comparison (if check=1), and deploy.log tail.
 */
systemRouter.get('/update-status', async (req, res) => {
  try {
    const shouldCheckRemote = req.query.check === '1';
    const supportsSelfUpdate =
      process.platform !== 'win32' && fs.existsSync(DEPLOY_SCRIPT);

    const [branch, localCommit, localDate, logTail] = await Promise.all([
      runGit(['rev-parse', '--abbrev-ref', 'HEAD']).catch(() => 'unknown'),
      runGit(['rev-parse', '--short', 'HEAD']).catch(() => 'unknown'),
      runGit(['log', '-1', '--format=%ci', 'HEAD']).catch(() => ''),
      readDeployLogTail(35),
    ]);

    let remoteCommit = null;
    let behindCount = 0;
    let checkError = null;

    if (shouldCheckRemote) {
      try {
        await runGit(['fetch', 'origin', 'main'], 15000);
        remoteCommit = await runGit(['rev-parse', '--short', 'origin/main']);
        const countStr = await runGit(['rev-list', '--count', 'HEAD..origin/main']);
        behindCount = Number(countStr || 0);
      } catch (err) {
        checkError = err.message;
      }
    }

    res.json({
      success: true,
      supportsSelfUpdate,
      platform: process.platform,
      branch,
      localCommit,
      localDate,
      remoteCommit,
      behindCount,
      hasUpdate: behindCount > 0,
      updateInProgress,
      checkError,
      logTail,
    });
  } catch (err) {
    res.status(500).json({ success: false, error: err.message });
  }
});

/**
 * POST /api/system/update
 * Triggers ./deploy.sh in a detached background process so PM2 restart does not kill the update.
 */
systemRouter.post('/update', async (req, res) => {
  try {
    if (process.platform === 'win32') {
      return res.status(400).json({
        success: false,
        error: 'Auto-update via deploy.sh hanya didukung di server Linux production.',
      });
    }

    if (!fs.existsSync(DEPLOY_SCRIPT)) {
      return res.status(404).json({
        success: false,
        error: 'Script deploy.sh tidak ditemukan di root aplikasi.',
      });
    }

    if (updateInProgress) {
      return res.status(409).json({
        success: false,
        error: 'Proses update sedang berjalan.',
      });
    }

    await fsp.mkdir(DATA_DIR, { recursive: true });
    const header = `\n=== [${new Date().toISOString()}] Triggering deploy.sh from UI ===\n`;
    await fsp.appendFile(DEPLOY_LOG, header, 'utf-8');

    const logFd = fs.openSync(DEPLOY_LOG, 'a');
    updateInProgress = true;

    const child = spawn('bash', [DEPLOY_SCRIPT], {
      cwd: APP_ROOT,
      detached: true,
      stdio: ['ignore', logFd, logFd],
    });

    child.on('exit', () => {
      updateInProgress = false;
    });
    child.on('error', () => {
      updateInProgress = false;
    });

    child.unref();
    fs.closeSync(logFd);

    res.json({
      success: true,
      message: 'Update dimulai di background. Server akan restart otomatis setelah build selesai.',
    });
  } catch (err) {
    updateInProgress = false;
    res.status(500).json({ success: false, error: err.message });
  }
});
