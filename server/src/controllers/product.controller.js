import { productService } from '../services/product.service.js';
import { brandService } from '../services/brand.service.js';
import { Category } from '../models/Category.js';
import { sendSuccess, sendError } from '../utils/apiResponse.js';

export const productController = {
  async list(req, res) {
    try {
      const userRole = req.user?.role || 'staff';
      const result = await productService.list({
        ...req.query,
        userRole,
      });
      return sendSuccess(res, result);
    } catch (error) {
      return sendError(res, error.message);
    }
  },

  async getById(req, res) {
    try {
      const userRole = req.user?.role || 'staff';
      const product = await productService.getById(req.params.id, userRole);
      if (!product) {
        return sendError(res, 'Product not found', 'NOT_FOUND', 404);
      }
      return sendSuccess(res, product);
    } catch (error) {
      return sendError(res, error.message);
    }
  },

  async getSimilar(req, res) {
    try {
      const { name, brand, categoryId } = req.query;
      const products = await productService.findSimilar({ name, brand, categoryId });
      const exactMatch = products.find((p) => p.isExactMatch) || null;
      return sendSuccess(res, {
        products,
        isExactMatch: Boolean(exactMatch),
        exactMatch,
        similar: products.filter((p) => !p.isExactMatch),
      });
    } catch (error) {
      return sendError(res, error.message);
    }
  },

  async create(req, res) {
    try {
      const product = await productService.create(req.body);
      return sendSuccess(res, product, 201);
    } catch (error) {
      return sendError(res, error.message, 'VALIDATION_ERROR', 400);
    }
  },

  async update(req, res) {
    try {
      const updated = await productService.update(req.params.id, req.body);
      if (!updated) {
        return sendError(res, 'Product not found', 'NOT_FOUND', 404);
      }
      return sendSuccess(res, updated);
    } catch (error) {
      return sendError(res, error.message, 'VALIDATION_ERROR', 400);
    }
  },

  async toggleActive(req, res) {
    try {
      const product = await productService.toggleActive(req.params.id);
      if (!product) {
        return sendError(res, 'Product not found', 'NOT_FOUND', 404);
      }
      return sendSuccess(res, product);
    } catch (error) {
      return sendError(res, error.message);
    }
  },

  async delete(req, res) {
    try {
      const deleted = await productService.delete(req.params.id);
      if (!deleted) {
        return sendError(res, 'Product not found', 'NOT_FOUND', 404);
      }
      return sendSuccess(res, { message: 'Product deactivated successfully' });
    } catch (error) {
      return sendError(res, error.message);
    }
  },
};

export const categoryController = {
  async list(req, res) {
    try {
      const categories = await Category.find({ isActive: true }).sort({ name: 1 });
      return sendSuccess(res, categories);
    } catch (error) {
      return sendError(res, error.message);
    }
  },

  async create(req, res) {
    try {
      const { name, description } = req.body;
      const category = await Category.create({ name, description });
      return sendSuccess(res, category, 201);
    } catch (error) {
      return sendError(res, error.message, 'VALIDATION_ERROR', 400);
    }
  },
};

export const brandController = {
  async list(req, res) {
    try {
      const brands = await brandService.list();
      return sendSuccess(res, { brands });
    } catch (error) {
      return sendError(res, error.message);
    }
  },

  async create(req, res) {
    try {
      const brand = await brandService.create(req.body);
      return sendSuccess(res, { brand }, 'Brand created', 201);
    } catch (error) {
      return sendError(res, error.message, error.statusCode === 409 ? 'CONFLICT' : 'VALIDATION_ERROR', error.statusCode || 400);
    }
  },

  async update(req, res) {
    try {
      const brand = await brandService.update(req.params.id, req.body);
      return sendSuccess(res, { brand }, 'Brand updated');
    } catch (error) {
      return sendError(res, error.message, error.statusCode === 404 ? 'NOT_FOUND' : 'VALIDATION_ERROR', error.statusCode || 400);
    }
  },

  async delete(req, res) {
    try {
      await brandService.delete(req.params.id);
      return sendSuccess(res, null, 'Brand deactivated');
    } catch (error) {
      return sendError(res, error.message, error.statusCode === 404 ? 'NOT_FOUND' : 'ERROR', error.statusCode || 400);
    }
  },
};
