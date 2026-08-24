const express = require('express');
const { body } = require('express-validator');
const { register, registerDoctorRequest, registerStaff, login, me, changePassword } = require('../controllers/authController');
const { authenticate, authorize } = require('../middleware/auth');
const { validate } = require('../middleware/validate');
const router = express.Router();

const registerValidation = [
  body('email').isEmail().withMessage('Must be a valid email address').normalizeEmail(),
  body('password').isLength({ min: 6 }).withMessage('Password must be at least 6 characters long'),
  body('profile').optional().isObject().withMessage('Profile must be an object')
];

const registerStaffValidation = [
  body('email').isEmail().withMessage('Must be a valid email address').normalizeEmail(),
  body('password').isLength({ min: 6 }).withMessage('Password must be at least 6 characters long'),
  body('role').isIn(['doctor', 'reception', 'admin']).withMessage('Invalid role'),
  body('profile').optional().isObject().withMessage('Profile must be an object')
];

const loginValidation = [
  body('email').isEmail().withMessage('Must be a valid email address').normalizeEmail(),
  body('password').notEmpty().withMessage('Password is required')
];

const changePasswordValidation = [
  body('currentPassword').notEmpty().withMessage('Current password is required'),
  body('newPassword').isLength({ min: 6 }).withMessage('New password must be at least 6 characters long')
];

router.post('/register', validate(registerValidation), register);
router.post('/register-doctor', validate(registerValidation), registerDoctorRequest);
router.post('/admin/register-staff', authenticate, authorize('admin'), validate(registerStaffValidation), registerStaff);
router.post('/login', validate(loginValidation), login);
router.get('/me', authenticate, me);
router.patch('/change-password', authenticate, validate(changePasswordValidation), changePassword);

module.exports = router;