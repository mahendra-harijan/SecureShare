const { validationResult } = require('express-validator');

const validateRequest = (req, res, next) => {
  const errors = validationResult(req);
  if (!errors.isEmpty()) {
    const normalizedErrors = errors.array().map((err) => {
      const field = err.path || err.param || 'field';
      const message = err.msg || `${field} is invalid`;
      return {
        field,
        message,
        ...err
      };
    });

    const errorMessages = normalizedErrors.map((err) => err.message).join('; ');
    return res.status(400).json({
      success: false,
      message: errorMessages || 'Invalid input',
      errors: normalizedErrors
    });
  }

  next();
};

module.exports = validateRequest;
