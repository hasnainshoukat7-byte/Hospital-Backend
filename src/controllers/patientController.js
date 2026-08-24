const db = require('../config/db');

/** List all patients (reception/admin/doctor only) */
async function listPatients(req, res, next) {
  try {
    const result = await db.query(
      `SELECT id, full_name, date_of_birth, gender, phone, blood_group, created_at
       FROM patients ORDER BY created_at DESC`
    );
    return res.json({ patients: result.rows });
  } catch (err) {
    next(err);
  }
}

/** Get a single patient by id. Patients can only fetch their own record. */
async function getPatient(req, res, next) {
  const { id } = req.params;

  try {
    const result = await db.query('SELECT * FROM patients WHERE id = $1', [id]);
    const patient = result.rows[0];

    if (!patient) {
      return res.status(404).json({ error: 'Patient not found' });
    }

    if (req.user.role === 'patient' && patient.user_id !== req.user.id) {
      return res.status(403).json({ error: 'You can only view your own record' });
    }

    return res.json({ patient });
  } catch (err) {
    next(err);
  }
}

/** Update a patient's own profile (or reception/admin editing on their behalf) */
async function updatePatient(req, res, next) {
  const { id } = req.params;
  const fields = [
    'full_name', 'date_of_birth', 'gender', 'phone', 'address',
    'blood_group', 'allergies', 'medical_history', 'emergency_contact',
  ];

  try {
    const existing = await db.query('SELECT * FROM patients WHERE id = $1', [id]);
    const patient = existing.rows[0];

    if (!patient) {
      return res.status(404).json({ error: 'Patient not found' });
    }

    if (req.user.role === 'patient' && patient.user_id !== req.user.id) {
      return res.status(403).json({ error: 'You can only edit your own record' });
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

    updates.push(`updated_at = now()`);
    values.push(id);

    const result = await db.query(
      `UPDATE patients SET ${updates.join(', ')} WHERE id = $${idx} RETURNING *`,
      values
    );

    return res.json({ patient: result.rows[0] });
  } catch (err) {
    next(err);
  }
}
/** Returns the logged-in patient's own profile */
async function getMyProfile(req, res, next) {
  try {
    const result = await db.query('SELECT * FROM patients WHERE user_id = $1', [req.user.id]);
    const patient = result.rows[0];

    if (!patient) {
      return res.status(404).json({ error: 'Patient profile not found' });
    }

    return res.json({ patient });
  } catch (err) {
    next(err);
  }
}
module.exports = { listPatients, getPatient, updatePatient, getMyProfile };
