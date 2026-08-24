const db = require('../config/db');
const { triggerN8n } = require('../services/n8nService');

const VALID_STATUSES = ['pending', 'confirmed', 'completed', 'cancelled'];
const VALID_PRIORITIES = ['normal', 'high', 'emergency'];

/**
 * Book a new appointment.
 * - Patients can only book for themselves (patient_id is resolved from their own token).
 * - Reception/admin can book on behalf of any patient_id passed in the body.
 * - Doctors are not expected to create bookings, but are allowed to (e.g. follow-ups).
 */
async function createAppointment(req, res, next) {
  const { doctor_id, appointment_date, symptoms, priority } = req.body;
  let { patient_id } = req.body;

  if (!doctor_id || !appointment_date) {
    return res.status(400).json({ error: 'doctor_id and appointment_date are required' });
  }

  if (priority && !VALID_PRIORITIES.includes(priority)) {
    return res.status(400).json({ error: `priority must be one of: ${VALID_PRIORITIES.join(', ')}` });
  }

  try {
    // Resolve patient_id based on role
    if (req.user.role === 'patient') {
      const p = await db.query('SELECT id FROM patients WHERE user_id = $1', [req.user.id]);
      if (p.rows.length === 0) {
        return res.status(404).json({ error: 'Patient profile not found for this account' });
      }
      patient_id = p.rows[0].id;
    } else if (!patient_id) {
      return res.status(400).json({ error: 'patient_id is required when booking on behalf of a patient' });
    }

    // Validate doctor exists and grab their department
    const doctorResult = await db.query('SELECT id, department_id FROM doctors WHERE id = $1', [doctor_id]);
    if (doctorResult.rows.length === 0) {
      return res.status(404).json({ error: 'Doctor not found' });
    }
    const doctor = doctorResult.rows[0];

    // Validate patient exists
    const patientResult = await db.query('SELECT id FROM patients WHERE id = $1', [patient_id]);
    if (patientResult.rows.length === 0) {
      return res.status(404).json({ error: 'Patient not found' });
    }

    // Prevent double-booking the same doctor at the same timestamp
    const clash = await db.query(
      `SELECT id FROM appointments
       WHERE doctor_id = $1 AND appointment_date = $2 AND status IN ('pending', 'confirmed')`,
      [doctor_id, appointment_date]
    );
    if (clash.rows.length > 0) {
      return res.status(409).json({ error: 'This doctor already has an appointment at that time' });
    }

    const result = await db.query(
      `INSERT INTO appointments (patient_id, doctor_id, department_id, appointment_date, symptoms, priority)
       VALUES ($1, $2, $3, $4, $5, $6)
       RETURNING *`,
      [patient_id, doctor_id, doctor.department_id, appointment_date, symptoms || null, priority || 'normal']
    );

    const appointment = result.rows[0];

    // Notify n8n so it can kick off downstream automation (AI summary,
    // reminders, etc). Fire-and-forget — doesn't block the response.
    triggerN8n('appointment-created', {
      appointment_id: appointment.id,
      patient_id: appointment.patient_id,
      doctor_id: appointment.doctor_id,
      department_id: appointment.department_id,
      appointment_date: appointment.appointment_date,
      symptoms: appointment.symptoms,
      priority: appointment.priority,
    });

    return res.status(201).json({ appointment });
  } catch (err) {
    if (err.code === '23505') {
      return res.status(409).json({ error: 'This doctor already has an appointment at that time' });
    }
    next(err);
  }
}

/**
 * List appointments, scoped by role:
 * - patient: only their own
 * - doctor: only their own
 * - reception/admin: all, with optional filters
 * Query params: status, priority, doctor_id, patient_id, from, to
 */
async function listAppointments(req, res, next) {
  const { status, priority, doctor_id, patient_id, from, to } = req.query;

  const conditions = [];
  const values = [];
  let idx = 1;

  try {
    if (req.user.role === 'patient') {
      const p = await db.query('SELECT id FROM patients WHERE user_id = $1', [req.user.id]);
      if (p.rows.length === 0) return res.json({ appointments: [] });
      conditions.push(`a.patient_id = $${idx++}`);
      values.push(p.rows[0].id);
    } else if (req.user.role === 'doctor') {
      const d = await db.query('SELECT id FROM doctors WHERE user_id = $1', [req.user.id]);
      if (d.rows.length === 0) return res.json({ appointments: [] });
      conditions.push(`a.doctor_id = $${idx++}`);
      values.push(d.rows[0].id);
    } else {
      // reception/admin can optionally filter by doctor_id / patient_id
      if (doctor_id) { conditions.push(`a.doctor_id = $${idx++}`); values.push(doctor_id); }
      if (patient_id) { conditions.push(`a.patient_id = $${idx++}`); values.push(patient_id); }
    }

    if (status) {
      if (!VALID_STATUSES.includes(status)) {
        return res.status(400).json({ error: `status must be one of: ${VALID_STATUSES.join(', ')}` });
      }
      conditions.push(`a.status = $${idx++}`);
      values.push(status);
    }
    if (priority) {
      if (!VALID_PRIORITIES.includes(priority)) {
        return res.status(400).json({ error: `priority must be one of: ${VALID_PRIORITIES.join(', ')}` });
      }
      conditions.push(`a.priority = $${idx++}`);
      values.push(priority);
    }
    if (from) { conditions.push(`a.appointment_date >= $${idx++}`); values.push(from); }
    if (to) { conditions.push(`a.appointment_date <= $${idx++}`); values.push(to); }

    const whereClause = conditions.length ? `WHERE ${conditions.join(' AND ')}` : '';

    const result = await db.query(
      `SELECT a.*, p.full_name AS patient_name, d.full_name AS doctor_name, dep.name AS department_name
       FROM appointments a
       JOIN patients p ON p.id = a.patient_id
       JOIN doctors d ON d.id = a.doctor_id
       LEFT JOIN departments dep ON dep.id = a.department_id
       ${whereClause}
       ORDER BY a.appointment_date ASC`,
      values
    );

    return res.json({ appointments: result.rows });
  } catch (err) {
    next(err);
  }
}

/** Get a single appointment, with ownership check for patients/doctors */
async function getAppointment(req, res, next) {
  const { id } = req.params;

  try {
    const result = await db.query(
      `SELECT a.*, p.full_name AS patient_name, p.user_id AS patient_user_id,
              d.full_name AS doctor_name, d.user_id AS doctor_user_id,
              dep.name AS department_name
       FROM appointments a
       JOIN patients p ON p.id = a.patient_id
       JOIN doctors d ON d.id = a.doctor_id
       LEFT JOIN departments dep ON dep.id = a.department_id
       WHERE a.id = $1`,
      [id]
    );
    const appt = result.rows[0];

    if (!appt) {
      return res.status(404).json({ error: 'Appointment not found' });
    }

    if (req.user.role === 'patient' && appt.patient_user_id !== req.user.id) {
      return res.status(403).json({ error: 'You can only view your own appointments' });
    }
    if (req.user.role === 'doctor' && appt.doctor_user_id !== req.user.id) {
      return res.status(403).json({ error: 'You can only view your own appointments' });
    }

    return res.json({ appointment: appt });
  } catch (err) {
    next(err);
  }
}

/**
 * Update status only (confirm / complete / cancel).
 * Patients may only cancel their own pending/confirmed appointment.
 * Doctors may confirm/complete/cancel their own appointments.
 * Reception/admin may set any status on any appointment.
 */
async function updateAppointmentStatus(req, res, next) {
  const { id } = req.params;
  const { status } = req.body;

  if (!status || !VALID_STATUSES.includes(status)) {
    return res.status(400).json({ error: `status must be one of: ${VALID_STATUSES.join(', ')}` });
  }

  try {
    const existing = await db.query(
      `SELECT a.*, p.user_id AS patient_user_id, d.user_id AS doctor_user_id
       FROM appointments a
       JOIN patients p ON p.id = a.patient_id
       JOIN doctors d ON d.id = a.doctor_id
       WHERE a.id = $1`,
      [id]
    );
    const appt = existing.rows[0];

    if (!appt) {
      return res.status(404).json({ error: 'Appointment not found' });
    }

    if (req.user.role === 'patient') {
      if (appt.patient_user_id !== req.user.id) {
        return res.status(403).json({ error: 'You can only modify your own appointments' });
      }
      if (status !== 'cancelled') {
        return res.status(403).json({ error: 'Patients may only cancel appointments' });
      }
    } else if (req.user.role === 'doctor' && appt.doctor_user_id !== req.user.id) {
      return res.status(403).json({ error: 'You can only modify your own appointments' });
    }

    const result = await db.query(
      `UPDATE appointments SET status = $1, updated_at = now() WHERE id = $2 RETURNING *`,
      [status, id]
    );

    const updated = result.rows[0];

    // Notify n8n of the status change (e.g. send patient a confirmation/
    // cancellation notification). Fire-and-forget.
    triggerN8n('appointment-status-changed', {
      appointment_id: updated.id,
      patient_id: updated.patient_id,
      doctor_id: updated.doctor_id,
      status: updated.status,
      changed_by_role: req.user.role,
    });

    return res.json({ appointment: updated });
  } catch (err) {
    next(err);
  }
}

/**
 * General update: reschedule date, change priority, update symptoms/notes.
 * Restricted to doctor (own), reception, admin.
 */
async function updateAppointment(req, res, next) {
  const { id } = req.params;
  const fields = ['appointment_date', 'priority', 'symptoms', 'notes'];

  if (req.body.priority && !VALID_PRIORITIES.includes(req.body.priority)) {
    return res.status(400).json({ error: `priority must be one of: ${VALID_PRIORITIES.join(', ')}` });
  }

  try {
    const existing = await db.query(
      `SELECT a.*, d.user_id AS doctor_user_id FROM appointments a
       JOIN doctors d ON d.id = a.doctor_id WHERE a.id = $1`,
      [id]
    );
    const appt = existing.rows[0];

    if (!appt) {
      return res.status(404).json({ error: 'Appointment not found' });
    }

    if (req.user.role === 'doctor' && appt.doctor_user_id !== req.user.id) {
      return res.status(403).json({ error: 'You can only modify your own appointments' });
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
      `UPDATE appointments SET ${updates.join(', ')} WHERE id = $${idx} RETURNING *`,
      values
    );

    return res.json({ appointment: result.rows[0] });
  } catch (err) {
    next(err);
  }
}

module.exports = {
  createAppointment,
  listAppointments,
  getAppointment,
  updateAppointmentStatus,
  updateAppointment,
};
