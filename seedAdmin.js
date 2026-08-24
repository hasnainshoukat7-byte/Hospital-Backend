require('dotenv').config();
const bcrypt = require('bcrypt');
const db = require('./src/config/db');

async function seed() {
  const email = 'admin@yourhospital.com';
  const password = 'changeme123';

  const existing = await db.query('SELECT id FROM users WHERE email = $1', [email]);
  if (existing.rows.length > 0) {
    console.log('Admin already exists:', email);
    process.exit(0);
  }

  const passwordHash = await bcrypt.hash(password, 10);
  await db.query(
    `INSERT INTO users (email, password_hash, role) VALUES ($1, $2, 'admin')`,
    [email, passwordHash]
  );

  console.log('Admin created:', email, '/ password:', password);
  process.exit(0);
}

seed().catch((err) => {
  console.error(err);
  process.exit(1);
});