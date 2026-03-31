const crypto = require('crypto');
const env = require('../config/env');
const { createSessionSecret, encryptText, decryptText } = require('./encryptionService');

const sessions = new Map();

const generateJoinCode = () => {
  const chars = 'ABCDEFGHIJKLMNOPQRSTUVWXYZ0123456789';
  let code = '';
  for (let i = 0; i < 10; i++) {
    code += chars.charAt(crypto.randomInt(0, chars.length));
  }
  return code;
};
const generateSessionToken = () => crypto.randomBytes(24).toString('hex');

const createSession = ({ senderUserId = null, fileMeta }) => {
  const id = crypto.randomUUID();
  const code = generateJoinCode();
  const secret = createSessionSecret();
  const expiresAt = Date.now() + env.sessionTtlMs;

  const session = {
    id,
    code,
    secret,
    senderToken: generateSessionToken(),
    receiverToken: generateSessionToken(),
    fileMeta,
    senderUserId,
    receiverUserId: null,
    createdAt: Date.now(),
    expiresAt,
    status: 'waiting'
  };

  sessions.set(code, session);
  return session;
};

const getSession = (code) => {
  const session = sessions.get(code);
  if (!session) return null;
  if (Date.now() > session.expiresAt) {
    sessions.delete(code);
    return null;
  }
  return session;
};

const updateSession = (code, patch) => {
  const current = getSession(code);
  if (!current) return null;
  const next = { ...current, ...patch };
  sessions.set(code, next);
  return next;
};

const deleteSession = (code) => sessions.delete(code);

const getEncryptedSessionToken = (session) => {
  const payload = JSON.stringify({ code: session.code, secret: session.secret, id: session.id });
  return encryptText(payload, session.secret);
};

const decodeSessionToken = (tokenPayload, secret) => JSON.parse(decryptText(tokenPayload, secret));

const verifySessionToken = (session, role, token) => {
  if (!session || !token || typeof token !== 'string') return false;

  if (role === 'sender') {
    return session.senderToken === token;
  }

  if (role === 'receiver') {
    return session.receiverToken === token;
  }

  return session.senderToken === token || session.receiverToken === token;
};

setInterval(() => {
  for (const [code, session] of sessions.entries()) {
    if (Date.now() > session.expiresAt) {
      sessions.delete(code);
    }
  }
}, 60 * 1000);

module.exports = {
  createSession,
  getSession,
  updateSession,
  deleteSession,
  getEncryptedSessionToken,
  decodeSessionToken,
  verifySessionToken
};
