import type { PrismaClient } from '@prisma/client';
import {
  DEFAULT_DELIVERY_FEE_PAISE,
  paiseToRupees,
  type Allergen,
  type Diet,
  type FoodRecommendationDto,
  type MealPeriod,
  type SupportedCity,
  type TimeOfDaySuggestionsResponseDto,
} from '@twiggy/shared';
import { mergeAllergensStrict, resolveEffectiveDiet } from '../guardrails/index.js';
import type { createSearchService } from './search.service.js';

export interface MealPeriodSpec {
  mealPeriod: MealPeriod;
  label: string;
  timeRangeLabel: string;
  cuisines: string[];
}

/**
 * Deterministic meal-period mapping using ONLY cuisines verified in data/restaurants.json:
 * South Indian, Chinese, Biryani, Street Food, Healthy, Desserts, North Indian, Seafood.
 * Zero LLM calls used.
 */
export function resolveMealPeriod(hour: number, minute = 0): MealPeriodSpec {
  const totalMinutes = Math.max(0, Math.min(23, Math.floor(hour))) * 60 + Math.max(0, Math.min(59, Math.floor(minute)));

  if (totalMinutes >= 5 * 60 && totalMinutes < 11 * 60) {
    return {
      mealPeriod: 'breakfast',
      label: 'Breakfast picks',
      timeRangeLabel: '5:00 AM – 10:59 AM',
      cuisines: ['South Indian', 'Healthy'],
    };
  }
  if (totalMinutes >= 11 * 60 && totalMinutes < 16 * 60) {
    return {
      mealPeriod: 'lunch',
      label: 'Lunch picks',
      timeRangeLabel: '11:00 AM – 3:59 PM',
      cuisines: ['Biryani', 'North Indian', 'South Indian', 'Healthy'],
    };
  }
  if (totalMinutes >= 16 * 60 && totalMinutes < 19 * 60 + 30) {
    return {
      mealPeriod: 'evening_snacks',
      label: 'Evening snack picks',
      timeRangeLabel: '4:00 PM – 7:29 PM',
      cuisines: ['Street Food', 'Desserts', 'Chinese'],
    };
  }
  return {
    mealPeriod: 'dinner',
    label: 'Dinner picks',
    timeRangeLabel: '7:30 PM – 4:59 AM',
    cuisines: ['North Indian', 'Biryani', 'Chinese', 'Seafood'],
  };
}

export async function getTimeOfDaySuggestions(params: {
  prisma: PrismaClient;
  searchService: ReturnType<typeof createSearchService>;
  userId: string;
  hour: number;
  minute?: number;
  limit?: number;
  budgetRupees?: number;
  conversationId?: string;
}): Promise<TimeOfDaySuggestionsResponseDto> {
  const clampedHour = Math.max(0, Math.min(23, Math.floor(params.hour)));
  const clampedMinute = Math.max(0, Math.min(59, Math.floor(params.minute ?? 0)));
  const limit = Math.max(1, Math.min(8, Math.floor(params.limit ?? 4)));
  const spec = resolveMealPeriod(clampedHour, clampedMinute);

  const profile = await params.prisma.profile.findUnique({
    where: { userId: params.userId },
    select: {
      city: true,
      diet: true,
      allergens: true,
      defaultBudgetPaise: true,
    },
  });

  if (!profile) {
    return {
      mealPeriod: spec.mealPeriod,
      label: spec.label,
      timeRangeLabel: spec.timeRangeLabel,
      localHour: clampedHour,
      cuisines: spec.cuisines,
      results: [],
      appliedSafetyProfile: {
        city: 'Bengaluru',
        diet: 'veg',
        allergens: [],
        effectiveBudgetRupees: 500,
      },
    };
  }

  let effectiveDiet = profile.diet as Diet;
  let effectiveAllergens = profile.allergens as Allergen[];
  let effectiveBudgetPaise = profile.defaultBudgetPaise;

  if (params.conversationId) {
    const conv = await params.prisma.conversation.findFirst({
      where: { id: params.conversationId, userId: params.userId },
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

  if (params.budgetRupees !== undefined) {
    const reqPaise = Math.round(params.budgetRupees * 100);
    if (reqPaise > 0 && reqPaise < effectiveBudgetPaise) {
      effectiveBudgetPaise = reqPaise;
    }
  }

  const effectiveBudgetRupees = paiseToRupees(effectiveBudgetPaise);
  const maxDishPriceRupees = Math.max(
    1,
    Math.floor((effectiveBudgetPaise - DEFAULT_DELIVERY_FEE_PAISE) / 100),
  );

  // Fetch open restaurants matching meal-period cuisines in parallel using the exact
  // existing safe search service (respects city, diet, allergens, price, and open hours).
  const batches = await Promise.all(
    spec.cuisines.slice(0, 3).map((cuisine) =>
      params.searchService.searchRestaurants(params.userId, {
        cuisine,
        diet: effectiveDiet,
        excludeAllergens: effectiveAllergens,
        maxPriceRupees: maxDishPriceRupees,
        openOnly: true,
        limit: 2,
        offset: 0,
      }),
    ),
  );

  const seenDishes = new Set<string>();
  const recommendations: FoodRecommendationDto[] = [];

  for (const batch of batches) {
    for (const r of batch.results) {
      const dish = r.matchingDishes[0];
      if (!dish || seenDishes.has(dish.id)) continue;
      seenDishes.add(dish.id);
      recommendations.push({
        dishId: dish.id,
        dishName: dish.name,
        restaurantId: r.id,
        restaurantName: r.name,
        cuisine: r.cuisine,
        priceRupees: dish.priceRupees,
        rating: dish.rating,
        vegType: dish.vegType,
        jainFriendly: dish.jainFriendly,
        spiceLevel: dish.spiceLevel,
        allergens: dish.allergens,
        etaMinutes: dish.etaMinutes,
      });
      if (recommendations.length >= limit) break;
    }
    if (recommendations.length >= limit) break;
  }

  return {
    mealPeriod: spec.mealPeriod,
    label: spec.label,
    timeRangeLabel: spec.timeRangeLabel,
    localHour: clampedHour,
    cuisines: spec.cuisines,
    results: recommendations,
    appliedSafetyProfile: {
      city: profile.city as SupportedCity,
      diet: effectiveDiet,
      allergens: effectiveAllergens,
      effectiveBudgetRupees,
    },
  };
}
