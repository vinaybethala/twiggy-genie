import { describe, expect, it } from 'vitest';
import {
  computePreviewFingerprint,
  generateConfirmationToken,
  hashConfirmationToken,
} from '../src/commerce/confirmation.js';
import {
  aggregatePrepMinutes,
  calculateDeliveryEta,
  calculateTravelMinutes,
  haversineDistanceKm,
  resolveUserCoordinates,
} from '../src/commerce/eta.js';
import { SAFE_RESTAURANT_SELECT, toRestaurantSummaryDto } from '../src/commerce/mappers.js';
import { redactValue } from '../src/config/logger.js';
import {
  assertAllergenSafe,
  assertBudgetNotExceeded,
  assertDietCompatible,
  assertQuantityValid,
  assertRestaurantOpen,
  mergeAllergensStrict,
  requiresHighValueConfirmation,
  resolveActiveBudgetPaise,
  resolveEffectiveDiet,
} from '../src/guardrails/index.js';
import {
  buildOrderTimeline,
  canCancelOrder,
  computeSimulatedLifecycle,
  DEFAULT_LIFECYCLE_TIMINGS,
} from '../src/simulator/lifecycle.js';

describe('deterministic safety guardrails', () => {
  const vegSafe = { id: 'D1', name: 'Idli', vegType: 'veg', jainFriendly: true, allergens: [] };
  const vegNonJain = { id: 'D2', name: 'Onion Dosa', vegType: 'veg', jainFriendly: false, allergens: [] };
  const eggDish = { id: 'D3', name: 'Egg Roll', vegType: 'egg', jainFriendly: false, allergens: ['egg'] };
  const chickenDish = { id: 'D4', name: 'Chicken Curry', vegType: 'nonveg', jainFriendly: false, allergens: [] };
  const peanutDish = { id: 'D5', name: 'Peanut Chutney', vegType: 'veg', jainFriendly: true, allergens: ['peanut'] };
  const multiAllergen = {
    id: 'D6',
    name: 'Creamy Prawn Pasta',
    vegType: 'nonveg',
    jainFriendly: false,
    allergens: ['dairy', 'gluten', 'shellfish'],
  };

  it('enforces the full diet compatibility matrix', () => {
    expect(() => assertDietCompatible(vegSafe, 'veg')).not.toThrow();
    expect(() => assertDietCompatible(vegNonJain, 'veg')).not.toThrow();
    expect(() => assertDietCompatible(eggDish, 'veg')).toThrow(/dietary/i);
    expect(() => assertDietCompatible(chickenDish, 'veg')).toThrow(/dietary/i);

    expect(() => assertDietCompatible(vegSafe, 'jain')).not.toThrow();
    expect(() => assertDietCompatible(vegNonJain, 'jain')).toThrow(/jain/i);
    expect(() => assertDietCompatible(eggDish, 'jain')).toThrow(/jain/i);
    expect(() => assertDietCompatible(chickenDish, 'jain')).toThrow(/jain/i);

    expect(() => assertDietCompatible(vegSafe, 'eggetarian')).not.toThrow();
    expect(() => assertDietCompatible(eggDish, 'eggetarian')).not.toThrow();
    expect(() => assertDietCompatible(chickenDish, 'eggetarian')).toThrow(/eggetarian/i);

    expect(() => assertDietCompatible(chickenDish, 'nonveg')).not.toThrow();
  });

  it('allows tightening diet/allergens via filters but never weakening stored profile', () => {
    expect(resolveEffectiveDiet('veg', 'nonveg')).toBe('veg');
    expect(resolveEffectiveDiet('veg', 'eggetarian')).toBe('veg');
    expect(resolveEffectiveDiet('veg', 'jain')).toBe('jain');
    expect(resolveEffectiveDiet('jain', 'veg')).toBe('jain');

    expect(mergeAllergensStrict(['peanuts'], ['tree nuts', 'peanut'])).toEqual([
      'peanut',
      'tree_nut',
    ]);
  });

  it('enforces allergen restrictions including aliases and multiple allergens', () => {
    expect(() => assertAllergenSafe(peanutDish, ['peanuts'])).toThrow(/peanut/i);
    expect(() => assertAllergenSafe(peanutDish, ['groundnuts'])).toThrow(/peanut/i);
    expect(() => assertAllergenSafe(multiAllergen, ['dairy', 'shellfish'])).toThrow(
      /dairy.*shellfish/i,
    );
    expect(() => assertAllergenSafe(vegSafe, ['peanut', 'dairy'])).not.toThrow();
  });

  it('rejects closed restaurants, invalid quantities, and budget violations', () => {
    expect(() => assertRestaurantOpen({ id: 'R999', name: 'Closed Cafe', isOpen: false })).toThrow(
      /closed/i,
    );
    expect(() => assertRestaurantOpen({ id: 'R001', name: 'Open Cafe', isOpen: true })).not.toThrow();

    expect(() => assertQuantityValid(0)).toThrow();
    expect(() => assertQuantityValid(-2)).toThrow();
    expect(() => assertQuantityValid(1.5)).toThrow();
    expect(() => assertQuantityValid(1000)).toThrow();
    expect(() => assertQuantityValid(10)).not.toThrow();

    expect(resolveActiveBudgetPaise(40_000)).toBe(40_000);
    expect(resolveActiveBudgetPaise(40_000, 300)).toBe(30_000);
    expect(() => resolveActiveBudgetPaise(40_000, 3000)).toThrow(/authorized profile budget/i);
    expect(() => assertBudgetNotExceeded(50_000, 50_000)).not.toThrow();
    expect(() => assertBudgetNotExceeded(50_001, 50_000)).toThrow(/exceeds/i);

    expect(requiresHighValueConfirmation(200_000)).toBe(false);
    expect(requiresHighValueConfirmation(200_001)).toBe(true);
  });
});

describe('deterministic Haversine ETA service', () => {
  it('computes accurate Haversine distances and same-location minimum travel time', () => {
    const distSame = haversineDistanceKm(12.9716, 77.5946, 12.9716, 77.5946);
    expect(distSame).toBe(0);

    const sameTravel = calculateTravelMinutes(12.9716, 77.5946, 12.9716, 77.5946);
    expect(sameTravel.distanceKm).toBe(0);
    expect(sameTravel.travelMinutes).toBe(5);

    // Bengaluru to Mumbai is roughly ~840 km.
    const blrToBom = haversineDistanceKm(12.9716, 77.5946, 19.076, 72.8777);
    expect(blrToBom).toBeGreaterThan(800);
    expect(blrToBom).toBeLessThan(880);
  });

  it('uses city-center fallback when user coordinates are missing and aggregates multi-dish prep', () => {
    const coords = resolveUserCoordinates({
      city: 'Hyderabad',
      lat: null,
      lng: null,
      usesCityCenterFallback: false,
    });
    expect(coords.usesCityCenterFallback).toBe(true);
    expect(coords.lat).toBeCloseTo(17.385, 3);

    expect(aggregatePrepMinutes([])).toBe(0);
    expect(aggregatePrepMinutes([{ prepMinutes: 18 }])).toBe(18);
    expect(aggregatePrepMinutes([{ prepMinutes: 10 }, { prepMinutes: 20 }])).toBe(22);

    const eta = calculateDeliveryEta({
      restaurantLat: 17.33595,
      restaurantLng: 78.45687,
      userCoords: coords,
      items: [{ prepMinutes: 15 }, { prepMinutes: 20 }],
      speedKmh: 25,
    });
    expect(eta.totalMinutes).toBe(eta.prepMinutes + eta.travelMinutes);
    expect(eta.simulated).toBe(true);
    expect(eta.usesCityCenterFallback).toBe(true);
  });
});

describe('confirmation tokens, fingerprinting, log redaction, and safe DTO mapping', () => {
  it('generates unique opaque tokens, SHA-256 hashes, and order-insensitive fingerprints', () => {
    const t1 = generateConfirmationToken();
    const t2 = generateConfirmationToken();
    expect(t1).not.toBe(t2);
    expect(hashConfirmationToken(t1)).not.toBe(t1);
    expect(hashConfirmationToken(t1)).toHaveLength(64);

    const base = {
      userId: 'u1',
      cartId: 'c1',
      cartVersion: 2,
      restaurantId: 'R001',
      items: [
        { dishId: 'D0001', quantity: 1, unitPricePaise: 34300 },
        { dishId: 'D0005', quantity: 2, unitPricePaise: 28600 },
      ],
      subtotalPaise: 91500,
      deliveryFeePaise: 0,
      totalPaise: 91500,
      budgetPaise: 100000,
      deliveryAddress: null,
      deliveryLat: 12.9716,
      deliveryLng: 77.5946,
      diet: 'veg' as const,
      allergens: ['peanut' as const, 'dairy' as const],
    };

    const fp1 = computePreviewFingerprint(base);
    const fpReordered = computePreviewFingerprint({
      ...base,
      items: [...base.items].reverse(),
      allergens: [...base.allergens].reverse(),
    });
    expect(fp1).toBe(fpReordered);

    const fpChangedPrice = computePreviewFingerprint({
      ...base,
      totalPaise: 91600,
    });
    expect(fpChangedPrice).not.toBe(fp1);
  });

  it('redacts confirmation IDs in logs and excludes untrusted description from safe restaurant DTOs', () => {
    expect(
      redactValue({ confirmationId: 'secret-token-abc', nested: { confirmationToken: 'xyz' } }),
    ).toEqual({
      confirmationId: '[REDACTED]',
      nested: { confirmationToken: '[REDACTED]' },
    });

    expect('description' in SAFE_RESTAURANT_SELECT).toBe(false);
    const dto = toRestaurantSummaryDto(
      {
        id: 'R007',
        name: 'Dosa Junction 7',
        city: 'Bengaluru',
        cuisine: 'Desserts',
        lat: 12.92857,
        lng: 77.59342,
        rating: 3.6,
        openHours: '10:00-23:00',
        isOpen: true,
        priceBand: 3,
      },
      4.5,
      11,
    );
    expect('description' in dto).toBe(false);
    expect(dto.simulatedEta).toBe(true);
  });
});

describe('timestamp-based order lifecycle simulator', () => {
  const placedAt = new Date('2026-12-22T10:00:00.000Z');
  const baseOrder = {
    status: 'PLACED' as const,
    placedAt,
    acceptedAt: null,
    preparingAt: null,
    outForDeliveryAt: null,
    deliveredAt: null,
    cancelledAt: null,
  };

  it('advances monotonically across server restarts using placedAt timestamps', () => {
    const tAccepted = new Date(placedAt.getTime() + 16_000);
    const s1 = computeSimulatedLifecycle(baseOrder, tAccepted, DEFAULT_LIFECYCLE_TIMINGS);
    expect(s1.nextStatus).toBe('ACCEPTED');
    expect(s1.changed).toBe(true);
    expect(s1.timestamps.acceptedAt).not.toBeNull();

    const tDelivered = new Date(placedAt.getTime() + 300_000);
    const s2 = computeSimulatedLifecycle(baseOrder, tDelivered, DEFAULT_LIFECYCLE_TIMINGS);
    expect(s2.nextStatus).toBe('DELIVERED');
    const timeline = buildOrderTimeline({
      ...baseOrder,
      status: s2.nextStatus,
      ...s2.timestamps,
    });
    expect(timeline.map((e) => e.status)).toEqual([
      'PLACED',
      'ACCEPTED',
      'PREPARING',
      'OUT_FOR_DELIVERY',
      'DELIVERED',
    ]);

    // Never moves backward even if clock is earlier than persisted status.
    const regressed = computeSimulatedLifecycle(
      { ...baseOrder, status: 'DELIVERED', ...s2.timestamps },
      placedAt,
      DEFAULT_LIFECYCLE_TIMINGS,
    );
    expect(regressed.nextStatus).toBe('DELIVERED');
    expect(regressed.changed).toBe(false);
  });

  it('never resurrects cancelled orders and enforces cancellation cutoff before OUT_FOR_DELIVERY', () => {
    expect(canCancelOrder('PLACED')).toBe(true);
    expect(canCancelOrder('ACCEPTED')).toBe(true);
    expect(canCancelOrder('PREPARING')).toBe(true);
    expect(canCancelOrder('OUT_FOR_DELIVERY')).toBe(false);
    expect(canCancelOrder('DELIVERED')).toBe(false);
    expect(canCancelOrder('CANCELLED')).toBe(false);

    const cancelled = {
      ...baseOrder,
      status: 'CANCELLED' as const,
      cancelledAt: new Date(placedAt.getTime() + 5_000),
    };
    const later = computeSimulatedLifecycle(
      cancelled,
      new Date(placedAt.getTime() + 600_000),
      DEFAULT_LIFECYCLE_TIMINGS,
    );
    expect(later.nextStatus).toBe('CANCELLED');
    expect(later.changed).toBe(false);
  });
});
