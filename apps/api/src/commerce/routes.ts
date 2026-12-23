import type { PrismaClient } from '@prisma/client';
import {
  addCartItemSchema,
  confirmHighValueSchema,
  conversationIdParamSchema,
  dishIdParamSchema,
  ERROR_CODES,
  listOrdersQuerySchema,
  menuQuerySchema,
  orderIdParamSchema,
  placeOrderSchema,
  previewOrderSchema,
  restaurantIdParamSchema,
  searchRestaurantsQuerySchema,
  updateCartItemSchema,
} from '@twiggy/shared';
import { Router } from 'express';
import type { AppEnv } from '../config/env.js';
import { createRequireAuth } from '../middleware/auth.js';
import { AppError } from '../middleware/error.js';
import { createCartService } from './cart.service.js';
import { createOrderService } from './order.service.js';
import { getPreferenceMemory } from './preference-memory.js';
import { createSearchService } from './search.service.js';
import { getTimeOfDaySuggestions } from './time-suggestions.js';

export interface CommerceRouterOptions {
  clock?: () => Date;
}

export function createCommerceRouter(
  env: AppEnv,
  prisma: PrismaClient,
  options: CommerceRouterOptions = {},
): Router {
  const router = Router();
  const requireAuth = createRequireAuth(env, prisma);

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

  // Apply requireAuth per route so unmatched /api/* paths fall through to 404 NOT_FOUND.

  // Restaurants & Menus
  router.get('/restaurants/suggestions', requireAuth, async (req, res) => {
    const rawHour = req.query.hour;
    const rawMinute = req.query.minute;
    const rawLimit = req.query.limit;
    const rawBudget = req.query.budgetRupees;

    const now = options.clock ? options.clock() : new Date();
    const hour = rawHour !== undefined ? Number(rawHour) : now.getHours();
    const minute = rawMinute !== undefined ? Number(rawMinute) : now.getMinutes();
    if (!Number.isInteger(hour) || hour < 0 || hour > 23) {
      throw new AppError(400, ERROR_CODES.VALIDATION_ERROR, 'hour must be an integer between 0 and 23.');
    }
    if (!Number.isInteger(minute) || minute < 0 || minute > 59) {
      throw new AppError(400, ERROR_CODES.VALIDATION_ERROR, 'minute must be an integer between 0 and 59.');
    }

    const limit = rawLimit !== undefined ? Math.max(1, Math.min(8, Number(rawLimit) || 4)) : 4;
    let budgetRupees: number | undefined;
    if (rawBudget !== undefined) {
      const parsed = Number(rawBudget);
      if (!Number.isInteger(parsed) || parsed < 50 || parsed > 100_000) {
        throw new AppError(
          400,
          ERROR_CODES.VALIDATION_ERROR,
          'budgetRupees must be a whole rupee integer between 50 and 100000.',
        );
      }
      budgetRupees = parsed;
    }

    const conversationId =
      typeof req.query.conversationId === 'string' && req.query.conversationId.trim()
        ? conversationIdParamSchema.parse(req.query.conversationId)
        : undefined;

    const suggestions = await getTimeOfDaySuggestions({
      prisma,
      searchService,
      userId: req.auth!.userId,
      hour,
      minute,
      limit,
      budgetRupees,
      conversationId,
    });
    res.status(200).json(suggestions);
  });

  router.get('/restaurants', requireAuth, async (req, res) => {
    const query = searchRestaurantsQuerySchema.parse(req.query);
    const result = await searchService.searchRestaurants(req.auth!.userId, query);
    res.status(200).json(result);
  });

  router.get('/restaurants/:restaurantId/menu', requireAuth, async (req, res) => {
    const restaurantId = restaurantIdParamSchema.parse(req.params.restaurantId);
    const query = menuQuerySchema.parse(req.query);
    const result = await searchService.getMenu(req.auth!.userId, restaurantId, query);
    res.status(200).json(result);
  });

  // Cart
  router.get('/cart', requireAuth, async (req, res) => {
    const rawBudget = req.query.budgetRupees;
    let explicitBudget: number | undefined;
    if (rawBudget !== undefined) {
      const parsed = Number(rawBudget);
      if (!Number.isInteger(parsed) || parsed < 50 || parsed > 100_000) {
        throw new AppError(
          400,
          ERROR_CODES.VALIDATION_ERROR,
          'budgetRupees must be a whole rupee integer between 50 and 100000.',
        );
      }
      explicitBudget = parsed;
    }
    const conversationId =
      typeof req.query.conversationId === 'string' && req.query.conversationId.trim()
        ? conversationIdParamSchema.parse(req.query.conversationId)
        : undefined;
    const cart = await cartService.getCart(req.auth!.userId, explicitBudget, conversationId);
    res.status(200).json({ cart });
  });

  router.post('/cart/items', requireAuth, async (req, res) => {
    const input = addCartItemSchema.parse(req.body);
    const cart = await cartService.addToCart(req.auth!.userId, input);
    res.status(200).json({ cart });
  });

  router.patch('/cart/items/:dishId', requireAuth, async (req, res) => {
    const dishId = dishIdParamSchema.parse(req.params.dishId);
    const input = updateCartItemSchema.parse(req.body);
    const cart = await cartService.updateCartItem(req.auth!.userId, dishId, input);
    res.status(200).json({ cart });
  });

  router.delete('/cart/items/:dishId', requireAuth, async (req, res) => {
    const dishId = dishIdParamSchema.parse(req.params.dishId);
    const conversationId =
      typeof req.query.conversationId === 'string' && req.query.conversationId.trim()
        ? conversationIdParamSchema.parse(req.query.conversationId)
        : undefined;
    const cart = await cartService.removeCartItem(req.auth!.userId, dishId, conversationId);
    res.status(200).json({ cart });
  });

  router.delete('/cart', requireAuth, async (req, res) => {
    const conversationId =
      typeof req.query.conversationId === 'string' && req.query.conversationId.trim()
        ? conversationIdParamSchema.parse(req.query.conversationId)
        : undefined;
    const cart = await cartService.clearCart(req.auth!.userId, conversationId);
    res.status(200).json({ cart });
  });

  // Orders & Confirmations
  router.post('/orders/preview', requireAuth, async (req, res) => {
    const input = previewOrderSchema.parse(req.body ?? {});
    const preview = await orderService.previewOrder(req.auth!.userId, input);
    res.status(200).json({ preview });
  });

  router.post('/orders/confirm-high-value', requireAuth, async (req, res) => {
    const input = confirmHighValueSchema.parse(req.body);
    const confirmation = await orderService.confirmHighValueOrder(req.auth!.userId, input);
    res.status(200).json({ confirmation });
  });

  router.post('/orders/place', requireAuth, async (req, res) => {
    const input = placeOrderSchema.parse(req.body);
    const order = await orderService.placeOrder(req.auth!.userId, input);
    res.status(201).json({ order });
  });

  router.get('/orders/preferences', requireAuth, async (req, res) => {
    const conversationId =
      typeof req.query.conversationId === 'string' && req.query.conversationId.trim()
        ? conversationIdParamSchema.parse(req.query.conversationId)
        : undefined;
    const preferences = await getPreferenceMemory({
      prisma,
      userId: req.auth!.userId,
      deliverySpeedKmh: env.DELIVERY_SPEED_KMH,
      conversationId,
    });
    res.status(200).json(preferences);
  });

  router.get('/orders', requireAuth, async (req, res) => {
    const query = listOrdersQuerySchema.parse(req.query);
    const result = await orderService.listOrders(req.auth!.userId, query);
    res.status(200).json(result);
  });

  router.get('/orders/:orderId', requireAuth, async (req, res) => {
    const orderId = orderIdParamSchema.parse(req.params.orderId);
    const order = await orderService.trackOrder(req.auth!.userId, orderId);
    res.status(200).json({ order });
  });

  // Live Order Tracking SSE (G3) — uses authenticated fetch() SSE, zero tokens in query strings.
  router.get('/orders/:orderId/stream', requireAuth, async (req, res) => {
    const orderId = orderIdParamSchema.parse(req.params.orderId);
    const userId = req.auth!.userId;

    res.setHeader('Content-Type', 'text/event-stream; charset=utf-8');
    res.setHeader('Cache-Control', 'no-cache, no-transform');
    res.setHeader('Connection', 'keep-alive');
    res.setHeader('X-Accel-Buffering', 'no');
    res.flushHeaders?.();

    let closed = false;
    let timer: NodeJS.Timeout | null = null;
    req.on('close', () => {
      closed = true;
      if (timer) clearTimeout(timer);
    });

    const writeEvent = (payload: Record<string, unknown>) => {
      if (closed || res.writableEnded || res.destroyed) return;
      res.write(`data: ${JSON.stringify(payload)}\n\n`);
    };

    const nextWaitMs = (placedAtIso: string, status: string): number => {
      const placedMs = new Date(placedAtIso).getTime();
      const nowMs = Date.now();
      const thresholds = [
        { status: 'PLACED', atMs: placedMs + env.SIM_ACCEPTED_AFTER_SECONDS * 1000 },
        { status: 'ACCEPTED', atMs: placedMs + env.SIM_PREPARING_AFTER_SECONDS * 1000 },
        { status: 'PREPARING', atMs: placedMs + env.SIM_OUT_FOR_DELIVERY_AFTER_SECONDS * 1000 },
        { status: 'OUT_FOR_DELIVERY', atMs: placedMs + env.SIM_DELIVERED_AFTER_SECONDS * 1000 },
      ];
      const next = thresholds.find((t) => t.status === status);
      if (!next) return 10_000;
      const diff = next.atMs - nowMs + 500;
      return Math.min(15_000, Math.max(2_000, diff));
    };

    let lastStatus = '';
    const maxStreamMs = 5 * 60 * 1000;
    const startedAt = Date.now();

    const tick = async (): Promise<void> => {
      if (closed) return;
      try {
        const order = await orderService.trackOrder(userId, orderId);
        if (closed) return;

        if (order.status !== lastStatus) {
          lastStatus = order.status;
          writeEvent({ type: 'order_update', order });
        }

        const isTerminal = order.status === 'DELIVERED' || order.status === 'CANCELLED';
        if (isTerminal) {
          writeEvent({ type: 'done', status: order.status, terminal: true });
          res.end();
          return;
        }

        if (Date.now() - startedAt >= maxStreamMs) {
          writeEvent({ type: 'done', status: order.status, terminal: false });
          res.end();
          return;
        }

        const waitMs = nextWaitMs(order.placedAt, order.status);
        timer = setTimeout(() => {
          void tick();
        }, waitMs);
      } catch (err) {
        const code =
          typeof err === 'object' && err !== null && 'code' in err
            ? String((err as { code?: unknown }).code)
            : 'ORDER_TRACK_ERROR';
        const message =
          err instanceof Error ? err.message : 'Unable to stream order tracking updates.';
        writeEvent({ type: 'error', code, message });
        if (!res.writableEnded) res.end();
      }
    };

    await tick();
  });

  router.post('/orders/:orderId/cancel', requireAuth, async (req, res) => {
    const orderId = orderIdParamSchema.parse(req.params.orderId);
    const order = await orderService.cancelOrder(req.auth!.userId, orderId);
    res.status(200).json({ order });
  });

  return router;
}
