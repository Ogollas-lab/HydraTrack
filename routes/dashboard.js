const express = require('express');
const router = express.Router();
const { Pool } = require('pg');

const pool = new Pool({
  connectionString: process.env.DATABASE_URL,
  ssl: { rejectUnauthorized: false },
});

router.get('/summary', async (req, res) => {
  try {
    const summaryQuery = `SELECT * FROM vw_executive_summary`;
    const summaryResult = await pool.query(summaryQuery);
    res.json({
      success: true,
      data: summaryResult.rows[0],
    });
  } catch (error) {
    console.error('Dashboard summary error:', error);
    res.status(500).json({ success: false, message: 'Error fetching dashboard data' });
  }
});

router.get('/map-data', async (req, res) => {
  try {
    const mapQuery = `
      SELECT 
        p.project_id,
        p.project_name,
        p.project_code,
        p.status,
        p.completion_percentage,
        p.county,
        p.budget_allocated,
        p.amount_paid,
        p.delay_days,
        ST_X(p.coordinates::geometry)::float as longitude,
        ST_Y(p.coordinates::geometry)::float as latitude,
        pc.category_name,
        pc.icon_name,
        (
          SELECT json_build_object(
            'visit_date', sr.visit_date,
            'progress', sr.overall_progress_percentage,
            'engineer_name', u.full_name
          )
          FROM site_reports sr
          JOIN users u ON sr.engineer_id = u.user_id
          WHERE sr.project_id = p.project_id
          ORDER BY sr.visit_date DESC
          LIMIT 1
        ) as latest_report,
        (SELECT COUNT(*) FROM photo_evidence WHERE project_id = p.project_id) as photo_count
      FROM projects p
      JOIN project_categories pc ON p.category_id = pc.category_id
      WHERE p.status IN ('ONGOING', 'COMPLETED', 'STALLED')
    `;
    const mapResult = await pool.query(mapQuery);
    const features = mapResult.rows.map((project) => ({
      type: 'Feature',
      geometry: {
        type: 'Point',
        coordinates: [parseFloat(project.longitude), parseFloat(project.latitude)],
      },
      properties: {
        id: project.project_id,
        name: project.project_name,
        code: project.project_code,
        status: project.status,
        statusColor:
          project.status === 'COMPLETED'
            ? '#10b981'
            : project.status === 'ONGOING'
            ? '#3b82f6'
            : project.status === 'STALLED'
            ? '#ef4444'
            : project.status === 'PLANNED'
            ? '#f59e0b'
            : '#6b7280',
        completion: project.completion_percentage,
        county: project.county,
        budget: project.budget_allocated,
        paid: project.amount_paid,
        delay: project.delay_days,
        category: project.category_name,
        icon: project.icon_name,
        latestReport: project.latest_report,
        photoCount: project.photo_count,
      },
    }));
    res.json({
      success: true,
      type: 'FeatureCollection',
      features: features,
    });
  } catch (error) {
    console.error('Map data error:', error);
    res.status(500).json({ success: false, message: 'Error fetching map data' });
  }
});

router.get('/financials', async (req, res) => {
  try {
    const financialQuery = `
      SELECT 
        COALESCE(SUM(budget_allocated), 0) as total_budget,
        COALESCE(SUM(amount_paid), 0) as total_paid,
        COALESCE(AVG(CASE WHEN status = 'ONGOING' THEN completion_percentage END), 0) as avg_completion,
        (
          SELECT json_agg(json_build_object(
            'county', county,
            'budget', SUM(budget_allocated),
            'count', COUNT(*)
          ))
          FROM projects
          GROUP BY county
          ORDER BY SUM(budget_allocated) DESC
          LIMIT 10
        ) as top_counties,
        (
          SELECT json_agg(json_build_object(
            'category', pc.category_name,
            'budget', SUM(p.budget_allocated),
            'count', COUNT(*)
          ))
          FROM projects p
          JOIN project_categories pc ON p.category_id = pc.category_id
          GROUP BY pc.category_name
        ) as budget_by_category,
        (
          SELECT json_agg(json_build_object(
            'project_name', project_name,
            'progress', completion_percentage,
            'payment', (amount_paid / NULLIF(contract_sum, 0) * 100),
            'variance', (amount_paid / NULLIF(contract_sum, 0) * 100) - completion_percentage
          ))
          FROM projects
          WHERE status = 'ONGOING'
          AND (amount_paid / NULLIF(contract_sum, 0) * 100) - completion_percentage > 10
        ) as overpaid_projects
      FROM projects
    `;
    const result = await pool.query(financialQuery);
    res.json({
      success: true,
      data: result.rows[0],
    });
  } catch (error) {
    console.error('Financial analytics error:', error);
    res.status(500).json({ success: false, message: 'Error fetching financial data' });
  }
});

router.get('/timeline', async (req, res) => {
  try {
    const timelineQuery = `
      WITH monthly_progress AS (
        SELECT 
          DATE_TRUNC('month', visit_date) as month,
          project_id,
          AVG(overall_progress_percentage) as avg_progress
        FROM site_reports
        WHERE visit_date > NOW() - INTERVAL '12 months'
        GROUP BY DATE_TRUNC('month', visit_date), project_id
      )
      SELECT 
        TO_CHAR(month, 'YYYY-MM') as month,
        COUNT(DISTINCT project_id) as projects_reported,
        AVG(avg_progress) as average_progress
      FROM monthly_progress
      GROUP BY month
      ORDER BY month
    `;
    const result = await pool.query(timelineQuery);
    res.json({
      success: true,
      data: result.rows,
    });
  } catch (error) {
    console.error('Timeline error:', error);
    res.status(500).json({ success: false, message: 'Error fetching timeline data' });
  }
});

router.get('/contractors', async (req, res) => {
  try {
    const contractorQuery = `
      SELECT 
        contractor_name,
        COUNT(*) as project_count,
        SUM(budget_allocated) as total_value,
        AVG(completion_percentage) as avg_completion,
        COUNT(CASE WHEN status = 'STALLED' THEN 1 END) as stalled_projects,
        COUNT(CASE WHEN delay_days > 30 THEN 1 END) as critical_delays
      FROM projects
      WHERE contractor_name IS NOT NULL
      GROUP BY contractor_name
      ORDER BY total_value DESC
    `;
    const result = await pool.query(contractorQuery);
    res.json({
      success: true,
      data: result.rows,
    });
  } catch (error) {
    console.error('Contractor analytics error:', error);
    res.status(500).json({ success: false, message: 'Error fetching contractor data' });
  }
});

router.get('/alerts', async (req, res) => {
  try {
    const alertsQuery = `
      SELECT 
        'STALLED' as alert_type,
        'CRITICAL' as severity,
        project_name as title,
        'Project has stalled' as description,
        updated_at as timestamp,
        project_id
      FROM projects
      WHERE status = 'STALLED'
      UNION ALL
      SELECT 
        'DELAY' as alert_type,
        CASE 
          WHEN delay_days > 60 THEN 'CRITICAL'
          WHEN delay_days > 30 THEN 'HIGH'
          ELSE 'MEDIUM'
        END as severity,
        project_name as title,
        'Project delayed by ' || delay_days || ' days' as description,
        updated_at as timestamp,
        project_id
      FROM projects
      WHERE delay_days > 14 AND status != 'COMPLETED'
      UNION ALL
      SELECT 
        'OVERPAYMENT' as alert_type,
        'HIGH' as severity,
        project_name as title,
        'Payment exceeds physical progress' as description,
        updated_at as timestamp,
        project_id
      FROM projects
      WHERE (amount_paid / NULLIF(contract_sum, 0) * 100) - completion_percentage > 15
      UNION ALL
      SELECT 
        'DEFECT' as alert_type,
        CASE 
          WHEN severity = 'CRITICAL' THEN 'CRITICAL'
          WHEN severity = 'MAJOR' THEN 'HIGH'
          ELSE 'MEDIUM'
        END as severity,
        'Defect: ' || defect_category as title,
        description,
        created_at as timestamp,
        project_id
      FROM defects
      WHERE status IN ('OPEN', 'IN_PROGRESS')
      ORDER BY timestamp DESC
      LIMIT 20
    `;
    const result = await pool.query(alertsQuery);
    res.json({
      success: true,
      count: result.rows.length,
      data: result.rows,
    });
  } catch (error) {
    console.error('Alerts error:', error);
    res.status(500).json({ success: false, message: 'Error fetching alerts' });
  }
});

module.exports = router;
