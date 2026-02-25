const express = require('express');
const router = express.Router();
const { Pool } = require('pg');

const pool = new Pool({
  connectionString: process.env.DATABASE_URL,
  ssl: { rejectUnauthorized: false },
});

router.get('/', async (req, res) => {
  try {
    const result = await pool.query(
      `SELECT audit_id, user_id, action, entity_type, entity_id, created_at 
       FROM audit_log
       ORDER BY created_at DESC
       LIMIT 100`
    );
    res.json({ success: true, count: result.rows.length, data: result.rows });
  } catch (err) {
    console.error('Audit fetch error:', err);
    res.status(500).json({ success: false, message: 'Failed to fetch audit log' });
  }
});

module.exports = router;
