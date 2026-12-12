require('dotenv').config();
const mongoose = require('mongoose');
const connectDB = require('../config/db');
const User = require('../models/User');

/**
 * Seed or promote an admin account for managing categories.
 * Usage:
 *   ADMIN_EMAIL=admin@example.com ADMIN_PASSWORD=StrongPassword123 npm run seed:admin
 */
const seedAdmin = async () => {
  const name = process.env.ADMIN_NAME || 'Platform Admin';
  const email = (process.env.ADMIN_EMAIL || 'admin@blogapi.local').trim().toLowerCase();
  const password = process.env.ADMIN_PASSWORD || 'Admin@123456';

  try {
    await connectDB();

    let user = await User.findOne({ email });
    if (user) {
      if (user.role !== 'admin') {
        user.role = 'admin';
        await user.save();
        console.log(`Existing user ${email} promoted to admin.`);
      } else {
        console.log(`Admin user ${email} already exists.`);
      }
    } else {
      user = await User.create({
        name,
        email,
        password,
        role: 'admin',
      });
      console.log(`Admin user created: ${user.email}`);
    }
  } catch (error) {
    console.error('Failed to seed admin user:', error.message);
    process.exitCode = 1;
  } finally {
    await mongoose.connection.close();
  }
};

seedAdmin();
