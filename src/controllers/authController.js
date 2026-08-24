const bcrypt = require('bcrypt');
const db = require('../config/db');
const { signToken } = require('../utils/jwt');

const SALT_ROUNDS = 10;

/** Public registration. Always creates an ACTIVE patient account. */
async function register(req, res, next) {
  const { email, password, profile } = req.body;

  if (!email || !password) {
    return res.status(400).json({ error: 'email and password are required' });
  }

  const client = await db.pool.connect();
  try {
    await client.query('BEGIN');

    const existing = await client.query('SELECT id FROM users WHERE email = $1', [email]);
    if (existing.rows.length > 0) {
      await client.query('ROLLBACK');
      return res.status(409).json({ error: 'A user with this email already exists' });
    }

    const passwordHash = await bcrypt.hash(password, SALT_ROUNDS);

    const userResult = await client.query(
      `INSERT INTO users (email, password_hash, role, is_active)
       VALUES ($1, $2, 'patient', true)
       RETURNING id, email, role, created_at`,
      [email, passwordHash]
    );
    const user = userResult.rows[0];

    const p = profile || {};
    await client.query(
      `INSERT INTO patients (user_id, full_name, date_of_birth, gender, phone, address, blood_group, allergies, medical_history, emergency_contact)
       VALUES ($1, $2, $3, $4, $5, $6, $7, $8, $9, $10)`,
      [
        user.id,
        p.full_name || null,
        p.date_of_birth || null,
        p.gender || null,
        p.phone || null,
        p.address || null,
        p.blood_group || null,
        p.allergies || null,
        p.medical_history || null,
        p.emergency_contact || null,
      ]
    );

    await client.query('COMMIT');

    const token = signToken({ id: user.id, email: user.email, role: user.role });
    return res.status(201).json({ user, token });
  } catch (err) {
    await client.query('ROLLBACK');
    next(err);
  } finally {
    client.release();
  }
}

/**
 * Public doctor signup request. Creates a doctor account but INACTIVE —
 * they cannot log in until an admin approves it.
 */
async function registerDoctorRequest(req, res, next) {
  const { email, password, profile } = req.body;

  if (!email || !password) {
    return res.status(400).json({ error: 'email and password are required' });
  }

  const client = await db.pool.connect();
  try {
    await client.query('BEGIN');

    const existing = await client.query('SELECT id FROM users WHERE email = $1', [email]);
    if (existing.rows.length > 0) {
      await client.query('ROLLBACK');
      return res.status(409).json({ error: 'A user with this email already exists' });
    }

    const passwordHash = await bcrypt.hash(password, SALT_ROUNDS);

    const userResult = await client.query(
      `INSERT INTO users (email, password_hash, role, is_active)
       VALUES ($1, $2, 'doctor', false)
       RETURNING id, email, role, created_at`,
      [email, passwordHash]
    );
    const user = userResult.rows[0];

    const p = profile || {};
    await client.query(
      `INSERT INTO doctors (user_id, full_name, specialization, department_id, phone, available_from, available_to, available_days)
       VALUES ($1, $2, $3, $4, $5, $6, $7, $8)`,
      [
        user.id,
        p.full_name || null,
        p.specialization || null,
        p.department_id || null,
        p.phone || null,
        p.available_from || null,
        p.available_to || null,
        p.available_days || null,
      ]
    );

    await client.query('COMMIT');

    // No token returned — they can't log in until approved
    return res.status(201).json({
      message: 'Your doctor account request has been submitted and is pending admin approval.',
    });
  } catch (err) {
    await client.query('ROLLBACK');
    next(err);
  } finally {
    client.release();
  }
}

/** Admin-only registration for reception/admin accounts (active immediately). */
async function registerStaff(req, res, next) {
  const { email, password, role, profile } = req.body;

  if (!email || !password || !role) {
    return res.status(400).json({ error: 'email, password, and role are required' });
  }

  const allowedStaffRoles = ['doctor', 'reception', 'admin'];
  if (!allowedStaffRoles.includes(role)) {
    return res.status(400).json({ error: `role must be one of: ${allowedStaffRoles.join(', ')}` });
  }

  const client = await db.pool.connect();
  try {
    await client.query('BEGIN');

    const existing = await client.query('SELECT id FROM users WHERE email = $1', [email]);
    if (existing.rows.length > 0) {
      await client.query('ROLLBACK');
      return res.status(409).json({ error: 'A user with this email already exists' });
    }

    const passwordHash = await bcrypt.hash(password, SALT_ROUNDS);

    const userResult = await client.query(
      `INSERT INTO users (email, password_hash, role, is_active)
       VALUES ($1, $2, $3, true)
       RETURNING id, email, role, created_at`,
      [email, passwordHash, role]
    );
    const user = userResult.rows[0];

    if (role === 'doctor') {
      const p = profile || {};
      await client.query(
        `INSERT INTO doctors (user_id, full_name, specialization, department_id, phone, available_from, available_to, available_days)
         VALUES ($1, $2, $3, $4, $5, $6, $7, $8)`,
        [
          user.id,
          p.full_name || null,
          p.specialization || null,
          p.department_id || null,
          p.phone || null,
          p.available_from || null,
          p.available_to || null,
          p.available_days || null,
        ]
      );
    }

    await client.query('COMMIT');
    return res.status(201).json({ user });
  } catch (err) {
    await client.query('ROLLBACK');
    next(err);
  } finally {
    client.release();
  }
}

async function login(req, res, next) {
  const { email, password } = req.body;

  if (!email || !password) {
    return res.status(400).json({ error: 'email and password are required' });
  }

  try {
    const result = await db.query('SELECT * FROM users WHERE email = $1', [email]);
    const user = result.rows[0];

    if (!user) {
      return res.status(401).json({ error: 'Invalid credentials' });
    }

    const match = await bcrypt.compare(password, user.password_hash);
    if (!match) {
      return res.status(401).json({ error: 'Invalid credentials' });
    }

    if (!user.is_active) {
      return res.status(403).json({
        error: user.role === 'doctor'
          ? 'Your account is pending admin approval.'
          : 'Your account is not active. Contact an administrator.',
      });
    }

    const token = signToken({ id: user.id, email: user.email, role: user.role });
    return res.json({
      token,
      user: { id: user.id, email: user.email, role: user.role },
    });
  } catch (err) {
    next(err);
  }
}

async function me(req, res) {
  return res.json({ user: req.user });
}

async function changePassword(req, res, next) {
  const { currentPassword, newPassword } = req.body;

  if (!currentPassword || !newPassword) {
    return res.status(400).json({ error: 'currentPassword and newPassword are required' });
  }

  if (newPassword.length < 6) {
    return res.status(400).json({ error: 'New password must be at least 6 characters' });
  }

  try {
    const result = await db.query('SELECT * FROM users WHERE id = $1', [req.user.id]);
    const user = result.rows[0];

    if (!user) {
      return res.status(404).json({ error: 'User not found' });
    }

    const match = await bcrypt.compare(currentPassword, user.password_hash);
    if (!match) {
      return res.status(401).json({ error: 'Current password is incorrect' });
    }

    const newPasswordHash = await bcrypt.hash(newPassword, SALT_ROUNDS);

    await db.query(
      'UPDATE users SET password_hash = $1, updated_at = now() WHERE id = $2',
      [newPasswordHash, user.id]
    );

    return res.json({ message: 'Password updated successfully' });
  } catch (err) {
    next(err);
  }
}

module.exports = { register, registerDoctorRequest, registerStaff, login, me, changePassword };