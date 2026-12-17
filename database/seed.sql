-- Sample Seed Data for QR Based Maintenance and Device Management System
-- Demo user password (when initialized via npm run db:init): Password123!

USE qr_maintenance_db;

INSERT INTO users (id, full_name, email, password_hash, role, department)
VALUES
  (1, 'Aarav Sharma', 'admin@qrmaintain.local', '$2a$10$92IXUNpkjO0rOQ5byMi.Ye4oKoEa3Ro9llC/.og/at2.uheWG/igi', 'admin', 'Facilities & IT'),
  (2, 'Priya Nair', 'tech@qrmaintain.local', '$2a$10$92IXUNpkjO0rOQ5byMi.Ye4oKoEa3Ro9llC/.og/at2.uheWG/igi', 'technician', 'Biomedical & HVAC'),
  (3, 'Rohan Verma', 'staff@qrmaintain.local', '$2a$10$92IXUNpkjO0rOQ5byMi.Ye4oKoEa3Ro9llC/.og/at2.uheWG/igi', 'staff', 'Lab Operations')
ON DUPLICATE KEY UPDATE
  full_name = VALUES(full_name),
  role = VALUES(role),
  department = VALUES(department);

INSERT INTO devices (id, asset_tag, name, category, manufacturer, model, serial_number, location, department, status, purchase_date, warranty_expiry, qr_token, notes, created_by)
VALUES
  (1, 'AST-1001', 'Industrial HVAC Chiller Unit #1', 'HVAC', 'Carrier', '30XA-0802', 'SN-HVAC-88412', 'Building A - Rooftop East', 'Facilities', 'operational', '2024-03-15', '2027-03-15', 'QR-DEV-AST1001-HVAC', 'Primary chilled water loop for cleanroom wing.', 1),
  (2, 'AST-1002', 'Core Rack Server Node B', 'IT Infrastructure', 'Dell', 'PowerEdge R750', 'SN-DELL-44901', 'Data Center - Rack 04', 'IT', 'operational', '2025-01-10', '2028-01-10', 'QR-DEV-AST1002-SERV', 'Runs virtualization cluster and backup gateway.', 1),
  (3, 'AST-1003', 'CNC Milling Machine M4', 'Manufacturing', 'Haas', 'VF-2SS', 'SN-HAAS-77120', 'Shop Floor - Bay 3', 'Production', 'maintenance', '2023-07-22', '2026-07-22', 'QR-DEV-AST1003-CNC4', 'Spindle bearing inspection currently underway.', 1),
  (4, 'AST-1004', 'Backup Diesel Generator 250kVA', 'Power Systems', 'Cummins', 'C250D5', 'SN-CUMM-19204', 'Utility Yard - North Pad', 'Facilities', 'operational', '2022-11-05', '2026-11-05', 'QR-DEV-AST1004-GEN1', 'Monthly load bank test required.', 1),
  (5, 'AST-1005', 'Autoclave Sterilizer Unit 2', 'Lab Equipment', 'Tuttnauer', '3870EA', 'SN-TUTT-55391', 'Lab Wing - Room 204', 'Lab Operations', 'faulty', '2023-02-18', '2026-02-18', 'QR-DEV-AST1005-LAB2', 'Door gasket pressure leak reported by lab team.', 1),
  (6, 'AST-1006', 'Smart Network Laser Printer', 'Office Equipment', 'HP', 'LaserJet Enterprise M611', 'SN-HP611-31827', 'Admin Block - Floor 2', 'Administration', 'operational', '2025-06-01', '2028-06-01', 'QR-DEV-AST1006-PRNT', 'Shared department multifunction unit.', 1)
ON DUPLICATE KEY UPDATE
  name = VALUES(name),
  status = VALUES(status),
  location = VALUES(location);

INSERT INTO maintenance_tickets (id, ticket_number, device_id, title, description, maintenance_type, priority, status, reported_by, assigned_to, due_date, completed_at, cost)
VALUES
  (1, 'TKT-2026-001', 3, 'Spindle vibration & bearing lubrication', 'Operator reported high-frequency vibration above 8000 RPM during aluminum milling.', 'corrective', 'high', 'in_progress', 3, 2, DATE_ADD(CURDATE(), INTERVAL 2 DAY), NULL, 450.00),
  (2, 'TKT-2026-002', 5, 'Steam chamber pressure drop error E14', 'Chamber fails to hold 134C sterilization cycle; silicone door gasket appears worn.', 'corrective', 'critical', 'open', 3, 2, CURDATE(), NULL, 0.00),
  (3, 'TKT-2026-003', 1, 'Quarterly condenser coil cleaning & refrigerant check', 'Scheduled seasonal preventive servicing prior to peak summer load.', 'preventive', 'medium', 'completed', 1, 2, DATE_SUB(CURDATE(), INTERVAL 12 DAY), DATE_SUB(NOW(), INTERVAL 11 DAY), 220.00),
  (4, 'TKT-2026-004', 4, 'Battery electrolyte & coolant level inspection', 'Routine pre-monsoon standby power readiness inspection.', 'inspection', 'low', 'open', 1, 2, DATE_ADD(CURDATE(), INTERVAL 5 DAY), NULL, 0.00)
ON DUPLICATE KEY UPDATE
  status = VALUES(status),
  priority = VALUES(priority);

INSERT INTO maintenance_logs (id, ticket_id, device_id, performed_by, action_taken, parts_used, downtime_minutes)
VALUES
  (1, 3, 1, 2, 'Cleaned evaporator and condenser coils, verified superheat and subcooling pressures within OEM spec.', 'Coil cleaner solution, intake air filter x2', 75),
  (2, 1, 3, 2, 'Disassembled spindle housing, inspected front angular contact bearings, ordered replacement seal kit.', 'Diagnostic grease sample', 120),
  (3, NULL, 2, 2, 'Firmware BIOS & iDRAC security patch applied; verified redundant PSU failover.', 'None', 15)
ON DUPLICATE KEY UPDATE
  action_taken = VALUES(action_taken);

INSERT INTO preventive_schedules (id, device_id, task_title, instructions, frequency_days, last_performed_at, next_due_at, assigned_to, is_active)
VALUES
  (1, 1, 'HVAC Filter & Refrigerant Pressure Check', 'Inspect coils, clean drain pan, log suction/discharge PSI.', 90, DATE_SUB(CURDATE(), INTERVAL 11 DAY), DATE_ADD(CURDATE(), INTERVAL 79 DAY), 2, 1),
  (2, 4, 'Generator 30-Min Load Bank Test', 'Run under 50% load, verify oil pressure, coolant temp, and ATS transfer.', 30, DATE_SUB(CURDATE(), INTERVAL 34 DAY), DATE_SUB(CURDATE(), INTERVAL 4 DAY), 2, 1),
  (3, 2, 'Server UPS & Thermal Audit', 'Check rack intake temperature, dust filters, and UPS battery health.', 60, DATE_SUB(CURDATE(), INTERVAL 55 DAY), DATE_ADD(CURDATE(), INTERVAL 5 DAY), 2, 1),
  (4, 5, 'Autoclave Safety Valve & Gasket Calibration', 'Test pressure relief valve and inspect door seal integrity.', 30, DATE_SUB(CURDATE(), INTERVAL 35 DAY), DATE_SUB(CURDATE(), INTERVAL 5 DAY), 2, 1)
ON DUPLICATE KEY UPDATE
  next_due_at = VALUES(next_due_at);
