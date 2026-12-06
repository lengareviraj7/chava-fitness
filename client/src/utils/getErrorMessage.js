/**
 * Safely extract a human-readable error message from Axios/API responses
 * without ever returning a raw object that would crash React rendering.
 */
export function getErrorMessage(err, fallback = 'Operation failed') {
  const apiErr = err?.response?.data?.error;
  if (typeof apiErr === 'string' && apiErr.trim()) return apiErr;
  if (apiErr && typeof apiErr.message === 'string' && apiErr.message.trim()) return apiErr.message;
  const topMsg = err?.response?.data?.message;
  if (typeof topMsg === 'string' && topMsg.trim()) return topMsg;
  if (typeof err?.message === 'string' && err.message.trim()) return err.message;
  return fallback;
}

/**
 * Generate a collision-resistant client idempotency key for an action session.
 */
export function createIdempotencyKey(prefix = 'op') {
  if (typeof crypto !== 'undefined' && typeof crypto.randomUUID === 'function') {
    return `${prefix}_${crypto.randomUUID()}`;
  }
  return `${prefix}_${Date.now()}_${Math.random().toString(36).slice(2, 10)}`;
}
