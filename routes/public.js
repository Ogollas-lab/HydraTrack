const express = require('express');
const router = express.Router();
const { Pool } = require('pg');

const pool = new Pool({
  connectionString: process.env.DATABASE_URL,
  ssl: { rejectUnauthorized: false },
});

router.get('/status', (req, res) => {
  res.json({ ok: true, service: 'Maji-Metric Public API' });
});

router.get('/map', async (req, res) => {
  try {
    const result = await pool.query(
      `SELECT project_id, project_name, status,
              ST_X(coordinates::geometry)::float AS longitude,
              ST_Y(coordinates::geometry)::float AS latitude
       FROM projects
       WHERE status IN ('PLANNED','ONGOING','COMPLETED')`
    );
    res.json({
      success: true,
      type: 'FeatureCollection',
      features: result.rows.map((p) => ({
        type: 'Feature',
        geometry: { type: 'Point', coordinates: [parseFloat(p.longitude), parseFloat(p.latitude)] },
        properties: { id: p.project_id, name: p.project_name, status: p.status },
      })),
    });
  } catch (err) {
    console.error('Public map error:', err);
    res.status(500).json({ success: false, message: 'Failed to load public map' });
  }
});

module.exports = router;
