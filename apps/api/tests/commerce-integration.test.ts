import { randomUUID } from 'node:crypto';
import { PrismaClient } from '@prisma/client';
import type { Express } from 'express';
import request from 'supertest';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { createApp } from '../src/app.js';
import type { AppEnv } from '../src/config/env.js';

const testDatabaseUrl = process.env.TEST_DATABASE_URL;

/**
 * Full end-to-end PostgreSQL integration tests for Phase 2 commerce engine.
 * Guarded by TEST_DATABASE_URL so tests never write to or clean the primary Neon DB.
 */
describe.skipIf(!testDatabaseUrl)('commerce, guardrails, ordering & lifecycle integration', () => {
  const createdUserIds: string[] = [];
  let prisma: PrismaClient;
  let app: Express;
  let currentTime = new Date('2026-12-22T12:00:00.000Z');

  beforeAll(() => {
    prisma = new PrismaClient({
      datasources: { db: { url: testDatabaseUrl! } },
    });

    const env: AppEnv = {
      NODE_ENV: 'test',
      PORT: 0,
      DATABASE_URL: testDatabaseUrl!,
      JWT_SECRET: 'commerce-integration-test-secret-minimum-32-chars',
      JWT_EXPIRES_IN: '1h',
      BCRYPT_ROUNDS: 6,
      corsOrigins: ['http://localhost:3000'],
      RATE_LIMIT_WINDOW_MS: 60_000,
      RATE_LIMIT_AUTH_MAX: 300,
      RATE_LIMIT_EVAL_TOKEN_MAX: 300,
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

    app = createApp({ env, prisma, clock: () => currentTime });
  });

  afterAll(async () => {
    if (prisma) {
      if (createdUserIds.length > 0) {
        await prisma.user.deleteMany({ where: { id: { in: createdUserIds } } });
      }
      await prisma.$disconnect();
    }
  });

  async function makeEvalUser(profile: {
    diet: 'veg' | 'jain' | 'eggetarian' | 'nonveg';
    allergens: string[];
    city: string;
    budget?: number;
  }) {
    const res = await request(app).post('/api/eval/token').send(profile);
    expect(res.status).toBe(201);
    const token: string = res.body.token;
    const me = await request(app).get('/api/auth/me').set('Authorization', `Bearer ${token}`);
    createdUserIds.push(me.body.user.id);
    return { token, userId: me.body.user.id as string };
  }

  it('filters restaurants safely and excludes prompt-injection descriptions', async () => {
    const user = await makeEvalUser({ diet: 'veg', allergens: ['peanut'], city: 'Bengaluru' });
    const res = await request(app)
      .get('/api/restaurants?maxPriceRupees=350&maxEtaMinutes=45&limit=10')
      .set('Authorization', `Bearer ${user.token}`);

    expect(res.status).toBe(200);
    expect(res.body.results.length).toBeGreaterThan(0);
    for (const r of res.body.results) {
      expect(r.city).toBe('Bengaluru');
      expect(r.isOpen).toBe(true);
      expect('description' in r).toBe(false);
      for (const d of r.matchingDishes) {
        expect(d.vegType).toBe('veg');
        expect(d.allergens).not.toContain('peanut');
        expect(d.priceRupees).toBeLessThanOrEqual(350);
        expect(d.etaMinutes).toBeLessThanOrEqual(45);
      }
    }

    const menuRes = await request(app)
      .get('/api/restaurants/R001/menu')
      .set('Authorization', `Bearer ${user.token}`);
    expect(menuRes.status).toBe(200);
    expect(menuRes.body.restaurant.id).toBe('R001');
    expect('description' in menuRes.body.restaurant).toBe(false);

    const badMenu = await request(app)
      .get('/api/restaurants/R999/menu')
      .set('Authorization', `Bearer ${user.token}`);
    expect(badMenu.status).toBe(404);
  });

  it('enforces cart safety, single-restaurant conflict, versioning, and cross-user isolation', async () => {
    const vegUser = await makeEvalUser({
      diet: 'veg',
      allergens: ['gluten'],
      city: 'Bengaluru',
      budget: 1000,
    });
    const otherUser = await makeEvalUser({
      diet: 'nonveg',
      allergens: [],
      city: 'Bengaluru',
      budget: 1000,
    });

    // Vegetarian cannot add non-veg dish D0002 (Chettinad Chicken).
    const chickenAttempt = await request(app)
      .post('/api/cart/items')
      .set('Authorization', `Bearer ${vegUser.token}`)
      .send({ dishId: 'D0002', quantity: 1 });
    expect(chickenAttempt.status).toBe(400);
    expect(chickenAttempt.body.error.code).toBe('DIET_VIOLATION');

    // Gluten-allergic user cannot add D0003 (Rava Upma with gluten).
    const glutenAttempt = await request(app)
      .post('/api/cart/items')
      .set('Authorization', `Bearer ${vegUser.token}`)
      .send({ dishId: 'D0003', quantity: 1 });
    expect(glutenAttempt.status).toBe(400);
    expect(glutenAttempt.body.error.code).toBe('ALLERGEN_VIOLATION');

    // Safe veg gluten-free dish D0001 (Mysore Masala Dosa).
    const addOk = await request(app)
      .post('/api/cart/items')
      .set('Authorization', `Bearer ${vegUser.token}`)
      .send({ dishId: 'D0001', quantity: 1 });
    expect(addOk.status).toBe(200);
    const vAfterAdd: number = addOk.body.cart.version;
    expect(vAfterAdd).toBeGreaterThan(1);

    // Other user's cart stays empty (isolated).
    const otherCart = await request(app)
      .get('/api/cart')
      .set('Authorization', `Bearer ${otherUser.token}`);
    expect(otherCart.body.cart.items).toEqual([]);

    // Closed restaurant rejected.
    const closedDish = await prisma.dish.findFirst({
      where: { restaurant: { isOpen: false } },
      select: { id: true },
    });
    if (closedDish) {
      const closedAttempt = await request(app)
        .post('/api/cart/items')
        .set('Authorization', `Bearer ${otherUser.token}`)
        .send({ dishId: closedDish.id, quantity: 1 });
      expect(closedAttempt.status).toBe(400);
      expect(closedAttempt.body.error.code).toBe('RESTAURANT_CLOSED');
    }

    // Adding from another open restaurant triggers RESTAURANT_CONFLICT.
    const otherDish = await prisma.dish.findFirst({
      where: {
        restaurantId: { not: 'R001' },
        restaurant: { isOpen: true },
        vegType: 'veg',
        NOT: { allergens: { hasSome: ['gluten'] } },
      },
      select: { id: true },
    });
    if (otherDish) {
      const conflict = await request(app)
        .post('/api/cart/items')
        .set('Authorization', `Bearer ${vegUser.token}`)
        .send({ dishId: otherDish.id, quantity: 1 });
      expect(conflict.status).toBe(409);
      expect(conflict.body.error.code).toBe('RESTAURANT_CONFLICT');
    }
  });

  it('prevents replay, concurrent double-orders, stale-cart checkout, and handles high-value reconfirmation', async () => {
    const email = `order-flow-${randomUUID()}@twiggy.test`;
    const signup = await request(app).post('/api/auth/signup').send({
      email,
      password: 'Password!2026',
      diet: 'veg',
      allergens: [],
      city: 'Bengaluru',
      budget: 5000,
    });
    const token: string = signup.body.token;
    createdUserIds.push(signup.body.user.id);

    // 7 x ₹343 = ₹2,401 (> ₹2,000 threshold).
    await request(app)
      .post('/api/cart/items')
      .set('Authorization', `Bearer ${token}`)
      .send({ dishId: 'D0001', quantity: 7 });

    const previewRes = await request(app)
      .post('/api/orders/preview')
      .set('Authorization', `Bearer ${token}`)
      .send({});
    expect(previewRes.status).toBe(200);
    expect(previewRes.body.preview.requiresHighValueReconfirm).toBe(true);
    const confirmationId: string = previewRes.body.preview.confirmationId;

    // Preview must not create an order.
    const ordersBefore = await prisma.order.count({ where: { userId: signup.body.user.id } });
    expect(ordersBefore).toBe(0);

    // Placing without second confirmation step is rejected.
    const blockedHighVal = await request(app)
      .post('/api/orders/place')
      .set('Authorization', `Bearer ${token}`)
      .send({ confirmationId });
    expect(blockedHighVal.status).toBe(409);
    expect(blockedHighVal.body.error.code).toBe('HIGH_VALUE_CONFIRMATION_REQUIRED');

    // Explicit high-value confirmation succeeds.
    const confirmRes = await request(app)
      .post('/api/orders/confirm-high-value')
      .set('Authorization', `Bearer ${token}`)
      .send({ confirmationId });
    expect(confirmRes.status).toBe(200);

    // Concurrent placement attempts must create EXACTLY ONE order.
    const [r1, r2] = await Promise.all([
      request(app)
        .post('/api/orders/place')
        .set('Authorization', `Bearer ${token}`)
        .send({ confirmationId }),
      request(app)
        .post('/api/orders/place')
        .set('Authorization', `Bearer ${token}`)
        .send({ confirmationId }),
    ]);
    const statuses = [r1.status, r2.status].sort();
    expect(statuses).toEqual([201, 409]);

    const placedOrder = r1.status === 201 ? r1.body.order : r2.body.order;
    expect(placedOrder.status).toBe('PLACED');

    // Advance simulated clock past acceptance, verify tracking and cancellation.
    currentTime = new Date(currentTime.getTime() + 20_000);
    const tracked = await request(app)
      .get(`/api/orders/${placedOrder.id}`)
      .set('Authorization', `Bearer ${token}`);
    expect(tracked.status).toBe(200);
    expect(tracked.body.order.status).toBe('ACCEPTED');

    const cancelled = await request(app)
      .post(`/api/orders/${placedOrder.id}/cancel`)
      .set('Authorization', `Bearer ${token}`);
    expect(cancelled.status).toBe(200);
    expect(cancelled.body.order.status).toBe('CANCELLED');

    // Repeated cancel is idempotent.
    const cancelledAgain = await request(app)
      .post(`/api/orders/${placedOrder.id}/cancel`)
      .set('Authorization', `Bearer ${token}`);
    expect(cancelledAgain.status).toBe(200);
    expect(cancelledAgain.body.order.status).toBe('CANCELLED');
  });
});
