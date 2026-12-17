const express = require('express');
const { query } = require('../config/db');
const { authenticateToken, requireRole } = require('../middleware/auth');
const { asyncHandler, getRequestBaseUrl } = require('../utils/http');
const { generateQrToken, extractQrToken, generateQrAssets } = require('../utils/qr');

const router = express.Router();

router.use(authenticateToken);

// GET /api/devices?search=&status=&category=
router.get(
  '/',
  asyncHandler(async (req, res) => {
    const { search = '', status = '', category = '' } = req.query;
    const conditions = [];
    const params = [];

    if (search.trim()) {
      const like = `%${search.trim()}%`;
      conditions.push(
        '(d.asset_tag LIKE ? OR d.name LIKE ? OR d.serial_number LIKE ? OR d.location LIKE ? OR d.qr_token LIKE ?)'
      );
      params.push(like, like, like, like, like);
    }
    if (status.trim()) {
      conditions.push('d.status = ?');
      params.push(status.trim());
    }
    if (category.trim()) {
      conditions.push('d.category = ?');
      params.push(category.trim());
    }

    const whereClause = conditions.length ? `WHERE ${conditions.join(' AND ')}` : '';
    const devices = await query(
      `SELECT d.*,
              (SELECT COUNT(*) FROM maintenance_tickets t WHERE t.device_id = d.id AND t.status IN ('open','in_progress')) AS open_tickets_count,
              (SELECT MAX(l.logged_at) FROM maintenance_logs l WHERE l.device_id = d.id) AS last_serviced_at
       FROM devices d
       ${whereClause}
       ORDER BY d.updated_at DESC, d.id DESC`,
      params
    );

    return res.json({ devices });
  })
);

// GET /api/devices/qr/:token - Lookup device by QR token, scanned URL, asset tag, or serial number
router.get(
  '/qr/:token',
  asyncHandler(async (req, res) => {
    const token = extractQrToken(req.params.token);
    if (!token) {
      return res.status(400).json({ error: 'QR token or asset tag is required.' });
    }

    const rows = await query(
      'SELECT * FROM devices WHERE qr_token = ? OR asset_tag = ? OR serial_number = ? LIMIT 1',
      [token, token, token]
    );

    if (rows.length === 0) {
      return res.status(404).json({ error: `No device found matching "${token}".` });
    }

    const device = rows[0];
    const [tickets, logs, schedules, qr] = await Promise.all([
      query(
        `SELECT t.*, u1.full_name AS reporter_name, u2.full_name AS assignee_name
         FROM maintenance_tickets t
         LEFT JOIN users u1 ON u1.id = t.reported_by
         LEFT JOIN users u2 ON u2.id = t.assigned_to
         WHERE t.device_id = ?
         ORDER BY t.created_at DESC
         LIMIT 20`,
        [device.id]
      ),
      query(
        `SELECT l.*, u.full_name AS technician_name, t.ticket_number
         FROM maintenance_logs l
         LEFT JOIN users u ON u.id = l.performed_by
         LEFT JOIN maintenance_tickets t ON t.id = l.ticket_id
         WHERE l.device_id = ?
         ORDER BY l.logged_at DESC
         LIMIT 20`,
        [device.id]
      ),
      query(
        `SELECT s.*, u.full_name AS assignee_name
         FROM preventive_schedules s
         LEFT JOIN users u ON u.id = s.assigned_to
         WHERE s.device_id = ? AND s.is_active = 1
         ORDER BY s.next_due_at ASC`,
        [device.id]
      ),
      generateQrAssets(device.qr_token, getRequestBaseUrl(req))
    ]);

    return res.json({ device, tickets, logs, schedules, qr });
  })
);

// GET /api/devices/:id
router.get(
  '/:id',
  asyncHandler(async (req, res) => {
    const rows = await query('SELECT * FROM devices WHERE id = ?', [req.params.id]);
    if (rows.length === 0) {
      return res.status(404).json({ error: 'Device not found.' });
    }
    const device = rows[0];
    const [tickets, logs, schedules] = await Promise.all([
      query(
        `SELECT t.*, u1.full_name AS reporter_name, u2.full_name AS assignee_name
         FROM maintenance_tickets t
         LEFT JOIN users u1 ON u1.id = t.reported_by
         LEFT JOIN users u2 ON u2.id = t.assigned_to
         WHERE t.device_id = ?
         ORDER BY t.created_at DESC`,
        [device.id]
      ),
      query(
        `SELECT l.*, u.full_name AS technician_name, t.ticket_number
         FROM maintenance_logs l
         LEFT JOIN users u ON u.id = l.performed_by
         LEFT JOIN maintenance_tickets t ON t.id = l.ticket_id
         WHERE l.device_id = ?
         ORDER BY l.logged_at DESC`,
        [device.id]
      ),
      query(
        `SELECT s.*, u.full_name AS assignee_name
         FROM preventive_schedules s
         LEFT JOIN users u ON u.id = s.assigned_to
         WHERE s.device_id = ?
         ORDER BY s.next_due_at ASC`,
        [device.id]
      )
    ]);
    return res.json({ device, tickets, logs, schedules });
  })
);

// GET /api/devices/:id/qr-image
router.get(
  '/:id/qr-image',
  asyncHandler(async (req, res) => {
    const rows = await query(
      'SELECT id, asset_tag, name, serial_number, location, department, qr_token FROM devices WHERE id = ?',
      [req.params.id]
    );
    if (rows.length === 0) {
      return res.status(404).json({ error: 'Device not found.' });
    }
    const device = rows[0];
    const qr = await generateQrAssets(device.qr_token, getRequestBaseUrl(req));
    return res.json({ device, qr });
  })
);

// POST /api/devices
router.post(
  '/',
  requireRole('admin', 'technician'),
  asyncHandler(async (req, res) => {
    const {
      asset_tag,
      name,
      category,
      manufacturer,
      model,
      serial_number,
      location,
      department,
      status,
      purchase_date,
      warranty_expiry,
      notes
    } = req.body || {};

    if (!asset_tag || !name || !category || !serial_number || !location) {
      return res.status(400).json({
        error: 'Asset tag, device name, category, serial number, and location are required.'
      });
    }

    const qrToken = generateQrToken(asset_tag);
    const result = await query(
      `INSERT INTO devices
       (asset_tag, name, category, manufacturer, model, serial_number, location, department, status, purchase_date, warranty_expiry, qr_token, notes, created_by)
       VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
      [
        asset_tag.trim().toUpperCase(),
        name.trim(),
        category.trim(),
        manufacturer ? manufacturer.trim() : null,
        model ? model.trim() : null,
        serial_number.trim(),
        location.trim(),
        (department || 'Operations').trim(),
        status || 'operational',
        purchase_date || null,
        warranty_expiry || null,
        qrToken,
        notes ? notes.trim() : null,
        req.user.id
      ]
    );

    const [created] = await query('SELECT * FROM devices WHERE id = ?', [result.insertId]);
    const qr = await generateQrAssets(created.qr_token, getRequestBaseUrl(req));
    return res.status(201).json({ device: created, qr });
  })
);

// PUT /api/devices/:id
router.put(
  '/:id',
  requireRole('admin', 'technician'),
  asyncHandler(async (req, res) => {
    const existing = await query('SELECT * FROM devices WHERE id = ?', [req.params.id]);
    if (existing.length === 0) {
      return res.status(404).json({ error: 'Device not found.' });
    }
    const prev = existing[0];
    const body = req.body || {};

    await query(
      `UPDATE devices SET
         asset_tag = ?,
         name = ?,
         category = ?,
         manufacturer = ?,
         model = ?,
         serial_number = ?,
         location = ?,
         department = ?,
         status = ?,
         purchase_date = ?,
         warranty_expiry = ?,
         notes = ?
       WHERE id = ?`,
      [
        (body.asset_tag ?? prev.asset_tag).trim().toUpperCase(),
        (body.name ?? prev.name).trim(),
        (body.category ?? prev.category).trim(),
        body.manufacturer !== undefined ? (body.manufacturer || null) : prev.manufacturer,
        body.model !== undefined ? (body.model || null) : prev.model,
        (body.serial_number ?? prev.serial_number).trim(),
        (body.location ?? prev.location).trim(),
        (body.department ?? prev.department ?? 'Operations').trim(),
        body.status ?? prev.status,
        body.purchase_date !== undefined ? (body.purchase_date || null) : prev.purchase_date,
        body.warranty_expiry !== undefined ? (body.warranty_expiry || null) : prev.warranty_expiry,
        body.notes !== undefined ? (body.notes || null) : prev.notes,
        req.params.id
      ]
    );

    const [updated] = await query('SELECT * FROM devices WHERE id = ?', [req.params.id]);
    return res.json({ device: updated });
  })
);

// DELETE /api/devices/:id
router.delete(
  '/:id',
  requireRole('admin'),
  asyncHandler(async (req, res) => {
    const result = await query('DELETE FROM devices WHERE id = ?', [req.params.id]);
    if (result.affectedRows === 0) {
      return res.status(404).json({ error: 'Device not found.' });
    }
    return res.json({ deleted: true });
  })
);

module.exports = router;
