import jwt from 'jsonwebtoken';
import { env } from '../config/env.js';
import { User } from '../models/User.js';
import { JWT_EXPIRY } from '../config/constants.js';

function buildAuthPayload(user) {
  const token = jwt.sign({ id: user._id, role: user.role }, env.JWT_SECRET, {
    expiresIn: JWT_EXPIRY,
  });

  return {
    token,
    user: {
      _id: user._id,
      name: user.name,
      phone: user.phone,
      role: user.role,
    },
  };
}

export const authService = {
  async login(phone, password) {
    if (!phone || !password) {
      const err = new Error('Phone and password are required');
      err.statusCode = 400;
      throw err;
    }

    const user = await User.findOne({ phone: phone.trim() });
    if (!user || !user.isActive) {
      const err = new Error('Invalid phone or password');
      err.statusCode = 401;
      throw err;
    }

    const match = await user.comparePassword(password);
    if (!match) {
      const err = new Error('Invalid phone or password');
      err.statusCode = 401;
      throw err;
    }

    return buildAuthPayload(user);
  },

  async updateAccount(userId, { phone, name, currentPassword }) {
    const user = await User.findById(userId);
    if (!user || !user.isActive) {
      const err = new Error('User not found');
      err.statusCode = 404;
      throw err;
    }

    const match = await user.comparePassword(currentPassword);
    if (!match) {
      const err = new Error('Current password is incorrect');
      err.statusCode = 401;
      throw err;
    }

    const normalizedPhone = phone.trim();
    if (normalizedPhone !== user.phone) {
      const existing = await User.findOne({ phone: normalizedPhone, _id: { $ne: user._id } });
      if (existing) {
        const err = new Error('A user with this phone number already exists');
        err.statusCode = 409;
        throw err;
      }
      user.phone = normalizedPhone;
    }

    if (name && name.trim()) {
      user.name = name.trim();
    }

    await user.save();
    return buildAuthPayload(user);
  },

  async changePassword(userId, { currentPassword, newPassword }) {
    const user = await User.findById(userId);
    if (!user || !user.isActive) {
      const err = new Error('User not found');
      err.statusCode = 404;
      throw err;
    }

    const match = await user.comparePassword(currentPassword);
    if (!match) {
      const err = new Error('Current password is incorrect');
      err.statusCode = 401;
      throw err;
    }

    if (currentPassword === newPassword) {
      const err = new Error('New password must be different from current password');
      err.statusCode = 400;
      throw err;
    }

    user.password = newPassword;
    await user.save();
    return buildAuthPayload(user);
  },
};
