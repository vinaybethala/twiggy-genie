import type { PrismaClient } from '@prisma/client';
import request from 'supertest';
import { describe, expect, it } from 'vitest';
import { createApp } from '../src/app.js';
import type { AppEnv } from '../src/config/env.js';

const TEST_ENV: AppEnv = {
  NODE_ENV: 'test',
  PORT: 0,
  DATABASE_URL: 'postgresql://unused:unused@localhost:5432/unused',
  JWT_SECRET: 'test-secret-for-http-validation-only-at-least-32-chars',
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

function createStubPrisma(healthy = true): PrismaClient {
  return {
    $queryRaw: healthy
      ? async () => [{ '?column?': 1 }]
      : async () => {
          throw new Error('DB unreachable');
        },
    user: {
      findUnique: async () => null,
    },
  } as unknown as PrismaClient;
}

describe('HTTP middleware, health, and validation (no database required)', () => {
  it('GET /api/health returns 200 when DB responds and 503 when degraded', async () => {
    const healthyApp = createApp({ env: TEST_ENV, prisma: createStubPrisma(true) });
    const okRes = await request(healthyApp).get('/api/health');
    expect(okRes.status).toBe(200);
    expect(okRes.body.status).toBe('ok');
    expect(okRes.body.database).toBe('connected');
    expect(okRes.headers['x-powered-by']).toBeUndefined();
    expect(okRes.headers['x-content-type-options']).toBe('nosniff');

    const degradedApp = createApp({ env: TEST_ENV, prisma: createStubPrisma(false) });
    const badRes = await request(degradedApp).get('/api/health');
    expect(badRes.status).toBe(503);
    expect(badRes.body.status).toBe('degraded');
    expect(badRes.body.database).toBe('unavailable');
  });

  it('rejects malformed JSON and disallowed CORS origins', async () => {
    const app = createApp({ env: TEST_ENV, prisma: createStubPrisma(true) });

    const badJson = await request(app)
      .post('/api/auth/login')
      .set('Content-Type', 'application/json')
      .send('{invalid-json');
    expect(badJson.status).toBe(400);
    expect(badJson.body.error.code).toBe('INVALID_JSON');

    const badOrigin = await request(app)
      .get('/api/health')
      .set('Origin', 'https://evil.example.com');
    expect(badOrigin.status).toBe(403);
    expect(badOrigin.body.error.code).toBe('FORBIDDEN');
  });

  it('rejects protected routes without valid Bearer tokens', async () => {
    const app = createApp({ env: TEST_ENV, prisma: createStubPrisma(true) });

    const missing = await request(app).get('/api/profile');
    expect(missing.status).toBe(401);
    expect(missing.body.error.code).toBe('UNAUTHORIZED');

    const malformed = await request(app)
      .get('/api/profile')
      .set('Authorization', 'Basic abc123');
    expect(malformed.status).toBe(401);
    expect(malformed.body.error.code).toBe('INVALID_TOKEN');

    const invalidJwt = await request(app)
      .get('/api/auth/me')
      .set('Authorization', 'Bearer not.a.real.token');
    expect(invalidJwt.status).toBe(401);
    expect(invalidJwt.body.error.code).toBe('INVALID_TOKEN');
  });

  it('rejects invalid signup and eval/token payloads before touching the database', async () => {
    const app = createApp({ env: TEST_ENV, prisma: createStubPrisma(true) });

    const badSignup = await request(app).post('/api/auth/signup').send({
      email: 'not-an-email',
      password: '123',
    });
    expect(badSignup.status).toBe(400);
    expect(badSignup.body.error.code).toBe('VALIDATION_ERROR');

    const badDiet = await request(app).post('/api/eval/token').send({
      diet: 'carnivore',
      allergens: [],
      city: 'Hyderabad',
      budget: 500,
    });
    expect(badDiet.status).toBe(400);
    expect(badDiet.body.error.code).toBe('VALIDATION_ERROR');

    const badCity = await request(app).post('/api/eval/token').send({
      diet: 'veg',
      allergens: [],
      city: 'Kolkata',
      budget: 500,
    });
    expect(badCity.status).toBe(400);
    expect(badCity.body.error.code).toBe('VALIDATION_ERROR');

    const badBudget = await request(app).post('/api/eval/token').send({
      diet: 'veg',
      allergens: [],
      city: 'Hyderabad',
      budget: 10,
    });
    expect(badBudget.status).toBe(400);
    expect(badBudget.body.error.code).toBe('VALIDATION_ERROR');
  });

  it('returns structured 404 for unknown routes', async () => {
    const app = createApp({ env: TEST_ENV, prisma: createStubPrisma(true) });
    const res = await request(app).get('/api/does-not-exist');
    expect(res.status).toBe(404);
    expect(res.body.error.code).toBe('NOT_FOUND');
  });
});
