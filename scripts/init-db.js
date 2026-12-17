require('dotenv').config();
const fs = require('fs');
const path = require('path');
const mysql = require('mysql2/promise');
const bcrypt = require('bcryptjs');

async function initDatabase() {
  const host = process.env.DB_HOST || 'localhost';
  const port = Number(process.env.DB_PORT || 3306);
  const user = process.env.DB_USER || 'root';
  const password = process.env.DB_PASSWORD || '';
  const dbName = process.env.DB_NAME || 'qr_maintenance_db';

  console.log(`Connecting to MySQL at ${host}:${port} as ${user}...`);
  const connection = await mysql.createConnection({
    host,
    port,
    user,
    password,
    multipleStatements: true
  });

  try {
    const schemaPath = path.join(__dirname, '..', 'database', 'schema.sql');
    const seedPath = path.join(__dirname, '..', 'database', 'seed.sql');

    let schemaSql = fs.readFileSync(schemaPath, 'utf8');
    let seedSql = fs.readFileSync(seedPath, 'utf8');

    // Respect custom DB_NAME from .env if different from default
    schemaSql = schemaSql.replace(/qr_maintenance_db/g, dbName);
    seedSql = seedSql.replace(/qr_maintenance_db/g, dbName);

    console.log('Applying database schema...');
    await connection.query(schemaSql);

    console.log('Seeding sample data...');
    await connection.query(seedSql);

    // Ensure demo accounts have Password123! hashed with bcryptjs
    const demoHash = await bcrypt.hash('Password123!', 10);
    await connection.query(
      `UPDATE \`${dbName}\`.users SET password_hash = ? WHERE email IN (?, ?, ?)`,
      [demoHash, 'admin@qrmaintain.local', 'tech@qrmaintain.local', 'staff@qrmaintain.local']
    );

    console.log('Database initialized successfully!');
    console.log('Demo logins (password: Password123!):');
    console.log('  Admin:      admin@qrmaintain.local');
    console.log('  Technician: tech@qrmaintain.local');
    console.log('  Staff:      staff@qrmaintain.local');
  } finally {
    await connection.end();
  }
}

initDatabase().catch((err) => {
  console.error('Database initialization failed:', err.message);
  process.exit(1);
});
