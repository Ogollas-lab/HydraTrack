const express = require('express');
const router = express.Router();
const { Pool } = require('pg');

const pool = new Pool({
  connectionString: process.env.DATABASE_URL,
  ssl: { rejectUnauthorized: false },
});

router.post('/', async (req, res) => {
  const { project_id, instruction_text } = req.body;
  if (!project_id || !instruction_text) {
    return res.status(400).json({ success: false, message: 'Missing fields' });
  }
  try {
    const result = await pool.query(
      `INSERT INTO site_instructions (project_id, issued_by, instruction_text, created_at)
       VALUES ($1, $2, $3, NOW()) RETURNING instruction_id`,
      [project_id, req.user.user_id, instruction_text]
    );
    res.status(201).json({ success: true, instruction_id: result.rows[0].instruction_id });
  } catch (err) {
    console.error('Create instruction error:', err);
    res.status(500).json({ success: false, message: 'Failed to issue instruction' });
  }
});

module.exports = router;
