import express from 'express';
import { buildIpamSnapshot, parseCidr, isValidIpv4 } from '../services/ipam.js';
import { readStorage, writeStorage } from '../services/storage.js';

export const ipamRouter = express.Router();

/**
 * GET /api/ipam
 * Returns aggregated subnets, IP entries, conflict alerts, and stats
 */
ipamRouter.get('/', async (req, res) => {
  try {
    const forceRefresh = req.query.refresh === '1';
    const snapshot = await buildIpamSnapshot({ forceRefresh });
    res.json({ success: true, ...snapshot });
  } catch (err) {
    console.error('IPAM snapshot error:', err);
    res.status(500).json({ success: false, error: err.message });
  }
});

/**
 * POST /api/ipam/subnets
 * Add or update a custom IPAM subnet block
 */
ipamRouter.post('/subnets', async (req, res) => {
  try {
    const { cidr, oldCidr, description = '', category } = req.body || {};
    const parsed = parseCidr(cidr);
    if (!parsed) {
      return res.status(400).json({ success: false, error: 'Format CIDR tidak valid (contoh: 103.10.10.0/24)' });
    }
    const current = await readStorage();
    let list = Array.isArray(current.ipamSubnets) ? [...current.ipamSubnets] : [];
    if (oldCidr && oldCidr !== parsed.cidr) {
      list = list.filter((s) => s.cidr !== oldCidr);
    }
    const idx = list.findIndex((s) => s.cidr === parsed.cidr);
    const entry = { cidr: parsed.cidr, description: String(description || ''), ...(category ? { category } : {}) };
    if (idx >= 0) list[idx] = entry;
    else list.push(entry);

    current.ipamSubnets = list;
    await writeStorage(current);
    res.json({ success: true, subnet: entry });
  } catch (err) {
    res.status(500).json({ success: false, error: err.message });
  }
});

/**
 * DELETE /api/ipam/subnets
 */
ipamRouter.delete('/subnets', async (req, res) => {
  try {
    const { cidr } = req.body || {};
    const current = await readStorage();
    current.ipamSubnets = (current.ipamSubnets || []).filter((s) => s.cidr !== cidr);
    await writeStorage(current);
    res.json({ success: true });
  } catch (err) {
    res.status(500).json({ success: false, error: err.message });
  }
});

/**
 * PUT /api/ipam/allocations/:ip
 * Reserve / annotate a specific IP address
 */
ipamRouter.put('/allocations/:ip', async (req, res) => {
  try {
    const { ip } = req.params;
    if (!isValidIpv4(ip)) {
      return res.status(400).json({ success: false, error: 'Alamat IPv4 tidak valid' });
    }
    const { cidr = '', label = '', notes = '', status = 'reserved', remove = false } = req.body || {};
    const current = await readStorage();
    const allocs = current.ipamAllocations && typeof current.ipamAllocations === 'object'
      ? { ...current.ipamAllocations }
      : {};

    if (remove) {
      delete allocs[ip];
    } else {
      allocs[ip] = {
        cidr,
        label: String(label || ''),
        notes: String(notes || ''),
        status: String(status || 'reserved')
      };
    }

    current.ipamAllocations = allocs;
    await writeStorage(current);
    res.json({ success: true, allocations: allocs });
  } catch (err) {
    res.status(500).json({ success: false, error: err.message });
  }
});
