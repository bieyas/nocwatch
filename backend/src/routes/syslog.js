import express from 'express';
import { clearSyslogEvents, getSyslogStatus, querySyslogEvents } from '../services/syslogReceiver.js';
import { traceMacAddress, analyzeLoopReflectors } from '../services/fdbTrace.js';

export const syslogRouter = express.Router();

/**
 * GET /api/syslog/status
 */
syslogRouter.get('/status', (req, res) => {
  res.json(getSyslogStatus());
});

/**
 * GET /api/syslog/events?category=loop_protect&sourceIp=...&mac=...&search=...&limit=100
 */
syslogRouter.get('/events', (req, res) => {
  const { category, sourceIp, mac, search, limit } = req.query;
  const items = querySyslogEvents({
    category: category ? String(category) : undefined,
    sourceIp: sourceIp ? String(sourceIp) : undefined,
    mac: mac ? String(mac) : undefined,
    search: search ? String(search) : undefined,
    limit: limit ? Number(limit) : 100
  });
  res.json({
    status: getSyslogStatus(),
    count: items.length,
    events: items
  });
});

/**
 * GET /api/syslog/fdb-trace?mac=00:0a:f7:39:90:12&refresh=1&limit=100
 */
syslogRouter.get('/fdb-trace', async (req, res) => {
  try {
    const mac = String(req.query.mac || '').trim();
    if (!mac) {
      return res.status(400).json({ error: 'Parameter ?mac= wajib diisi' });
    }
    const forceRefresh = req.query.refresh === '1' || req.query.refresh === 'true';
    const limit = req.query.limit ? Math.min(200, Math.max(1, Number(req.query.limit))) : 100;
    const result = await traceMacAddress(mac, { forceRefresh, limit });
    res.json(result);
  } catch (err) {
    const status = err.message?.includes('Format MAC tidak valid') ? 400 : 502;
    res.status(status).json({ error: err.message });
  }
});

/**
 * GET /api/syslog/loop-analysis?limit=50&refresh=1
 */
syslogRouter.get('/loop-analysis', async (req, res) => {
  try {
    const forceRefresh = req.query.refresh === '1' || req.query.refresh === 'true';
    const limit = req.query.limit ? Math.min(200, Math.max(1, Number(req.query.limit))) : 50;
    const result = await analyzeLoopReflectors({ limit, forceRefresh });
    res.json({
      status: getSyslogStatus(),
      ...result
    });
  } catch (err) {
    res.status(502).json({ error: err.message });
  }
});

/**
 * DELETE /api/syslog/events?category=loop_protect
 */
syslogRouter.delete('/events', (req, res) => {
  const category = req.query.category ? String(req.query.category) : undefined;
  const result = clearSyslogEvents({ category });
  res.json({
    success: true,
    ...result,
    status: getSyslogStatus()
  });
});
