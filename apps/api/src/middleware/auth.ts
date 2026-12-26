import type { NextFunction, Request, Response } from 'express';
import type { AuthService, AuthenticatedUser } from '../modules/auth/auth.service.js';
import { verifyAuthToken } from '../modules/auth/jwt.js';
import { AppError } from './error-handler.js';

export interface AuthenticatedRequest extends Request {
  auth?: AuthenticatedUser;
}

export function extractBearerToken(
  headerValue: string | undefined,
  queryToken?: unknown,
): string | null {
  if (headerValue) {
    const match = /^Bearer\s+(.+)$/i.exec(headerValue.trim());
    if (match?.[1]) return match[1].trim();
  }
  if (typeof queryToken === 'string' && queryToken.trim().length > 0) {
    return queryToken.trim();
  }
  return null;
}

export function createAuthMiddleware(authService: AuthService, jwtSecret: string) {
  return async function requireAuth(
    req: AuthenticatedRequest,
    _res: Response,
    next: NextFunction,
  ): Promise<void> {
    try {
      const token = extractBearerToken(req.headers.authorization, req.query.token);
      if (!token) {
        throw new AppError(401, 'MISSING_TOKEN', 'Authorization Bearer token is required.');
      }

      let payload;
      try {
        payload = await verifyAuthToken(token, jwtSecret);
      } catch {
        throw new AppError(401, 'INVALID_TOKEN', 'Invalid or expired authentication token.');
      }

      const authUser = await authService.getAuthenticatedUser(payload.sub);
      if (!authUser) {
        throw new AppError(401, 'USER_NOT_FOUND', 'Token user no longer exists.');
      }

      req.auth = authUser;
      next();
    } catch (err) {
      next(err);
    }
  };
}

/**
 * Attaches req.auth when a valid Bearer token is provided, or continues as a
 * read-only guest (req.auth = undefined) for public catalog browsing endpoints.
 */
export function createOptionalAuthMiddleware(authService: AuthService, jwtSecret: string) {
  return async function optionalAuth(
    req: AuthenticatedRequest,
    _res: Response,
    next: NextFunction,
  ): Promise<void> {
    try {
      const token = extractBearerToken(req.headers.authorization, req.query.token);
      if (!token) {
        next();
        return;
      }

      try {
        const payload = await verifyAuthToken(token, jwtSecret);
        const authUser = await authService.getAuthenticatedUser(payload.sub);
        if (authUser) {
          req.auth = authUser;
        }
      } catch {
        // Ignore invalid token on public read-only browsing routes
      }
      next();
    } catch (err) {
      next(err);
    }
  };
}
