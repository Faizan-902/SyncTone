/**
 * Memory-bounded fixed-window rate limiter middleware (zero external dependencies).
 * Prevents OOM attacks under IP rotation via FIFO bucket caps and lazy pruning.
 */

'use strict';

const DEFAULT_MAX_BUCKETS = 10000;
const registry = new Set();

function getClientIp(req) {
  if (req.ip) return String(req.ip);
  const forwarded = req.headers?.['x-forwarded-for'];
  if (typeof forwarded === 'string' && forwarded.trim()) {
    return forwarded.split(',')[0].trim();
  }
  return req.socket?.remoteAddress || 'unknown';
}

function createRateLimiter({
  name = 'api',
  windowMs = 15 * 60 * 1000,
  max = 100,
  message = 'Too many requests. Please slow down and try again shortly.',
  keyGenerator = null,
  maxBuckets = DEFAULT_MAX_BUCKETS,
} = {}) {
  const buckets = new Map();
  registry.add(buckets);

  function pruneExpired(now) {
    for (const [k, entry] of buckets.entries()) {
      if (now >= entry.resetAt) {
        buckets.delete(k);
      }
      if (buckets.size < maxBuckets) break;
    }
    while (buckets.size >= maxBuckets) {
      const oldestKey = buckets.keys().next().value;
      if (oldestKey === undefined) break;
      buckets.delete(oldestKey);
    }
  }

  function middleware(req, res, next) {
    if (process.env.SYNCTONE_DISABLE_RATE_LIMIT === '1') {
      return next();
    }

    const now = Date.now();
    const rawKey = typeof keyGenerator === 'function' ? keyGenerator(req) : getClientIp(req);
    const key = `${name}:${rawKey || 'unknown'}`;

    let entry = buckets.get(key);
    if (!entry || now >= entry.resetAt) {
      if (!entry && buckets.size >= maxBuckets) {
        pruneExpired(now);
      }
      entry = { count: 0, resetAt: now + windowMs };
      buckets.set(key, entry);
    }

    entry.count += 1;
    const remaining = Math.max(0, max - entry.count);
    const retryAfterSec = Math.max(1, Math.ceil((entry.resetAt - now) / 1000));

    res.setHeader('RateLimit-Limit', String(max));
    res.setHeader('RateLimit-Remaining', String(remaining));
    res.setHeader('RateLimit-Reset', String(retryAfterSec));

    if (entry.count > max) {
      res.setHeader('Retry-After', String(retryAfterSec));
      return res.status(429).json({
        error: message,
        retryAfterSeconds: retryAfterSec,
      });
    }

    return next();
  }

  middleware.reset = () => buckets.clear();
  return middleware;
}

function resetAllLimiters() {
  for (const b of registry) {
    b.clear();
  }
}

const globalApiLimiter = createRateLimiter({
  name: 'global_api',
  windowMs: 15 * 60 * 1000,
  max: 600,
  message: 'Too many API requests from this IP. Please try again in a few minutes.',
});

const authLimiter = createRateLimiter({
  name: 'auth',
  windowMs: 15 * 60 * 1000,
  max: 30,
  message: 'Too many authentication attempts. Please wait before trying again.',
});

const uploadParseLimiter = createRateLimiter({
  name: 'upload_parse',
  windowMs: 5 * 60 * 1000,
  max: 40,
  message: 'Upload and parsing rate limit reached. Please wait a moment before retrying.',
});

const ttsLimiter = createRateLimiter({
  name: 'tts_speak',
  windowMs: 60 * 1000,
  max: 180,
  message: 'Speech synthesis rate limit reached. Please pause briefly before requesting more segments.',
});

module.exports = {
  createRateLimiter,
  getClientIp,
  resetAllLimiters,
  globalApiLimiter,
  authLimiter,
  uploadParseLimiter,
  ttsLimiter,
};
