const express = require('express');
const { body, param } = require('express-validator');
const {
  createAppointment,
  listAppointments,
  getAppointment,
  updateAppointmentStatus,
  updateAppointment,
} = require('../controllers/appointmentController');
const { authenticate, authorize } = require('../middleware/auth');
const { validate } = require('../middleware/validate');

const router = express.Router();

router.use(authenticate);

const createAppointmentValidation = [
  body('doctor_id').isUUID().withMessage('Doctor ID must be a valid UUID'),
  body('appointment_date').isISO8601().withMessage('Appointment date must be a valid ISO8601 timestamp'),
  body('priority').optional().isIn(['normal', 'high', 'emergency']).withMessage('Priority must be normal, high, or emergency'),
  body('patient_id').optional().isUUID().withMessage('Patient ID must be a valid UUID')
];

const updateStatusValidation = [
  param('id').isUUID().withMessage('Invalid appointment ID format'),
  body('status').isIn(['pending', 'confirmed', 'completed', 'cancelled']).withMessage('Status must be pending, confirmed, completed, or cancelled')
];

const updateAppointmentValidation = [
  param('id').isUUID().withMessage('Invalid appointment ID format'),
  body('appointment_date').optional().isISO8601().withMessage('Appointment date must be a valid ISO8601 timestamp'),
  body('priority').optional().isIn(['normal', 'high', 'emergency']).withMessage('Priority must be normal, high, or emergency'),
  body('symptoms').optional().isString().withMessage('Symptoms must be a string'),
  body('notes').optional().isString().withMessage('Notes must be a string')
];

// Any authenticated role can book (patient books for self; staff/doctor can specify patient_id)
router.post('/', validate(createAppointmentValidation), createAppointment);

// Listing/getting is role-filtered inside the controller
router.get('/', listAppointments);
router.get('/:id', validate([param('id').isUUID().withMessage('Invalid appointment ID format')]), getAppointment);

// Status transitions (confirm/complete/cancel) - ownership enforced in controller
router.patch('/:id/status', validate(updateStatusValidation), updateAppointmentStatus);

// Full edits (reschedule, priority, notes) - doctor/reception/admin only
router.patch('/:id', authorize('doctor', 'reception', 'admin'), validate(updateAppointmentValidation), updateAppointment);

module.exports = router;
