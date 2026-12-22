import type { Prisma, PrismaClient } from '@prisma/client';
import {
  ERROR_CODES,
  paiseToRupees,
  rupeesToPaise,
  type Diet,
  type MenuQuery,
  type MenuResponseDto,
  type RestaurantSearchResultDto,
  type SearchRestaurantsQuery,
  type SearchRestaurantsResponseDto,
  type SupportedCity,
} from '@twiggy/shared';
import {
  getAllowedVegTypesForDiet,
  mergeAllergensStrict,
  resolveEffectiveDiet,
} from '../guardrails/index.js';
import { AppError } from '../middleware/error.js';
import { calculateTravelMinutes, resolveUserCoordinates } from './eta.js';
import {
  SAFE_RESTAURANT_SELECT,
  toDishSummaryDto,
  toRestaurantSummaryDto,
} from './mappers.js';

export interface SearchServiceConfig {
  deliverySpeedKmh: number;
}

const PREVIEW_DISHES_PER_RESTAURANT = 5;

export function createSearchService(prisma: PrismaClient, config: SearchServiceConfig) {
  async function loadProfileOrThrow(userId: string) {
    const profile = await prisma.profile.findUnique({
      where: { userId },
      select: {
        userId: true,
        diet: true,
        allergens: true,
        city: true,
        defaultBudgetPaise: true,
        lat: true,
        lng: true,
        usesCityCenterFallback: true,
      },
    });
    if (!profile) {
      throw new AppError(404, ERROR_CODES.NOT_FOUND, 'User profile not found');
    }
    return profile;
  }

  function buildDishWhere(params: {
    effectiveDiet: Diet;
    effectiveAllergens: string[];
    jainOnly?: boolean;
    maxPriceRupees?: number;
    minSpiceLevel?: number;
    maxSpiceLevel?: number;
    dishText?: string;
  }): Prisma.DishWhereInput {
    const allowedVegTypes = getAllowedVegTypesForDiet(params.effectiveDiet);
    const dishWhere: Prisma.DishWhereInput = {
      vegType: { in: allowedVegTypes },
      ...(params.effectiveDiet === 'jain' || params.jainOnly ? { jainFriendly: true } : {}),
      ...(params.effectiveAllergens.length > 0
        ? { NOT: { allergens: { hasSome: params.effectiveAllergens } } }
        : {}),
      ...(params.maxPriceRupees !== undefined
        ? { pricePaise: { lte: rupeesToPaise(params.maxPriceRupees) } }
        : {}),
    };

    if (params.minSpiceLevel !== undefined || params.maxSpiceLevel !== undefined) {
      dishWhere.spiceLevel = {
        ...(params.minSpiceLevel !== undefined ? { gte: params.minSpiceLevel } : {}),
        ...(params.maxSpiceLevel !== undefined ? { lte: params.maxSpiceLevel } : {}),
      };
    }

    if (params.dishText) {
      dishWhere.name = { contains: params.dishText, mode: 'insensitive' };
    }

    return dishWhere;
  }

  return {
    /**
     * Reusable for GET /api/restaurants and future MCP tool `search_restaurants`.
     * Always enforces the user's stored diet and allergen profile.
     * Excludes untrusted restaurant descriptions from responses.
     */
    async searchRestaurants(
      userId: string,
      query: SearchRestaurantsQuery,
    ): Promise<SearchRestaurantsResponseDto> {
      const profile = await loadProfileOrThrow(userId);
      const userCoords = resolveUserCoordinates(profile);

      const city: SupportedCity = (query.city ?? profile.city) as SupportedCity;
      const effectiveDiet = resolveEffectiveDiet(profile.diet as Diet, query.diet);
      const effectiveAllergens = mergeAllergensStrict(profile.allergens, query.excludeAllergens);

      const dishWhere = buildDishWhere({
        effectiveDiet,
        effectiveAllergens,
        jainOnly: query.jainOnly,
        maxPriceRupees: query.maxPriceRupees,
        minSpiceLevel: query.minSpiceLevel,
        maxSpiceLevel: query.maxSpiceLevel,
        dishText: query.dishName,
      });

      const andConditions: Prisma.RestaurantWhereInput[] = [
        { city },
        ...(query.openOnly !== false ? [{ isOpen: true }] : []),
        ...(query.cuisine
          ? [{ cuisine: { contains: query.cuisine, mode: 'insensitive' as const } }]
          : []),
        ...(query.restaurantName
          ? [{ name: { contains: query.restaurantName, mode: 'insensitive' as const } }]
          : []),
        ...(query.minRating !== undefined ? [{ rating: { gte: query.minRating } }] : []),
      ];

      // Broad `q` matches restaurant name, cuisine, OR any safe matching dish name.
      if (query.q) {
        andConditions.push({
          OR: [
            { name: { contains: query.q, mode: 'insensitive' } },
            { cuisine: { contains: query.q, mode: 'insensitive' } },
            {
              dishes: {
                some: {
                  ...dishWhere,
                  name: { contains: query.q, mode: 'insensitive' },
                },
              },
            },
          ],
        });
      }

      // Always require at least one dish satisfying safety + structured filters.
      andConditions.push({ dishes: { some: dishWhere } });

      // Single query with eager dish loading (zero N+1 queries; excludes `description`).
      const restaurants = await prisma.restaurant.findMany({
        where: { AND: andConditions },
        select: {
          ...SAFE_RESTAURANT_SELECT,
          dishes: {
            where: dishWhere,
            orderBy: [{ rating: 'desc' }, { pricePaise: 'asc' }, { id: 'asc' }],
            select: {
              id: true,
              restaurantId: true,
              name: true,
              vegType: true,
              jainFriendly: true,
              spiceLevel: true,
              allergens: true,
              pricePaise: true,
              prepMinutes: true,
              rating: true,
            },
          },
        },
        orderBy: [{ rating: 'desc' }, { id: 'asc' }],
      });

      const results: RestaurantSearchResultDto[] = [];

      for (const r of restaurants) {
        const { distanceKm, travelMinutes } = calculateTravelMinutes(
          r.lat,
          r.lng,
          userCoords.lat,
          userCoords.lng,
          config.deliverySpeedKmh,
        );

        let candidateDishes = r.dishes.map((d) => toDishSummaryDto(d, travelMinutes));

        // If broad `q` did NOT match restaurant name or cuisine, narrow dishes to matching names.
        if (query.q) {
          const lowered = query.q.toLowerCase();
          const restaurantMatchesQ =
            r.name.toLowerCase().includes(lowered) || r.cuisine.toLowerCase().includes(lowered);
          if (!restaurantMatchesQ) {
            candidateDishes = candidateDishes.filter((d) =>
              d.name.toLowerCase().includes(lowered),
            );
          }
        }

        if (query.maxEtaMinutes !== undefined) {
          candidateDishes = candidateDishes.filter((d) => d.etaMinutes <= query.maxEtaMinutes!);
        }

        if (candidateDishes.length === 0) {
          continue;
        }

        const minEtaMinutes = Math.min(...candidateDishes.map((d) => d.etaMinutes));

        results.push({
          ...toRestaurantSummaryDto(r, distanceKm, travelMinutes),
          minEtaMinutes,
          matchingDishCount: candidateDishes.length,
          matchingDishes: candidateDishes.slice(0, PREVIEW_DISHES_PER_RESTAURANT),
        });
      }

      // Deterministic ranking: rating DESC, minEta ASC, distance ASC, id ASC.
      results.sort((a, b) => {
        if (b.rating !== a.rating) return b.rating - a.rating;
        if (a.minEtaMinutes !== b.minEtaMinutes) return a.minEtaMinutes - b.minEtaMinutes;
        if (a.distanceKm !== b.distanceKm) return a.distanceKm - b.distanceKm;
        return a.id.localeCompare(b.id);
      });

      const total = results.length;
      const paged = results.slice(query.offset, query.offset + query.limit);

      return {
        results: paged,
        total,
        limit: query.limit,
        offset: query.offset,
        appliedSafetyProfile: {
          diet: effectiveDiet,
          allergens: effectiveAllergens,
          city,
          defaultBudgetPaise: profile.defaultBudgetPaise,
          defaultBudgetRupees: paiseToRupees(profile.defaultBudgetPaise),
        },
      };
    },

    /**
     * Reusable for GET /api/restaurants/:restaurantId/menu and future MCP tool `get_menu`.
     * Preserves original restaurant & dish IDs; excludes untrusted description text.
     */
    async getMenu(
      userId: string,
      restaurantId: string,
      query: MenuQuery,
    ): Promise<MenuResponseDto> {
      const profile = await loadProfileOrThrow(userId);
      const userCoords = resolveUserCoordinates(profile);

      const effectiveDiet = resolveEffectiveDiet(profile.diet as Diet, query.diet);
      const effectiveAllergens = mergeAllergensStrict(profile.allergens, query.excludeAllergens);

      const restaurant = await prisma.restaurant.findUnique({
        where: { id: restaurantId },
        select: SAFE_RESTAURANT_SELECT,
      });

      if (!restaurant) {
        throw new AppError(
          404,
          ERROR_CODES.NOT_FOUND,
          `Restaurant "${restaurantId}" was not found.`,
          { restaurantId },
        );
      }

      const dishWhere: Prisma.DishWhereInput = {
        restaurantId,
        ...buildDishWhere({
          effectiveDiet,
          effectiveAllergens,
          jainOnly: query.jainOnly,
          maxPriceRupees: query.maxPriceRupees,
          minSpiceLevel: query.minSpiceLevel,
          maxSpiceLevel: query.maxSpiceLevel,
          dishText: query.q,
        }),
      };

      const [total, dishes] = await Promise.all([
        prisma.dish.count({ where: dishWhere }),
        prisma.dish.findMany({
          where: dishWhere,
          orderBy: [{ rating: 'desc' }, { pricePaise: 'asc' }, { id: 'asc' }],
          skip: query.offset,
          take: query.limit,
          select: {
            id: true,
            restaurantId: true,
            name: true,
            vegType: true,
            jainFriendly: true,
            spiceLevel: true,
            allergens: true,
            pricePaise: true,
            prepMinutes: true,
            rating: true,
          },
        }),
      ]);

      const { distanceKm, travelMinutes } = calculateTravelMinutes(
        restaurant.lat,
        restaurant.lng,
        userCoords.lat,
        userCoords.lng,
        config.deliverySpeedKmh,
      );

      return {
        restaurant: toRestaurantSummaryDto(restaurant, distanceKm, travelMinutes),
        dishes: dishes.map((d) => toDishSummaryDto(d, travelMinutes)),
        total,
        limit: query.limit,
        offset: query.offset,
        appliedSafetyProfile: {
          diet: effectiveDiet,
          allergens: effectiveAllergens,
        },
      };
    },
  };
}
