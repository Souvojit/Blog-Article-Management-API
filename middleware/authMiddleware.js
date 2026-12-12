const jwt = require('jsonwebtoken');
const User = require('../models/User');
const { AppError, asyncHandler } = require('./errorMiddleware');

/**
 * Extract and verify a Bearer JWT from the Authorization header.
 * @param {string|undefined} authHeader
 * @returns {Promise<import('mongoose').Document|null>}
 */
const resolveUserFromHeader = async (authHeader) => {
  if (!authHeader || !authHeader.startsWith('Bearer ')) {
    return null;
  }

  const token = authHeader.split(' ')[1];
  if (!token) {
    throw new AppError('Authentication token is missing', 401);
  }

  if (!process.env.JWT_SECRET) {
    throw new Error('JWT_SECRET is not configured');
  }

  const decoded = jwt.verify(token, process.env.JWT_SECRET);
  const user = await User.findById(decoded.id);

  if (!user) {
    throw new AppError('User belonging to this token no longer exists', 401);
  }

  return user;
};

/**
 * Require a valid JWT and attach the authenticated user to req.user.
 */
const protect = asyncHandler(async (req, _res, next) => {
  const user = await resolveUserFromHeader(req.headers.authorization);
  if (!user) {
    return next(new AppError('Authentication required. Please provide a valid Bearer token', 401));
  }

  req.user = user;
  next();
});

/**
 * Attach req.user when a valid Bearer token is provided, or leave req.user null when omitted.
 * Still rejects malformed or invalid tokens if an Authorization header is sent.
 */
const optionalAuth = asyncHandler(async (req, _res, next) => {
  if (!req.headers.authorization) {
    req.user = null;
    return next();
  }

  if (!req.headers.authorization.startsWith('Bearer ')) {
    return next(new AppError('Invalid Authorization header format. Expected Bearer token', 401));
  }

  req.user = await resolveUserFromHeader(req.headers.authorization);
  next();
});

/**
 * Restrict route access to users having one of the specified roles.
 * @param {...string} roles
 */
const authorize = (...roles) => (req, _res, next) => {
  if (!req.user || !roles.includes(req.user.role)) {
    return next(new AppError('Access denied. Insufficient permissions', 403));
  }
  next();
};

module.exports = {
  protect,
  optionalAuth,
  authorize,
};
