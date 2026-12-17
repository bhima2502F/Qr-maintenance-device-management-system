require('dotenv').config();
const { createApp } = require('./src/app');
const { healthCheck } = require('./src/config/db');

const PORT = Number(process.env.PORT || 4000);
const app = createApp();

app.listen(PORT, async () => {
  const db = await healthCheck();
  console.log(`QR Maintenance & Device Management running at http://localhost:${PORT}`);
  if (db.connected) {
    console.log(`MySQL connected (${db.database})`);
  } else {
    console.warn(`MySQL not connected (${db.error}). Run "npm run db:init" after configuring .env.`);
  }
});
