const { Pool } = require('pg');
const { validateLocation } = require('../utils/geoFence');

const pool = new Pool({
  connectionString: process.env.DATABASE_URL,
  ssl: { rejectUnauthorized: false },
});

module.exports = async function verifyGeofence(req, res, next) {
  const { projectId, latitude, longitude } = req.body;

  if (!projectId) {
    return res.status(400).json({
      success: false,
      message: 'Project ID is required for geofence verification.',
    });
  }
  if (!latitude || !longitude) {
    return res.status(400).json({
      success: false,
      message: 'GPS coordinates are required.',
    });
  }

  try {
    const projectQuery = `
      SELECT 
        p.project_id,
        p.project_name,
        ST_Y(p.coordinates::geometry) AS latitude,
        ST_X(p.coordinates::geometry) AS longitude,
        COALESCE(pc.category_name, 'UNKNOWN') as category_name
      FROM projects p
      LEFT JOIN project_categories pc ON p.category_id = pc.category_id
      WHERE p.project_id = $1
    `;

    const projectResult = await pool.query(projectQuery, [projectId]);
    if (projectResult.rows.length === 0) {
      return res.status(404).json({
        success: false,
        message: 'Project not found.',
      });
    }

    const project = projectResult.rows[0];
    const category = project.category_name;
    const radiusMeters =
      category === 'DAM' || category === 'DYKE' ? 1000 :
      category === 'WATER_PAN' || category === 'WATER_TREATMENT' ? 500 :
      category === 'BOREHOLE' || category === 'PIPELINE' ? 300 : 200;

    const check = validateLocation(
      parseFloat(project.latitude),
      parseFloat(project.longitude),
      parseFloat(latitude),
      parseFloat(longitude),
      radiusMeters / 1000
    );

    req.geofence = {
      projectId,
      userLatitude: parseFloat(latitude),
      userLongitude: parseFloat(longitude),
      projectLatitude: parseFloat(project.latitude),
      projectLongitude: parseFloat(project.longitude),
      distanceMeters: Math.round(check.distanceKm * 1000),
      radius: radiusMeters,
      isWithinGeofence: check.ok,
    };

    pool
      .query(
        `INSERT INTO audit_log (user_id, action, entity_type, entity_id, new_data)
         VALUES ($1, $2, $3, $4, $5)`,
        [
          req.user?.user_id || null,
          'GEOFENCE_CHECK',
          'PROJECT',
          projectId,
          JSON.stringify({ distance_meters: req.geofence.distanceMeters, within: req.geofence.isWithinGeofence, radius: radiusMeters }),
        ]
      )
      .catch((err) => console.error('Failed to log geofence audit:', err));

    if (!req.geofence.isWithinGeofence) {
      return res.status(403).json({
        success: false,
        message: `GEOFENCE VIOLATION: You are ${req.geofence.distanceMeters}m from the project site.`,
        details: {
          required: `Must be within ${radiusMeters}m`,
          actual: `${req.geofence.distanceMeters}m`,
          projectName: project.project_name,
          category,
        },
        errorCode: 'GEOFENCE_VIOLATION',
      });
    }

    console.log(
      ` Geofence verified: User ${req.user?.user_id ?? 'unknown'} at ${Math.round(
        req.geofence.distanceMeters
      )}m from ${project.project_name}`
    );
    next();
  } catch (error) {
    console.error('Geofence verification error:', error);
    return res.status(500).json({
      success: false,
      message: 'Error verifying location.',
      error: error.message,
    });
  }
};
