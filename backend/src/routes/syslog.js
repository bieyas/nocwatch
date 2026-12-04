import express from 'express';
import { getSyslogStatus, querySyslogEvents } from '../services/syslogReceiver.js';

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
