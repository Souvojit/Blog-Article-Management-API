const mongoose = require('mongoose');

const postSchema = new mongoose.Schema(
  {
    user_id: {
      type: mongoose.Schema.Types.ObjectId,
      ref: 'User',
      required: [true, 'Author (user_id) is required'],
    },
    category_id: {
      type: mongoose.Schema.Types.ObjectId,
      ref: 'Category',
      required: [true, 'Category (category_id) is required'],
    },
    title: {
      type: String,
      required: [true, 'Article title is required'],
      trim: true,
      minlength: [3, 'Title must be at least 3 characters long'],
      maxlength: [200, 'Title cannot exceed 200 characters'],
    },
    content: {
      type: String,
      required: [true, 'Article content is required'],
      trim: true,
      minlength: [1, 'Content cannot be empty'],
    },
    status: {
      type: String,
      enum: {
        values: ['draft', 'published'],
        message: 'Status must be either draft or published',
      },
      default: 'draft',
    },
    tags: {
      type: [String],
      default: [],
      set: (tags) => {
        if (!Array.isArray(tags)) return [];
        const cleaned = tags
          .map((tag) => String(tag).trim())
          .filter(Boolean);
        return [...new Set(cleaned)];
      },
    },
    publishedAt: {
      type: Date,
      default: null,
    },
  },
  {
    timestamps: true,
    toJSON: {
      transform(_doc, ret) {
        delete ret.__v;
        return ret;
      },
    },
  }
);

postSchema.index({ status: 1, publishedAt: -1 });
postSchema.index({ user_id: 1, createdAt: -1 });
postSchema.index({ category_id: 1 });
postSchema.index({ tags: 1 });

// Set publishedAt only the first time a post transitions to published.
postSchema.pre('save', function () {
  if (this.status === 'published' && !this.publishedAt) {
    this.publishedAt = new Date();
  }
});

module.exports = mongoose.model('Post', postSchema);
