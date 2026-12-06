import { IdempotencyLock } from '../models/IdempotencyLock.js';

/**
 * Guarantees at-most-once execution for any operation carrying a client idempotencyKey.
 * Concurrent or retried requests with the same key wait for the first to finish and replay its response.
 * Failed requests release the lock so the caller can fix validation/PIN errors and retry.
 */
export async function withIdempotency(scope, idempotencyKey, fn) {
  if (!idempotencyKey || typeof idempotencyKey !== 'string' || !idempotencyKey.trim()) {
    return fn();
  }

  const scopedKey = `${scope}:${idempotencyKey.trim()}`;

  // Fast-path check if already completed
  const existingDone = await IdempotencyLock.findOne({ key: scopedKey }).lean();
  if (existingDone) {
    if (existingDone.status === 'completed' && existingDone.response) {
      return typeof existingDone.response === 'object' && !Array.isArray(existingDone.response)
        ? { ...existingDone.response, duplicate: true }
        : existingDone.response;
    }
  }

  // Acquire atomic lock
  let lockOwned = false;
  try {
    await IdempotencyLock.create({ key: scopedKey, status: 'in_progress' });
    lockOwned = true;
  } catch (err) {
    if (err.code !== 11000) throw err;
  }

  if (!lockOwned) {
    // Another request holds the lock — poll briefly for completion
    for (let i = 0; i < 40; i++) {
      const record = await IdempotencyLock.findOne({ key: scopedKey }).lean();
      if (!record) {
        // Previous request failed and released the lock — let caller retry cleanly or reject
        break;
      }
      if (record.status === 'completed' && record.response) {
        return typeof record.response === 'object' && !Array.isArray(record.response)
          ? { ...record.response, duplicate: true }
          : record.response;
      }
      await new Promise((r) => setTimeout(r, 100));
    }

    // Re-attempt lock if previous request failed and released it, else conflict
    try {
      await IdempotencyLock.create({ key: scopedKey, status: 'in_progress' });
      lockOwned = true;
    } catch (retryErr) {
      if (retryErr.code === 11000) {
        const record = await IdempotencyLock.findOne({ key: scopedKey }).lean();
        if (record?.status === 'completed' && record.response) {
          return typeof record.response === 'object' && !Array.isArray(record.response)
            ? { ...record.response, duplicate: true }
            : record.response;
        }
        const conflict = new Error('This request is already being processed. Please wait.');
        conflict.statusCode = 409;
        conflict.code = 'DUPLICATE_IN_FLIGHT';
        throw conflict;
      }
      throw retryErr;
    }
  }

  try {
    const result = await fn();
    const serialized = JSON.parse(JSON.stringify(result));
    await IdempotencyLock.updateOne(
      { key: scopedKey },
      { $set: { status: 'completed', response: serialized } }
    );
    return result;
  } catch (err) {
    await IdempotencyLock.deleteOne({ key: scopedKey, status: 'in_progress' }).catch(() => {});
    throw err;
  }
}
