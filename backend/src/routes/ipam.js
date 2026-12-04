import express from 'express';
import { auditSubnetLiveness, buildIpamSnapshot, parseCidr, isValidIpv4, ipToInt, intToIp } from '../services/ipam.js';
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
    const { cidr, oldCidr, description = '', category, isContainer, vrf, vlanId, role, site } = req.body || {};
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
    const cleanVrf = String(vrf || '').trim();
    const cleanVlan = vlanId !== undefined && vlanId !== '' && !Number.isNaN(Number(vlanId)) ? Number(vlanId) : null;
    const entry = {
      cidr: parsed.cidr,
      description: String(description || ''),
      ...(category ? { category } : {}),
      ...(typeof isContainer === 'boolean' ? { isContainer } : {}),
      ...(cleanVrf && cleanVrf !== 'global' ? { vrf: cleanVrf } : {}),
      ...(cleanVlan !== null ? { vlanId: cleanVlan } : {}),
      ...(role ? { role: String(role).trim() } : {}),
      ...(site ? { site: String(site).trim() } : {})
    };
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
        status: String(status || 'reserved'),
        updatedAt: new Date().toISOString()
      };
    }

    current.ipamAllocations = allocs;
    await writeStorage(current);
    res.json({ success: true, allocations: allocs });
  } catch (err) {
    res.status(500).json({ success: false, error: err.message });
  }
});

/**
 * POST /api/ipam/allocations/range
 * Reserve a contiguous IPv4 range (e.g. DHCP / PPPoE pool)
 */
ipamRouter.post('/allocations/range', async (req, res) => {
  try {
    const { startIp, endIp, cidr = '', label = '', notes = '', status = 'reserved' } = req.body || {};
    if (!isValidIpv4(startIp) || !isValidIpv4(endIp)) {
      return res.status(400).json({ success: false, error: 'Start IP dan End IP harus format IPv4 yang valid' });
    }
    const startInt = ipToInt(startIp);
    const endInt = ipToInt(endIp);
    if (startInt > endInt) {
      return res.status(400).json({ success: false, error: 'Start IP tidak boleh lebih besar dari End IP' });
    }
    const count = endInt - startInt + 1;
    if (count > 512) {
      return res.status(400).json({ success: false, error: 'Maksimal 512 IP per reservasi range' });
    }

    const current = await readStorage();
    const allocs = current.ipamAllocations && typeof current.ipamAllocations === 'object'
      ? { ...current.ipamAllocations }
      : {};

    const nowIso = new Date().toISOString();
    for (let cur = startInt; cur <= endInt; cur += 1) {
      const ip = intToIp(cur >>> 0);
      allocs[ip] = {
        cidr,
        label: String(label || ''),
        notes: String(notes || ''),
        status: String(status || 'reserved'),
        updatedAt: nowIso
      };
    }

    current.ipamAllocations = allocs;
    await writeStorage(current);
    res.json({ success: true, count, startIp, endIp });
  } catch (err) {
    res.status(500).json({ success: false, error: err.message });
  }
});

/**
 * GET /api/ipam/audit?cidr=103.10.10.0/24
 * On-demand ICMP ping sweep + PTR + Shadow IP audit (/24 or smaller)
 */
ipamRouter.get('/audit', async (req, res) => {
  try {
    const cidr = String(req.query.cidr || '').trim();
    if (!cidr) {
      return res.status(400).json({ success: false, error: 'Parameter ?cidr= wajib diisi' });
    }
    const result = await auditSubnetLiveness(cidr);
    res.json({ success: true, ...result });
  } catch (err) {
    const status = err.message?.includes('Format CIDR') || err.message?.includes('prefix /24') ? 400 : 500;
    res.status(status).json({ success: false, error: err.message });
  }
});
