import { sendSuccess } from '../utils/apiResponse.js';
import { authService } from '../services/auth.service.js';

function setAuthCookie(res, token) {
  res.cookie('token', token, {
    httpOnly: true,
    secure: process.env.NODE_ENV === 'production',
    sameSite: 'lax',
    maxAge: 7 * 24 * 60 * 60 * 1000,
  });
}

export const authController = {
  async login(req, res, next) {
    try {
      const { phone, password } = req.body;
      const result = await authService.login(phone, password);
      setAuthCookie(res, result.token);
      return sendSuccess(res, { user: result.user }, 'Login successful');
    } catch (err) {
      next(err);
    }
  },

  async logout(req, res) {
    res.clearCookie('token', {
      httpOnly: true,
      secure: process.env.NODE_ENV === 'production',
      sameSite: 'lax',
    });
    return sendSuccess(res, null, 'Logged out');
  },

  async getMe(req, res) {
    return sendSuccess(res, { user: req.user });
  },

  async updateAccount(req, res, next) {
    try {
      const result = await authService.updateAccount(req.user._id, req.body);
      setAuthCookie(res, result.token);
      return sendSuccess(res, { user: result.user }, 'Account updated successfully');
    } catch (err) {
      next(err);
    }
  },

  async changePassword(req, res, next) {
    try {
      const result = await authService.changePassword(req.user._id, req.body);
      setAuthCookie(res, result.token);
      return sendSuccess(res, { user: result.user }, 'Password updated successfully');
    } catch (err) {
      next(err);
    }
  },
};
