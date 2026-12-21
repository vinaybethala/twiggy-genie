import type { PrismaClient } from '@prisma/client';
import { ERROR_CODES } from '@twiggy/shared';
import type { NextFunction, Request, Response } from 'express';
import { verifyAccessToken } from '../auth/jwt.js';
import type { AppEnv } from '../config/env.js';
import { AppError } from './error.js';

export interface AuthContext {
  userId: string;
  isEvalUser: boolean;
}

declare global {
  // eslint-disable-next-line @typescript-eslint/no-namespace
  namespace Express {
    interface Request {
      auth?: AuthContext;
    }
  }
}

export function extractBearerToken(headerValue: string | undefined): string {
  if (!headerValue) {
    throw new AppError(401, ERROR_CODES.UNAUTHORIZED, 'Authorization header is required');
  }
  const parts = headerValue.trim().split(/\s+/);
  if (parts.length !== 2 || parts[0]?.toLowerCase() !== 'bearer' || !parts[1]) {
    throw new AppError(
      401,
      ERROR_CODES.INVALID_TOKEN,
      'Authorization header must use Bearer <token> format',
    );
  }
  return parts[1];
}

export function createRequireAuth(env: AppEnv, prisma: PrismaClient) {
  return async (req: Request, _res: Response, next: NextFunction): Promise<void> => {
    try {
      const token = extractBearerToken(req.headers.authorization);
      const claims = verifyAccessToken(token, env.JWT_SECRET);

      const user = await prisma.user.findUnique({
        where: { id: claims.sub },
        select: { id: true, isEvalUser: true },
      });

      if (!user) {
        throw new AppError(401, ERROR_CODES.UNAUTHORIZED, 'Authenticated user no longer exists');
      }

      req.auth = {
        userId: user.id,
        isEvalUser: user.isEvalUser,
      };
      next();
    } catch (err) {
      next(err);
    }
  };
}
