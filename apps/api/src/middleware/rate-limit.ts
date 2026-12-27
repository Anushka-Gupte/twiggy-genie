import { createHash } from 'node:crypto';
import type { NextFunction, Request, RequestHandler, Response } from 'express';
import { getClientIp, type RequestWithId } from './request-logger.js';

export interface RateLimiterOptions {
  windowMs: number;
  maxRequests: number;
  keyScope: 'ip' | 'token_or_ip';
  label: string;
  /** Defaults to true outside Vitest / test runs so test suites remain fast & deterministic. */
  enabled?: boolean;
}

interface Bucket {
  timestamps: number[];
}

function hashToken(rawToken: string): string {
  return createHash('sha256').update(rawToken).digest('hex').slice(0, 16);
}

function resolveKey(req: Request, scope: 'ip' | 'token_or_ip'): string {
  if (scope === 'token_or_ip') {
    const auth = req.headers.authorization;
    if (typeof auth === 'string' && auth.toLowerCase().startsWith('bearer ')) {
      const token = auth.slice(7).trim();
      if (token.length > 0) {
        return `tok:${hashToken(token)}`;
      }
    }
  }
  return `ip:${getClientIp(req)}`;
}

/**
 * Lightweight zero-dependency sliding-window rate limiter with standard
 * `X-RateLimit-*` and `Retry-After` headers.
 */
export function createRateLimiter(options: RateLimiterOptions): RequestHandler {
  const enabled =
    options.enabled ?? (process.env.VITEST !== 'true' && process.env.NODE_ENV !== 'test');
  const buckets = new Map<string, Bucket>();
  let opsSincePrune = 0;

  return (req: Request, res: Response, next: NextFunction) => {
    if (!enabled) {
      next();
      return;
    }

    const now = Date.now();
    const cutoff = now - options.windowMs;
    const key = resolveKey(req, options.keyScope);

    let bucket = buckets.get(key);
    if (!bucket) {
      bucket = { timestamps: [] };
      buckets.set(key, bucket);
    }

    // Evict timestamps outside the sliding window
    bucket.timestamps = bucket.timestamps.filter((ts) => ts > cutoff);

    // Periodic lazy prune to bound memory under many unique IPs
    opsSincePrune += 1;
    if (opsSincePrune >= 250) {
      opsSincePrune = 0;
      for (const [k, b] of buckets.entries()) {
        if (b.timestamps.length === 0 || b.timestamps[b.timestamps.length - 1]! <= cutoff) {
          buckets.delete(k);
        }
      }
    }

    const currentCount = bucket.timestamps.length;
    const remaining = Math.max(0, options.maxRequests - currentCount - 1);
    const oldest = bucket.timestamps[0] ?? now;
    const resetEpochSeconds = Math.ceil((oldest + options.windowMs) / 1000);

    res.setHeader('X-RateLimit-Limit', String(options.maxRequests));
    res.setHeader('X-RateLimit-Remaining', String(currentCount >= options.maxRequests ? 0 : remaining));
    res.setHeader('X-RateLimit-Reset', String(resetEpochSeconds));

    if (currentCount >= options.maxRequests) {
      const retryAfterSeconds = Math.max(1, Math.ceil((oldest + options.windowMs - now) / 1000));
      res.setHeader('Retry-After', String(retryAfterSeconds));
      res.status(429).json({
        error: {
          code: 'RATE_LIMIT_EXCEEDED',
          message: `Too many requests to ${options.label}. Please retry in ${retryAfterSeconds}s.`,
          retry_after_seconds: retryAfterSeconds,
          request_id: (req as RequestWithId).requestId,
        },
      });
      return;
    }

    bucket.timestamps.push(now);
    next();
  };
}
