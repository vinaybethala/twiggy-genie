import {
  evalTokenRequestSchema,
  normalizeAllergen,
  signupSchema,
  updateProfileSchema,
} from '@twiggy/shared';
import jwt from 'jsonwebtoken';
import { describe, expect, it } from 'vitest';
import { signAccessToken, verifyAccessToken } from '../src/auth/jwt.js';
import { hashPassword, verifyPassword } from '../src/auth/password.js';
import { parseEnv } from '../src/config/env.js';
import { redactValue } from '../src/config/logger.js';

const TEST_SECRET = 'a-very-long-cryptographically-random-test-secret-0123456789';

describe('environment validation', () => {
  it('rejects missing or short JWT_SECRET without insecure fallback', () => {
    expect(() =>
      parseEnv({
        DATABASE_URL: 'postgresql://user:pass@localhost/db',
        JWT_SECRET: 'too-short',
      }),
    ).toThrow(/JWT_SECRET/);

    expect(() =>
      parseEnv({
        DATABASE_URL: 'postgresql://user:pass@localhost/db',
      }),
    ).toThrow(/JWT_SECRET/);
  });

  it('rejects wildcard CORS in production', () => {
    expect(() =>
      parseEnv({
        NODE_ENV: 'production',
        DATABASE_URL: 'postgresql://user:pass@localhost/db',
        JWT_SECRET: TEST_SECRET,
        CORS_ORIGINS: '*',
      }),
    ).toThrow(/CORS_ORIGINS/);
  });
});

describe('password hashing and JWT helpers', () => {
  it('hashes passwords securely and verifies matches only', async () => {
    const hash = await hashPassword('S3curePass!2026', 6);
    expect(hash).not.toBe('S3curePass!2026');
    expect(hash.startsWith('$2')).toBe(true);
    expect(await verifyPassword('S3curePass!2026', hash)).toBe(true);
    expect(await verifyPassword('WrongPassword', hash)).toBe(false);
  });

  it('signs and verifies access tokens and rejects tampered or wrong-issuer tokens', () => {
    const token = signAccessToken({ userId: 'usr_123', isEvalUser: false }, TEST_SECRET, '1h');
    const claims = verifyAccessToken(token, TEST_SECRET);
    expect(claims).toEqual({ sub: 'usr_123', typ: 'access', isEvalUser: false });

    expect(() => verifyAccessToken(token, `${TEST_SECRET}-wrong`)).toThrow();
    expect(() => verifyAccessToken('not-a-jwt', TEST_SECRET)).toThrow();

    const wrongIssuer = jwt.sign(
      { sub: 'usr_123', typ: 'access', isEvalUser: false },
      TEST_SECRET,
      { algorithm: 'HS256', issuer: 'attacker', audience: 'twiggy-genie-clients' },
    );
    expect(() => verifyAccessToken(wrongIssuer, TEST_SECRET)).toThrow();

    const expired = signAccessToken({ userId: 'usr_123', isEvalUser: false }, TEST_SECRET, '-10s');
    expect(() => verifyAccessToken(expired, TEST_SECRET)).toThrow(/expired/i);
  });
});

describe('schema validation and allergen normalization', () => {
  it('normalizes allergen aliases without dropping restrictions', () => {
    expect(normalizeAllergen('peanuts')).toBe('peanut');
    expect(normalizeAllergen('Groundnuts')).toBe('peanut');
    expect(normalizeAllergen('tree nuts')).toBe('tree_nut');
    expect(normalizeAllergen('eggs')).toBe('egg');
    expect(normalizeAllergen('prawns')).toBe('shellfish');
    expect(normalizeAllergen('milk')).toBe('dairy');
    expect(normalizeAllergen('unknown_substance')).toBeNull();

    const parsed = evalTokenRequestSchema.parse({
      diet: 'VEG',
      allergens: ['peanuts', 'peanut', 'tree nuts'],
      city: 'hyderabad',
      budget: 500,
    });
    expect(parsed).toEqual({
      diet: 'veg',
      allergens: ['peanut', 'tree_nut'],
      city: 'Hyderabad',
      budget: 500,
    });
  });

  it('rejects invalid diet, city, budget, and unknown fields like userId', () => {
    expect(
      evalTokenRequestSchema.safeParse({
        diet: 'keto',
        allergens: [],
        city: 'Hyderabad',
        budget: 500,
      }).success,
    ).toBe(false);

    expect(
      evalTokenRequestSchema.safeParse({
        diet: 'veg',
        allergens: [],
        city: 'Atlantis',
        budget: 500,
      }).success,
    ).toBe(false);

    expect(
      evalTokenRequestSchema.safeParse({
        diet: 'veg',
        allergens: [],
        city: 'Pune',
        budget: -100,
      }).success,
    ).toBe(false);

    expect(
      updateProfileSchema.safeParse({
        userId: 'other-user-id',
        diet: 'jain',
      }).success,
    ).toBe(false);

    expect(
      signupSchema.safeParse({
        email: 'bad-email',
        password: 'short',
      }).success,
    ).toBe(false);
  });
});

describe('log redaction', () => {
  it('redacts sensitive keys and Bearer tokens recursively', () => {
    const redacted = redactValue({
      email: 'alice@example.com',
      password: 'plaintext-password',
      nested: {
        token: 'secret-jwt',
        authorization: 'Bearer eyJhbGciOiJIUzI1NiJ9.payload.sig',
      },
      message: 'Header was Bearer abc.def.ghi',
    });

    expect(redacted).toEqual({
      email: 'alice@example.com',
      password: '[REDACTED]',
      nested: {
        token: '[REDACTED]',
        authorization: '[REDACTED]',
      },
      message: 'Header was Bearer [REDACTED]',
    });
  });
});
