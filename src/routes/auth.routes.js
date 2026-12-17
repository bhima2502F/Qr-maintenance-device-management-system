const express = require('express');
const bcrypt = require('bcryptjs');
const { query } = require('../config/db');
const { signUserToken, authenticateToken } = require('../middleware/auth');
const { asyncHandler } = require('../utils/http');

const router = express.Router();

router.post(
  '/register',
  asyncHandler(async (req, res) => {
    const { full_name, email, password, department } = req.body || {};

    if (!full_name || !email || !password) {
      return res.status(400).json({ error: 'Full name, email, and password are required.' });
    }
    if (String(password).length < 6) {
      return res.status(400).json({ error: 'Password must be at least 6 characters.' });
    }

    const existing = await query('SELECT id FROM users WHERE email = ?', [email.trim().toLowerCase()]);
    if (existing.length > 0) {
      return res.status(409).json({ error: 'An account with this email already exists.' });
    }

    const passwordHash = await bcrypt.hash(password, 10);
    const result = await query(
      'INSERT INTO users (full_name, email, password_hash, role, department) VALUES (?, ?, ?, ?, ?)',
      [full_name.trim(), email.trim().toLowerCase(), passwordHash, 'staff', (department || 'General').trim()]
    );

    const [created] = await query(
      'SELECT id, full_name, email, role, department, created_at FROM users WHERE id = ?',
      [result.insertId]
    );
    const token = signUserToken(created);
    return res.status(201).json({ token, user: created });
  })
);

router.post(
  '/login',
  asyncHandler(async (req, res) => {
    const { email, password } = req.body || {};
    if (!email || !password) {
      return res.status(400).json({ error: 'Email and password are required.' });
    }

    const rows = await query(
      'SELECT id, full_name, email, password_hash, role, department FROM users WHERE email = ?',
      [email.trim().toLowerCase()]
    );

    if (rows.length === 0) {
      return res.status(401).json({ error: 'Invalid email or password.' });
    }

    const userRow = rows[0];
    const valid = await bcrypt.compare(password, userRow.password_hash);
    if (!valid) {
      return res.status(401).json({ error: 'Invalid email or password.' });
    }

    const user = {
      id: userRow.id,
      full_name: userRow.full_name,
      email: userRow.email,
      role: userRow.role,
      department: userRow.department
    };
    const token = signUserToken(user);
    return res.json({ token, user });
  })
);

router.get(
  '/me',
  authenticateToken,
  asyncHandler(async (req, res) => {
    const rows = await query(
      'SELECT id, full_name, email, role, department, created_at FROM users WHERE id = ?',
      [req.user.id]
    );
    if (rows.length === 0) {
      return res.status(404).json({ error: 'User not found.' });
    }
    return res.json({ user: rows[0] });
  })
);

router.get(
  '/users',
  authenticateToken,
  asyncHandler(async (_req, res) => {
    const users = await query(
      'SELECT id, full_name, email, role, department FROM users ORDER BY full_name ASC'
    );
    return res.json({ users });
  })
);

module.exports = router;
