import { PrismaClient } from '@prisma/client';
import type { Express } from 'express';
import request from 'supertest';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { createApp } from '../src/app.js';
import type { AppEnv } from '../src/config/env.js';

const testDatabaseUrl = process.env.TEST_DATABASE_URL;

/**
 * Real PostgreSQL MCP end-to-end integration tests.
 * Guarded by TEST_DATABASE_URL so tests never write to or clean the primary Neon DB.
 */
describe.skipIf(!testDatabaseUrl)('MCP end-to-end integration (real PostgreSQL)', () => {
  const createdUserIds: string[] = [];
  let prisma: PrismaClient;
  let app: Express;
  let currentTime = new Date('2026-12-22T14:00:00.000Z');

  beforeAll(() => {
    prisma = new PrismaClient({ datasources: { db: { url: testDatabaseUrl! } } });
    const env: AppEnv = {
      NODE_ENV: 'test',
      PORT: 0,
      DATABASE_URL: testDatabaseUrl!,
      JWT_SECRET: 'mcp-integration-test-secret-minimum-32-characters',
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

  async function mcpCall(token: string, name: string, args: Record<string, unknown> = {}) {
    const res = await request(app)
      .post('/mcp')
      .set('Authorization', `Bearer ${token}`)
      .set('Accept', 'application/json, text/event-stream')
      .set('Content-Type', 'application/json')
      .send({
        jsonrpc: '2.0',
        id: Math.floor(Math.random() * 100000),
        method: 'tools/call',
        params: { name, arguments: args },
      });
    expect(res.status).toBe(200);
    return res.body.result as {
      isError?: boolean;
      structuredContent: Record<string, unknown>;
    };
  }

  async function createEvalUser(profile: {
    diet: 'veg' | 'jain' | 'eggetarian' | 'nonveg';
    allergens: string[];
    city: string;
    budget: number;
  }) {
    const res = await request(app).post('/api/eval/token').send(profile);
    expect(res.status).toBe(201);
    const token: string = res.body.token;
    const me = await request(app).get('/api/auth/me').set('Authorization', `Bearer ${token}`);
    createdUserIds.push(me.body.user.id);
    return { token, userId: me.body.user.id as string };
  }

  it('rejects unauthorized budget increases, unsafe dishes, and prevents double-orders across DIFFERENT confirmation IDs', async () => {
    const user = await createEvalUser({
      diet: 'veg',
      allergens: ['gluten'],
      city: 'Bengaluru',
      budget: 1000,
    });

    // Attempting to raise budget via tool argument is forbidden.
    const budgetRaise = await mcpCall(user.token, 'add_to_cart', {
      dishId: 'D0001',
      quantity: 1,
      budgetRupees: 5000,
    });
    expect(budgetRaise.isError).toBe(true);
    expect((budgetRaise.structuredContent.error as { code: string }).code).toBe(
      'BUDGET_INCREASE_FORBIDDEN',
    );

    // Unsafe non-veg & allergen rejected via direct dish ID.
    const nonVeg = await mcpCall(user.token, 'add_to_cart', { dishId: 'D0002', quantity: 1 });
    expect(nonVeg.isError).toBe(true);
    expect((nonVeg.structuredContent.error as { code: string }).code).toBe('DIET_VIOLATION');

    const gluten = await mcpCall(user.token, 'add_to_cart', { dishId: 'D0003', quantity: 1 });
    expect(gluten.isError).toBe(true);
    expect((gluten.structuredContent.error as { code: string }).code).toBe('ALLERGEN_VIOLATION');

    // Add valid dish and mint TWO DIFFERENT confirmation IDs for the SAME cart version.
    const added = await mcpCall(user.token, 'add_to_cart', { dishId: 'D0001', quantity: 1 });
    expect(added.isError).toBeFalsy();

    const p1 = await mcpCall(user.token, 'preview_order', {});
    const p2 = await mcpCall(user.token, 'preview_order', {});
    const cid1 = (p1.structuredContent.preview as { confirmationId: string }).confirmationId;
    const cid2 = (p2.structuredContent.preview as { confirmationId: string }).confirmationId;
    expect(cid1).not.toBe(cid2);

    // Concurrent placement using DIFFERENT confirmation IDs must yield EXACTLY ONE order!
    const [o1, o2] = await Promise.all([
      mcpCall(user.token, 'place_order', { confirmationId: cid1 }),
      mcpCall(user.token, 'place_order', { confirmationId: cid2 }),
    ]);
    const successes = [o1, o2].filter((r) => !r.isError);
    const failures = [o1, o2].filter((r) => r.isError);
    expect(successes).toHaveLength(1);
    expect(failures).toHaveLength(1);

    const orderCount = await prisma.order.count({ where: { userId: user.userId } });
    expect(orderCount).toBe(1);
  });

  it('enforces two-stage high-value reconfirmation via preview_order(reconfirmConfirmationId) and cross-user isolation', async () => {
    const userA = await createEvalUser({
      diet: 'veg',
      allergens: [],
      city: 'Bengaluru',
      budget: 5000,
    });
    const userB = await createEvalUser({
      diet: 'veg',
      allergens: [],
      city: 'Bengaluru',
      budget: 5000,
    });

    // 7 x ₹343 = ₹2,401 (> ₹2,000 threshold).
    await mcpCall(userA.token, 'add_to_cart', { dishId: 'D0001', quantity: 7 });
    const stage1 = await mcpCall(userA.token, 'preview_order', {});
    const stage1Id = (stage1.structuredContent.preview as { confirmationId: string }).confirmationId;

    // Stage 1 alone must be blocked.
    const blocked = await mcpCall(userA.token, 'place_order', { confirmationId: stage1Id });
    expect(blocked.isError).toBe(true);
    expect((blocked.structuredContent.error as { code: string }).code).toBe(
      'HIGH_VALUE_CONFIRMATION_REQUIRED',
    );

    // User B cannot hijack User A's Stage 1 token.
    const hijack = await mcpCall(userB.token, 'preview_order', {
      reconfirmConfirmationId: stage1Id,
    });
    expect(hijack.isError).toBe(true);

    // User A completes Stage 2 and places order.
    const stage2 = await mcpCall(userA.token, 'preview_order', {
      reconfirmConfirmationId: stage1Id,
    });
    expect(stage2.isError).toBeFalsy();
    const stage2Preview = stage2.structuredContent.preview as {
      confirmationId: string;
      highValueConfirmed: boolean;
    };
    expect(stage2Preview.highValueConfirmed).toBe(true);
    expect(stage2Preview.confirmationId).not.toBe(stage1Id);

    const placed = await mcpCall(userA.token, 'place_order', {
      confirmationId: stage2Preview.confirmationId,
    });
    expect(placed.isError).toBeFalsy();
    const orderId = (placed.structuredContent.order as { id: string }).id;

    // User B cannot track or cancel User A's order.
    const bTrack = await mcpCall(userB.token, 'track_order', { orderId });
    expect(bTrack.isError).toBe(true);
    const bCancel = await mcpCall(userB.token, 'cancel_order', { orderId });
    expect(bCancel.isError).toBe(true);

    // User A tracks & cancels before OUT_FOR_DELIVERY.
    currentTime = new Date(currentTime.getTime() + 10_000);
    const aCancel = await mcpCall(userA.token, 'cancel_order', { orderId });
    expect(aCancel.isError).toBeFalsy();
    expect((aCancel.structuredContent.order as { status: string }).status).toBe('CANCELLED');
  });
});
