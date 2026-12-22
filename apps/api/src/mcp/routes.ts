import { StreamableHTTPServerTransport } from '@modelcontextprotocol/sdk/server/streamableHttp.js';
import type { PrismaClient } from '@prisma/client';
import { ERROR_CODES } from '@twiggy/shared';
import type { NextFunction, Request, Response } from 'express';
import { Router } from 'express';
import { createCartService } from '../commerce/cart.service.js';
import { createOrderService } from '../commerce/order.service.js';
import { createSearchService } from '../commerce/search.service.js';
import type { AppEnv } from '../config/env.js';
import { logger } from '../config/logger.js';
import { createRequireAuth } from '../middleware/auth.js';
import { createTwiggyMcpServer } from './server.js';

export interface McpRouterOptions {
  clock?: () => Date;
}

/**
 * DNS-rebinding protection for the remote Streamable HTTP /mcp endpoint.
 * Requests without an Origin header (CLI, automated evaluators, server-to-server)
 * are allowed; browser Origin headers must match the configured CORS_ORIGINS allowlist.
 */
function createOriginValidator(env: AppEnv) {
  const allowedOrigins = new Set(env.corsOrigins);

  return (req: Request, res: Response, next: NextFunction): void => {
    const origin = req.headers.origin;
    if (!origin) {
      next();
      return;
    }
    if (allowedOrigins.has(origin)) {
      next();
      return;
    }
    res.status(403).json({
      jsonrpc: '2.0',
      error: {
        code: -32000,
        message: 'Forbidden: Origin header is not allowed.',
      },
      id: null,
    });
  };
}

function sendMethodNotAllowed(_req: Request, res: Response): void {
  res.setHeader('Allow', 'POST');
  res.status(405).json({
    jsonrpc: '2.0',
    error: {
      code: -32000,
      message: 'Method not allowed. This MCP endpoint runs in stateless Streamable HTTP POST mode.',
    },
    id: null,
  });
}

export function createMcpRouter(
  env: AppEnv,
  prisma: PrismaClient,
  options: McpRouterOptions = {},
): Router {
  const router = Router();
  const requireAuth = createRequireAuth(env, prisma);
  const validateOrigin = createOriginValidator(env);

  const searchService = createSearchService(prisma, {
    deliverySpeedKmh: env.DELIVERY_SPEED_KMH,
  });

  const cartService = createCartService(prisma, {
    deliverySpeedKmh: env.DELIVERY_SPEED_KMH,
  });

  const orderService = createOrderService(prisma, {
    deliverySpeedKmh: env.DELIVERY_SPEED_KMH,
    confirmationTtlSeconds: env.CONFIRMATION_TTL_SECONDS,
    lifecycleTimings: {
      acceptedAfterSeconds: env.SIM_ACCEPTED_AFTER_SECONDS,
      preparingAfterSeconds: env.SIM_PREPARING_AFTER_SECONDS,
      outForDeliveryAfterSeconds: env.SIM_OUT_FOR_DELIVERY_AFTER_SECONDS,
      deliveredAfterSeconds: env.SIM_DELIVERED_AFTER_SECONDS,
    },
    clock: options.clock,
  });

  // Set RFC-friendly WWW-Authenticate header when bearer auth fails on /mcp.
  const requireMcpAuth = (req: Request, res: Response, next: NextFunction): void => {
    void requireAuth(req, res, (err?: unknown) => {
      if (err) {
        res.setHeader('WWW-Authenticate', 'Bearer realm="twiggy-genie"');
        next(err);
        return;
      }
      next();
    });
  };

  router.post('/', validateOrigin, requireMcpAuth, async (req, res) => {
    const userId = req.auth!.userId;
    const mcpServer = createTwiggyMcpServer({
      userId,
      isProduction: env.NODE_ENV === 'production',
      searchService,
      cartService,
      orderService,
    });

    const transport = new StreamableHTTPServerTransport({
      sessionIdGenerator: undefined,
      enableJsonResponse: true,
    });

    res.on('close', () => {
      void transport.close().catch(() => {});
      void mcpServer.close().catch(() => {});
    });

    try {
      await mcpServer.connect(transport);
      await transport.handleRequest(
        req as unknown as Parameters<typeof transport.handleRequest>[0],
        res,
        req.body,
      );
    } catch (err) {
      logger.error('MCP transport error', {
        userId,
        error: err instanceof Error ? err : String(err),
      });
      if (!res.headersSent) {
        res.status(500).json({
          jsonrpc: '2.0',
          error: {
            code: -32603,
            message: `${ERROR_CODES.INTERNAL_ERROR}: Failed to handle MCP request`,
          },
          id: null,
        });
      }
    }
  });

  router.get('/', validateOrigin, requireMcpAuth, sendMethodNotAllowed);
  router.delete('/', validateOrigin, requireMcpAuth, sendMethodNotAllowed);

  return router;
}
