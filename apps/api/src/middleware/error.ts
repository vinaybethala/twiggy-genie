import { ERROR_CODES, type ApiErrorResponseDto, type ErrorCode } from '@twiggy/shared';
import type { NextFunction, Request, Response } from 'express';
import { Prisma } from '@prisma/client';
import { ZodError } from 'zod';
import { logger } from '../config/logger.js';

export class AppError extends Error {
  public readonly statusCode: number;
  public readonly code: ErrorCode;
  public readonly details?: unknown;

  constructor(statusCode: number, code: ErrorCode, message: string, details?: unknown) {
    super(message);
    this.name = 'AppError';
    this.statusCode = statusCode;
    this.code = code;
    this.details = details;
  }
}

export function notFoundHandler(_req: Request, _res: Response, next: NextFunction): void {
  next(new AppError(404, ERROR_CODES.NOT_FOUND, 'Requested route was not found'));
}

export function createErrorHandler(isProduction: boolean) {
  return (err: unknown, req: Request, res: Response, _next: NextFunction): void => {
    let statusCode = 500;
    let code: ErrorCode = ERROR_CODES.INTERNAL_ERROR;
    let message = 'An unexpected internal error occurred';
    let details: unknown;

    if (err instanceof AppError) {
      statusCode = err.statusCode;
      code = err.code;
      message = err.message;
      details = err.details;
    } else if (err instanceof ZodError) {
      statusCode = 400;
      code = ERROR_CODES.VALIDATION_ERROR;
      message = 'Request validation failed';
      details = err.issues.map((issue) => ({
        path: issue.path.join('.'),
        message: issue.message,
      }));
    } else if (
      err instanceof Prisma.PrismaClientKnownRequestError &&
      err.code === 'P2002'
    ) {
      statusCode = 409;
      code = ERROR_CODES.EMAIL_ALREADY_EXISTS;
      message = 'A record with this unique value already exists';
    } else if (isSyntaxErrorWithBody(err)) {
      statusCode = 400;
      code = ERROR_CODES.INVALID_JSON;
      message = 'Request body contains malformed JSON';
    } else if (isPayloadTooLargeError(err)) {
      statusCode = 413;
      code = ERROR_CODES.PAYLOAD_TOO_LARGE;
      message = 'Request payload exceeds the allowed size limit';
    }

    if (statusCode >= 500) {
      logger.error('Unhandled server error', {
        method: req.method,
        path: req.path,
        error: err instanceof Error ? err : String(err),
        ...(isProduction || !(err instanceof Error) ? {} : { stack: err.stack }),
      });
    } else {
      logger.warn('Request error', {
        method: req.method,
        path: req.path,
        statusCode,
        code,
        message,
      });
    }

    const body: ApiErrorResponseDto = {
      error: {
        code,
        message,
        ...(details !== undefined ? { details } : {}),
      },
    };

    res.status(statusCode).json(body);
  };
}

function isSyntaxErrorWithBody(err: unknown): boolean {
  return (
    err instanceof SyntaxError &&
    'status' in err &&
    (err as { status?: unknown }).status === 400 &&
    'body' in err
  );
}

function isPayloadTooLargeError(err: unknown): boolean {
  return (
    typeof err === 'object' &&
    err !== null &&
    'type' in err &&
    (err as { type?: unknown }).type === 'entity.too.large'
  );
}
