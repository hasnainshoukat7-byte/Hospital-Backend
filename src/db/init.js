/**
 * Run with: npm run db:init
 * Applies schema.sql against the configured DATABASE_URL / PG* env vars.
 */
const fs = require('fs');
const path = require('path');
const { pool } = require('../config/db');

async function init() {
  const schemaPath = path.join(__dirname, 'schema.sql');
  const sql = fs.readFileSync(schemaPath, 'utf8');

  try {
    console.log('Applying schema.sql ...');
    await pool.query(sql);
    console.log('✅ Database schema applied successfully.');
  } catch (err) {
    console.error('❌ Failed to apply schema:', err.message);
    process.exitCode = 1;
  } finally {
    await pool.end();
  }
}

init();
