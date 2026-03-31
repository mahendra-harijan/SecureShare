const QRCode = require('qrcode');
const fs = require('fs');
const path = require('path');
const crypto = require('crypto');
const asyncHandler = require('../utils/asyncHandler');
const File = require('../models/File');
const Room = require('../models/Room');
const env = require('../config/env');
const { simulateScan } = require('../services/malwareScannerService');
const { createSession, getSession, updateSession, deleteSession, verifySessionToken } = require('../services/sessionService');

const getSessionTokenFromRequest = (req) => {
  const queryToken = req.query?.t;
  const headerToken = req.get('x-session-token');
  const bodyToken = req.body?.sessionToken;
  const candidate = queryToken || headerToken || bodyToken;

  if (!candidate || typeof candidate !== 'string') {
    return '';
  }

  return candidate.trim();
};

const isAllowedType = (mimeType) => {
  if (env.allowedFileTypes[0] === '*') return true;
  return env.allowedFileTypes.includes(mimeType);
};

const createTransferSession = asyncHandler(async (req, res) => {
  const { fileName, fileSize, mimeType } = req.body;

  if (Number(fileSize) > env.maxFileSizeMb * 1024 * 1024) {
    return res.status(400).json({ success: false, message: `File exceeds ${env.maxFileSizeMb}MB` });
  }

  if (!isAllowedType(mimeType)) {
    return res.status(400).json({ success: false, message: 'File type not allowed' });
  }

  const malwareResult = await simulateScan({ originalName: fileName });
  if (!malwareResult.clean) {
    return res.status(400).json({ success: false, message: 'Malware scan failed', malwareResult });
  }

  const senderUserId = req.user ? req.user._id : null;
  const session = createSession({ senderUserId, fileMeta: { fileName, fileSize, mimeType } });

  if (senderUserId) {
    await File.create({
      sender: senderUserId,
      fileName,
      fileSize,
      mimeType,
      transferCode: session.code,
      status: 'scanned',
      malwareResult
    });
  }

  const joinUrl = `${env.appUrl}/receive?code=${session.code}&t=${session.receiverToken}`;
  const qrCodeDataUrl = await QRCode.toDataURL(joinUrl);

  res.status(201).json({
    success: true,
    session: {
      id: session.id,
      code: session.code,
      senderToken: session.senderToken,
      receiverToken: session.receiverToken,
      expiresAt: session.expiresAt,
      fileMeta: session.fileMeta,
      joinUrl
    },
    qrCodeDataUrl,
    malwareResult
  });
});

const getTransferSession = asyncHandler(async (req, res) => {
  const { code } = req.params;
  const sessionToken = getSessionTokenFromRequest(req);
  const session = getSession(code.toUpperCase());

  if (!session) {
    return res.status(404).json({ success: false, message: 'Session not found or expired' });
  }

  // Allow access to session with just the code for initial connection
  // Token verification is enforced on data transfer operations
  if (sessionToken && !verifySessionToken(session, 'any', sessionToken)) {
    return res.status(403).json({ success: false, message: 'Invalid session token' });
  }

  res.json({
    success: true,
    session: {
      id: session.id,
      code: session.code,
      expiresAt: session.expiresAt,
      status: session.status,
      fileMeta: session.fileMeta
    }
  });
});

const completeTransfer = asyncHandler(async (req, res) => {
  const { code } = req.params;
  const { receiverId, status = 'completed' } = req.body;
  const sessionToken = getSessionTokenFromRequest(req);

  const session = getSession(code.toUpperCase());
  if (!session) {
    return res.status(404).json({ success: false, message: 'Session not found' });
  }

  if (!verifySessionToken(session, 'any', sessionToken)) {
    return res.status(403).json({ success: false, message: 'Invalid session token' });
  }

  updateSession(session.code, { status, receiverUserId: receiverId || session.receiverUserId });

  await File.updateMany(
    { transferCode: session.code },
    {
      status,
      receiver: receiverId || undefined,
      completedAt: status === 'completed' ? new Date() : undefined
    }
  );

  if (status === 'completed') {
    deleteSession(session.code);
  }

  res.json({ success: true, message: 'Transfer status updated' });
});

const getHistory = asyncHandler(async (req, res) => {
  const history = await File.find({
    $or: [{ sender: req.user._id }, { receiver: req.user._id }]
  })
    .sort({ createdAt: -1 })
    .populate('sender', 'name email')
    .populate('receiver', 'name email');

  res.json({ success: true, history });
});

const closeSession = asyncHandler(async (req, res) => {
  const { code } = req.params;
  const sessionToken = getSessionTokenFromRequest(req);
  const session = getSession(code.toUpperCase());

  if (!session) {
    return res.status(404).json({ success: false, message: 'Session not found or expired' });
  }

  if (!verifySessionToken(session, 'sender', sessionToken)) {
    return res.status(403).json({ success: false, message: 'Only sender can delete this session' });
  }

  deleteSession(session.code);
  res.json({ success: true, message: 'Session deleted' });
});

const uploadRoomFile = asyncHandler(async (req, res) => {
  const room = await Room.findById(req.params.roomId).select('members');
  if (!room) {
    return res.status(404).json({ success: false, message: 'Room not found' });
  }

  if (!room.members.find((member) => member.toString() === req.user._id.toString())) {
    return res.status(403).json({ success: false, message: 'You are not a member of this room' });
  }

  const file = req.file;
  if (!file) {
    return res.status(400).json({ success: false, message: 'File is required' });
  }

  if (!isAllowedType(file.mimetype || 'application/octet-stream')) {
    fs.unlink(file.path, () => {});
    return res.status(400).json({ success: false, message: 'File type not allowed' });
  }

  const malwareResult = await simulateScan({ originalName: file.originalname });
  if (!malwareResult.clean) {
    fs.unlink(file.path, () => {});
    return res.status(400).json({ success: false, message: 'Malware scan failed', malwareResult });
  }

  const transferCode = crypto.randomUUID().split('-')[0].toUpperCase();
  const downloadToken = crypto.randomUUID();

  const saved = await File.create({
    sender: req.user._id,
    room: room._id,
    fileName: file.originalname,
    fileSize: file.size,
    mimeType: file.mimetype || 'application/octet-stream',
    transferCode,
    storagePath: file.path,
    downloadToken,
    sharedVia: 'room-upload',
    status: 'completed',
    malwareResult,
    completedAt: new Date()
  });

  res.status(201).json({
    success: true,
    file: {
      id: saved._id,
      fileName: saved.fileName,
      fileSize: saved.fileSize,
      code: transferCode,
      downloadUrl: `/api/files/download/${downloadToken}`
    }
  });
});

const downloadSharedFile = asyncHandler(async (req, res) => {
  const file = await File.findOne({ downloadToken: req.params.token }).select(
    'sender room fileName mimeType storagePath status'
  );

  if (!file || !file.storagePath) {
    return res.status(404).json({ success: false, message: 'File not found' });
  }

  if (!fs.existsSync(file.storagePath)) {
    return res.status(404).json({ success: false, message: 'Stored file missing' });
  }

  if (file.room) {
    const room = await Room.findById(file.room).select('members');
    if (!room || !room.members.find((member) => member.toString() === req.user._id.toString())) {
      return res.status(403).json({ success: false, message: 'Forbidden' });
    }
  } else if (file.sender?.toString() !== req.user._id.toString()) {
    return res.status(403).json({ success: false, message: 'Forbidden' });
  }

  res.setHeader('Content-Type', file.mimeType || 'application/octet-stream');
  res.setHeader('Content-Disposition', `attachment; filename="${encodeURIComponent(file.fileName)}"`);
  res.sendFile(path.resolve(file.storagePath));
});

module.exports = {
  createTransferSession,
  getTransferSession,
  completeTransfer,
  getHistory,
  closeSession,
  uploadRoomFile,
  downloadSharedFile
};
