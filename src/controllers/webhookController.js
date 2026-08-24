const db = require('../config/db');

/**
 * n8n calls this once its AI workflow has generated a clinical summary
 * for a given appointment. Upserts a medical_records row so the doctor
 * sees it before/during the consultation.
 *
 * Expected body:
 * {
 *   "appointment_id": "uuid",
 *   "ai_summary": "text",
 *   "risk_flags": "text",    // optional, e.g. "urgent" or "none"
 *   "diagnosis": "text",     // optional, AI-drafted, for physician review
 *   "treatment": "text"      // optional, AI-drafted, for physician review
 * }
 */
async function receiveAiSummary(req, res, next) {
  const { appointment_id, ai_summary, risk_flags, diagnosis, treatment } = req.body;

  if (!appointment_id || !ai_summary) {
    return res.status(400).json({ error: 'appointment_id and ai_summary are required' });
  }

  // This endpoint only ever writes AI-drafted content — diagnosis/treatment
  // here are suggestions for the doctor to review, not confirmed clinical fact.
  const ai_generated = true;

  try {
    const apptResult = await db.query(
      'SELECT id, patient_id, doctor_id FROM appointments WHERE id = $1',
      [appointment_id]
    );
    const appt = apptResult.rows[0];

    if (!appt) {
      return res.status(404).json({ error: 'Appointment not found' });
    }

    // One medical_records row per appointment: update if it already
    // exists (e.g. doctor already added notes), otherwise create it.
    const existing = await db.query(
      'SELECT id FROM medical_records WHERE appointment_id = $1',
      [appointment_id]
    );

    let record;
    if (existing.rows.length > 0) {
      const updateResult = await db.query(
        `UPDATE medical_records
         SET ai_summary = $1, risk_flags = $2, diagnosis = $3, treatment = $4,
             ai_generated = $5, updated_at = now()
         WHERE appointment_id = $6
         RETURNING *`,
        [ai_summary, risk_flags || null, diagnosis || null, treatment || null, ai_generated, appointment_id]
      );
      record = updateResult.rows[0];
    } else {
      const insertResult = await db.query(
        `INSERT INTO medical_records
           (appointment_id, patient_id, doctor_id, ai_summary, risk_flags, diagnosis, treatment, ai_generated)
         VALUES ($1, $2, $3, $4, $5, $6, $7, $8)
         RETURNING *`,
        [appointment_id, appt.patient_id, appt.doctor_id, ai_summary, risk_flags || null, diagnosis || null, treatment || null, ai_generated]
      );
      record = insertResult.rows[0];
    }

    // If n8n flagged this as genuinely urgent, bump the appointment's
    // priority so it surfaces in the reception/doctor queue.
    if (risk_flags === 'urgent') {
      await db.query(
        `UPDATE appointments SET priority = 'high', updated_at = now()
         WHERE id = $1 AND priority = 'normal'`,
        [appointment_id]
      );
    }

    return res.json({ medical_record: record });
  } catch (err) {
    next(err);
  }
}

async function getMedicalRecordByAppointment(req, res, next) {
  const { appointmentId } = req.params;

  try {
    const result = await db.query(
      'SELECT * FROM medical_records WHERE appointment_id = $1',
      [appointmentId]
    );

    if (result.rows.length === 0) {
      return res.status(404).json({ error: 'No AI analysis found for this appointment yet' });
    }

    return res.json({ medical_record: result.rows[0] });
  } catch (err) {
    next(err);
  }
}

module.exports = { receiveAiSummary, getMedicalRecordByAppointment };