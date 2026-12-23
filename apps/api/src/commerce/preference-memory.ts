import type { PrismaClient } from '@prisma/client';
import {
  DEFAULT_DELIVERY_FEE_PAISE,
  paiseToRupees,
  type Allergen,
  type Diet,
  type FoodRecommendationDto,
  type VegType,
} from '@twiggy/shared';
import {
  assertAllergenSafe,
  assertDietCompatible,
  mergeAllergensStrict,
  resolveEffectiveDiet,
} from '../guardrails/index.js';
import { calculateTravelMinutes, resolveUserCoordinates } from './eta.js';
import { SAFE_RESTAURANT_SELECT } from './mappers.js';

export interface PreferenceMemoryItem {
  dishId: string;
  dishName: string;
  restaurantId: string;
  restaurantName: string;
  cuisine: string;
  orderCount: number;
  lastOrderedAt: string;
  priceRupees: number;
  eligibleNow: boolean;
  blockedReason: string | null;
  recommendation: FoodRecommendationDto | null;
}

export interface PreferenceMemoryResult {
  totalPastOrders: number;
  favoriteRestaurant: {
    id: string;
    name: string;
    cuisine: string;
    orderCount: number;
    isOpen: boolean;
  } | null;
  usualItems: PreferenceMemoryItem[];
  eligibleRecommendations: FoodRecommendationDto[];
  appliedSafetyProfile: {
    diet: Diet;
    allergens: Allergen[];
    effectiveBudgetRupees: number;
  };
}

/**
 * Lightweight past-order preference memory (G2) using real authenticated order history.
 * Revalidates EVERY past dish against current diet, allergens, budget, and restaurant
 * availability. Never automatically places previous orders.
 */
export async function getPreferenceMemory(params: {
  prisma: PrismaClient;
  userId: string;
  deliverySpeedKmh: number;
  conversationId?: string;
}): Promise<PreferenceMemoryResult> {
  const { prisma, userId, deliverySpeedKmh, conversationId } = params;

  const [profile, orders] = await Promise.all([
    prisma.profile.findUnique({
      where: { userId },
      select: {
        diet: true,
        allergens: true,
        city: true,
        defaultBudgetPaise: true,
        lat: true,
        lng: true,
        usesCityCenterFallback: true,
      },
    }),
    prisma.order.findMany({
      where: {
        userId,
        status: { not: 'CANCELLED' },
      },
      orderBy: { placedAt: 'desc' },
      take: 30,
      select: {
        id: true,
        placedAt: true,
        restaurantId: true,
        restaurant: { select: SAFE_RESTAURANT_SELECT },
        items: {
          select: {
            dishId: true,
            quantity: true,
          },
        },
      },
    }),
  ]);

  let effectiveDiet: Diet = (profile?.diet as Diet | undefined) ?? 'veg';
  let effectiveAllergens: Allergen[] = (profile?.allergens as Allergen[] | undefined) ?? [];
  let effectiveBudgetPaise = profile?.defaultBudgetPaise ?? 50_000;

  if (conversationId) {
    const conv = await prisma.conversation.findFirst({
      where: { id: conversationId, userId },
      select: { activeDiet: true, activeAllergens: true, activeBudgetPaise: true },
    });
    if (conv) {
      if (conv.activeDiet) {
        effectiveDiet = resolveEffectiveDiet(effectiveDiet, conv.activeDiet as Diet);
      }
      if (conv.activeAllergens.length > 0) {
        effectiveAllergens = mergeAllergensStrict(effectiveAllergens, conv.activeAllergens);
      }
      if (conv.activeBudgetPaise !== null && conv.activeBudgetPaise < effectiveBudgetPaise) {
        effectiveBudgetPaise = conv.activeBudgetPaise;
      }
    }
  }

  if (orders.length === 0 || !profile) {
    return {
      totalPastOrders: 0,
      favoriteRestaurant: null,
      usualItems: [],
      eligibleRecommendations: [],
      appliedSafetyProfile: {
        diet: effectiveDiet,
        allergens: effectiveAllergens,
        effectiveBudgetRupees: paiseToRupees(effectiveBudgetPaise),
      },
    };
  }

  const restCounts = new Map<
    string,
    { id: string; name: string; cuisine: string; orderCount: number; isOpen: boolean }
  >();
  const dishStats = new Map<string, { orderCount: number; lastOrderedAt: Date }>();

  for (const order of orders) {
    const prevR = restCounts.get(order.restaurant.id);
    if (prevR) {
      prevR.orderCount += 1;
    } else {
      restCounts.set(order.restaurant.id, {
        id: order.restaurant.id,
        name: order.restaurant.name,
        cuisine: order.restaurant.cuisine,
        orderCount: 1,
        isOpen: order.restaurant.isOpen,
      });
    }
    for (const item of order.items) {
      const prevD = dishStats.get(item.dishId);
      if (prevD) {
        prevD.orderCount += item.quantity;
        if (order.placedAt > prevD.lastOrderedAt) prevD.lastOrderedAt = order.placedAt;
      } else {
        dishStats.set(item.dishId, {
          orderCount: item.quantity,
          lastOrderedAt: order.placedAt,
        });
      }
    }
  }

  const favoriteRestaurant =
    Array.from(restCounts.values()).sort((a, b) => b.orderCount - a.orderCount)[0] ?? null;

  const topDishIds = Array.from(dishStats.entries())
    .sort((a, b) => b[1].orderCount - a[1].orderCount || b[1].lastOrderedAt.getTime() - a[1].lastOrderedAt.getTime())
    .slice(0, 6)
    .map(([dishId]) => dishId);

  const liveDishes = await prisma.dish.findMany({
    where: { id: { in: topDishIds } },
    include: { restaurant: { select: SAFE_RESTAURANT_SELECT } },
  });
  const liveById = new Map(liveDishes.map((d) => [d.id, d]));
  const userCoords = resolveUserCoordinates(profile);

  const usualItems: PreferenceMemoryItem[] = [];
  const eligibleRecommendations: FoodRecommendationDto[] = [];

  for (const dishId of topDishIds) {
    const dish = liveById.get(dishId);
    const stat = dishStats.get(dishId);
    if (!dish || !stat) continue;

    let blockedReason: string | null = null;
    if (!dish.restaurant.isOpen) {
      blockedReason = 'Restaurant is currently closed';
    } else {
      try {
        assertDietCompatible(dish, effectiveDiet);
        assertAllergenSafe(dish, effectiveAllergens);
      } catch (err) {
        blockedReason = err instanceof Error ? err.message : 'Conflicts with current dietary safety rules';
      }
    }
    if (!blockedReason && dish.pricePaise + DEFAULT_DELIVERY_FEE_PAISE > effectiveBudgetPaise) {
      blockedReason = `Exceeds your active budget of ₹${paiseToRupees(effectiveBudgetPaise)}`;
    }

    const { travelMinutes } = calculateTravelMinutes(
      dish.restaurant.lat,
      dish.restaurant.lng,
      userCoords.lat,
      userCoords.lng,
      deliverySpeedKmh,
    );
    const rec: FoodRecommendationDto | null = blockedReason
      ? null
      : {
          dishId: dish.id,
          dishName: dish.name,
          restaurantId: dish.restaurant.id,
          restaurantName: dish.restaurant.name,
          cuisine: dish.restaurant.cuisine,
          priceRupees: paiseToRupees(dish.pricePaise),
          rating: dish.rating,
          vegType: dish.vegType as VegType,
          jainFriendly: dish.jainFriendly,
          spiceLevel: dish.spiceLevel,
          allergens: dish.allergens as Allergen[],
          etaMinutes: dish.prepMinutes + travelMinutes,
        };

    if (rec) eligibleRecommendations.push(rec);

    usualItems.push({
      dishId: dish.id,
      dishName: dish.name,
      restaurantId: dish.restaurant.id,
      restaurantName: dish.restaurant.name,
      cuisine: dish.restaurant.cuisine,
      orderCount: stat.orderCount,
      lastOrderedAt: stat.lastOrderedAt.toISOString(),
      priceRupees: paiseToRupees(dish.pricePaise),
      eligibleNow: blockedReason === null,
      blockedReason,
      recommendation: rec,
    });
  }

  return {
    totalPastOrders: orders.length,
    favoriteRestaurant,
    usualItems,
    eligibleRecommendations,
    appliedSafetyProfile: {
      diet: effectiveDiet,
      allergens: effectiveAllergens,
      effectiveBudgetRupees: paiseToRupees(effectiveBudgetPaise),
    },
  };
}
