import express from 'express';
import compression from 'compression';
import cors from 'cors';
import dotenv from 'dotenv';
import fs from 'fs';
import path from 'path';
import { fileURLToPath } from 'url';
import { topologyRouter } from './routes/topology.js';
import { topologiesRouter } from './routes/topologies.js';
import { settingsRouter } from './routes/settings.js';
import { ipamRouter } from './routes/ipam.js';
import { systemRouter } from './routes/system.js';
import { syslogRouter } from './routes/syslog.js';
import { startBackgroundPoller } from './services/librenms.js';
import { startSyslogReceiver } from './services/syslogReceiver.js';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);
dotenv.config({ path: path.resolve(__dirname, '../.env') });

const app = express();
const PORT = process.env.PORT || 3001;

app.use(compression());
app.use(cors());
app.use(express.json());

// API Routes
app.use('/api/topology', topologyRouter);
app.use('/api/topologies', topologiesRouter);
app.use('/api/settings', settingsRouter);
app.use('/api/ipam', ipamRouter);
app.use('/api/system', systemRouter);
app.use('/api/syslog', syslogRouter);

// Health check
app.get('/health', (req, res) => {
  res.json({ status: 'ok', timestamp: new Date().toISOString() });
});

// Serve built frontend in production when frontend/dist exists
const FRONTEND_DIST = path.resolve(__dirname, '../../frontend/dist');
if (fs.existsSync(FRONTEND_DIST)) {
  app.use(express.static(FRONTEND_DIST));
  app.get('*', (req, res, next) => {
    if (req.path.startsWith('/api/') || req.path === '/health') return next();
    res.sendFile(path.join(FRONTEND_DIST, 'index.html'));
  });
}

app.listen(PORT, () => {
  console.log(`Topology Backend running on http://localhost:${PORT}`);
  startBackgroundPoller();
  startSyslogReceiver();
});
