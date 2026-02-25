require('dotenv').config();
const { Pool } = require('pg');
const bcrypt = require('bcryptjs');

async function run() {
  if (!process.env.DATABASE_URL || !/^postgres(?:ql)?:\/\//i.test(process.env.DATABASE_URL)) {
    console.error('Invalid DATABASE_URL');
    process.exit(1);
  }
  const pool = new Pool({
    connectionString: process.env.DATABASE_URL,
    ssl: { rejectUnauthorized: false },
  });
  const client = await pool.connect();
  try {
    await client.query('BEGIN');
    const adminEmail = process.env.ADMIN_EMAIL || 'admin@nwhsa.go.ke';
    const adminPass = process.env.ADMIN_PASSWORD || 'Admin@123';
    const roleRes = await client.query(`SELECT role_id FROM roles WHERE role_name = 'ADMIN'`);
    let roleId = roleRes.rows[0]?.role_id;
    if (!roleId) {
      const insRole = await client.query(
        `INSERT INTO roles (role_name, description, permissions) VALUES ($1, $2, $3) RETURNING role_id`,
        ['ADMIN', 'System administrators', JSON.stringify({ full_access: true })]
      );
      roleId = insRole.rows[0].role_id;
    }
    const userRes = await client.query(`SELECT user_id FROM users WHERE email = $1`, [adminEmail]);
    let adminUserId = userRes.rows[0]?.user_id;
    if (!adminUserId) {
      const hash = await bcrypt.hash(adminPass, 10);
      const insUser = await client.query(
        `INSERT INTO users (full_name, email, password_hash, role_id, county, is_active) VALUES ($1, $2, $3, $4, $5, true) RETURNING user_id`,
        ['System Administrator', adminEmail, hash, roleId, 'Nairobi']
      );
      adminUserId = insUser.rows[0].user_id;
    }
    const code = 'NWHSA/DEMO/001';
    const projRes = await client.query(`SELECT project_id FROM projects WHERE project_code = $1`, [code]);
    if (projRes.rows.length === 0) {
      const catRes = await client.query(`SELECT category_id FROM project_categories WHERE category_name = 'PIPELINE'`);
      const categoryId = catRes.rows[0]?.category_id || null;
      await client.query(
        `INSERT INTO projects (
          project_code, project_name, category_id, coordinates, county, status, completion_percentage, budget_allocated, amount_paid, contract_sum, start_date, expected_completion_date, created_by
        ) VALUES (
          $1, $2, $3, ST_SetSRID(ST_MakePoint($4, $5), 4326)::geography, $6, 'ONGOING', 10, 0, 0, 0, CURRENT_DATE, CURRENT_DATE + INTERVAL '90 days', $7
        )`,
        [code, 'Demo Pipeline Project', categoryId, 36.8219, -1.2921, 'Nairobi', adminUserId]
      );
    }
    await client.query('COMMIT');
    console.log('Seed complete');
    console.log('Admin email:', adminEmail);
    console.log('Admin password:', adminPass);
    console.log('Project code:', code);
  } catch (e) {
    await client.query('ROLLBACK');
    console.error('Seed error:', e);
    process.exitCode = 1;
  } finally {
    client.release();
    await pool.end();
  }
}

run();
