const express = require('express');
const rateLimit = require('express-rate-limit');
const { register, login, me, logout } = require('../controllers/authController');
const { protect } = require('../middleware/authMiddleware');
const validateRequest = require('../middleware/validateRequest');
const { registerValidation, loginValidation } = require('../validators/authValidator');

const router = express.Router();

const loginLimiter = rateLimit({
	windowMs: 15 * 60 * 1000,
	limit: 10,
	standardHeaders: true,
	legacyHeaders: false,
	message: { success: false, message: 'Too many login attempts. Try again later.' }
});

const registerLimiter = rateLimit({
	windowMs: 60 * 60 * 1000,
	limit: 20,
	standardHeaders: true,
	legacyHeaders: false,
	message: { success: false, message: 'Too many registration attempts. Try again later.' }
});

router.post('/register', registerLimiter, registerValidation, validateRequest, register);
router.post('/login', loginLimiter, loginValidation, validateRequest, login);
router.get('/me', protect, me);
router.post('/logout', logout);

module.exports = router;
