const express = require('express');
const { listPendingDoctors, approveDoctor, rejectDoctor } = require('../controllers/adminController');
const { authenticate, authorize } = require('../middleware/auth');

const router = express.Router();

router.use(authenticate, authorize('admin'));

router.get('/pending-doctors', listPendingDoctors);
router.post('/pending-doctors/:id/approve', approveDoctor);
router.delete('/pending-doctors/:id', rejectDoctor);

module.exports = router;