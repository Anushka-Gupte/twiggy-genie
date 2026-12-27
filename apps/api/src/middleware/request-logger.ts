import { randomUUID } from 'node:crypto';
import type { NextFunction, Request, RequestHandler, Response } from 'express';
import type { AuthenticatedRequest } from './auth.js';

export interface RequestWithId extends Request {
  requestId?: string;
}

const SAFE_REQUEST_ID_REGEX = /^[A-Za-z0-9._:-]{6,64}$/;

export function getClientIp(req: Request): string {
  const forwarded = req.headers['x-forwarded-for'];
  if (typeof forwarded === 'string' && forwarded.trim().length > 0) {
    return forwarded.split(',')[0]!.trim();
  }
  return req.ip || req.socket?.remoteAddress || 'unknown';
}

export interface RequestLoggerOptions {
  /** Emit structured JSON logs to stdout. Defaults to true outside test env. */
  enabled?: boolean;
  /** Optional custom sink for testing structured log output. */
  sink?: (entry: Record<string, unknown>) => void;
}

/**
 * Assigns a correlation `X-Request-Id` to every request/response and emits a
 * single-line structured JSON log record when the response finishes.
 */
export function createRequestLoggerMiddleware(
  options: RequestLoggerOptions = {},
): RequestHandler {
  const enabled =
    options.enabled ?? (process.env.VITEST !== 'true' && process.env.NODE_ENV !== 'test');
  const sink =
    options.sink ??
    ((entry: Record<string, unknown>) => {
      console.log(JSON.stringify(entry));
    });

  return (req: Request, res: Response, next: NextFunction) => {
    const incoming = req.headers['x-request-id'];
    const requestId =
      typeof incoming === 'string' && SAFE_REQUEST_ID_REGEX.test(incoming.trim())
        ? incoming.trim()
        : `req_${randomUUID()}`;

    (req as RequestWithId).requestId = requestId;
    res.setHeader('X-Request-Id', requestId);

    const startedAt = process.hrtime.bigint();

    res.on('finish', () => {
      if (!enabled) return;
      const elapsedMs = Number(process.hrtime.bigint() - startedAt) / 1_000_000;
      const status = res.statusCode;
      const level = status >= 500 ? 'error' : status >= 400 ? 'warn' : 'info';
      const userId = (req as AuthenticatedRequest).auth?.id ?? null;

      sink({
        timestamp: new Date().toISOString(),
        level,
        event: 'http_request',
        request_id: requestId,
        method: req.method,
        path: req.originalUrl.split('?')[0],
        status,
        duration_ms: Math.round(elapsedMs * 100) / 100,
        user_id: userId,
        ip: getClientIp(req),
      });
    });

    next();
  };
}
