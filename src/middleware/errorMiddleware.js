const ApiError = require('../utils/ApiError');

const notFound = (req, res, next) => {
  next(new ApiError(404, `Route not found: ${req.originalUrl}`));
};

const errorHandler = (err, req, res, next) => {
  let statusCode = err.statusCode || 500;
  let message = err.message || 'Internal server error';
  let details = err.details;

  if (err.name === 'ValidationError' && err.errors) {
    statusCode = 400;
    const messages = Object.values(err.errors)
      .map((validationError) => validationError.message)
      .filter(Boolean);
    message = messages.join('; ') || 'Invalid input';
    details = Object.values(err.errors).map((validationError) => ({
      field: validationError.path,
      message: validationError.message,
      kind: validationError.kind
    }));
  }

  if (err.code === 11000) {
    statusCode = 409;
    const duplicateField = Object.keys(err.keyValue || {})[0] || 'field';
    message = `${duplicateField} already exists`;
    details = [{
      field: duplicateField,
      message
    }];
  }

  const payload = {
    success: false,
    message
  };

  if (details) {
    payload.details = details;
  }

  if (process.env.NODE_ENV !== 'production' && err.stack) {
    payload.stack = err.stack;
  }

  res.status(statusCode).json(payload);
};

module.exports = {
  notFound,
  errorHandler
};
