import express from 'express';
import {
  listTopologies,
  createTopology,
  updateTopologyMeta,
  deleteTopology
} from '../services/storage.js';

export const topologiesRouter = express.Router();

/**
 * GET /api/topologies
 */
topologiesRouter.get('/', async (req, res) => {
  try {
    const topologies = await listTopologies();
    res.json({ success: true, topologies });
  } catch (err) {
    res.status(500).json({ success: false, error: err.message });
  }
});

/**
 * POST /api/topologies
 */
topologiesRouter.post('/', async (req, res) => {
  try {
    const { name, description, mode, includedDeviceIds, copyFromId } = req.body || {};
    if (!name || !String(name).trim()) {
      return res.status(400).json({ success: false, error: 'Nama topologi wajib diisi' });
    }
    const { meta, topologies } = await createTopology({
      name,
      description,
      mode,
      includedDeviceIds,
      copyFromId
    });
    res.json({ success: true, topology: meta, topologies });
  } catch (err) {
    res.status(500).json({ success: false, error: err.message });
  }
});

/**
 * PUT /api/topologies/:id
 */
topologiesRouter.put('/:id', async (req, res) => {
  try {
    const { id } = req.params;
    const { meta, topologies } = await updateTopologyMeta(id, req.body || {});
    res.json({ success: true, topology: meta, topologies });
  } catch (err) {
    res.status(400).json({ success: false, error: err.message });
  }
});

/**
 * DELETE /api/topologies/:id
 */
topologiesRouter.delete('/:id', async (req, res) => {
  try {
    const { id } = req.params;
    const topologies = await deleteTopology(id);
    res.json({ success: true, topologies });
  } catch (err) {
    res.status(400).json({ success: false, error: err.message });
  }
});
