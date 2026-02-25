const express = require('express');
const router = express.Router();
const { Pool } = require('pg');
const { authorize } = require('../middleware/auth');

const pool = new Pool({
  connectionString: process.env.DATABASE_URL,
  ssl: { rejectUnauthorized: false },
});

router.get('/', async (req, res) => {
  try {
    const result = await pool.query(
      `SELECT project_id, project_name, project_code, status, completion_percentage,
              county, ST_X(coordinates::geometry) AS longitude, ST_Y(coordinates::geometry) AS latitude
       FROM projects
       ORDER BY updated_at DESC NULLS LAST, project_name ASC`
    );
    res.json({ success: true, count: result.rows.length, data: result.rows });
  } catch (err) {
    console.error('List projects error:', err);
    res.status(500).json({ success: false, message: 'Failed to list projects' });
  }
});

router.post('/', authorize('ADMIN', 'DIRECTOR'), async (req, res) => {
  const {
    project_name,
    project_code,
    longitude,
    latitude,
    county,
    category_id,
    contract_sum,
    expected_completion_date,
  } = req.body;
  if (!project_name || !project_code || typeof longitude !== 'number' || typeof latitude !== 'number') {
    return res.status(400).json({ success: false, message: 'Missing required fields' });
  }
  try {
    const result = await pool.query(
      `INSERT INTO projects (
         project_name, project_code, coordinates, county, category_id, status,
         completion_percentage, contract_sum, expected_completion_date, created_at, updated_at
       ) VALUES (
         $1, $2, ST_SetSRID(ST_MakePoint($3, $4), 4326)::geography, $5, $6, 'PLANNED',
         0, $7, $8, NOW(), NOW()
       ) RETURNING project_id`,
      [project_name, project_code, longitude, latitude, county || null, category_id || null, contract_sum || 0, expected_completion_date || null]
    );
    res.status(201).json({ success: true, project_id: result.rows[0].project_id });
  } catch (err) {
    console.error('Create project error:', err);
    res.status(500).json({ success: false, message: 'Failed to create project' });
  }
});

module.exports = router;
