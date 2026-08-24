const db = require('../config/db');

/** List all doctor accounts pending approval */
async function listPendingDoctors(req, res, next) {
  try {
    const result = await db.query(
      `SELECT u.id, u.email, u.created_at, d.full_name, d.specialization
       FROM users u
       JOIN doctors d ON d.user_id = u.id
       WHERE u.role = 'doctor' AND u.is_active = false
       ORDER BY u.created_at ASC`
    );
    return res.json({ pending: result.rows });
  } catch (err) {
    next(err);
  }
}

/** Approve a pending doctor — activates their account */
async function approveDoctor(req, res, next) {
  const { id } = req.params;
  try {
    const result = await db.query(
      `UPDATE users SET is_active = true, updated_at = now()
       WHERE id = $1 AND role = 'doctor' AND is_active = false
       RETURNING id, email, role`,
      [id]
    );
    if (result.rows.length === 0) {
      return res.status(404).json({ error: 'Pending doctor request not found' });
    }
    return res.json({ message: 'Doctor approved', user: result.rows[0] });
  } catch (err) {
    next(err);
  }
}

/** Reject a pending doctor — deletes the request entirely */
async function rejectDoctor(req, res, next) {
  const { id } = req.params;
  try {
    const result = await db.query(
      `DELETE FROM users WHERE id = $1 AND role = 'doctor' AND is_active = false RETURNING id`,
      [id]
    );
    if (result.rows.length === 0) {
      return res.status(404).json({ error: 'Pending doctor request not found' });
    }
    return res.json({ message: 'Doctor request rejected' });
  } catch (err) {
    next(err);
  }
}

module.exports = { listPendingDoctors, approveDoctor, rejectDoctor };