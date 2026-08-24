const express = require('express');
const { body, param, query } = require('express-validator');
const { listDoctors, getDoctor, updateDoctor } = require('../controllers/doctorController');
const { authenticate, authorize } = require('../middleware/auth');
const { validate } = require('../middleware/validate');

const router = express.Router();

const listDoctorsValidation = [
  query('department_id').optional().isInt().withMessage('Department ID must be an integer')
];

const updateDoctorValidation = [
  param('id').isUUID().withMessage('Invalid doctor ID format'),
  body('department_id').optional().isInt().withMessage('Department ID must be an integer'),
  body('available_from').optional().matches(/^([0-1]?[0-9]|2[0-3]):[0-5][0-9](:[0-5][0-9])?$/).withMessage('Must be a valid time (HH:MM)'),
  body('available_to').optional().matches(/^([0-1]?[0-9]|2[0-3]):[0-5][0-9](:[0-5][0-9])?$/).withMessage('Must be a valid time (HH:MM)'),
  body('available_days').optional().isString().withMessage('Available days must be a string')
];

// Doctor directory is viewable by anyone logged in (patients need it to book)
router.get('/', authenticate, validate(listDoctorsValidation), listDoctors);
router.get('/:id', authenticate, validate([param('id').isUUID().withMessage('Invalid doctor ID format')]), getDoctor);

// Only the doctor themself, admin, or reception can edit
router.patch('/:id', authenticate, authorize('doctor', 'admin', 'reception'), validate(updateDoctorValidation), updateDoctor);

module.exports = router;
