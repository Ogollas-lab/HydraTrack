const express = require('express');
const router = express.Router();
const { body, validationResult } = require('express-validator');
const { Pool } = require('pg');
const verifyGeofence = require('../middleware/geofence');
const { uploadPhoto } = require('../services/cloudinaryService');

const pool = new Pool({
  connectionString: process.env.DATABASE_URL,
  ssl: { rejectUnauthorized: false },
});

router.post(
  '/submit',
  [
    body('projectId').notEmpty().withMessage('Project ID is required'),
    body('latitude').isNumeric().withMessage('Valid latitude required'),
    body('longitude').isNumeric().withMessage('Valid longitude required'),
    body('progress').isInt({ min: 0, max: 100 }).withMessage('Progress must be 0-100'),
    body('comments').optional().trim(),
  ],
  verifyGeofence,
  async (req, res) => {
    const errors = validationResult(req);
    if (!errors.isEmpty()) {
      return res.status(400).json({
        success: false,
        errors: errors.array(),
      });
    }

    const {
      projectId,
      progress,
      comments,
      workDone,
      workPlanned,
      labourCount,
      equipmentOnSite,
      materialsDelivered,
      weatherCondition,
      issuesIdentified,
    } = req.body;

    const client = await pool.connect();
    try {
      await client.query('BEGIN');

      const date = new Date();
      const year = date.getFullYear();
      const month = String(date.getMonth() + 1).padStart(2, '0');

      const reportNumberResult = await client.query(
        `SELECT COUNT(*) + 1 as seq FROM site_reports 
         WHERE EXTRACT(YEAR FROM created_at) = $1 
         AND EXTRACT(MONTH FROM created_at) = $2`,
        [year, month]
      );
      const seq = reportNumberResult.rows[0].seq;
      const reportNumber = `SR/${year}/${month}/${String(seq).padStart(4, '0')}`;

      const reportQuery = `
        INSERT INTO site_reports (
          report_number,
          project_id,
          engineer_id,
          visit_date,
          engineer_location,
          geofence_verified,
          geofence_distance_meters,
          overall_progress_percentage,
          work_done_description,
          work_planned_next,
          labour_count,
          equipment_on_site,
          materials_delivered,
          weather_condition,
          issues_identified,
          submitted_at,
          is_draft
        ) VALUES (
          $1, $2, $3, $4,
          ST_SetSRID(ST_MakePoint($5, $6), 4326)::geography,
          $7, $8, $9, $10, $11, $12, $13, $14, $15,
          NOW(), false
        ) RETURNING report_id, report_number
      `;

      const reportValues = [
        reportNumber,
        projectId,
        req.user.user_id,
        new Date(),
        req.body.longitude,
        req.body.latitude,
        true,
        req.geofence.distanceMeters,
        progress,
        workDone || comments,
        workPlanned,
        labourCount,
        equipmentOnSite,
        materialsDelivered,
        weatherCondition,
        issuesIdentified,
      ];

      const reportResult = await client.query(reportQuery, reportValues);
      const reportId = reportResult.rows[0].report_id;

      await client.query(
        `UPDATE projects 
         SET completion_percentage = $1,
             updated_at = NOW()
         WHERE project_id = $2`,
        [progress, projectId]
      );

      if (req.files && req.files.length > 0) {
        for (const file of req.files) {
          const photoUrl = await uploadPhoto(file, {
            folder: `projects/${projectId}/reports/${reportId}`,
            public_id: `${Date.now()}`,
            tags: ['site-report', projectId],
          });

          await client.query(
            `INSERT INTO photo_evidence (
              report_id,
              project_id,
              photo_url,
              photo_location,
              photo_timestamp,
              uploaded_by,
              caption,
              is_mandatory
            ) VALUES (
              $1, $2, $3,
              ST_SetSRID(ST_MakePoint($4, $5), 4326)::geography,
              NOW(), $6, $7, $8
            )`,
            [
              reportId,
              projectId,
              photoUrl,
              req.body.longitude,
              req.body.latitude,
              req.user.user_id,
              'Site progress photo',
              true,
            ]
          );
        }
      }

      await client.query(
        `INSERT INTO audit_log (user_id, action, entity_type, entity_id, new_data)
         VALUES ($1, $2, $3, $4, $5)`,
        [
          req.user.user_id,
          'CREATE_REPORT',
          'SITE_REPORT',
          reportId,
          JSON.stringify({
            report_number: reportNumber,
            project_id: projectId,
            progress: progress,
          }),
        ]
      );

      await client.query('COMMIT');

      if (req.geofence.isWithinGeofence && progress < 100) {
        const delayCheck = await client.query(
          `SELECT expected_completion_date FROM projects WHERE project_id = $1`,
          [projectId]
        );
        if (delayCheck.rows[0].expected_completion_date < new Date()) {
          try {
            const smsService = require('../services/smsService');
            await smsService.sendDelayAlert(projectId, req.user.user_id);
          } catch (smsError) {
            console.error('Failed to send SMS:', smsError);
          }
        }
      }

      res.status(201).json({
        success: true,
        message: 'Site report submitted successfully',
        data: {
          report_id: reportId,
          report_number: reportNumber,
          project_id: projectId,
          progress: progress,
          verified_at_site: true,
          distance_from_site: `${Math.round(req.geofence.distanceMeters)}m`,
          timestamp: new Date().toISOString(),
        },
      });
    } catch (error) {
      await client.query('ROLLBACK');
      console.error('Error submitting report:', error);
      res.status(500).json({
        success: false,
        message: 'Failed to submit report',
        error: error.message,
      });
    } finally {
      client.release();
    }
  }
);

router.get('/project/:projectId', async (req, res) => {
  try {
    const query = `
      SELECT 
        sr.report_id,
        sr.report_number,
        sr.visit_date,
        sr.overall_progress_percentage as progress,
        sr.work_done_description as comments,
        sr.issues_identified,
        sr.geofence_distance_meters,
        u.full_name as engineer_name,
        u.employee_id,
        COUNT(pe.photo_id) as photo_count,
        json_agg(
          json_build_object(
            'photo_id', pe.photo_id,
            'photo_url', pe.photo_url,
            'caption', pe.caption
          )
        ) FILTER (WHERE pe.photo_id IS NOT NULL) as photos
      FROM site_reports sr
      JOIN users u ON sr.engineer_id = u.user_id
      LEFT JOIN photo_evidence pe ON sr.report_id = pe.report_id
      WHERE sr.project_id = $1
      GROUP BY sr.report_id, sr.report_number, sr.visit_date, sr.overall_progress_percentage, 
               sr.work_done_description, sr.issues_identified, sr.geofence_distance_meters, 
               u.full_name, u.employee_id
      ORDER BY sr.visit_date DESC
    `;
    const result = await pool.query(query, [req.params.projectId]);
    res.json({
      success: true,
      count: result.rows.length,
      data: result.rows,
    });
  } catch (error) {
    console.error('Error fetching reports:', error);
    res.status(500).json({
      success: false,
      message: 'Failed to fetch reports',
      error: error.message,
    });
  }
});

router.get('/:reportId', async (req, res) => {
  try {
    const query = `
      SELECT 
        sr.*,
        u.full_name as engineer_name,
        p.project_name,
        p.project_code,
        json_agg(
          json_build_object(
            'photo_id', pe.photo_id,
            'photo_url', pe.photo_url,
            'caption', pe.caption,
            'photo_timestamp', pe.photo_timestamp
          )
        ) FILTER (WHERE pe.photo_id IS NOT NULL) as photos
      FROM site_reports sr
      JOIN users u ON sr.engineer_id = u.user_id
      JOIN projects p ON sr.project_id = p.project_id
      LEFT JOIN photo_evidence pe ON sr.report_id = pe.report_id
      WHERE sr.report_id = $1
      GROUP BY sr.report_id, u.full_name, p.project_name, p.project_code
    `;
    const result = await pool.query(query, [req.params.reportId]);
    if (result.rows.length === 0) {
      return res.status(404).json({
        success: false,
        message: 'Report not found',
      });
    }
    res.json({
      success: true,
      data: result.rows[0],
    });
  } catch (error) {
    console.error('Error fetching report:', error);
    res.status(500).json({
      success: false,
      message: 'Failed to fetch report',
      error: error.message,
    });
  }
});

module.exports = router;
