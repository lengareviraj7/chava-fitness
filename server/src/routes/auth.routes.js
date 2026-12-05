import { Router } from 'express';
import { z } from 'zod';
import { authController } from '../controllers/auth.controller.js';
import { validateBody } from '../middleware/validate.js';
import { authenticate } from '../middleware/auth.js';
import rateLimit from 'express-rate-limit';

const loginLimiter = rateLimit({
  windowMs: 15 * 60 * 1000, // 15 min
  max: process.env.NODE_ENV === 'production' ? 10 : 500,
  message: { success: false, error: { message: 'Too many login attempts. Try again in 15 minutes.', code: 'RATE_LIMIT' } },
  standardHeaders: true,
  legacyHeaders: false,
});

const loginSchema = z.object({
  phone: z.string().min(10, 'Enter a valid phone number'),
  password: z.string().min(4, 'Password must be at least 4 characters'),
});

const updateAccountSchema = z.object({
  phone: z.string().trim().min(10, 'Enter a valid phone number').max(15, 'Phone number is too long'),
  name: z.string().trim().min(2, 'Name must be at least 2 characters').optional(),
  currentPassword: z.string().min(1, 'Current password is required'),
});

const changePasswordSchema = z.object({
  currentPassword: z.string().min(1, 'Current password is required'),
  newPassword: z.string().min(6, 'New password must be at least 6 characters'),
});

export const authRouter = Router();

authRouter.post('/login', loginLimiter, validateBody(loginSchema), authController.login);
authRouter.post('/logout', authController.logout);
authRouter.get('/me', authenticate, authController.getMe);
authRouter.patch('/account', authenticate, validateBody(updateAccountSchema), authController.updateAccount);
authRouter.patch('/password', authenticate, validateBody(changePasswordSchema), authController.changePassword);
