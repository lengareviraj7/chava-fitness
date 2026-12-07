import { Router } from 'express';
import { z } from 'zod';
import { productController, brandController } from '../controllers/product.controller.js';
import { optionalAuth, authenticate, requireOwner } from '../middleware/auth.js';
import { validateBody } from '../middleware/validate.js';

const brandSchema = z.object({
  name: z.string().trim().min(1, 'Brand name required'),
  description: z.string().optional(),
});

export const productRouter = Router();

// Brands
productRouter.get('/brands', brandController.list);
productRouter.post('/brands', authenticate, requireOwner, validateBody(brandSchema), brandController.create);
productRouter.put('/brands/:id', authenticate, requireOwner, brandController.update);
productRouter.delete('/brands/:id', authenticate, requireOwner, brandController.delete);

// Products
productRouter.get('/', optionalAuth, productController.list);
productRouter.get('/similar', authenticate, requireOwner, productController.getSimilar);
productRouter.get('/:id', optionalAuth, productController.getById);
productRouter.post('/', authenticate, requireOwner, productController.create);
productRouter.put('/:id', authenticate, requireOwner, productController.update);
productRouter.patch('/:id/toggle-active', authenticate, requireOwner, productController.toggleActive);
productRouter.delete('/:id', authenticate, requireOwner, productController.delete);

