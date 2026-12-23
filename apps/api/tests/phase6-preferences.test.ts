import type { PrismaClient } from '@prisma/client';
import { describe, expect, it } from 'vitest';
import { classifyDeterministicAction } from '../src/agent/intent-guards.js';
import { getPreferenceMemory } from '../src/commerce/preference-memory.js';

describe('Phase 6 — Past-order preference memory (G2)', () => {
  it('classifies English and Hinglish usual-order and favourite-restaurant queries', () => {
    expect(classifyDeterministicAction('What is my usual order?')).toBe('preference_memory');
    expect(classifyDeterministicAction('Suggest something I ordered previously')).toBe(
      'preference_memory',
    );
    expect(classifyDeterministicAction('Show my favourite restaurant')).toBe('preference_memory');
    expect(classifyDeterministicAction('Mera favourite restaurant dikhao')).toBe(
      'preference_memory',
    );
  });

  it('revalidates past dishes against current diet, allergens, budget, and open hours', async () => {
    const prisma = {
      profile: {
        findUnique: async () => ({
          diet: 'veg',
          allergens: ['peanut'],
          city: 'Bengaluru',
          defaultBudgetPaise: 30_000, // ₹300
          lat: 12.9716,
          lng: 77.5946,
          usesCityCenterFallback: true,
        }),
      },
      order: {
        findMany: async () => [
          {
            id: 'ord_1',
            placedAt: new Date('2026-12-20T12:00:00.000Z'),
            restaurantId: 'R001',
            restaurant: {
              id: 'R001',
              name: 'Spice House',
              cuisine: 'South Indian',
              isOpen: true,
              lat: 12.975,
              lng: 77.598,
            },
            items: [
              { dishId: 'D_SAFE', quantity: 2 },
              { dishId: 'D_PEANUT', quantity: 1 },
              { dishId: 'D_EXPENSIVE', quantity: 1 },
            ],
          },
          {
            id: 'ord_2',
            placedAt: new Date('2026-12-21T12:00:00.000Z'),
            restaurantId: 'R001',
            restaurant: {
              id: 'R001',
              name: 'Spice House',
              cuisine: 'South Indian',
              isOpen: true,
              lat: 12.975,
              lng: 77.598,
            },
            items: [{ dishId: 'D_SAFE', quantity: 1 }],
          },
        ],
      },
      dish: {
        findMany: async () => [
          {
            id: 'D_SAFE',
            name: 'Masala Dosa',
            vegType: 'veg',
            jainFriendly: false,
            spiceLevel: 2,
            allergens: [],
            pricePaise: 15_000,
            prepMinutes: 15,
            rating: 4.5,
            restaurant: {
              id: 'R001',
              name: 'Spice House',
              cuisine: 'South Indian',
              isOpen: true,
              lat: 12.975,
              lng: 77.598,
            },
          },
          {
            id: 'D_PEANUT',
            name: 'Peanut Chutney Idli',
            vegType: 'veg',
            jainFriendly: false,
            spiceLevel: 1,
            allergens: ['peanut'],
            pricePaise: 12_000,
            prepMinutes: 10,
            rating: 4.2,
            restaurant: {
              id: 'R001',
              name: 'Spice House',
              cuisine: 'South Indian',
              isOpen: true,
              lat: 12.975,
              lng: 77.598,
            },
          },
          {
            id: 'D_EXPENSIVE',
            name: 'Royal Feast Platter',
            vegType: 'veg',
            jainFriendly: false,
            spiceLevel: 2,
            allergens: [],
            pricePaise: 32_000,
            prepMinutes: 25,
            rating: 4.7,
            restaurant: {
              id: 'R001',
              name: 'Spice House',
              cuisine: 'South Indian',
              isOpen: true,
              lat: 12.975,
              lng: 77.598,
            },
          },
        ],
      },
    } as unknown as PrismaClient;

    const result = await getPreferenceMemory({
      prisma,
      userId: 'usr_1',
      deliverySpeedKmh: 25,
    });

    expect(result.totalPastOrders).toBe(2);
    expect(result.favoriteRestaurant?.id).toBe('R001');
    expect(result.favoriteRestaurant?.orderCount).toBe(2);
    expect(result.eligibleRecommendations.map((r) => r.dishId)).toEqual(['D_SAFE']);

    const peanutItem = result.usualItems.find((i) => i.dishId === 'D_PEANUT');
    expect(peanutItem?.eligibleNow).toBe(false);
    expect(peanutItem?.blockedReason).toMatch(/peanut/i);

    const expensiveItem = result.usualItems.find((i) => i.dishId === 'D_EXPENSIVE');
    expect(expensiveItem?.eligibleNow).toBe(false);
    expect(expensiveItem?.blockedReason).toMatch(/budget/i);
  });
});
