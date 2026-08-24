const express = require('express');
const { body, param } = require('express-validator');
const { listPatients, getPatient, updatePatient, getMyProfile } = require('../controllers/patientController');
const { authenticate, authorize } = require('../middleware/auth');
const { validate } = require('../middleware/validate');

const router = express.Router();

router.use(authenticate);
router.get('/me', getMyProfile);

// Only staff can list all patients
router.get('/', authorize('admin', 'reception', 'doctor'), listPatients);

const updatePatientValidation = [
  param('id').isUUID().withMessage('Invalid patient ID format'),
  body('date_of_birth').optional().isDate({ format: 'YYYY-MM-DD' }).withMessage('Must be a valid YYYY-MM-DD date'),
  body('blood_group').optional().isLength({ max: 5 }).withMessage('Blood group must be maximum 5 characters'),
  body('gender').optional().isString().withMessage('Gender must be a string'),
  body('phone').optional().isString().withMessage('Phone must be a string')
];

// Any authenticated user can fetch a specific record (ownership checked in controller)
router.get('/:id', validate([param('id').isUUID().withMessage('Invalid patient ID format')]), getPatient);
router.patch('/:id', validate(updatePatientValidation), updatePatient);

module.exports = router;
