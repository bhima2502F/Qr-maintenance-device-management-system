# QR Based Maintenance and Device Management System

Full-stack asset tracking, QR code labeling/scanning, and maintenance management system built with **JavaScript (Node.js + Express + Vanilla ES6+)**, **MySQL**, **HTML5**, and **CSS3**.

## Features

- **QR Code Generation & Printable Asset Tags**: Every registered device automatically receives a unique `qr_token` encoded into a scannable deep-link QR image (PNG & SVG) with a dedicated `@media print` sticker sheet.
- **Live Camera & Image QR Scanner**: Scan device tags using a webcam (`BarcodeDetector` + offline `jsQR`), upload a QR code photo, or search by asset tag / serial number.
- **Device Inventory & Lifecycle Tracking**: Manage devices, categories, serial numbers, locations, warranty dates, and statuses (`operational`, `maintenance`, `faulty`, `retired`).
- **Maintenance Tickets & Service Logs**: Report issues, assign technicians, track priorities (`low` to `critical`), log parts used, downtime, and repair costs with automatic device status updates.
- **Preventive Maintenance Schedules**: Configure recurring inspection intervals; completing a check automatically logs service history and advances the next due date.
- **Role-Based Access Control**: `admin`, `technician`, and `staff` roles backed by JWT authentication.

## Quick Start

1. **Install dependencies**
   ```bash
   npm install
   ```
2. **Configure environment**
   Copy `.env.example` to `.env` and set your MySQL credentials (`DB_HOST`, `DB_PORT`, `DB_USER`, `DB_PASSWORD`, `DB_NAME`).
3. **Initialize MySQL database & sample data**
   ```bash
   npm run db:init
   ```
4. **Start the server**
   ```bash
   npm start
   ```
   Open `http://localhost:4000` in your browser.

## Demo Accounts (seeded by `npm run db:init`)

All demo accounts use password `Password123!`:
- **Admin**: `admin@qrmaintain.local`
- **Technician**: `tech@qrmaintain.local`
- **Staff**: `staff@qrmaintain.local`
