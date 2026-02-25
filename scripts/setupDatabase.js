require('dotenv').config();
const { Pool } = require('pg');
const fs = require('fs');
const path = require('path');

async function run() {
  if (!process.env.DATABASE_URL || !/^postgres(?:ql)?:\/\//i.test(process.env.DATABASE_URL)) {
    console.error('DATABASE_URL is missing or invalid. Please set it in .env');
    process.exit(1);
  }

  const pool = new Pool({
    connectionString: process.env.DATABASE_URL,
    ssl: { rejectUnauthorized: false },
  });

  const externalSqlPath = path.join(__dirname, '..', 'sql');
  let sql = null;
  if (process.env.USE_CUSTOM_SQL === 'true' && fs.existsSync(externalSqlPath)) {
    sql = fs.readFileSync(externalSqlPath, 'utf8');
  } else {
    sql = `
    CREATE EXTENSION IF NOT EXISTS postgis;
    CREATE EXTENSION IF NOT EXISTS citext;

    CREATE TABLE IF NOT EXISTS roles (
      role_id SERIAL PRIMARY KEY,
      role_name VARCHAR(50) UNIQUE NOT NULL,
      permissions JSONB DEFAULT '{}'::jsonb
    );

    CREATE TABLE IF NOT EXISTS users (
      user_id SERIAL PRIMARY KEY,
      full_name VARCHAR(100) NOT NULL,
      email CITEXT UNIQUE NOT NULL,
      password_hash VARCHAR(255) NOT NULL,
      role_id INTEGER REFERENCES roles(role_id),
      phone_number VARCHAR(20),
      is_active BOOLEAN DEFAULT TRUE,
      created_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP
    );

    CREATE TABLE IF NOT EXISTS project_categories (
      category_id SERIAL PRIMARY KEY,
      category_name VARCHAR(50) UNIQUE NOT NULL,
      icon_name VARCHAR(50)
    );

    CREATE TABLE IF NOT EXISTS projects (
      project_id SERIAL PRIMARY KEY,
      project_name VARCHAR(200) NOT NULL,
      location_name VARCHAR(100),
      latitude DECIMAL(10,8),
      longitude DECIMAL(11,8),
      project_code VARCHAR(50) UNIQUE,
      status VARCHAR(20) DEFAULT 'PLANNED',
      completion_percentage INTEGER DEFAULT 0,
      county VARCHAR(80),
      budget_allocated NUMERIC(18,2) DEFAULT 0 CHECK (budget_allocated >= 0),
      amount_paid NUMERIC(18,2) DEFAULT 0 CHECK (amount_paid >= 0),
      delay_days INTEGER DEFAULT 0,
      coordinates GEOGRAPHY(POINT, 4326),
      category_id INTEGER REFERENCES project_categories(category_id),
      contractor_name VARCHAR(150),
      contract_sum NUMERIC(18,2) DEFAULT 0 CHECK (contract_sum >= 0),
      start_date DATE,
      expected_completion_date DATE,
      created_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP,
      updated_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP
    );

    ALTER TABLE projects ADD COLUMN IF NOT EXISTS location_name VARCHAR(100);
    ALTER TABLE projects ADD COLUMN IF NOT EXISTS latitude DECIMAL(10,8);
    ALTER TABLE projects ADD COLUMN IF NOT EXISTS longitude DECIMAL(11,8);
    ALTER TABLE projects ADD COLUMN IF NOT EXISTS start_date DATE;

    CREATE TABLE IF NOT EXISTS site_reports (
      report_id SERIAL PRIMARY KEY,
      report_number VARCHAR(40) UNIQUE NOT NULL,
      project_id INTEGER REFERENCES projects(project_id) ON DELETE CASCADE,
      engineer_id INTEGER REFERENCES users(user_id),
      visit_date TIMESTAMP NOT NULL,
      engineer_location GEOGRAPHY(POINT, 4326),
      gps_latitude DECIMAL(10,8),
      gps_longitude DECIMAL(11,8),
      geofence_verified BOOLEAN DEFAULT FALSE,
      geofence_distance_meters NUMERIC(10,2),
      overall_progress_percentage INTEGER CHECK (overall_progress_percentage BETWEEN 0 AND 100),
      progress_percentage INTEGER CHECK (progress_percentage BETWEEN 0 AND 100),
      work_done_description TEXT,
      work_planned_next TEXT,
      labour_count INTEGER,
      equipment_on_site TEXT,
      materials_delivered TEXT,
      weather_condition TEXT,
      issues_identified TEXT,
      submitted_at TIMESTAMP,
      is_draft BOOLEAN DEFAULT FALSE,
      created_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP
    );
    ALTER TABLE site_reports ADD COLUMN IF NOT EXISTS gps_latitude DECIMAL(10,8);
    ALTER TABLE site_reports ADD COLUMN IF NOT EXISTS gps_longitude DECIMAL(11,8);
    ALTER TABLE site_reports ADD COLUMN IF NOT EXISTS progress_percentage INTEGER;

    CREATE TABLE IF NOT EXISTS photo_evidence (
      photo_id SERIAL PRIMARY KEY,
      report_id INTEGER REFERENCES site_reports(report_id) ON DELETE CASCADE,
      project_id INTEGER REFERENCES projects(project_id) ON DELETE CASCADE,
      photo_url TEXT NOT NULL,
      photo_location GEOGRAPHY(POINT, 4326),
      photo_timestamp TIMESTAMP DEFAULT CURRENT_TIMESTAMP,
      uploaded_by INTEGER REFERENCES users(user_id),
      caption TEXT,
      is_mandatory BOOLEAN DEFAULT TRUE
    );

    CREATE TABLE IF NOT EXISTS milestones (
      milestone_id SERIAL PRIMARY KEY,
      project_id INT REFERENCES projects(project_id) ON DELETE CASCADE,
      title VARCHAR(100),
      description TEXT,
      target_completion_date DATE,
      is_completed BOOLEAN DEFAULT FALSE
    );

    CREATE TABLE IF NOT EXISTS payments (
      payment_id SERIAL PRIMARY KEY,
      project_id INTEGER REFERENCES projects(project_id) ON DELETE CASCADE,
      amount NUMERIC(18,2) NOT NULL,
      paid_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP,
      reference VARCHAR(100)
    );

    CREATE TABLE IF NOT EXISTS defects (
      defect_id SERIAL PRIMARY KEY,
      project_id INTEGER REFERENCES projects(project_id) ON DELETE CASCADE,
      defect_category VARCHAR(100),
      severity VARCHAR(20),
      description TEXT,
      status VARCHAR(20) DEFAULT 'OPEN',
      created_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP
    );

    DO $$ BEGIN
      BEGIN
        CREATE INDEX idx_projects_coordinates ON projects USING GIST (coordinates);
      EXCEPTION WHEN duplicate_table THEN
        NULL;
      END;
    END $$;
    DO $$ BEGIN
      BEGIN
        ALTER TABLE defects ADD COLUMN IF NOT EXISTS defect_location GEOGRAPHY(POINT, 4326);
      EXCEPTION WHEN duplicate_column THEN
        NULL;
      END;
      BEGIN
        ALTER TABLE defects ADD CONSTRAINT defects_status_check CHECK (status IN ('OPEN','IN_PROGRESS','RESOLVED','VERIFIED','CLOSED'));
      EXCEPTION WHEN duplicate_object THEN
        NULL;
      END;
      BEGIN
        ALTER TABLE defects ADD CONSTRAINT defects_severity_check CHECK (severity IN ('CRITICAL','MAJOR','MINOR','COSMETIC'));
      EXCEPTION WHEN duplicate_object THEN
        NULL;
      END;
      BEGIN
        CREATE INDEX idx_defects_location ON defects USING GIST (defect_location);
      EXCEPTION WHEN duplicate_object THEN
        NULL;
      END;
      BEGIN
        CREATE INDEX idx_defects_open ON defects (project_id) WHERE status = 'OPEN';
      EXCEPTION WHEN duplicate_object THEN
        NULL;
      END;
      BEGIN
        CREATE INDEX idx_defects_critical ON defects (project_id) WHERE severity = 'CRITICAL';
      EXCEPTION WHEN duplicate_object THEN
        NULL;
      END;
    END $$;

    CREATE TABLE IF NOT EXISTS site_instructions (
      instruction_id SERIAL PRIMARY KEY,
      project_id INTEGER REFERENCES projects(project_id) ON DELETE CASCADE,
      issued_by INTEGER REFERENCES users(user_id),
      instruction_text TEXT NOT NULL,
      created_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP
    );

    CREATE TABLE IF NOT EXISTS audit_log (
      audit_id SERIAL PRIMARY KEY,
      user_id INTEGER REFERENCES users(user_id),
      action VARCHAR(50) NOT NULL,
      entity_type VARCHAR(50),
      entity_id INTEGER,
      new_data JSONB,
      created_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP
    );

    CREATE OR REPLACE VIEW vw_executive_summary AS
    SELECT 
      COUNT(*) FILTER (WHERE status = 'ONGOING') AS ongoing_projects,
      COUNT(*) FILTER (WHERE status = 'COMPLETED') AS completed_projects,
      COUNT(*) FILTER (WHERE status = 'STALLED') AS stalled_projects,
      COALESCE(SUM(budget_allocated), 0) AS total_budget,
      COALESCE(SUM(amount_paid), 0) AS total_paid,
      COALESCE(AVG(completion_percentage), 0) AS avg_completion
    FROM projects;

    CREATE OR REPLACE VIEW vw_project_dashboard AS
    SELECT 
      p.project_id,
      p.project_name,
      p.status,
      p.completion_percentage,
      p.county,
      p.budget_allocated,
      p.amount_paid,
      p.delay_days
    FROM projects p;

    -- Delay calculation trigger
    CREATE OR REPLACE FUNCTION calculate_project_delay()
    RETURNS TRIGGER AS $$
    BEGIN
      IF NEW.status <> 'COMPLETED' AND NEW.expected_completion_date IS NOT NULL AND NEW.expected_completion_date < CURRENT_DATE THEN
        NEW.delay_days := (CURRENT_DATE - NEW.expected_completion_date);
      ELSE
        NEW.delay_days := 0;
      END IF;
      RETURN NEW;
    END;
    $$ LANGUAGE plpgsql;

    DO $$ BEGIN
      BEGIN
        CREATE TRIGGER trigger_calculate_delay
        BEFORE INSERT OR UPDATE ON projects
        FOR EACH ROW
        EXECUTE FUNCTION calculate_project_delay();
      EXCEPTION WHEN duplicate_object THEN
        NULL;
      END;
    END $$;

    INSERT INTO roles (role_name, permissions) 
    VALUES 
      ('ENGINEER', '{"reports": true, "instructions": true}'::jsonb),
      ('ADMIN', '{"projects": true, "users": true, "reports": true}'::jsonb),
      ('DIRECTOR', '{"dashboard": true, "financials": true}'::jsonb)
    ON CONFLICT (role_name) DO NOTHING;
  `;
  }

  try {
    await pool.query(sql);
    console.log('Database schema initialized successfully.');
  } catch (err) {
    console.error('Schema setup error:', err);
    process.exitCode = 1;
  } finally {
    await pool.end();
  }
}

run();
