import type { PrismaClient } from '@prisma/client';
import type { HealthResponseDto } from '@twiggy/shared';
import express, { type Express } from 'express';
import { createAgentRouter } from './agent/routes.js';
import { createAuthRouter } from './auth/routes.js';
import { createCommerceRouter } from './commerce/routes.js';
import type { AppEnv } from './config/env.js';
import { logger } from './config/logger.js';
import { createMcpRouter } from './mcp/routes.js';
import { createErrorHandler, notFoundHandler } from './middleware/error.js';
import { createCorsMiddleware, createHelmetMiddleware } from './middleware/security.js';

export interface CreateAppOptions {
  env: AppEnv;
  prisma: PrismaClient;
  clock?: () => Date;
}

export function createApp({ env, prisma, clock }: CreateAppOptions): Express {
  const app = express();

  app.disable('x-powered-by');
  app.set('trust proxy', 1);

  app.use(createHelmetMiddleware());
  app.use(createCorsMiddleware(env));
  app.use(express.json({ limit: '64kb' }));

  app.use((req, res, next) => {
    const startedAt = Date.now();
    res.on('finish', () => {
      if (env.NODE_ENV !== 'test') {
        logger.info('HTTP request', {
          method: req.method,
          path: req.path,
          statusCode: res.statusCode,
          durationMs: Date.now() - startedAt,
          userId: req.auth?.userId ?? null,
        });
      }
    });
    next();
  });

  app.get('/api/health', async (_req, res) => {
    let dbStatus: 'connected' | 'unavailable' = 'unavailable';
    try {
      await prisma.$queryRaw`SELECT 1`;
      dbStatus = 'connected';
    } catch {
      dbStatus = 'unavailable';
    }

    const payload: HealthResponseDto = {
      status: dbStatus === 'connected' ? 'ok' : 'degraded',
      service: 'twiggy-genie-api',
      timestamp: new Date().toISOString(),
      database: dbStatus,
    };

    res.status(dbStatus === 'connected' ? 200 : 503).json(payload);
  });

  app.use('/api', createAuthRouter(env, prisma));
  app.use('/api', createCommerceRouter(env, prisma, { clock }));
  app.use('/api', createAgentRouter(env, prisma, { clock }));
  app.use('/mcp', createMcpRouter(env, prisma, { clock }));

  app.use(notFoundHandler);
  app.use(createErrorHandler(env.NODE_ENV === 'production'));

  return app;
}
