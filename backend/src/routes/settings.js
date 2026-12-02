import express from 'express';
import { getLibreConfig, testConnection, updateLibreConfig } from '../services/librenms.js';

export const settingsRouter = express.Router();

/**
 * GET /api/settings
 * Returns current LibreNMS config and active status
 */
settingsRouter.get('/', async (req, res) => {
  try {
    const config = getLibreConfig();
    const testResult = await testConnection();

    res.json({
      success: true,
      config: {
        url: config.url,
        tokenMasked: config.tokenMasked,
        hasToken: config.hasToken
      },
      status: {
        connected: testResult.success,
        deviceCount: testResult.deviceCount || 0,
        latencyMs: testResult.latencyMs || 0,
        message: testResult.message || testResult.error
      }
    });
  } catch (err) {
    res.status(500).json({ success: false, error: err.message });
  }
});

/**
 * POST /api/settings/test
 * Test credentials without saving
 */
settingsRouter.post('/test', async (req, res) => {
  try {
    const { url, token } = req.body;
    if (!url) {
      return res.status(400).json({ success: false, error: 'URL LibreNMS harus diisi' });
    }

    const result = await testConnection(url, token);
    res.json(result);
  } catch (err) {
    res.status(500).json({ success: false, error: err.message });
  }
});

/**
 * POST /api/settings
 * Save new LibreNMS configuration
 */
settingsRouter.post('/', async (req, res) => {
  try {
    const { url, token } = req.body;
    if (!url) {
      return res.status(400).json({ success: false, error: 'URL LibreNMS harus diisi' });
    }

    const updated = await updateLibreConfig(url, token);
    res.json({
      success: true,
      message: `Pengaturan berhasil disimpan! Terhubung ke ${updated.deviceCount} perangkat.`,
      config: getLibreConfig()
    });
  } catch (err) {
    res.status(400).json({ success: false, error: err.message });
  }
});
