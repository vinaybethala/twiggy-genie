import { randomUUID } from 'node:crypto';
import { PrismaClient } from '@prisma/client';
import type { Express } from 'express';
import request from 'supertest';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { createApp } from '../src/app.js';
import type { AppEnv } from '../src/config/env.js';

const testDatabaseUrl = process.env.TEST_DATABASE_URL;

/**
 * Real PostgreSQL integration tests.
 * Guarded by TEST_DATABASE_URL so tests never touch the main competition database.
 * When TEST_DATABASE_URL is not set, Vitest reports this suite as skipped/blocked.
 */
describe.skipIf(!testDatabaseUrl)('auth, profile, isolation, and eval/token integration', () => {
  const createdUserIds: string[] = [];
  let prisma: PrismaClient;
  let app: Express;

  beforeAll(() => {
    prisma = new PrismaClient({
      datasources: { db: { url: testDatabaseUrl! } },
    });

    const env: AppEnv = {
      NODE_ENV: 'test',
      PORT: 0,
      DATABASE_URL: testDatabaseUrl!,
      JWT_SECRET: 'integration-test-jwt-secret-minimum-32-characters-long',
      JWT_EXPIRES_IN: '1h',
      BCRYPT_ROUNDS: 6,
      corsOrigins: ['http://localhost:3000'],
      RATE_LIMIT_WINDOW_MS: 60_000,
      RATE_LIMIT_AUTH_MAX: 200,
      RATE_LIMIT_EVAL_TOKEN_MAX: 200,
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

    app = createApp({ env, prisma });
  });

  afterAll(async () => {
    if (prisma) {
      if (createdUserIds.length > 0) {
        await prisma.user.deleteMany({
          where: { id: { in: createdUserIds } },
        });
      }
      await prisma.$disconnect();
    }
  });

  it('supports signup, duplicate rejection, hashed passwords, login, and protected profile access', async () => {
    const email = `test-user-a-${randomUUID()}@twiggy.test`;
    const password = 'StrongPassword!123';

    const signupRes = await request(app).post('/api/auth/signup').send({
      email,
      password,
      name: 'Alice',
      diet: 'veg',
      allergens: ['peanuts'],
      city: 'Hyderabad',
      budget: 600,
    });

    expect(signupRes.status).toBe(201);
    expect(typeof signupRes.body.token).toBe('string');
    expect(signupRes.body.user.email).toBe(email);
    expect(signupRes.body.user.passwordHash).toBeUndefined();
    expect(signupRes.body.user.profile.allergens).toEqual(['peanut']);
    expect(signupRes.body.user.profile.defaultBudgetPaise).toBe(60000);
    const userAId: string = signupRes.body.user.id;
    createdUserIds.push(userAId);

    const dbUser = await prisma.user.findUnique({ where: { id: userAId } });
    expect(dbUser?.passwordHash).not.toBe(password);
    expect(dbUser?.passwordHash.startsWith('$2')).toBe(true);

    const dupRes = await request(app).post('/api/auth/signup').send({ email, password });
    expect(dupRes.status).toBe(409);
    expect(dupRes.body.error.code).toBe('EMAIL_ALREADY_EXISTS');

    const badLogin = await request(app)
      .post('/api/auth/login')
      .send({ email, password: 'WrongPassword!' });
    expect(badLogin.status).toBe(401);

    const loginRes = await request(app).post('/api/auth/login').send({ email, password });
    expect(loginRes.status).toBe(200);
    expect(typeof loginRes.body.token).toBe('string');
    expect(loginRes.body.user.passwordHash).toBeUndefined();

    const meRes = await request(app)
      .get('/api/auth/me')
      .set('Authorization', `Bearer ${loginRes.body.token}`);
    expect(meRes.status).toBe(200);
    expect(meRes.body.user.id).toBe(userAId);

    const profileRes = await request(app)
      .get('/api/profile')
      .set('Authorization', `Bearer ${loginRes.body.token}`);
    expect(profileRes.status).toBe(200);
    expect(profileRes.body.profile.city).toBe('Hyderabad');
  });

  it('enforces strict per-user isolation between User A and User B', async () => {
    const emailA = `iso-a-${randomUUID()}@twiggy.test`;
    const emailB = `iso-b-${randomUUID()}@twiggy.test`;

    const resA = await request(app).post('/api/auth/signup').send({
      email: emailA,
      password: 'PasswordA!123',
      diet: 'jain',
      allergens: ['dairy'],
      city: 'Pune',
      budget: 400,
    });
    const resB = await request(app).post('/api/auth/signup').send({
      email: emailB,
      password: 'PasswordB!123',
      diet: 'nonveg',
      allergens: ['shellfish'],
      city: 'Chennai',
      budget: 900,
    });

    createdUserIds.push(resA.body.user.id, resB.body.user.id);

    const spoofAttempt = await request(app)
      .patch('/api/profile')
      .set('Authorization', `Bearer ${resA.body.token}`)
      .send({ userId: resB.body.user.id, diet: 'nonveg' });
    expect(spoofAttempt.status).toBe(400);

    const patchA = await request(app)
      .patch('/api/profile')
      .set('Authorization', `Bearer ${resA.body.token}`)
      .send({ diet: 'veg', allergens: ['peanut', 'dairy'] });
    expect(patchA.status).toBe(200);
    expect(patchA.body.profile.userId).toBe(resA.body.user.id);

    const verifyB = await request(app)
      .get('/api/profile')
      .set('Authorization', `Bearer ${resB.body.token}`);
    expect(verifyB.status).toBe(200);
    expect(verifyB.body.profile.diet).toBe('nonveg');
    expect(verifyB.body.profile.allergens).toEqual(['shellfish']);
    expect(verifyB.body.profile.city).toBe('Chennai');
  });

  it('creates distinct isolated users on repeated POST /api/eval/token requests', async () => {
    const payload = {
      diet: 'veg',
      allergens: ['peanut'],
      city: 'Hyderabad',
      budget: 500,
    };

    const res1 = await request(app).post('/api/eval/token').send(payload);
    const res2 = await request(app).post('/api/eval/token').send(payload);

    expect(res1.status).toBe(201);
    expect(res2.status).toBe(201);
    expect(Object.keys(res1.body)).toEqual(['token']);
    expect(Object.keys(res2.body)).toEqual(['token']);
    expect(res1.body.token).not.toBe(res2.body.token);

    const me1 = await request(app)
      .get('/api/auth/me')
      .set('Authorization', `Bearer ${res1.body.token}`);
    const me2 = await request(app)
      .get('/api/auth/me')
      .set('Authorization', `Bearer ${res2.body.token}`);

    expect(me1.status).toBe(200);
    expect(me2.status).toBe(200);
    createdUserIds.push(me1.body.user.id, me2.body.user.id);

    expect(me1.body.user.id).not.toBe(me2.body.user.id);
    expect(me1.body.user.isEvalUser).toBe(true);
    expect(me1.body.user.profile.diet).toBe('veg');
    expect(me1.body.user.profile.allergens).toEqual(['peanut']);
    expect(me1.body.user.profile.city).toBe('Hyderabad');
    expect(me1.body.user.profile.defaultBudgetPaise).toBe(50000);
    expect(me1.body.user.profile.usesCityCenterFallback).toBe(true);
  });
});
