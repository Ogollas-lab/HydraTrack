const express = require('express');
const router = express.Router();
const { Pool } = require('pg');

const pool = new Pool({
  connectionString: process.env.DATABASE_URL,
  ssl: { rejectUnauthorized: false },
});

router.get('/project/:projectId', async (req, res) => {
  try {
    const result = await pool.query(
      `SELECT photo_id, photo_url, caption, photo_timestamp 
       FROM photo_evidence
       WHERE project_id = $1
       ORDER BY photo_timestamp DESC`,
      [req.params.projectId]
    );
    res.json({ success: true, count: result.rows.length, data: result.rows });
  } catch (err) {
    console.error('Photos fetch error:', err);
    res.status(500).json({ success: false, message: 'Failed to fetch photos' });
  }
});

module.exports = router;
