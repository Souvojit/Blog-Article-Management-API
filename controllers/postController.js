const Post = require('../models/Post');
const Category = require('../models/Category');
const { AppError, asyncHandler } = require('../middleware/errorMiddleware');
const {
  assertValidObjectId,
  escapeRegex,
  parsePaginationAndSort,
} = require('../utils/validators');

const POST_POPULATE = [
  { path: 'user_id', select: 'name email' },
  { path: 'category_id', select: 'name description status' },
];

/**
 * Validate and normalize tags array input.
 * @param {unknown} tags
 * @returns {string[]}
 */
const normalizeTags = (tags) => {
  if (!Array.isArray(tags)) {
    throw new AppError('Tags must be an array of strings', 400);
  }
  return tags.map((tag) => String(tag).trim()).filter(Boolean);
};

/**
 * @desc    Create a new blog post
 * @route   POST /api/posts
 * @access  Private
 */
const createPost = asyncHandler(async (req, res, next) => {
  const { title, content, category_id, status, tags } = req.body || {};

  if (!title || typeof title !== 'string' || !title.trim()) {
    return next(new AppError('Article title is required', 400));
  }
  if (!content || typeof content !== 'string' || !content.trim()) {
    return next(new AppError('Article content is required', 400));
  }
  if (!category_id) {
    return next(new AppError('Category (category_id) is required', 400));
  }

  assertValidObjectId(category_id, 'category');

  const category = await Category.findById(category_id);
  if (!category) {
    return next(new AppError('Category not found', 404));
  }
  if (category.status !== 'active') {
    return next(new AppError('Inactive categories cannot be assigned to new posts', 400));
  }

  if (status !== undefined && !['draft', 'published'].includes(status)) {
    return next(new AppError('Status must be either draft or published', 400));
  }

  const normalizedTags = tags !== undefined ? normalizeTags(tags) : [];

  // Always derive author from authenticated user (req.user._id), never from req.body.
  const post = await Post.create({
    user_id: req.user._id,
    category_id: category._id,
    title: title.trim(),
    content: content.trim(),
    status: status || 'draft',
    tags: normalizedTags,
  });

  await post.populate(POST_POPULATE);

  res.status(201).json({
    success: true,
    message: 'Post created successfully',
    data: post,
  });
});

/**
 * @desc    Get all published posts with pagination, search, filtering, and sorting
 * @route   GET /api/posts
 * @access  Public
 */
const getPublishedPosts = asyncHandler(async (req, res) => {
  const { page, limit, skip, sortBy, sortDirection } = parsePaginationAndSort(req.query);

  // Only published posts may appear in the public listing.
  const filter = { status: 'published' };

  if (req.query.search && String(req.query.search).trim()) {
    const escaped = escapeRegex(String(req.query.search).trim());
    filter.$or = [
      { title: { $regex: escaped, $options: 'i' } },
      { content: { $regex: escaped, $options: 'i' } },
    ];
  }

  if (req.query.category && String(req.query.category).trim()) {
    const categoryId = String(req.query.category).trim();
    assertValidObjectId(categoryId, 'category');
    filter.category_id = categoryId;
  }

  if (req.query.tags) {
    const rawTags = Array.isArray(req.query.tags)
      ? req.query.tags.flatMap((t) => String(t).split(','))
      : String(req.query.tags).split(',');
    const tagList = rawTags.map((t) => t.trim()).filter(Boolean);
    if (tagList.length > 0) {
      filter.tags = { $in: tagList };
    }
  }

  const [posts, total] = await Promise.all([
    Post.find(filter)
      .populate(POST_POPULATE)
      .sort({ [sortBy]: sortDirection, _id: -1 })
      .skip(skip)
      .limit(limit),
    Post.countDocuments(filter),
  ]);

  const totalPages = Math.ceil(total / limit) || 0;

  res.status(200).json({
    success: true,
    count: posts.length,
    pagination: {
      total,
      page,
      limit,
      totalPages,
      hasNextPage: page < totalPages,
      hasPrevPage: page > 1,
    },
    data: posts,
  });
});

/**
 * @desc    Get all posts belonging to the logged-in user (drafts & published)
 * @route   GET /api/posts/my-posts
 * @access  Private
 */
const getMyPosts = asyncHandler(async (req, res, next) => {
  const { page, limit, skip, sortBy, sortDirection } = parsePaginationAndSort(req.query, {
    defaultSortBy: 'createdAt',
  });

  const filter = { user_id: req.user._id };

  if (req.query.status !== undefined && String(req.query.status).trim() !== '') {
    const status = String(req.query.status).trim();
    if (!['draft', 'published'].includes(status)) {
      return next(new AppError('Invalid status filter. Allowed values: draft, published', 400));
    }
    filter.status = status;
  }

  const [posts, total] = await Promise.all([
    Post.find(filter)
      .populate(POST_POPULATE)
      .sort({ [sortBy]: sortDirection, _id: -1 })
      .skip(skip)
      .limit(limit),
    Post.countDocuments(filter),
  ]);

  const totalPages = Math.ceil(total / limit) || 0;

  res.status(200).json({
    success: true,
    count: posts.length,
    pagination: {
      total,
      page,
      limit,
      totalPages,
      hasNextPage: page < totalPages,
      hasPrevPage: page > 1,
    },
    data: posts,
  });
});

/**
 * @desc    Get single post details (drafts accessible only by the author)
 * @route   GET /api/posts/:id
 * @access  Public for published posts; Private (author only) for drafts
 */
const getPostById = asyncHandler(async (req, res, next) => {
  const { id } = req.params;
  assertValidObjectId(id, 'post');

  const post = await Post.findById(id).populate(POST_POPULATE);
  if (!post) {
    return next(new AppError('Post not found', 404));
  }

  if (post.status !== 'published') {
    const isAuthor = req.user && post.user_id._id.toString() === req.user._id.toString();
    if (!isAuthor) {
      return next(new AppError('You are not authorized to access this unpublished post', 403));
    }
  }

  res.status(200).json({
    success: true,
    data: post,
  });
});

/**
 * @desc    Update own blog post
 * @route   PUT /api/posts/:id
 * @access  Private (Author only)
 */
const updatePost = asyncHandler(async (req, res, next) => {
  const { id } = req.params;
  assertValidObjectId(id, 'post');

  const post = await Post.findById(id);
  if (!post) {
    return next(new AppError('Post not found', 404));
  }

  if (post.user_id.toString() !== req.user._id.toString()) {
    return next(new AppError("You are not authorized to update another user's post", 403));
  }

  const { title, content, category_id, tags, status } = req.body || {};

  if (
    title === undefined &&
    content === undefined &&
    category_id === undefined &&
    tags === undefined &&
    status === undefined
  ) {
    return next(new AppError('Provide at least one field to update', 400));
  }

  if (title !== undefined) {
    if (typeof title !== 'string' || !title.trim()) {
      return next(new AppError('Article title cannot be empty', 400));
    }
    post.title = title.trim();
  }

  if (content !== undefined) {
    if (typeof content !== 'string' || !content.trim()) {
      return next(new AppError('Article content cannot be empty', 400));
    }
    post.content = content.trim();
  }

  if (category_id !== undefined) {
    assertValidObjectId(category_id, 'category');
    const category = await Category.findById(category_id);
    if (!category) {
      return next(new AppError('Category not found', 404));
    }
    if (category.status !== 'active' && category_id.toString() !== post.category_id.toString()) {
      return next(new AppError('Inactive categories cannot be assigned to posts', 400));
    }
    post.category_id = category._id;
  }

  if (tags !== undefined) {
    post.tags = normalizeTags(tags);
  }

  if (status !== undefined) {
    if (!['draft', 'published'].includes(status)) {
      return next(new AppError('Status must be either draft or published', 400));
    }
    post.status = status;
  }

  await post.save();
  await post.populate(POST_POPULATE);

  res.status(200).json({
    success: true,
    message: 'Post updated successfully',
    data: post,
  });
});

/**
 * @desc    Delete own blog post
 * @route   DELETE /api/posts/:id
 * @access  Private (Author only)
 */
const deletePost = asyncHandler(async (req, res, next) => {
  const { id } = req.params;
  assertValidObjectId(id, 'post');

  const post = await Post.findById(id);
  if (!post) {
    return next(new AppError('Post not found', 404));
  }

  if (post.user_id.toString() !== req.user._id.toString()) {
    return next(new AppError("You are not authorized to delete another user's post", 403));
  }

  await post.deleteOne();

  res.status(200).json({
    success: true,
    message: 'Post deleted successfully',
  });
});

/**
 * @desc    Change draft/published status of own post
 * @route   PATCH /api/posts/:id/status
 * @access  Private (Author only)
 */
const updatePostStatus = asyncHandler(async (req, res, next) => {
  const { id } = req.params;
  assertValidObjectId(id, 'post');

  const { status } = req.body || {};
  if (!status || !['draft', 'published'].includes(status)) {
    return next(new AppError('Status is required and must be either draft or published', 400));
  }

  const post = await Post.findById(id);
  if (!post) {
    return next(new AppError('Post not found', 404));
  }

  if (post.user_id.toString() !== req.user._id.toString()) {
    return next(new AppError("You are not authorized to modify another user's post", 403));
  }

  post.status = status;
  await post.save();
  await post.populate(POST_POPULATE);

  res.status(200).json({
    success: true,
    message: `Post status updated to ${status}`,
    data: post,
  });
});

module.exports = {
  createPost,
  getPublishedPosts,
  getMyPosts,
  getPostById,
  updatePost,
  deletePost,
  updatePostStatus,
};
