const mongoose = require('mongoose');
const { AppError } = require('../middleware/errorMiddleware');

/**
 * Validate that a string is a valid MongoDB ObjectId.
 * @param {string} id
 * @param {string} [label='resource']
 */
const assertValidObjectId = (id, label = 'resource') => {
  if (!mongoose.Types.ObjectId.isValid(id)) {
    throw new AppError(`Invalid ${label} ID`, 400);
  }
};

/**
 * Escape special regular expression characters in user-supplied search strings.
 * @param {string} value
 * @returns {string}
 */
const escapeRegex = (value) => value.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');

/**
 * Parse and validate pagination and sorting query parameters.
 * @param {object} query
 * @param {object} [options]
 * @param {string[]} [options.allowedSortFields]
 * @param {string} [options.defaultSortBy]
 * @returns {{ page: number, limit: number, skip: number, sortBy: string, sortDirection: number }}
 */
const parsePaginationAndSort = (
  query,
  { allowedSortFields = ['createdAt', 'publishedAt', 'title'], defaultSortBy = 'publishedAt' } = {}
) => {
  const pageRaw = query.page !== undefined ? Number(query.page) : 1;
  const limitRaw = query.limit !== undefined ? Number(query.limit) : 10;

  if (!Number.isInteger(pageRaw) || pageRaw < 1) {
    throw new AppError('Query parameter "page" must be a positive integer', 400);
  }

  if (!Number.isInteger(limitRaw) || limitRaw < 1 || limitRaw > 100) {
    throw new AppError('Query parameter "limit" must be an integer between 1 and 100', 400);
  }

  const sortBy = query.sortBy ? String(query.sortBy).trim() : defaultSortBy;
  if (!allowedSortFields.includes(sortBy)) {
    throw new AppError(
      `Invalid "sortBy" field. Allowed values: ${allowedSortFields.join(', ')}`,
      400
    );
  }

  const orderRaw = query.order ? String(query.order).trim().toLowerCase() : 'desc';
  if (orderRaw !== 'asc' && orderRaw !== 'desc') {
    throw new AppError('Invalid "order" value. Allowed values: asc, desc', 400);
  }

  return {
    page: pageRaw,
    limit: limitRaw,
    skip: (pageRaw - 1) * limitRaw,
    sortBy,
    sortDirection: orderRaw === 'asc' ? 1 : -1,
  };
};

module.exports = {
  assertValidObjectId,
  escapeRegex,
  parsePaginationAndSort,
};
