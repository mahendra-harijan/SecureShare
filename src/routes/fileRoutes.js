const express = require('express');
const path = require('path');
const fs = require('fs');
const crypto = require('crypto');
const multer = require('multer');
const rateLimit = require('express-rate-limit');
const {
	createTransferSession,
	getTransferSession,
	completeTransfer,
	getHistory,
	closeSession,
	uploadRoomFile,
	downloadSharedFile
} = require('../controllers/fileController');
const { protect } = require('../middleware/authMiddleware');
const validateRequest = require('../middleware/validateRequest');
const { createSessionValidation } = require('../validators/fileValidator');
const env = require('../config/env');

const router = express.Router();

const uploadDir = path.resolve(env.uploadTempDir);
fs.mkdirSync(uploadDir, { recursive: true });

const storage = multer.diskStorage({
	destination: (_req, _file, cb) => cb(null, uploadDir),
	filename: (_req, file, cb) => {
		const safeOriginal = (file.originalname || 'file').replace(/[^a-zA-Z0-9._-]/g, '_');
		cb(null, `${Date.now()}-${crypto.randomUUID()}-${safeOriginal}`);
	}
});

const upload = multer({
	storage,
	limits: { fileSize: env.maxFileSizeMb * 1024 * 1024 }
});

const transferSessionReadLimiter = rateLimit({
	windowMs: 10 * 60 * 1000,
	limit: 120,
	standardHeaders: true,
	legacyHeaders: false,
	message: { success: false, message: 'Too many session lookups. Try again later.' }
});

const transferSessionWriteLimiter = rateLimit({
	windowMs: 10 * 60 * 1000,
	limit: 60,
	standardHeaders: true,
	legacyHeaders: false,
	message: { success: false, message: 'Too many transfer actions. Try again later.' }
});

router.post('/session', createSessionValidation, validateRequest, createTransferSession);
router.get('/session/:code', transferSessionReadLimiter, getTransferSession);
router.patch('/session/:code/complete', transferSessionWriteLimiter, completeTransfer);
router.delete('/session/:code', transferSessionWriteLimiter, closeSession);
router.get('/history', protect, getHistory);
router.post('/rooms/:roomId/upload', protect, upload.single('file'), uploadRoomFile);
router.get('/download/:token', protect, downloadSharedFile);

module.exports = router;
