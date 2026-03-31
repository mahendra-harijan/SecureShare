const jwt = require('jsonwebtoken');
const env = require('../config/env');
const Message = require('../models/Message');
const Room = require('../models/Room');
const { getSession, updateSession, deleteSession, verifySessionToken } = require('../services/sessionService');

const parseCookies = (cookieHeader = '') =>
  cookieHeader
    .split(';')
    .map((part) => part.trim())
    .filter(Boolean)
    .reduce((acc, part) => {
      const separator = part.indexOf('=');
      if (separator === -1) return acc;
      const key = part.slice(0, separator);
      const value = part.slice(separator + 1);
      acc[key] = decodeURIComponent(value);
      return acc;
    }, {});

const extractSocketToken = (socket) => {
  const authToken = socket.handshake.auth?.token;
  if (authToken) {
    return authToken.replace(/^Bearer\s+/i, '').trim();
  }

  const authHeader = socket.handshake.headers?.authorization || '';
  if (authHeader.startsWith('Bearer ')) {
    return authHeader.slice(7).trim();
  }

  const cookies = parseCookies(socket.handshake.headers?.cookie || '');
  return cookies.token || '';
};

const socketHandlers = (io) => {
  // Socket server handles both WebRTC signaling and room chat events.
  io.on('connection', (socket) => {
    const authToken = extractSocketToken(socket);
    if (authToken) {
      try {
        const decoded = jwt.verify(authToken, env.jwtSecret);
        socket.data.userId = decoded.userId?.toString() || null;
      } catch (error) {
        socket.data.userId = null;
      }
    } else {
      socket.data.userId = null;
    }

    socket.on('join-transfer-session', ({ code, role, token }) => {
      const session = getSession((code || '').toUpperCase());
      if (!session) {
        socket.emit('transfer-error', { message: 'Invalid or expired session' });
        return;
      }

      const normalizedRole = role === 'sender' ? 'sender' : role === 'receiver' ? 'receiver' : null;
      
      // Sender requires token verification, receiver can join with just the code
      if (!normalizedRole) {
        socket.emit('transfer-error', { message: 'Invalid role' });
        return;
      }

      if (normalizedRole === 'sender' && !verifySessionToken(session, 'sender', token)) {
        socket.emit('transfer-error', { message: 'Unauthorized transfer session access' });
        return;
      }

      socket.join(`transfer:${session.code}`);
      socket.data.transferCode = session.code;
      socket.data.role = normalizedRole;

      updateSession(session.code, { status: 'connecting' });
      io.to(`transfer:${session.code}`).emit('peer-status', { role: normalizedRole, connected: true });
    });

    socket.on('webrtc-offer', ({ code, offer }) => {
      // Forward offer to the peer in the same transfer namespace.
      socket.to(`transfer:${(code || '').toUpperCase()}`).emit('webrtc-offer', { offer });
    });

    socket.on('webrtc-answer', ({ code, answer }) => {
      socket.to(`transfer:${(code || '').toUpperCase()}`).emit('webrtc-answer', { answer });
    });

    socket.on('webrtc-ice-candidate', ({ code, candidate }) => {
      socket.to(`transfer:${(code || '').toUpperCase()}`).emit('webrtc-ice-candidate', { candidate });
    });

    socket.on('transfer-progress', ({ code, progress }) => {
      socket.to(`transfer:${(code || '').toUpperCase()}`).emit('transfer-progress', { progress });
    });

    socket.on('transfer-complete', ({ code, token }) => {
      const transferCode = (code || '').toUpperCase();
      const session = getSession(transferCode);
      if (!session || !verifySessionToken(session, 'any', token)) {
        socket.emit('transfer-error', { message: 'Unauthorized transfer completion event' });
        return;
      }

      updateSession(transferCode, { status: 'completed' });
      io.to(`transfer:${transferCode}`).emit('transfer-complete', { code: transferCode });
      deleteSession(transferCode);
    });

    socket.on('join-room', async ({ roomId }) => {
      if (!socket.data.userId) {
        socket.emit('room-error', { message: 'Authentication required' });
        return;
      }

      const room = await Room.findById(roomId);
      if (!room) {
        socket.emit('room-error', { message: 'Room not found' });
        return;
      }

      if (!room.members.find((member) => member.toString() === socket.data.userId)) {
        socket.emit('room-error', { message: 'You are not a member of this room' });
        return;
      }

      socket.join(`room:${roomId}`);
    });

    socket.on('room-chat', async ({ roomId, content }) => {
      const senderId = socket.data.userId;
      if (!senderId || !content || !roomId) return;

      const messageContent = String(content).trim();
      if (!messageContent || messageContent.length > 5000) return;

      const room = await Room.findById(roomId).select('members');
      if (!room || !room.members.find((member) => member.toString() === senderId)) {
        socket.emit('room-error', { message: 'You are not a member of this room' });
        return;
      }

      // Persist group chat messages so room history is available.
      const msg = await Message.create({
        room: roomId,
        sender: senderId,
        content: messageContent,
        kind: 'text'
      });

      const fullMessage = await msg.populate('sender', 'name email');
      io.to(`room:${roomId}`).emit('room-chat', fullMessage);
    });

    socket.on('disconnect', () => {
      if (socket.data.transferCode) {
        io.to(`transfer:${socket.data.transferCode}`).emit('peer-status', {
          role: socket.data.role,
          connected: false
        });
      }
    });
  });
};

module.exports = socketHandlers;
