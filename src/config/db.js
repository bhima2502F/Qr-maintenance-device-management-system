const mysql = require('mysql2/promise');

const dbConfig = {
  host: process.env.DB_HOST || 'localhost',
  port: Number(process.env.DB_PORT || 3306),
  user: process.env.DB_USER || 'root',
  password: process.env.DB_PASSWORD || '',
  database: process.env.DB_NAME || 'qr_maintenance_db',
  waitForConnections: true,
  connectionLimit: 10,
  queueLimit: 0,
  dateStrings: true
};

const pool = mysql.createPool(dbConfig);

async function query(sql, params = []) {
  const [rows] = await pool.execute(sql, params);
  return rows;
}

async function healthCheck() {
  try {
    await pool.query('SELECT 1 AS ok');
    return { connected: true, database: dbConfig.database };
  } catch (error) {
    return { connected: false, database: dbConfig.database, error: error.message };
  }
}

module.exports = {
  pool,
  query,
  healthCheck
};
