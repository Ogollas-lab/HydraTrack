-- =============================================
-- MAJI-METRIC PRODUCTION DATABASE SCHEMA
-- =============================================

-- Enable essential extensions
CREATE EXTENSION IF NOT EXISTS postgis;
CREATE EXTENSION IF NOT EXISTS "uuid-ossp";
CREATE EXTENSION IF NOT EXISTS pgcrypto;

-- =============================================
-- USERS & AUTHENTICATION
-- =============================================

CREATE TABLE roles (
    role_id SERIAL PRIMARY KEY,
    role_name VARCHAR(50) UNIQUE NOT NULL CHECK (role_name IN ('FIELD_ENGINEER', 'COUNTY_COORDINATOR', 'PROJECT_MANAGER', 'DIRECTOR', 'ADMIN', 'CONTRACTOR_VIEW_ONLY')),
    description TEXT,
    permissions JSONB
);

INSERT INTO roles (role_name, description, permissions) VALUES
('FIELD_ENGINEER', 'Site-level engineers who submit reports', '{"can_submit_reports": true, "can_view_assigned_projects": true, "can_take_photos": true, "can_issue_instructions": false, "can_approve_payments": false}'),
('COUNTY_COORDINATOR', 'Oversee multiple projects in a county', '{"can_submit_reports": true, "can_view_all_county_projects": true, "can_issue_instructions": true, "can_verify_contractor_claims": true, "can_approve_payments": false}'),
('PROJECT_MANAGER', 'Technical managers at HQ', '{"can_view_all_projects": true, "can_issue_instructions": true, "can_approve_variations": true, "can_recommend_payment": true, "can_view_financials": true}'),
('DIRECTOR', 'Executive leadership', '{"can_view_dashboard": true, "can_view_all_projects": true, "can_view_all_financials": true, "can_approve_budget": true, "read_only": false}'),
('ADMIN', 'System administrators', '{"can_manage_users": true, "can_manage_projects": true, "can_manage_system": true, "full_access": true}'),
('CONTRACTOR_VIEW_ONLY', 'External contractors', '{"can_view_own_projects": true, "can_view_progress": true, "cannot_submit_reports": true, "read_only": true}');

CREATE TABLE users (
    user_id UUID PRIMARY KEY DEFAULT uuid_generate_v4(),
    employee_id VARCHAR(50) UNIQUE,
    full_name VARCHAR(100) NOT NULL,
    email VARCHAR(100) UNIQUE NOT NULL,
    phone_number VARCHAR(15),
    role_id INT REFERENCES roles(role_id),
    region VARCHAR(100), -- e.g., 'Coast', 'Rift Valley', 'Eastern'
    county VARCHAR(50), -- e.g., 'Machakos', 'Turkana'
    is_active BOOLEAN DEFAULT TRUE,
    last_login TIMESTAMP WITH TIME ZONE,
    password_hash VARCHAR(255), -- For local auth (Supabase handles this separately)
    created_at TIMESTAMP WITH TIME ZONE DEFAULT NOW(),
    updated_at TIMESTAMP WITH TIME ZONE DEFAULT NOW()
);

-- =============================================
-- PROJECTS & ASSETS (Complete Hierarchy)
-- =============================================

CREATE TABLE project_categories (
    category_id SERIAL PRIMARY KEY,
    category_name VARCHAR(50) UNIQUE NOT NULL CHECK (category_name IN ('DAM', 'WATER_PAN', 'BOREHOLE', 'DYKE', 'PIPELINE', 'WATER_TREATMENT', 'SEWERAGE')),
    icon_name VARCHAR(50),
    standard_duration_days INT
);

INSERT INTO project_categories (category_name, icon_name, standard_duration_days) VALUES
('DAM', 'dam_icon', 540),
('WATER_PAN', 'pan_icon', 180),
('BOREHOLE', 'borehole_icon', 120),
('DYKE', 'dyke_icon', 365),
('PIPELINE', 'pipeline_icon', 210),
('WATER_TREATMENT', 'treatment_icon', 730),
('SEWERAGE', 'sewerage_icon', 600);

CREATE TABLE projects (
    project_id UUID PRIMARY KEY DEFAULT uuid_generate_v4(),
    project_code VARCHAR(50) UNIQUE NOT NULL, -- e.g., 'NWHSA/DAM/2024/001'
    project_name VARCHAR(200) NOT NULL,
    category_id INT REFERENCES project_categories(category_id),
    
    -- Location Data (PostGIS enabled)
    coordinates GEOGRAPHY(POINT, 4326) NOT NULL,
    county VARCHAR(100) NOT NULL,
    sub_county VARCHAR(100),
    ward VARCHAR(100),
    village VARCHAR(200),
    precise_address TEXT,
    
    -- Financials
    budget_allocated DECIMAL(15, 2) DEFAULT 0,
    budget_utilized DECIMAL(15, 2) DEFAULT 0,
    contract_sum DECIMAL(15, 2) DEFAULT 0,
    amount_paid DECIMAL(15, 2) DEFAULT 0,
    retention DECIMAL(15, 2) DEFAULT 0,
    
    -- Timeline
    tender_award_date DATE,
    start_date DATE,
    expected_completion_date DATE,
    actual_completion_date DATE,
    
    -- Status
    status VARCHAR(20) DEFAULT 'PLANNED' CHECK (status IN ('PLANNED', 'PROCUREMENT', 'MOBILIZATION', 'ONGOING', 'COMPLETED', 'STALLED', 'TERMINATED', 'HANDED_OVER')),
    completion_percentage DECIMAL(5,2) DEFAULT 0,
    delay_days INT DEFAULT 0,
    
    -- Contractors
    contractor_name VARCHAR(200),
    contractor_contact VARCHAR(50),
    contractor_email VARCHAR(100),
    
    -- NWHSA Staff
    resident_engineer_id UUID REFERENCES users(user_id),
    county_coordinator_id UUID REFERENCES users(user_id),
    project_manager_id UUID REFERENCES users(user_id),
    
    -- Metadata
    created_by UUID REFERENCES users(user_id),
    created_at TIMESTAMP WITH TIME ZONE DEFAULT NOW(),
    updated_at TIMESTAMP WITH TIME ZONE DEFAULT NOW(),
    
    -- Additional
    funding_source VARCHAR(100),
    constituency VARCHAR(100),
    constituency_development_fund BOOLEAN DEFAULT FALSE,
    world_bank_funded BOOLEAN DEFAULT FALSE,
    afdb_funded BOOLEAN DEFAULT FALSE
);

-- Create spatial index for fast geofencing queries
CREATE INDEX idx_projects_coordinates ON projects USING GIST (coordinates);

-- =============================================
-- PROJECT MILESTONES (Work Breakdown Structure)
-- =============================================

CREATE TABLE milestone_templates (
    template_id SERIAL PRIMARY KEY,
    category_id INT REFERENCES project_categories(category_id),
    milestone_name VARCHAR(100),
    milestone_order INT,
    weight_percentage DECIMAL(5,2), -- For weighted progress calculation
    is_critical BOOLEAN DEFAULT FALSE,
    description TEXT
);

-- Insert templates for Dams (example)
INSERT INTO milestone_templates (category_id, milestone_name, milestone_order, weight_percentage, is_critical) VALUES
(1, 'Site Handover & Mobilization', 1, 5.00, TRUE),
(1, 'Survey & Setting Out', 2, 3.00, TRUE),
(1, 'Excavation', 3, 15.00, TRUE),
(1, 'Core Trench & Cut-off', 4, 12.00, TRUE),
(1, 'Embankment Fill', 5, 20.00, TRUE),
(1, 'Spillway Construction', 6, 15.00, TRUE),
(1, 'Outlet Works', 7, 10.00, TRUE),
(1, 'Instrumentation', 8, 5.00, FALSE),
(1, 'Landscaping & Rehabilitation', 9, 5.00, FALSE),
(1, 'Testing & Commissioning', 10, 5.00, TRUE),
(1, 'Handover', 11, 5.00, TRUE);

CREATE TABLE project_milestones (
    milestone_id UUID PRIMARY KEY DEFAULT uuid_generate_v4(),
    project_id UUID REFERENCES projects(project_id) ON DELETE CASCADE,
    milestone_name VARCHAR(100) NOT NULL,
    description TEXT,
    
    -- Planning dates
    planned_start_date DATE,
    planned_end_date DATE,
    
    -- Actual dates
    actual_start_date DATE,
    actual_end_date DATE,
    
    -- Progress
    completion_percentage DECIMAL(5,2) DEFAULT 0,
    weight_percentage DECIMAL(5,2) DEFAULT 0,
    is_critical BOOLEAN DEFAULT FALSE,
    status VARCHAR(20) DEFAULT 'NOT_STARTED' CHECK (status IN ('NOT_STARTED', 'IN_PROGRESS', 'COMPLETED', 'DELAYED')),
    
    -- Delay tracking
    delay_days INT DEFAULT 0,
    delay_reason TEXT,
    
    -- Evidence
    completion_photo_url TEXT,
    verified_by UUID REFERENCES users(user_id),
    verified_at TIMESTAMP WITH TIME ZONE,
    
    created_at TIMESTAMP WITH TIME ZONE DEFAULT NOW(),
    updated_at TIMESTAMP WITH TIME ZONE DEFAULT NOW()
);

-- =============================================
-- SITE REPORTS & EVIDENCE (Core Functionality)
-- =============================================

CREATE TABLE site_reports (
    report_id UUID PRIMARY KEY DEFAULT uuid_generate_v4(),
    report_number VARCHAR(50) UNIQUE, -- Auto-generated: e.g., 'SR/2024/08/001'
    
    project_id UUID REFERENCES projects(project_id) ON DELETE CASCADE,
    engineer_id UUID REFERENCES users(user_id),
    
    -- Visit details
    visit_date TIMESTAMP WITH TIME ZONE NOT NULL,
    departure_time TIMESTAMP WITH TIME ZONE,
    arrival_time TIMESTAMP WITH TIME ZONE,
    hours_on_site DECIMAL(4,2),
    
    -- GPS verification (engineer's actual location)
    engineer_location GEOGRAPHY(POINT, 4326) NOT NULL,
    geofence_verified BOOLEAN DEFAULT FALSE,
    geofence_distance_meters DECIMAL(10,2),
    
    -- Progress
    overall_progress_percentage DECIMAL(5,2),
    work_done_description TEXT,
    work_planned_next TEXT,
    
    -- Issues
    issues_identified TEXT,
    issues_resolved TEXT,
    issues_pending TEXT,
    
    -- Resources
    labour_count INT,
    equipment_on_site TEXT,
    materials_delivered TEXT,
    
    -- Weather
    weather_condition VARCHAR(50),
    temperature DECIMAL(4,1),
    
    -- Verification
    is_draft BOOLEAN DEFAULT FALSE,
    submitted_at TIMESTAMP WITH TIME ZONE DEFAULT NOW(),
    approved_by UUID REFERENCES users(user_id),
    approved_at TIMESTAMP WITH TIME ZONE,
    
    created_at TIMESTAMP WITH TIME ZONE DEFAULT NOW()
);

CREATE INDEX idx_site_reports_project ON site_reports(project_id);
CREATE INDEX idx_site_reports_engineer_location ON site_reports USING GIST (engineer_location);
CREATE INDEX idx_site_reports_visit_date ON site_reports(visit_date);

-- =============================================
-- PHOTO EVIDENCE (With Geo-tags)
-- =============================================

CREATE TABLE photo_evidence (
    photo_id UUID PRIMARY KEY DEFAULT uuid_generate_v4(),
    report_id UUID REFERENCES site_reports(report_id) ON DELETE CASCADE,
    project_id UUID REFERENCES projects(project_id),
    
    photo_url TEXT NOT NULL,
    thumbnail_url TEXT,
    
    -- Geo-tagging
    photo_location GEOGRAPHY(POINT, 4326),
    photo_timestamp TIMESTAMP WITH TIME ZONE,
    
    -- Metadata
    caption TEXT,
    milestone_id UUID REFERENCES project_milestones(milestone_id),
    is_mandatory BOOLEAN DEFAULT FALSE,
    photo_type VARCHAR(50), -- 'PROGRESS', 'DEFECT', 'COMPLETION', 'SITE_INSTRUCTION'
    
    -- AI analysis (future)
    ai_analyzed BOOLEAN DEFAULT FALSE,
    ai_defect_detected BOOLEAN DEFAULT FALSE,
    ai_defect_type VARCHAR(100),
    ai_confidence_score DECIMAL(5,2),
    
    uploaded_by UUID REFERENCES users(user_id),
    uploaded_at TIMESTAMP WITH TIME ZONE DEFAULT NOW()
);

-- =============================================
-- DIGITAL SITE INSTRUCTIONS
-- =============================================

CREATE TABLE site_instructions (
    instruction_id UUID PRIMARY KEY DEFAULT uuid_generate_v4(),
    instruction_number VARCHAR(50) UNIQUE, -- e.g., 'SI/2024/001'
    
    project_id UUID REFERENCES projects(project_id),
    issued_by UUID REFERENCES users(user_id),
    issued_to_contractor VARCHAR(200),
    
    instruction_date DATE DEFAULT CURRENT_DATE,
    response_due_date DATE,
    
    subject VARCHAR(200) NOT NULL,
    instruction_details TEXT NOT NULL,
    
    -- Status
    status VARCHAR(20) DEFAULT 'ISSUED' CHECK (status IN ('DRAFT', 'ISSUED', 'ACKNOWLEDGED', 'COMPLIED', 'OVERDUE', 'CLOSED')),
    
    -- Attachments
    supporting_documents JSONB, -- Array of URLs
    
    -- Response
    contractor_response TEXT,
    response_date DATE,
    compliance_percentage DECIMAL(5,2),
    
    created_at TIMESTAMP WITH TIME ZONE DEFAULT NOW(),
    updated_at TIMESTAMP WITH TIME ZONE DEFAULT NOW()
);

-- =============================================
-- CONTRACTOR PAYMENT CERTIFICATES
-- =============================================

CREATE TABLE payment_certificates (
    certificate_id UUID PRIMARY KEY DEFAULT uuid_generate_v4(),
    certificate_number VARCHAR(50) UNIQUE,
    
    project_id UUID REFERENCES projects(project_id),
    prepared_by UUID REFERENCES users(user_id),
    approved_by UUID REFERENCES users(user_id),
    
    certificate_date DATE DEFAULT CURRENT_DATE,
    period_from DATE,
    period_to DATE,
    
    -- Financials
    contract_sum DECIMAL(15,2),
    previous_certified DECIMAL(15,2),
    current_work_value DECIMAL(15,2),
    current_certified DECIMAL(15,2),
    total_certified_to_date DECIMAL(15,2),
    retention_rate DECIMAL(5,2) DEFAULT 5.00,
    retention_amount DECIMAL(15,2),
    net_payable DECIMAL(15,2),
    
    -- Progress verification
    physical_progress_percentage DECIMAL(5,2),
    financial_progress_percentage DECIMAL(5,2),
    is_interim BOOLEAN DEFAULT TRUE,
    
    -- Supporting evidence
    supporting_reports UUID[], -- Array of site_report_ids
    status VARCHAR(20) DEFAULT 'DRAFT' CHECK (status IN ('DRAFT', 'SUBMITTED', 'VERIFIED', 'APPROVED', 'PAID', 'REJECTED')),
    
    rejection_reason TEXT,
    payment_voucher_number VARCHAR(50),
    payment_date DATE,
    
    created_at TIMESTAMP WITH TIME ZONE DEFAULT NOW()
);

-- =============================================
-- DEFECT & ISSUE TRACKING
-- =============================================

CREATE TABLE defects (
    defect_id UUID PRIMARY KEY DEFAULT uuid_generate_v4(),
    defect_number VARCHAR(50) UNIQUE,
    
    project_id UUID REFERENCES projects(project_id),
    reported_by UUID REFERENCES users(user_id),
    
    defect_location GEOGRAPHY(POINT, 4326),
    defect_category VARCHAR(50), -- 'STRUCTURAL', 'HYDRAULIC', 'MECHANICAL', 'ELECTRICAL', 'CIVIL'
    severity VARCHAR(20) CHECK (severity IN ('CRITICAL', 'MAJOR', 'MINOR', 'COSMETIC')),
    
    description TEXT NOT NULL,
    photo_evidence UUID[],
    
    -- AI detection
    ai_detected BOOLEAN DEFAULT FALSE,
    ai_confidence DECIMAL(5,2),
    
    -- Resolution
    assigned_to UUID REFERENCES users(user_id),
    resolution_deadline DATE,
    resolution_notes TEXT,
    resolution_date DATE,
    resolution_photo_url TEXT,
    
    status VARCHAR(20) DEFAULT 'OPEN' CHECK (status IN ('OPEN', 'IN_PROGRESS', 'RESOLVED', 'VERIFIED', 'CLOSED')),
    
    created_at TIMESTAMP WITH TIME ZONE DEFAULT NOW(),
    updated_at TIMESTAMP WITH TIME ZONE DEFAULT NOW()
);

-- =============================================
-- SYSTEM AUDIT LOG (Complete traceability)
-- =============================================

CREATE TABLE audit_log (
    log_id BIGSERIAL PRIMARY KEY,
    user_id UUID REFERENCES users(user_id),
    action VARCHAR(50) NOT NULL,
    entity_type VARCHAR(50), -- 'PROJECT', 'REPORT', 'PAYMENT', 'USER'
    entity_id UUID,
    old_data JSONB,
    new_data JSONB,
    ip_address INET,
    user_agent TEXT,
    created_at TIMESTAMP WITH TIME ZONE DEFAULT NOW()
);

CREATE INDEX idx_audit_log_entity ON audit_log(entity_type, entity_id);
CREATE INDEX idx_audit_log_user ON audit_log(user_id);
CREATE INDEX idx_audit_log_created ON audit_log(created_at);

-- =============================================
-- VIEWS FOR DASHBOARDS (Pre-joined for performance)
-- =============================================

-- Project Summary View with calculated fields
CREATE VIEW vw_project_dashboard AS
SELECT 
    p.project_id,
    p.project_code,
    p.project_name,
    pc.category_name,
    p.county,
    p.status,
    p.completion_percentage,
    p.budget_allocated,
    p.budget_utilized,
    p.contract_sum,
    p.amount_paid,
    (p.amount_paid / NULLIF(p.contract_sum, 0) * 100) AS payment_percentage,
    p.expected_completion_date,
    p.delay_days,
    CASE 
        WHEN p.delay_days > 30 THEN 'CRITICAL'
        WHEN p.delay_days > 14 THEN 'WARNING'
        WHEN p.delay_days > 0 THEN 'SLIGHT'
        ELSE 'ON_TRACK'
    END AS delay_status,
    p.resident_engineer_id,
    u.full_name AS resident_engineer_name,
    -- Latest report info
    (SELECT sr.visit_date FROM site_reports sr WHERE sr.project_id = p.project_id ORDER BY sr.visit_date DESC LIMIT 1) AS last_visit_date,
    (SELECT u2.full_name FROM site_reports sr JOIN users u2 ON sr.engineer_id = u2.user_id WHERE sr.project_id = p.project_id ORDER BY sr.visit_date DESC LIMIT 1) AS last_reported_by,
    -- Photo count
    (SELECT COUNT(*) FROM photo_evidence WHERE project_id = p.project_id) AS photo_count
FROM 
    projects p
    LEFT JOIN project_categories pc ON p.category_id = pc.category_id
    LEFT JOIN users u ON p.resident_engineer_id = u.user_id;

-- Executive Summary (For CEO Dashboard)
CREATE VIEW vw_executive_summary AS
SELECT
    COUNT(*) AS total_projects,
    COUNT(CASE WHEN status = 'ONGOING' THEN 1 END) AS ongoing_projects,
    COUNT(CASE WHEN status = 'COMPLETED' THEN 1 END) AS completed_projects,
    COUNT(CASE WHEN status = 'STALLED' THEN 1 END) AS stalled_projects,
    COUNT(CASE WHEN delay_days > 0 THEN 1 END) AS delayed_projects,
    COUNT(CASE WHEN delay_days > 30 THEN 1 END) AS critical_delays,
    SUM(budget_allocated) AS total_budget,
    SUM(amount_paid) AS total_paid,
    AVG(completion_percentage) AS average_completion,
    SUM(CASE WHEN status = 'ONGOING' THEN budget_allocated ELSE 0 END) AS active_portfolio_value
FROM projects;

-- =============================================
-- FUNCTIONS & TRIGGERS (Automation)
-- =============================================

-- Function to update project completion percentage based on weighted milestones
CREATE OR REPLACE FUNCTION update_project_completion()
RETURNS TRIGGER AS $$
DECLARE
    total_weighted_completion DECIMAL(5,2);
    proj_id UUID;
BEGIN
    -- Get project_id
    IF TG_OP = 'DELETE' THEN
        proj_id := OLD.project_id;
    ELSE
        proj_id := NEW.project_id;
    END IF;
    
    -- Calculate weighted completion
    SELECT SUM(m.completion_percentage * m.weight_percentage / 100) INTO total_weighted_completion
    FROM project_milestones m
    WHERE m.project_id = proj_id;
    
    -- Update project
    UPDATE projects 
    SET completion_percentage = COALESCE(total_weighted_completion, 0),
        updated_at = NOW()
    WHERE project_id = proj_id;
    
    RETURN NULL;
END;
$$ LANGUAGE plpgsql;

CREATE TRIGGER trigger_update_project_completion
    AFTER INSERT OR UPDATE OR DELETE ON project_milestones
    FOR EACH ROW
    EXECUTE FUNCTION update_project_completion();

-- Function to calculate delay days
CREATE OR REPLACE FUNCTION calculate_project_delay()
RETURNS TRIGGER AS $$
BEGIN
    IF NEW.status != 'COMPLETED' AND NEW.expected_completion_date < CURRENT_DATE THEN
        NEW.delay_days := CURRENT_DATE - NEW.expected_completion_date;
    ELSE
        NEW.delay_days := 0;
    END IF;
    RETURN NEW;
END;
$$ LANGUAGE plpgsql;

CREATE TRIGGER trigger_calculate_delay
    BEFORE INSERT OR UPDATE ON projects
    FOR EACH ROW
    EXECUTE FUNCTION calculate_project_delay();
