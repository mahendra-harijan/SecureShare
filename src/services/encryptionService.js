const crypto = require('crypto');

const ALGORITHM = 'aes-256-gcm';

const deriveKey = (secret) => crypto.createHash('sha256').update(secret).digest();

const encryptText = (plainText, secret) => {
  const iv = crypto.randomBytes(12);
  const key = deriveKey(secret);
  const cipher = crypto.createCipheriv(ALGORITHM, key, iv);
  const encrypted = Buffer.concat([cipher.update(plainText, 'utf8'), cipher.final()]);
  const authTag = cipher.getAuthTag();

  return {
    iv: iv.toString('hex'),
    authTag: authTag.toString('hex'),
    data: encrypted.toString('hex')
  };
};

const decryptText = (payload, secret) => {
  const key = deriveKey(secret);
  const decipher = crypto.createDecipheriv(ALGORITHM, key, Buffer.from(payload.iv, 'hex'));
  decipher.setAuthTag(Buffer.from(payload.authTag, 'hex'));
  const decrypted = Buffer.concat([
    decipher.update(Buffer.from(payload.data, 'hex')),
    decipher.final()
  ]);

  return decrypted.toString('utf8');
};

const createSessionSecret = () => crypto.randomBytes(32).toString('hex');

module.exports = {
  encryptText,
  decryptText,
  createSessionSecret
};
