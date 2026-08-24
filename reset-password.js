const bcrypt = require('bcrypt');
const db = require('./src/config/db');

async function resetPassword() {
  const newPassword = 'Test1234';
  const hash = await bcrypt.hash(newPassword, 10);

  await db.query(
    'UPDATE users SET password_hash = $1 WHERE email = $2',
    [hash, 'testdoctor@example.com']
  );

  console.log('Password reset successfully for testdoctor@example.com');
  process.exit(0);
}

resetPassword();
