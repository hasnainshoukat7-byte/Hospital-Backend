const express = require('express');
const { getMedicalRecordByAppointment } = require('../controllers/webhookController');
const { authenticate } = require('../middleware/auth');

const router = express.Router();

router.use(authenticate);

router.get('/:appointmentId', getMedicalRecordByAppointment);

module.exports = router;