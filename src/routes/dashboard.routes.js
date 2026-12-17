const express = require('express');
const { query } = require('../config/db');
const { authenticateToken } = require('../middleware/auth');
const { asyncHandler } = require('../utils/http');

const router = express.Router();

router.use(authenticateToken);

router.get(
  '/summary',
  asyncHandler(async (_req, res) => {
    const [deviceStatsRows, ticketStatsRows, overdueRows, categoryRows, recentLogs, upcomingSchedules] =
      await Promise.all([
        query(`
          SELECT
            COUNT(*) AS total_devices,
            SUM(CASE WHEN status = 'operational' THEN 1 ELSE 0 END) AS operational_count,
            SUM(CASE WHEN status = 'maintenance' THEN 1 ELSE 0 END) AS maintenance_count,
            SUM(CASE WHEN status = 'faulty' THEN 1 ELSE 0 END) AS faulty_count,
            SUM(CASE WHEN status = 'retired' THEN 1 ELSE 0 END) AS retired_count
          FROM devices
        `),
        query(`
          SELECT
            COUNT(*) AS total_tickets,
            SUM(CASE WHEN status = 'open' THEN 1 ELSE 0 END) AS open_count,
            SUM(CASE WHEN status = 'in_progress' THEN 1 ELSE 0 END) AS in_progress_count,
            SUM(CASE WHEN status = 'completed' THEN 1 ELSE 0 END) AS completed_count,
            SUM(CASE WHEN priority = 'critical' AND status IN ('open', 'in_progress') THEN 1 ELSE 0 END) AS critical_active_count,
            COALESCE(SUM(cost), 0) AS total_maintenance_cost
          FROM maintenance_tickets
        `),
        query(`
          SELECT COUNT(*) AS overdue_schedules
          FROM preventive_schedules
          WHERE is_active = 1 AND next_due_at < CURDATE()
        `),
        query(`
          SELECT category, COUNT(*) AS count
          FROM devices
          GROUP BY category
          ORDER BY count DESC
        `),
        query(`
          SELECT l.*, d.name AS device_name, d.asset_tag, u.full_name AS technician_name
          FROM maintenance_logs l
          INNER JOIN devices d ON d.id = l.device_id
          LEFT JOIN users u ON u.id = l.performed_by
          ORDER BY l.logged_at DESC
          LIMIT 6
        `),
        query(`
          SELECT s.*, d.name AS device_name, d.asset_tag, DATEDIFF(s.next_due_at, CURDATE()) AS days_until_due
          FROM preventive_schedules s
          INNER JOIN devices d ON d.id = s.device_id
          WHERE s.is_active = 1
          ORDER BY s.next_due_at ASC
          LIMIT 6
        `)
      ]);

    const deviceStats = deviceStatsRows[0] || {};
    const ticketStats = ticketStatsRows[0] || {};
    const overdueCount = (overdueRows[0] && overdueRows[0].overdue_schedules) || 0;

    return res.json({
      kpis: {
        totalDevices: Number(deviceStats.total_devices || 0),
        operationalDevices: Number(deviceStats.operational_count || 0),
        maintenanceDevices: Number(deviceStats.maintenance_count || 0),
        faultyDevices: Number(deviceStats.faulty_count || 0),
        retiredDevices: Number(deviceStats.retired_count || 0),
        openTickets: Number(ticketStats.open_count || 0) + Number(ticketStats.in_progress_count || 0),
        criticalTickets: Number(ticketStats.critical_active_count || 0),
        completedTickets: Number(ticketStats.completed_count || 0),
        overdueSchedules: Number(overdueCount),
        totalMaintenanceCost: Number(ticketStats.total_maintenance_cost || 0)
      },
      categories: categoryRows,
      recentLogs,
      upcomingSchedules
    });
  })
);

module.exports = router;
