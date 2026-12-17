const express = require('express');
const { query } = require('../config/db');
const { authenticateToken, requireRole } = require('../middleware/auth');
const { asyncHandler } = require('../utils/http');

const router = express.Router();

router.use(authenticateToken);

// GET /api/schedules
router.get(
  '/',
  asyncHandler(async (_req, res) => {
    const schedules = await query(
      `SELECT s.*,
              d.name AS device_name,
              d.asset_tag,
              d.location AS device_location,
              u.full_name AS assignee_name,
              DATEDIFF(s.next_due_at, CURDATE()) AS days_until_due,
              CASE WHEN s.next_due_at < CURDATE() AND s.is_active = 1 THEN 1 ELSE 0 END AS is_overdue
       FROM preventive_schedules s
       INNER JOIN devices d ON d.id = s.device_id
       LEFT JOIN users u ON u.id = s.assigned_to
       ORDER BY s.is_active DESC, s.next_due_at ASC`
    );
    return res.json({ schedules });
  })
);

// POST /api/schedules
router.post(
  '/',
  requireRole('admin', 'technician'),
  asyncHandler(async (req, res) => {
    const {
      device_id,
      task_title,
      instructions = '',
      frequency_days = 90,
      next_due_at,
      assigned_to = null
    } = req.body || {};

    if (!device_id || !task_title || !next_due_at) {
      return res.status(400).json({ error: 'Device, task title, and next due date are required.' });
    }

    const result = await query(
      `INSERT INTO preventive_schedules
       (device_id, task_title, instructions, frequency_days, next_due_at, assigned_to)
       VALUES (?, ?, ?, ?, ?, ?)`,
      [
        Number(device_id),
        task_title.trim(),
        instructions ? instructions.trim() : null,
        Math.max(1, Number(frequency_days || 90)),
        next_due_at,
        assigned_to ? Number(assigned_to) : null
      ]
    );

    const [created] = await query(
      `SELECT s.*, d.name AS device_name, d.asset_tag
       FROM preventive_schedules s
       INNER JOIN devices d ON d.id = s.device_id
       WHERE s.id = ?`,
      [result.insertId]
    );
    return res.status(201).json({ schedule: created });
  })
);

// POST /api/schedules/:id/complete
router.post(
  '/:id/complete',
  requireRole('admin', 'technician'),
  asyncHandler(async (req, res) => {
    const rows = await query('SELECT * FROM preventive_schedules WHERE id = ?', [req.params.id]);
    if (rows.length === 0) {
      return res.status(404).json({ error: 'Schedule not found.' });
    }
    const schedule = rows[0];
    const { notes = '', parts_used = '', downtime_minutes = 0 } = req.body || {};

    await query(
      `UPDATE preventive_schedules
       SET last_performed_at = CURDATE(),
           next_due_at = DATE_ADD(CURDATE(), INTERVAL frequency_days DAY)
       WHERE id = ?`,
      [schedule.id]
    );

    const actionText = notes.trim()
      ? `Preventive check completed (${schedule.task_title}): ${notes.trim()}`
      : `Preventive check completed: ${schedule.task_title}`;

    await query(
      `INSERT INTO maintenance_logs (ticket_id, device_id, performed_by, action_taken, parts_used, downtime_minutes)
       VALUES (NULL, ?, ?, ?, ?, ?)`,
      [
        schedule.device_id,
        req.user.id,
        actionText,
        parts_used ? parts_used.trim() : null,
        Math.max(0, Number(downtime_minutes || 0))
      ]
    );

    const [updated] = await query(
      `SELECT s.*,
              d.name AS device_name,
              d.asset_tag,
              DATEDIFF(s.next_due_at, CURDATE()) AS days_until_due,
              0 AS is_overdue
       FROM preventive_schedules s
       INNER JOIN devices d ON d.id = s.device_id
       WHERE s.id = ?`,
      [schedule.id]
    );

    return res.json({ schedule: updated });
  })
);

// DELETE /api/schedules/:id
router.delete(
  '/:id',
  requireRole('admin', 'technician'),
  asyncHandler(async (req, res) => {
    const result = await query('DELETE FROM preventive_schedules WHERE id = ?', [req.params.id]);
    if (result.affectedRows === 0) {
      return res.status(404).json({ error: 'Schedule not found.' });
    }
    return res.json({ deleted: true });
  })
);

module.exports = router;
