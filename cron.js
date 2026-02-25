const cron = require('node-cron');
const { Pool } = require('pg');

let pool = null;
try {
  if (process.env.DATABASE_URL && /^postgres(?:ql)?:\/\//i.test(process.env.DATABASE_URL)) {
    pool = new Pool({
      connectionString: process.env.DATABASE_URL,
      ssl: { rejectUnauthorized: false },
    });
  } else {
    console.warn(' Cron disabled: DATABASE_URL missing or invalid.');
  }
} catch (e) {
  console.error(' Cron init failed:', e);
}

if (pool) {
  cron.schedule('0 * * * *', async () => {
    try {
      await pool.query(
        `UPDATE projects
         SET delay_days = GREATEST(0, DATE_PART('day', NOW() - expected_completion_date))
         WHERE expected_completion_date IS NOT NULL`
      );
      console.log(' Cron: updated project delays');
    } catch (err) {
      console.error(' Cron error:', err);
    }
  });
}

module.exports = {};
