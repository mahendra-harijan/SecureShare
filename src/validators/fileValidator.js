const { body } = require('express-validator');

const createSessionValidation = [
  body('fileName').trim().notEmpty().withMessage('fileName is required'),
  body('fileSize').isNumeric().withMessage('fileSize is required'),
  body('mimeType').trim().notEmpty().withMessage('mimeType is required')
];

module.exports = {
  createSessionValidation
};
