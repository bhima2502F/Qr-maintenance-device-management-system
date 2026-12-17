-- QR Based Maintenance and Device Management System
-- MySQL 8.0+ Database Schema

CREATE DATABASE IF NOT EXISTS qr_maintenance_db
  CHARACTER SET utf8mb4
  COLLATE utf8mb4_unicode_ci;

USE qr_maintenance_db;

CREATE TABLE IF NOT EXISTS users (
  id INT AUTO_INCREMENT PRIMARY KEY,
  full_name VARCHAR(120) NOT NULL,
  email VARCHAR(160) NOT NULL UNIQUE,
  password_hash VARCHAR(255) NOT NULL,
  role ENUM('admin', 'technician', 'staff') NOT NULL DEFAULT 'staff',
  department VARCHAR(100) DEFAULT 'General',
  created_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP,
  updated_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP
) ENGINE=InnoDB;

CREATE TABLE IF NOT EXISTS devices (
  id INT AUTO_INCREMENT PRIMARY KEY,
  asset_tag VARCHAR(50) NOT NULL UNIQUE,
  name VARCHAR(160) NOT NULL,
  category VARCHAR(80) NOT NULL,
  manufacturer VARCHAR(100) DEFAULT NULL,
  model VARCHAR(100) DEFAULT NULL,
  serial_number VARCHAR(120) NOT NULL UNIQUE,
  location VARCHAR(160) NOT NULL,
  department VARCHAR(100) DEFAULT 'Operations',
  status ENUM('operational', 'maintenance', 'faulty', 'retired') NOT NULL DEFAULT 'operational',
  purchase_date DATE DEFAULT NULL,
  warranty_expiry DATE DEFAULT NULL,
  qr_token VARCHAR(80) NOT NULL UNIQUE,
  notes TEXT DEFAULT NULL,
  created_by INT DEFAULT NULL,
  created_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP,
  updated_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP,
  INDEX idx_devices_status (status),
  INDEX idx_devices_category (category),
  INDEX idx_devices_qr_token (qr_token),
  CONSTRAINT fk_devices_created_by FOREIGN KEY (created_by) REFERENCES users(id) ON DELETE SET NULL
) ENGINE=InnoDB;

CREATE TABLE IF NOT EXISTS maintenance_tickets (
  id INT AUTO_INCREMENT PRIMARY KEY,
  ticket_number VARCHAR(40) NOT NULL UNIQUE,
  device_id INT NOT NULL,
  title VARCHAR(180) NOT NULL,
  description TEXT NOT NULL,
  maintenance_type ENUM('corrective', 'preventive', 'inspection', 'calibration') NOT NULL DEFAULT 'corrective',
  priority ENUM('low', 'medium', 'high', 'critical') NOT NULL DEFAULT 'medium',
  status ENUM('open', 'in_progress', 'completed', 'cancelled') NOT NULL DEFAULT 'open',
  reported_by INT DEFAULT NULL,
  assigned_to INT DEFAULT NULL,
  due_date DATE DEFAULT NULL,
  completed_at DATETIME DEFAULT NULL,
  cost DECIMAL(10, 2) DEFAULT 0.00,
  created_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP,
  updated_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP,
  INDEX idx_tickets_status (status),
  INDEX idx_tickets_priority (priority),
  INDEX idx_tickets_device (device_id),
  CONSTRAINT fk_tickets_device FOREIGN KEY (device_id) REFERENCES devices(id) ON DELETE CASCADE,
  CONSTRAINT fk_tickets_reported_by FOREIGN KEY (reported_by) REFERENCES users(id) ON DELETE SET NULL,
  CONSTRAINT fk_tickets_assigned_to FOREIGN KEY (assigned_to) REFERENCES users(id) ON DELETE SET NULL
) ENGINE=InnoDB;

CREATE TABLE IF NOT EXISTS maintenance_logs (
  id INT AUTO_INCREMENT PRIMARY KEY,
  ticket_id INT DEFAULT NULL,
  device_id INT NOT NULL,
  performed_by INT DEFAULT NULL,
  action_taken TEXT NOT NULL,
  parts_used VARCHAR(255) DEFAULT NULL,
  downtime_minutes INT UNSIGNED DEFAULT 0,
  logged_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP,
  INDEX idx_logs_device (device_id),
  INDEX idx_logs_ticket (ticket_id),
  CONSTRAINT fk_logs_ticket FOREIGN KEY (ticket_id) REFERENCES maintenance_tickets(id) ON DELETE SET NULL,
  CONSTRAINT fk_logs_device FOREIGN KEY (device_id) REFERENCES devices(id) ON DELETE CASCADE,
  CONSTRAINT fk_logs_performed_by FOREIGN KEY (performed_by) REFERENCES users(id) ON DELETE SET NULL
) ENGINE=InnoDB;

CREATE TABLE IF NOT EXISTS preventive_schedules (
  id INT AUTO_INCREMENT PRIMARY KEY,
  device_id INT NOT NULL,
  task_title VARCHAR(180) NOT NULL,
  instructions TEXT DEFAULT NULL,
  frequency_days INT UNSIGNED NOT NULL DEFAULT 90,
  last_performed_at DATE DEFAULT NULL,
  next_due_at DATE NOT NULL,
  assigned_to INT DEFAULT NULL,
  is_active TINYINT(1) NOT NULL DEFAULT 1,
  created_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP,
  updated_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP,
  INDEX idx_schedules_due (next_due_at, is_active),
  CONSTRAINT fk_schedules_device FOREIGN KEY (device_id) REFERENCES devices(id) ON DELETE CASCADE,
  CONSTRAINT fk_schedules_assigned_to FOREIGN KEY (assigned_to) REFERENCES users(id) ON DELETE SET NULL
) ENGINE=InnoDB;
