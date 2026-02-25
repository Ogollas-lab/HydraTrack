const express = require('express');
const router = express.Router();
const { Pool } = require('pg');

const pool = new Pool({
  connectionString: process.env.DATABASE_URL,
  ssl: { rejectUnauthorized: false },
});

router.get('/summary/:projectId', async (req, res) => {
  try {
    const result = await pool.query(
      `SELECT 
         COALESCE(SUM(amount), 0) AS total_paid,
         COUNT(*) AS transactions
       FROM payments
       WHERE project_id = $1`,
      [req.params.projectId]
    );
    res.json({ success: true, data: result.rows[0] });
  } catch (err) {
    console.error('Payments summary error:', err);
    res.status(500).json({ success: false, message: 'Failed to fetch payments' });
  }
});

module.exports = router;
