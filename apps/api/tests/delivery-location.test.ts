import type { PrismaClient } from '@prisma/client';
import { CITY_CENTERS } from '@twiggy/shared';
import { describe, expect, it, vi } from 'vitest';
import { createAuthService } from '../src/auth/service.js';
import { computePreviewFingerprint } from '../src/commerce/confirmation.js';
import { calculateDeliveryEta, resolveUserCoordinates } from '../src/commerce/eta.js';
import type { AppEnv } from '../src/config/env.js';

const ENV: AppEnv = {
  NODE_ENV: 'test',
  PORT: 4000,
  DATABASE_URL: 'postgresql://unused:unused@localhost:5432/unused',
  JWT_SECRET: 'delivery-location-test-secret-key-min-32-chars',
  JWT_EXPIRES_IN: '1h',
  BCRYPT_ROUNDS: 4,
  corsOrigins: ['http://localhost:3000'],
  RATE_LIMIT_WINDOW_MS: 60_000,
  RATE_LIMIT_AUTH_MAX: 60,
  RATE_LIMIT_EVAL_TOKEN_MAX: 120,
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

function makeProfilePrisma(initial: Record<string, unknown>) {
  let profile = { ...initial };
  const conversationUpdateMany = vi.fn(async () => ({ count: 1 }));
  const prisma = {
    profile: {
      findUnique: async ({ where }: { where: { userId: string } }) =>
        where.userId === profile.userId ? { ...profile } : null,
      update: async ({ where, data }: { where: { userId: string }; data: Record<string, unknown> }) => {
        if (where.userId !== profile.userId) throw new Error('cross-user write blocked');
        profile = { ...profile, ...data, updatedAt: new Date() };
        return { ...profile };
      },
    },
    conversation: {
      updateMany: conversationUpdateMany,
    },
    user: {
      update: async () => ({}),
      create: async ({ data }: { data: Record<string, unknown> }) => ({
        id: 'eval_usr_1',
        isEvalUser: true,
        _captured: data,
      }),
    },
    $transaction: async <T>(fn: (tx: PrismaClient) => Promise<T>) =>
      fn(prisma as unknown as PrismaClient),
  } as unknown as PrismaClient;
  return { prisma, getProfile: () => profile, conversationUpdateMany };
}

describe('delivery location, coordinates, ETA, and stale preview invalidation', () => {
  const now = new Date('2026-12-26T05:00:00.000Z');

  it('resets custom coordinates to the new city center when city changes and invalidates pending previews', async () => {
    const { prisma, conversationUpdateMany } = makeProfilePrisma({
      id: 'prof_1',
      userId: 'usr_a',
      diet: 'veg',
      allergens: ['peanut'],
      city: 'Bengaluru',
      address: 'Home: Indiranagar - 560038',
      defaultBudgetPaise: 50_000,
      lat: 12.9784,
      lng: 77.6408,
      usesCityCenterFallback: false,
      createdAt: now,
      updatedAt: now,
    });
    const authService = createAuthService(ENV, prisma);

    const updated = await authService.updateProfile('usr_a', {
      city: 'Mumbai',
      address: 'Campus: Powai - 400076',
    });

    expect(updated.city).toBe('Mumbai');
    expect(updated.address).toBe('Campus: Powai - 400076');
    expect(updated.usesCityCenterFallback).toBe(true);
    expect(updated.lat).toBe(CITY_CENTERS.Mumbai.lat);
    expect(updated.lng).toBe(CITY_CENTERS.Mumbai.lng);
    expect(conversationUpdateMany).toHaveBeenCalledTimes(1);

    // Cross-user update MUST be rejected (profile lookup scoped strictly to userId).
    await expect(authService.updateProfile('usr_b', { city: 'Delhi' })).rejects.toThrow(
      /not found/i,
    );
  });

  it('falls back to city center when coordinates are cleared and changes ETA accurately', () => {
    const fallbackCoords = resolveUserCoordinates({
      city: 'Hyderabad',
      lat: null,
      lng: null,
      usesCityCenterFallback: true,
    });
    expect(fallbackCoords.usesCityCenterFallback).toBe(true);
    expect(fallbackCoords.lat).toBe(CITY_CENTERS.Hyderabad.lat);

    const nearEta = calculateDeliveryEta({
      restaurantLat: 17.386,
      restaurantLng: 78.487,
      userCoords: fallbackCoords,
      items: [{ prepMinutes: 15 }],
    });
    const farEta = calculateDeliveryEta({
      restaurantLat: 17.386,
      restaurantLng: 78.487,
      userCoords: { lat: 17.4486, lng: 78.3908, usesCityCenterFallback: false },
      items: [{ prepMinutes: 15 }],
    });

    expect(nearEta.simulated).toBe(true);
    expect(nearEta.usesCityCenterFallback).toBe(true);
    expect(farEta.usesCityCenterFallback).toBe(false);
    expect(farEta.distanceKm).toBeGreaterThan(nearEta.distanceKm);
    expect(farEta.totalMinutes).toBeGreaterThan(nearEta.totalMinutes);
  });

  it('changes previewFingerprint when deliveryAddress or coordinates change (stale preview rejection)', () => {
    const base = {
      userId: 'usr_a',
      cartId: 'cart_1',
      cartVersion: 2,
      restaurantId: 'R001',
      items: [{ dishId: 'D0001', quantity: 1, unitPricePaise: 18_000 }],
      subtotalPaise: 18_000,
      deliveryFeePaise: 0,
      totalPaise: 18_000,
      budgetPaise: 50_000,
      deliveryAddress: 'Home: Indiranagar - 560038',
      deliveryLat: 12.9716,
      deliveryLng: 77.5946,
      diet: 'veg' as const,
      allergens: ['peanut'] as const,
    };
    const fpBase = computePreviewFingerprint(base);
    const fpAddressChanged = computePreviewFingerprint({
      ...base,
      deliveryAddress: 'Office: Koramangala - 560034',
    });
    const fpCoordsChanged = computePreviewFingerprint({
      ...base,
      deliveryLat: 12.9352,
      deliveryLng: 77.6245,
    });

    expect(fpAddressChanged).not.toBe(fpBase);
    expect(fpCoordsChanged).not.toBe(fpBase);
  });

  it('keeps eval token flow compatible without requiring a physical address', async () => {
    let capturedCreate: Record<string, unknown> | null = null;
    const prisma = {
      user: {
        create: async ({ data }: { data: Record<string, unknown> }) => {
          capturedCreate = data;
          return { id: 'eval_1', isEvalUser: true };
        },
      },
    } as unknown as PrismaClient;

    const authService = createAuthService(ENV, prisma);
    const result = await authService.createEvalToken({
      diet: 'veg',
      allergens: ['peanut'],
      city: 'Chennai',
      budget: 500,
    });

    expect(typeof result.token).toBe('string');
    expect(result.token.length).toBeGreaterThan(20);
    const profileCreate = (
      (capturedCreate as { profile?: { create?: Record<string, unknown> } } | null)?.profile?.create
    );
    expect(profileCreate?.address).toBeNull();
    expect(profileCreate?.usesCityCenterFallback).toBe(true);
    expect(profileCreate?.lat).toBe(CITY_CENTERS.Chennai.lat);
    expect(profileCreate?.lng).toBe(CITY_CENTERS.Chennai.lng);
  });
});
