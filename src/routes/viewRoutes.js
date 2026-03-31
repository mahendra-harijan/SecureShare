const express = require('express');
const viewController = require('../controllers/viewController');

const router = express.Router();

const requirePageAuth = (req, res, next) => {
	if (req.user) {
		return next();
	}

	const returnTo = encodeURIComponent(req.originalUrl || '/dashboard');
	return res.redirect(`/login?returnTo=${returnTo}`);
};

router.get('/', viewController.home);
router.get('/login', viewController.login);
router.get('/register', viewController.register);
router.get('/dashboard', viewController.dashboard);
router.get('/send', viewController.sendFile);
router.get('/receive', viewController.receiveFile);
router.get('/friends', requirePageAuth, viewController.friends);
router.get('/rooms', requirePageAuth, viewController.rooms);
router.get('/history', requirePageAuth, viewController.history);

module.exports = router;
