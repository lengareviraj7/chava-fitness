import { Brand } from '../models/Brand.js';

function escapeRegex(str) {
  return str.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
}

export const brandService = {
  async list() {
    return Brand.find({ isActive: true }).sort({ name: 1 });
  },

  async create({ name, description = '' }) {
    const cleanName = String(name || '').trim();
    if (!cleanName) {
      const err = new Error('Brand name is required');
      err.statusCode = 400;
      throw err;
    }

    const existing = await Brand.findOne({
      name: { $regex: `^${escapeRegex(cleanName)}$`, $options: 'i' },
    });

    if (existing) {
      if (existing.isActive) {
        const err = new Error('Brand already exists');
        err.statusCode = 409;
        throw err;
      }
      existing.isActive = true;
      existing.name = cleanName;
      if (description !== undefined) existing.description = description;
      await existing.save();
      return existing;
    }

    return Brand.create({ name: cleanName, description });
  },

  async update(id, data) {
    const cleanData = { ...data };
    if (cleanData.name !== undefined) {
      cleanData.name = String(cleanData.name).trim();
    }
    const brand = await Brand.findByIdAndUpdate(id, cleanData, { new: true, runValidators: true });
    if (!brand) {
      const err = new Error('Brand not found');
      err.statusCode = 404;
      throw err;
    }
    return brand;
  },

  async delete(id) {
    const brand = await Brand.findByIdAndUpdate(id, { isActive: false }, { new: true });
    if (!brand) {
      const err = new Error('Brand not found');
      err.statusCode = 404;
      throw err;
    }
    return brand;
  },

  async upsertActiveByName(name, session = null) {
    const cleanName = String(name || '').trim();
    if (!cleanName) return null;

    const query = { name: { $regex: `^${escapeRegex(cleanName)}$`, $options: 'i' } };
    const existing = session ? await Brand.findOne(query).session(session) : await Brand.findOne(query);

    if (existing) {
      if (!existing.isActive) {
        existing.isActive = true;
        if (session) await existing.save({ session });
        else await existing.save();
      }
      return existing;
    }

    const doc = new Brand({ name: cleanName, isActive: true });
    if (session) return doc.save({ session });
    return doc.save();
  },
};
