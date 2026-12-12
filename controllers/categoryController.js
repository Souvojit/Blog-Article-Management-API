const Category = require('../models/Category');
const { AppError, asyncHandler } = require('../middleware/errorMiddleware');
const { assertValidObjectId, escapeRegex } = require('../utils/validators');

/**
 * @desc    Create a new category (admin only)
 * @route   POST /api/categories
 * @access  Private (Admin)
 */
const createCategory = asyncHandler(async (req, res, next) => {
  const { name, description, status } = req.body || {};

  if (!name || typeof name !== 'string' || !name.trim()) {
    return next(new AppError('Category name is required', 400));
  }

  const trimmedName = name.trim();
  const existing = await Category.findOne({
    name: { $regex: `^${escapeRegex(trimmedName)}$`, $options: 'i' },
  });

  if (existing) {
    return next(new AppError('Category with this name already exists', 409));
  }

  if (status !== undefined && !['active', 'inactive'].includes(status)) {
    return next(new AppError('Status must be either active or inactive', 400));
  }

  const category = await Category.create({
    name: trimmedName,
    description: typeof description === 'string' ? description.trim() : '',
    status: status || 'active',
  });

  res.status(201).json({
    success: true,
    message: 'Category created successfully',
    data: category,
  });
});

/**
 * @desc    Get all active categories
 * @route   GET /api/categories
 * @access  Public
 */
const getActiveCategories = asyncHandler(async (_req, res) => {
  const categories = await Category.find({ status: 'active' }).sort({ name: 1 });

  res.status(200).json({
    success: true,
    count: categories.length,
    data: categories,
  });
});

/**
 * @desc    Update a category (admin only)
 * @route   PUT /api/categories/:id
 * @access  Private (Admin)
 */
const updateCategory = asyncHandler(async (req, res, next) => {
  const { id } = req.params;
  assertValidObjectId(id, 'category');

  const category = await Category.findById(id);
  if (!category) {
    return next(new AppError('Category not found', 404));
  }

  const { name, description, status } = req.body || {};

  if (name === undefined && description === undefined && status === undefined) {
    return next(new AppError('Provide at least one field to update (name, description, status)', 400));
  }

  if (name !== undefined) {
    if (typeof name !== 'string' || !name.trim()) {
      return next(new AppError('Category name cannot be empty', 400));
    }
    const trimmedName = name.trim();
    const duplicate = await Category.findOne({
      _id: { $ne: id },
      name: { $regex: `^${escapeRegex(trimmedName)}$`, $options: 'i' },
    });
    if (duplicate) {
      return next(new AppError('Category with this name already exists', 409));
    }
    category.name = trimmedName;
  }

  if (description !== undefined) {
    if (typeof description !== 'string') {
      return next(new AppError('Category description must be a string', 400));
    }
    category.description = description.trim();
  }

  if (status !== undefined) {
    if (!['active', 'inactive'].includes(status)) {
      return next(new AppError('Status must be either active or inactive', 400));
    }
    category.status = status;
  }

  await category.save();

  res.status(200).json({
    success: true,
    message: 'Category updated successfully',
    data: category,
  });
});

/**
 * @desc    Delete a category (admin only)
 * @route   DELETE /api/categories/:id
 * @access  Private (Admin)
 */
const deleteCategory = asyncHandler(async (req, res, next) => {
  const { id } = req.params;
  assertValidObjectId(id, 'category');

  const category = await Category.findByIdAndDelete(id);
  if (!category) {
    return next(new AppError('Category not found', 404));
  }

  res.status(200).json({
    success: true,
    message: 'Category deleted successfully',
  });
});

module.exports = {
  createCategory,
  getActiveCategories,
  updateCategory,
  deleteCategory,
};
