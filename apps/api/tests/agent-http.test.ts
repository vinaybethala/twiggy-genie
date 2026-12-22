import type { PrismaClient } from '@prisma/client';
import request from 'supertest';
import { describe, expect, it } from 'vitest';
import { createApp } from '../src/app.js';
import type { AppEnv } from '../src/config/env.js';

const TEST_ENV: AppEnv = {
  NODE_ENV: 'test',
  PORT: 0,
  DATABASE_URL: 'postgresql://unused:unused@localhost:5432/unused',
  JWT_SECRET: 'agent-http-test-jwt-secret-minimum-32-characters',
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

describe('agent REST/SSE auth guards', () => {
  const app = createApp({ env: TEST_ENV, prisma: STUB_PRISMA });

  it('requires bearer authentication on all /api/agent/* routes', async () => {
    const r1 = await request(app).get('/api/agent/conversations');
    expect(r1.status).toBe(401);
    const r2 = await request(app).post('/api/agent/conversations');
    expect(r2.status).toBe(401);
    const r3 = await request(app).get('/api/agent/conversations/conv_1');
    expect(r3.status).toBe(401);
    const r4 = await request(app).post('/api/agent/chat').send({ message: 'hi' });
    expect(r4.status).toBe(401);
    const r5 = await request(app)
      .post('/api/agent/conversations/conv_1/confirm')
      .send({ action: 'confirm' });
    expect(r5.status).toBe(401);
  });
});
