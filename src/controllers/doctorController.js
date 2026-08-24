const db = require('../config/db');

/** List all doctors, optionally filtered by department */
async function listDoctors(req, res, next) {
  const { department_id } = req.query;

  try {
    const result = department_id
      ? await db.query(
          `SELECT d.*, dep.name AS department_name
           FROM doctors d
           LEFT JOIN departments dep ON dep.id = d.department_id
           WHERE d.department_id = $1
           ORDER BY d.full_name`,
          [department_id]
        )
      : await db.query(
          `SELECT d.*, dep.name AS department_name
           FROM doctors d
           LEFT JOIN departments dep ON dep.id = d.department_id
           ORDER BY d.full_name`
        );

    return res.json({ doctors: result.rows });
  } catch (err) {
    next(err);
  }
}

async function getDoctor(req, res, next) {
  const { id } = req.params;

  try {
    const result = await db.query(
      `SELECT d.*, dep.name AS department_name
       FROM doctors d
       LEFT JOIN departments dep ON dep.id = d.department_id
       WHERE d.id = $1`,
      [id]
    );
    const doctor = result.rows[0];

    if (!doctor) {
      return res.status(404).json({ error: 'Doctor not found' });
    }

    return res.json({ doctor });
  } catch (err) {
    next(err);
  }
}

/** Doctor updates own profile, or admin/reception updates on their behalf */
async function updateDoctor(req, res, next) {
  const { id } = req.params;
  const fields = [
    'full_name', 'specialization', 'department_id', 'phone',
    'available_from', 'available_to', 'available_days',
  ];

  try {
    const existing = await db.query('SELECT * FROM doctors WHERE id = $1', [id]);
    const doctor = existing.rows[0];

    if (!doctor) {
      return res.status(404).json({ error: 'Doctor not found' });
    }

    if (req.user.role === 'doctor' && doctor.user_id !== req.user.id) {
      return res.status(403).json({ error: 'You can only edit your own profile' });
    }

    const updates = [];
    const values = [];
    let idx = 1;

    for (const field of fields) {
      if (req.body[field] !== undefined) {
        updates.push(`${field} = $${idx}`);
        values.push(req.body[field]);
        idx++;
      }
    }

    if (updates.length === 0) {
      return res.status(400).json({ error: 'No valid fields provided to update' });
    }

    updates.push('updated_at = now()');
    values.push(id);

    const result = await db.query(
      `UPDATE doctors SET ${updates.join(', ')} WHERE id = $${idx} RETURNING *`,
      values
    );

    return res.json({ doctor: result.rows[0] });
  } catch (err) {
    next(err);
  }
}

module.exports = { listDoctors, getDoctor, updateDoctor };
