import { timingSafeEqual } from 'node:crypto';
import type { Request, Response, NextFunction } from 'express';
import { config } from '../config.js';

interface RateLimitBucket {
  count: number;
  resetAt: number;
}

/**
 * Lightweight in-memory sliding-window rate limiter keyed by client IP.
 */
export function createRateLimiter(options: { windowMs: number; max: number; name: string }) {
  const buckets = new Map<string, RateLimitBucket>();

  return (req: Request, res: Response, next: NextFunction): void => {
    const now = Date.now();
    const forwarded = req.headers['x-forwarded-for'];
    const clientIp = (typeof forwarded === 'string' ? forwarded.split(',')[0].trim() : req.ip) || 'unknown';
    const key = `${options.name}:${clientIp}`;

    let bucket = buckets.get(key);
    if (!bucket || bucket.resetAt <= now) {
      bucket = { count: 0, resetAt: now + options.windowMs };
      buckets.set(key, bucket);
    }

    bucket.count += 1;
    const remaining = Math.max(0, options.max - bucket.count);
    res.setHeader('X-RateLimit-Limit', String(options.max));
    res.setHeader('X-RateLimit-Remaining', String(remaining));
    res.setHeader('X-RateLimit-Reset', String(Math.ceil(bucket.resetAt / 1000)));

    if (bucket.count > options.max) {
      res.status(429).json({
        error: {
          code: 'RATE_LIMIT_EXCEEDED',
          message: 'Too many requests. Please slow down and try again shortly.',
          timestamp: new Date().toISOString()
        }
      });
      return;
    }

    // Periodic bounded cleanup to avoid unbounded memory growth
    if (buckets.size > 5000) {
      for (const [k, v] of buckets.entries()) {
        if (v.resetAt <= now) buckets.delete(k);
      }
    }

    next();
  };
}

/**
 * Constant-time admin API key check for sensitive administrative and mutation routes.
 * Enforced whenever ADMIN_API_KEY is configured in the server environment.
 */
export function requireAdminAuth(getExpectedKey: () => string | undefined = () => config.adminApiKey) {
  return (req: Request, res: Response, next: NextFunction): void => {
    const expected = getExpectedKey();
    if (!expected) {
      next();
      return;
    }

    const headerKey = typeof req.headers['x-releascope-admin-key'] === 'string'
      ? req.headers['x-releascope-admin-key'].trim()
      : '';
    const authHeader = typeof req.headers.authorization === 'string' ? req.headers.authorization.trim() : '';
    const bearerKey = authHeader.toLowerCase().startsWith('bearer ') ? authHeader.slice(7).trim() : '';
    const provided = headerKey || bearerKey;

    if (!provided) {
      res.status(401).json({
        error: {
          code: 'ADMIN_AUTH_REQUIRED',
          message: 'Administrative authentication is required for this endpoint.',
          timestamp: new Date().toISOString()
        }
      });
      return;
    }

    const expectedBuf = Buffer.from(expected, 'utf8');
    const providedBuf = Buffer.from(provided, 'utf8');
    if (expectedBuf.length !== providedBuf.length || !timingSafeEqual(expectedBuf, providedBuf)) {
      res.status(403).json({
        error: {
          code: 'ADMIN_AUTH_INVALID',
          message: 'Invalid administrative credentials.',
          timestamp: new Date().toISOString()
        }
      });
      return;
    }

    next();
  };
}
