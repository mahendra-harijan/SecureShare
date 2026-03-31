const jwt = require('jsonwebtoken');
const env = require('../config/env');
const User = require('../models/User');

const attachUser = async (req, res, next) => {
  const token = req.cookies.token || (req.headers.authorization || '').replace('Bearer ', '');

  if (!token) {
    res.locals.currentUser = null;
    return next();
  }

  try {
    const decoded = jwt.verify(token, env.jwtSecret);
    const user = await User.findById(decoded.userId).select('-password');
    req.user = user || null;
    res.locals.currentUser = user || null;
  } catch (error) {
    req.user = null;
    res.locals.currentUser = null;
  }

  return next();
};

module.exports = attachUser;
