const mongoose = require('mongoose');

/**
 * Connect to MongoDB using the configured MONGO_URI.
 * @param {string} [uri] - Optional MongoDB connection URI override.
 * @returns {Promise<typeof mongoose>}
 */
const connectDB = async (uri = process.env.MONGO_URI) => {
  if (!uri) {
    throw new Error('MONGO_URI is not defined in environment variables.');
  }

  const conn = await mongoose.connect(uri);
  return conn;
};

module.exports = connectDB;
