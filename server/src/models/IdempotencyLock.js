import mongoose from 'mongoose';

const idempotencyLockSchema = new mongoose.Schema({
  key: {
    type: String,
    required: true,
    unique: true,
  },
  status: {
    type: String,
    enum: ['in_progress', 'completed'],
    default: 'in_progress',
  },
  response: {
    type: mongoose.Schema.Types.Mixed,
    default: null,
  },
  createdAt: {
    type: Date,
    default: Date.now,
    expires: 86400, // 24 hours TTL
  },
});

export const IdempotencyLock =
  mongoose.models.IdempotencyLock || mongoose.model('IdempotencyLock', idempotencyLockSchema);
