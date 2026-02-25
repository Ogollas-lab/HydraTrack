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
      `SELECT milestone_id, milestone_name, description, planned_end_date, status, weight_percentage, is_critical
       FROM project_milestones
       WHERE project_id = $1
       ORDER BY planned_end_date NULLS LAST, milestone_id`,
      [req.params.projectId]
    );
    res.json({ success: true, count: result.rows.length, data: result.rows });
  } catch (err) {
    res.status(500).json({ success: false, message: 'Failed to load milestones' });
  }
});

router.post('/project/:projectId', async (req, res) => {
  const { milestone_name, description, planned_start_date, planned_end_date, weight_percentage, is_critical } = req.body;
  if (!milestone_name) return res.status(400).json({ success: false, message: 'Milestone name is required' });
  try {
    const result = await pool.query(
      `INSERT INTO project_milestones (project_id, milestone_name, description, planned_start_date, planned_end_date, weight_percentage, is_critical, status)
       VALUES ($1, $2, $3, $4, $5, $6, $7, 'NOT_STARTED') RETURNING milestone_id`,
      [req.params.projectId, milestone_name, description || null, planned_start_date || null, planned_end_date || null, weight_percentage || 0, !!is_critical]
    );
    res.status(201).json({ success: true, milestone_id: result.rows[0].milestone_id });
  } catch (err) {
    res.status(500).json({ success: false, message: 'Failed to create milestone' });
  }
});

router.patch('/:milestoneId/complete', async (req, res) => {
  try {
    const result = await pool.query(
      `UPDATE project_milestones SET status = 'COMPLETED', completion_percentage = 100, actual_end_date = CURRENT_DATE WHERE milestone_id = $1 RETURNING milestone_id`,
      [req.params.milestoneId]
    );
    res.json({ success: true, milestone_id: result.rows[0]?.milestone_id });
  } catch (err) {
    res.status(500).json({ success: false, message: 'Failed to update milestone' });
  }
});

module.exports = router;
