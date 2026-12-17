const path = require('path');
const express = require('express');
const cors = require('cors');
const { healthCheck } = require('./config/db');
const authRoutes = require('./routes/auth.routes');
const devicesRoutes = require('./routes/devices.routes');
const ticketsRoutes = require('./routes/tickets.routes');
const schedulesRoutes = require('./routes/schedules.routes');
const dashboardRoutes = require('./routes/dashboard.routes');

function createApp() {
  const app = express();

  app.use(cors());
  app.use(express.json({ limit: '2mb' }));

  // Serve jsQR locally for offline camera/image QR decoding in browser
  app.get('/vendor/jsQR.js', (_req, res) => {
    res.sendFile(require.resolve('jsqr/dist/jsQR.js'));
  });

  // Health & MySQL connectivity check
  app.get('/api/health', async (_req, res) => {
    const db = await healthCheck();
    res.status(db.connected ? 200 : 503).json({
      status: db.connected ? 'ok' : 'degraded',
      service: 'QR Based Maintenance and Device Management System',
      database: db
    });
  });

  // API routes
  app.use('/api/auth', authRoutes);
  app.use('/api/devices', devicesRoutes);
  app.use('/api/tickets', ticketsRoutes);
  app.use('/api/schedules', schedulesRoutes);
  app.use('/api/dashboard', dashboardRoutes);

  // Serve HTML5 / CSS3 / JS frontend
  const publicDir = path.join(__dirname, '..', 'public');
  app.use(express.static(publicDir));

  app.get('*', (req, res, next) => {
    if (req.path.startsWith('/api/')) {
      return next();
    }
    return res.sendFile(path.join(publicDir, 'index.html'));
  });

  // Central error handler
  app.use((err, _req, res, _next) => {
    if (err && err.code === 'ER_DUP_ENTRY') {
      return res.status(409).json({ error: 'Duplicate record: asset tag, serial number, or email already exists.' });
    }
    if (err && (err.code === 'ECONNREFUSED' || err.code === 'ER_ACCESS_DENIED_ERROR' || err.code === 'ER_BAD_DB_ERROR')) {
      return res.status(503).json({
        error: `Database unavailable (${err.code}). Verify MySQL is running and run "npm run db:init".`
      });
    }
    console.error(err);
    return res.status(err.status || 500).json({ error: err.message || 'Internal server error.' });
  });

  return app;
}

module.exports = { createApp };
