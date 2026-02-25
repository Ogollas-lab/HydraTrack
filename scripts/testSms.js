require('dotenv').config();
const { Pool } = require('pg');
const { sendDelayAlert } = require('../services/smsService');

async function run() {
  console.log('Starting SMS Service Test...');
  
  // Check env vars
  if (!process.env.DATABASE_URL) {
    console.error('❌ DATABASE_URL is missing in .env');
    process.exit(1);
  }

  // Validate URL format to prevent crash
  try {
    new URL(process.env.DATABASE_URL);
  } catch (err) {
    console.error('❌ DATABASE_URL is invalid. It must be a valid connection string (e.g., postgres://user:pass@host:port/db)');
    console.error(`   Error: ${err.message}`);
    process.exit(1);
  }

  // Create a local pool for test setup/teardown
  const pool = new Pool({
    connectionString: process.env.DATABASE_URL,
    ssl: { rejectUnauthorized: false }
  });

  let client;
  let testUserId;
  let testProjectId;

  try {
    client = await pool.connect();
    
    // 1. Setup Test Data
    console.log('1. Setting up test data...');
    
    // Get a valid role (needed for FK constraint)
    const roleRes = await client.query("SELECT role_id FROM roles LIMIT 1");
    if (roleRes.rows.length === 0) throw new Error('No roles found. Run database setup first.');
    const roleId = roleRes.rows[0].role_id;

    // Create Test User with a phone number
    // We use a random suffix to avoid unique constraint violations
    const randomSuffix = Math.floor(Math.random() * 10000);
    const userRes = await client.query(`
      INSERT INTO users (full_name, email, password_hash, role_id, phone_number, is_active)
      VALUES ('Test SMS User', $1, 'dummy_hash', $2, '+254700000000', true)
      RETURNING user_id
    `, [`test_sms_${randomSuffix}@example.com`, roleId]);
    testUserId = userRes.rows[0].user_id;

    // Create Test Project that is "delayed"
    const projectRes = await client.query(`
      INSERT INTO projects (project_name, project_code, status, delay_days, expected_completion_date)
      VALUES ('Test SMS Project', $1, 'ONGOING', 10, NOW() - INTERVAL '10 days')
      RETURNING project_id
    `, [`SMS-TEST-${randomSuffix}`]);
    testProjectId = projectRes.rows[0].project_id;

    console.log(`   User ID: ${testUserId}`);
    console.log(`   Project ID: ${testProjectId}`);

    // 2. Run the Service
    console.log('\n2. Invoking sendDelayAlert()...');
    console.log('   (Check console for "SMS SIMULATION" or actual sending logs)');
    
    // This calls the service which uses its own DB pool
    await sendDelayAlert(testProjectId, testUserId);

    console.log('\n✅ Service call completed without error.');

  } catch (error) {
    console.error('\n❌ Test Failed:', error);
  } finally {
    // 3. Cleanup
    console.log('\n3. Cleaning up...');
    if (client) {
      if (testUserId) await client.query("DELETE FROM users WHERE user_id = $1", [testUserId]);
      if (testProjectId) await client.query("DELETE FROM projects WHERE project_id = $1", [testProjectId]);
      client.release();
    }
    await pool.end();
    process.exit(0);
  }
}

run();