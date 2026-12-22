import type { PrismaClient } from '@prisma/client';
import {
  addCartItemSchema,
  placeOrderSchema,
  searchRestaurantsQuerySchema,
} from '@twiggy/shared';
import request from 'supertest';
import { describe, expect, it } from 'vitest';
import { createApp } from '../src/app.js';
import type { AppEnv } from '../src/config/env.js';

const TEST_ENV: AppEnv = {
  NODE_ENV: 'test',
  PORT: 0,
  DATABASE_URL: 'postgresql://unused:unused@localhost:5432/unused',
  JWT_SECRET: 'test-secret-for-commerce-http-tests-min-32-chars',
  JWT_EXPIRES_IN: '1h',
  BCRYPT_ROUNDS: 6,
  corsOrigins: ['http://localhost:3000'],
  RATE_LIMIT_WINDOW_MS: 60_000,
  RATE_LIMIT_AUTH_MAX: 100,
  RATE_LIMIT_EVAL_TOKEN_MAX: 100,
  CONFIRMATION_TTL_SECONDS: 300,
  DELIVERY_SPEED_KMH: 25,
  SIM_ACCEPTED_AFTER_SECONDS: 15,
  SIM_PREPARING_AFTER_SECONDS: 45,
  SIM_OUT_FOR_DELIVERY_AFTER_SECONDS: 120,
  SIM_DELIVERED_AFTER_SECONDS: 240,
  LLM_PROVIDER: 'gemini',
  GEMINI_MODEL: 'gemini-3.5-flash-lite',
  AGENT_MAX_STEPS: 6,
  AGENT_MAX_TOOL_CALLS: 10,
  AGENT_TIMEOUT_MS: 45_000,
};

const STUB_PRISMA = {
  $queryRaw: async () => [{ '?column?': 1 }],
  user: { findUnique: async () => null },
} as unknown as PrismaClient;

describe('commerce REST security & input validation', () => {
  const app = createApp({ env: TEST_ENV, prisma: STUB_PRISMA });

  it('requires authentication on every commerce route', async () => {
    const routes: Array<{ method: 'get' | 'post' | 'patch' | 'delete'; path: string }> = [
      { method: 'get', path: '/api/restaurants' },
      { method: 'get', path: '/api/restaurants/R001/menu' },
      { method: 'get', path: '/api/cart' },
      { method: 'post', path: '/api/cart/items' },
      { method: 'patch', path: '/api/cart/items/D0001' },
      { method: 'delete', path: '/api/cart/items/D0001' },
      { method: 'delete', path: '/api/cart' },
      { method: 'post', path: '/api/orders/preview' },
      { method: 'post', path: '/api/orders/confirm-high-value' },
      { method: 'post', path: '/api/orders/place' },
      { method: 'get', path: '/api/orders' },
      { method: 'get', path: '/api/orders/ord_123' },
      { method: 'get', path: '/api/orders/ord_123/stream' },
      { method: 'post', path: '/api/orders/ord_123/cancel' },
    ];

    for (const r of routes) {
      const res = await request(app)[r.method](r.path);
      expect(res.status, `${r.method.toUpperCase()} ${r.path}`).toBe(401);
      expect(res.body.error.code).toBe('UNAUTHORIZED');
    }
  });

  it('rejects client-supplied prices, totals, userId, and arbitrary highValueConfirmed booleans', () => {
    expect(
      addCartItemSchema.safeParse({
        dishId: 'D0001',
        quantity: 1,
        pricePaise: 100,
      }).success,
    ).toBe(false);

    expect(
      addCartItemSchema.safeParse({
        dishId: 'D0001',
        quantity: 0,
      }).success,
    ).toBe(false);

    expect(
      addCartItemSchema.safeParse({
        dishId: 'D0001',
        quantity: 1.5,
      }).success,
    ).toBe(false);

    expect(
      placeOrderSchema.safeParse({
        confirmationId: 'a'.repeat(32),
        highValueConfirmed: true,
      }).success,
    ).toBe(false);

    expect(
      placeOrderSchema.safeParse({
        confirmationId: 'a'.repeat(32),
        totalPaise: 100,
      }).success,
    ).toBe(false);

    expect(
      searchRestaurantsQuerySchema.safeParse({
        minSpiceLevel: 4,
        maxSpiceLevel: 2,
      }).success,
    ).toBe(false);

    expect(
      searchRestaurantsQuerySchema.safeParse({
        limit: 500,
      }).success,
    ).toBe(false);
  });
});
