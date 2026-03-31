const { body } = require('express-validator');

const sendRequestValidation = [
  body('email')
    .trim()
    .notEmpty()
    .withMessage('Email is required')
    .isEmail()
    .withMessage('Valid email is required')
    .normalizeEmail()
];

const respondRequestValidation = [
  body('requestId')
    .trim()
    .notEmpty()
    .withMessage('requestId is required')
    .isMongoId()
    .withMessage('requestId must be a valid id'),
  body('action')
    .trim()
    .notEmpty()
    .withMessage('action is required')
    .isIn(['accept', 'reject'])
    .withMessage("action must be 'accept' or 'reject'")
];

module.exports = {
  sendRequestValidation,
  respondRequestValidation
};
