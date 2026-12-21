import jwt, { type SignOptions } from 'jsonwebtoken';
import { ERROR_CODES } from '@twiggy/shared';
import { AppError } from '../middleware/error.js';

export interface AccessTokenPayload {
  sub: string;
  typ: 'access';
  isEvalUser: boolean;
}

const JWT_ALGORITHM = 'HS256' as const;

export function signAccessToken(
  payload: { userId: string; isEvalUser: boolean },
  secret: string,
  expiresIn: string,
): string {
  const tokenPayload: AccessTokenPayload = {
    sub: payload.userId,
    typ: 'access',
    isEvalUser: payload.isEvalUser,
  };
  return jwt.sign(tokenPayload, secret, {
    algorithm: JWT_ALGORITHM,
    expiresIn: expiresIn as SignOptions['expiresIn'],
    issuer: 'twiggy-genie-api',
    audience: 'twiggy-genie-clients',
  });
}

export function verifyAccessToken(token: string, secret: string): AccessTokenPayload {
  try {
    const decoded = jwt.verify(token, secret, {
      algorithms: [JWT_ALGORITHM],
      issuer: 'twiggy-genie-api',
      audience: 'twiggy-genie-clients',
    });

    if (
      typeof decoded !== 'object' ||
      decoded === null ||
      typeof decoded.sub !== 'string' ||
      decoded.sub.length === 0 ||
      (decoded as Partial<AccessTokenPayload>).typ !== 'access'
    ) {
      throw new AppError(401, ERROR_CODES.INVALID_TOKEN, 'Authentication token payload is invalid');
    }

    return {
      sub: decoded.sub,
      typ: 'access',
      isEvalUser: Boolean((decoded as Partial<AccessTokenPayload>).isEvalUser),
    };
  } catch (err) {
    if (err instanceof AppError) {
      throw err;
    }
    if (err instanceof jwt.TokenExpiredError) {
      throw new AppError(401, ERROR_CODES.TOKEN_EXPIRED, 'Authentication token has expired');
    }
    throw new AppError(401, ERROR_CODES.INVALID_TOKEN, 'Invalid authentication token');
  }
}
