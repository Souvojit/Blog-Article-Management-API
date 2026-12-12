const express = require('express');
const {
  createPost,
  getPublishedPosts,
  getMyPosts,
  getPostById,
  updatePost,
  deletePost,
  updatePostStatus,
} = require('../controllers/postController');
const { protect, optionalAuth } = require('../middleware/authMiddleware');

const router = express.Router();

router.get('/', getPublishedPosts);
router.post('/', protect, createPost);
router.get('/my-posts', protect, getMyPosts);
router.get('/:id', optionalAuth, getPostById);
router.put('/:id', protect, updatePost);
router.delete('/:id', protect, deletePost);
router.patch('/:id/status', protect, updatePostStatus);

module.exports = router;
