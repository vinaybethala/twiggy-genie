import type { PrismaClient } from '@prisma/client';
import {
  addCartItemSchema,
  confirmHighValueSchema,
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
import { createSearchService } from './search.service.js';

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
    const cart = await cartService.getCart(req.auth!.userId, explicitBudget);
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
    const cart = await cartService.removeCartItem(req.auth!.userId, dishId);
    res.status(200).json({ cart });
  });

  router.delete('/cart', requireAuth, async (req, res) => {
    const cart = await cartService.clearCart(req.auth!.userId);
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

  router.post('/orders/:orderId/cancel', requireAuth, async (req, res) => {
    const orderId = orderIdParamSchema.parse(req.params.orderId);
    const order = await orderService.cancelOrder(req.auth!.userId, orderId);
    res.status(200).json({ order });
  });

  return router;
}
