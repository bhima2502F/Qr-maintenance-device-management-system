const express = require('express');
const crypto = require('crypto');
const { query } = require('../config/db');
const { authenticateToken, requireRole } = require('../middleware/auth');
const { asyncHandler } = require('../utils/http');

const router = express.Router();

router.use(authenticateToken);

function generateTicketNumber() {
  const year = new Date().getFullYear();
  const suffix = crypto.randomBytes(2).toString('hex').toUpperCase();
  return `TKT-${year}-${suffix}`;
}

// GET /api/tickets?status=&priority=&device_id=&search=
router.get(
  '/',
  asyncHandler(async (req, res) => {
    const { status = '', priority = '', device_id = '', search = '' } = req.query;
    const conditions = [];
    const params = [];

    if (status.trim()) {
      conditions.push('t.status = ?');
      params.push(status.trim());
    }
    if (priority.trim()) {
      conditions.push('t.priority = ?');
      params.push(priority.trim());
    }
    if (device_id) {
      conditions.push('t.device_id = ?');
      params.push(Number(device_id));
    }
    if (search.trim()) {
      const like = `%${search.trim()}%`;
      conditions.push('(t.ticket_number LIKE ? OR t.title LIKE ? OR d.name LIKE ? OR d.asset_tag LIKE ?)');
      params.push(like, like, like, like);
    }

    const whereClause = conditions.length ? `WHERE ${conditions.join(' AND ')}` : '';
    const tickets = await query(
      `SELECT t.*,
              d.name AS device_name,
              d.asset_tag,
              d.location AS device_location,
              d.status AS device_status,
              u1.full_name AS reporter_name,
              u2.full_name AS assignee_name
       FROM maintenance_tickets t
       INNER JOIN devices d ON d.id = t.device_id
       LEFT JOIN users u1 ON u1.id = t.reported_by
       LEFT JOIN users u2 ON u2.id = t.assigned_to
       ${whereClause}
       ORDER BY FIELD(t.status, 'open', 'in_progress', 'completed', 'cancelled'),
                FIELD(t.priority, 'critical', 'high', 'medium', 'low'),
                t.created_at DESC`,
      params
    );

    return res.json({ tickets });
  })
);

// GET /api/tickets/logs/recent
router.get(
  '/logs/recent',
  asyncHandler(async (req, res) => {
    const limit = Math.min(Number(req.query.limit || 30), 100);
    const logs = await query(
      `SELECT l.*,
              d.name AS device_name,
              d.asset_tag,
              u.full_name AS technician_name,
              t.ticket_number
       FROM maintenance_logs l
       INNER JOIN devices d ON d.id = l.device_id
       LEFT JOIN users u ON u.id = l.performed_by
       LEFT JOIN maintenance_tickets t ON t.id = l.ticket_id
       ORDER BY l.logged_at DESC
       LIMIT ${limit}`
    );
    return res.json({ logs });
  })
);

// POST /api/tickets
router.post(
  '/',
  asyncHandler(async (req, res) => {
    const {
      device_id,
      title,
      description,
      maintenance_type = 'corrective',
      priority = 'medium',
      assigned_to = null,
      due_date = null
    } = req.body || {};

    if (!device_id || !title || !description) {
      return res.status(400).json({ error: 'Device, title, and description are required.' });
    }

    const devices = await query('SELECT id, status FROM devices WHERE id = ?', [device_id]);
    if (devices.length === 0) {
      return res.status(404).json({ error: 'Selected device does not exist.' });
    }

    const ticketNumber = generateTicketNumber();
    const result = await query(
      `INSERT INTO maintenance_tickets
       (ticket_number, device_id, title, description, maintenance_type, priority, status, reported_by, assigned_to, due_date)
       VALUES (?, ?, ?, ?, ?, ?, 'open', ?, ?, ?)`,
      [
        ticketNumber,
        Number(device_id),
        title.trim(),
        description.trim(),
        maintenance_type,
        priority,
        req.user.id,
        assigned_to ? Number(assigned_to) : null,
        due_date || null
      ]
    );

    if (maintenance_type === 'corrective' && priority === 'critical') {
      await query("UPDATE devices SET status = 'faulty' WHERE id = ?", [device_id]);
    }

    const [created] = await query(
      `SELECT t.*, d.name AS device_name, d.asset_tag
       FROM maintenance_tickets t
       INNER JOIN devices d ON d.id = t.device_id
       WHERE t.id = ?`,
      [result.insertId]
    );
    return res.status(201).json({ ticket: created });
  })
);

// PATCH /api/tickets/:id
router.patch(
  '/:id',
  requireRole('admin', 'technician'),
  asyncHandler(async (req, res) => {
    const existing = await query('SELECT * FROM maintenance_tickets WHERE id = ?', [req.params.id]);
    if (existing.length === 0) {
      return res.status(404).json({ error: 'Maintenance ticket not found.' });
    }
    const prev = existing[0];
    const body = req.body || {};
    const nextStatus = body.status ?? prev.status;
    const completedAt =
      nextStatus === 'completed' && !prev.completed_at
        ? new Date().toISOString().slice(0, 19).replace('T', ' ')
        : nextStatus !== 'completed'
        ? null
        : prev.completed_at;

    await query(
      `UPDATE maintenance_tickets SET
         title = ?,
         description = ?,
         maintenance_type = ?,
         priority = ?,
         status = ?,
         assigned_to = ?,
         due_date = ?,
         cost = ?,
         completed_at = ?
       WHERE id = ?`,
      [
        (body.title ?? prev.title).trim(),
        (body.description ?? prev.description).trim(),
        body.maintenance_type ?? prev.maintenance_type,
        body.priority ?? prev.priority,
        nextStatus,
        body.assigned_to !== undefined ? (body.assigned_to ? Number(body.assigned_to) : null) : prev.assigned_to,
        body.due_date !== undefined ? (body.due_date || null) : prev.due_date,
        body.cost !== undefined ? Number(body.cost || 0) : prev.cost,
        completedAt,
        req.params.id
      ]
    );

    if (nextStatus === 'in_progress') {
      await query("UPDATE devices SET status = 'maintenance' WHERE id = ? AND status != 'retired'", [prev.device_id]);
    } else if (nextStatus === 'completed') {
      const remaining = await query(
        "SELECT COUNT(*) AS cnt FROM maintenance_tickets WHERE device_id = ? AND id != ? AND status IN ('open', 'in_progress')",
        [prev.device_id, prev.id]
      );
      if (remaining[0].cnt === 0) {
        await query("UPDATE devices SET status = 'operational' WHERE id = ? AND status != 'retired'", [prev.device_id]);
      }
    }

    const [updated] = await query(
      `SELECT t.*, d.name AS device_name, d.asset_tag, u2.full_name AS assignee_name
       FROM maintenance_tickets t
       INNER JOIN devices d ON d.id = t.device_id
       LEFT JOIN users u2 ON u2.id = t.assigned_to
       WHERE t.id = ?`,
      [req.params.id]
    );
    return res.json({ ticket: updated });
  })
);

// POST /api/tickets/:id/logs - Log technician work against a ticket (or direct device log if id === 'direct')
router.post(
  '/:id/logs',
  requireRole('admin', 'technician'),
  asyncHandler(async (req, res) => {
    const { action_taken, parts_used = '', downtime_minutes = 0, mark_completed = false, cost } = req.body || {};
    if (!action_taken || !action_taken.trim()) {
      return res.status(400).json({ error: 'Action taken description is required.' });
    }

    let deviceId = req.body.device_id ? Number(req.body.device_id) : null;
    let ticketId = null;

    if (req.params.id !== 'direct') {
      const tickets = await query('SELECT * FROM maintenance_tickets WHERE id = ?', [req.params.id]);
      if (tickets.length === 0) {
        return res.status(404).json({ error: 'Ticket not found.' });
      }
      ticketId = tickets[0].id;
      deviceId = tickets[0].device_id;
    } else if (!deviceId) {
      return res.status(400).json({ error: 'device_id is required for a direct maintenance log.' });
    }

    const result = await query(
      `INSERT INTO maintenance_logs (ticket_id, device_id, performed_by, action_taken, parts_used, downtime_minutes)
       VALUES (?, ?, ?, ?, ?, ?)`,
      [
        ticketId,
        deviceId,
        req.user.id,
        action_taken.trim(),
        parts_used ? parts_used.trim() : null,
        Math.max(0, Number(downtime_minutes || 0))
      ]
    );

    if (ticketId && mark_completed) {
      await query(
        `UPDATE maintenance_tickets
         SET status = 'completed',
             completed_at = NOW(),
             cost = COALESCE(?, cost)
         WHERE id = ?`,
        [cost !== undefined && cost !== '' ? Number(cost) : null, ticketId]
      );
      const remaining = await query(
        "SELECT COUNT(*) AS cnt FROM maintenance_tickets WHERE device_id = ? AND id != ? AND status IN ('open', 'in_progress')",
        [deviceId, ticketId]
      );
      if (remaining[0].cnt === 0) {
        await query("UPDATE devices SET status = 'operational' WHERE id = ? AND status != 'retired'", [deviceId]);
      }
    }

    const [created] = await query(
      `SELECT l.*, u.full_name AS technician_name
       FROM maintenance_logs l
       LEFT JOIN users u ON u.id = l.performed_by
       WHERE l.id = ?`,
      [result.insertId]
    );
    return res.status(201).json({ log: created });
  })
);

module.exports = router;
