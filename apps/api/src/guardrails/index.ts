import {
  ERROR_CODES,
  HIGH_VALUE_CONFIRMATION_THRESHOLD_PAISE,
  MAX_ITEM_QUANTITY,
  normalizeAllergen,
  rupeesToPaise,
  type Allergen,
  type Diet,
  type VegType,
} from '@twiggy/shared';
import { AppError } from '../middleware/error.js';

export interface DishSafetyFields {
  id: string;
  name: string;
  vegType: VegType | string;
  jainFriendly: boolean;
  allergens: readonly string[];
}

export interface RestaurantSafetyFields {
  id: string;
  name: string;
  isOpen: boolean;
}

/**
 * Diet strictness ranking (higher = more restrictive).
 * jain is strictly a subset of veg, which is a subset of eggetarian,
 * which is a subset of nonveg.
 */
const DIET_STRICTNESS: Readonly<Record<Diet, number>> = {
  nonveg: 0,
  eggetarian: 1,
  veg: 2,
  jain: 3,
};

export function getAllowedVegTypesForDiet(diet: Diet): VegType[] {
  switch (diet) {
    case 'jain':
    case 'veg':
      return ['veg'];
    case 'eggetarian':
      return ['veg', 'egg'];
    case 'nonveg':
      return ['veg', 'egg', 'nonveg'];
  }
}

/**
 * Always preserves the user's stored safety diet. A request filter may tighten
 * the restriction (e.g. a veg user requesting jain), never weaken it (e.g. a
 * veg user requesting nonveg still stays veg).
 */
export function resolveEffectiveDiet(profileDiet: Diet, requestedDiet?: Diet): Diet {
  if (!requestedDiet) return profileDiet;
  return DIET_STRICTNESS[requestedDiet] >= DIET_STRICTNESS[profileDiet]
    ? requestedDiet
    : profileDiet;
}

export function isDishCompatibleWithDiet(dish: Pick<DishSafetyFields, 'vegType' | 'jainFriendly'>, diet: Diet): boolean {
  switch (diet) {
    case 'jain':
      return dish.vegType === 'veg' && dish.jainFriendly === true;
    case 'veg':
      return dish.vegType === 'veg';
    case 'eggetarian':
      return dish.vegType === 'veg' || dish.vegType === 'egg';
    case 'nonveg':
      return dish.vegType === 'veg' || dish.vegType === 'egg' || dish.vegType === 'nonveg';
  }
}

export function assertDietCompatible(dish: DishSafetyFields, diet: Diet): void {
  if (!isDishCompatibleWithDiet(dish, diet)) {
    throw new AppError(
      400,
      ERROR_CODES.DIET_VIOLATION,
      `Dish "${dish.name}" (${dish.id}) is not compatible with your ${diet} dietary profile.`,
      {
        dishId: dish.id,
        dishVegType: dish.vegType,
        dishJainFriendly: dish.jainFriendly,
        requiredDiet: diet,
      },
    );
  }
}

export function normalizeAllergenSet(allergens: readonly string[]): Allergen[] {
  const result = new Set<Allergen>();
  for (const raw of allergens) {
    const canonical = normalizeAllergen(raw);
    if (canonical) {
      result.add(canonical);
    } else {
      throw new AppError(
        400,
        ERROR_CODES.VALIDATION_ERROR,
        `Unsupported allergen identifier "${raw}".`,
      );
    }
  }
  return Array.from(result).sort();
}

/**
 * Union of stored profile allergens and any extra request-level exclusions.
 * Extra filters can only make allergen protection stricter, never weaker.
 */
export function mergeAllergensStrict(
  profileAllergens: readonly string[],
  extraAllergens?: readonly string[],
): Allergen[] {
  const merged = new Set<Allergen>();
  for (const a of normalizeAllergenSet(profileAllergens)) {
    merged.add(a);
  }
  if (extraAllergens && extraAllergens.length > 0) {
    for (const a of normalizeAllergenSet(extraAllergens)) {
      merged.add(a);
    }
  }
  return Array.from(merged).sort();
}

export function findConflictingAllergens(
  dishAllergens: readonly string[],
  restrictedAllergens: readonly string[],
): Allergen[] {
  if (restrictedAllergens.length === 0 || dishAllergens.length === 0) {
    return [];
  }
  const restrictedSet = new Set(normalizeAllergenSet(restrictedAllergens));
  const conflicts = new Set<Allergen>();
  for (const raw of dishAllergens) {
    const normalized = normalizeAllergen(raw);
    if (normalized && restrictedSet.has(normalized)) {
      conflicts.add(normalized);
    }
  }
  return Array.from(conflicts).sort();
}

export function assertAllergenSafe(
  dish: DishSafetyFields,
  restrictedAllergens: readonly string[],
): void {
  const conflicts = findConflictingAllergens(dish.allergens, restrictedAllergens);
  if (conflicts.length > 0) {
    throw new AppError(
      400,
      ERROR_CODES.ALLERGEN_VIOLATION,
      `Dish "${dish.name}" (${dish.id}) contains restricted allergen(s): ${conflicts.join(', ')}.`,
      {
        dishId: dish.id,
        conflictingAllergens: conflicts,
      },
    );
  }
}

export function assertRestaurantOpen(restaurant: RestaurantSafetyFields): void {
  if (!restaurant.isOpen) {
    throw new AppError(
      400,
      ERROR_CODES.RESTAURANT_CLOSED,
      `Restaurant "${restaurant.name}" (${restaurant.id}) is currently closed and not accepting orders.`,
      { restaurantId: restaurant.id },
    );
  }
}

export function assertQuantityValid(quantity: number): void {
  if (!Number.isInteger(quantity) || quantity < 1 || quantity > MAX_ITEM_QUANTITY) {
    throw new AppError(
      400,
      ERROR_CODES.INVALID_QUANTITY,
      `Quantity must be a whole number between 1 and ${MAX_ITEM_QUANTITY}.`,
      { quantity, min: 1, max: MAX_ITEM_QUANTITY },
    );
  }
}

/**
 * Budget policy (hardened for Phase 3 MCP safety):
 * - Default authorized budget comes strictly from persisted `profile.defaultBudgetPaise`.
 * - Request/tool argument `requestedBudgetRupees` may only TIGHTEN (lower) the
 *   active budget for the current request.
 * - Any attempt to pass a budget higher than the user's persisted authorized
 *   budget is rejected with `BUDGET_INCREASE_FORBIDDEN`. Raising the budget
 *   requires explicit user action via authenticated `PATCH /api/profile`.
 */
export function resolveActiveBudgetPaise(
  profileDefaultBudgetPaise: number,
  requestedBudgetRupees?: number,
): number {
  if (requestedBudgetRupees === undefined) {
    return profileDefaultBudgetPaise;
  }
  const requestedPaise = rupeesToPaise(requestedBudgetRupees);
  if (requestedPaise > profileDefaultBudgetPaise) {
    throw new AppError(
      400,
      ERROR_CODES.BUDGET_INCREASE_FORBIDDEN,
      `Requested budget (₹${(requestedPaise / 100).toFixed(2)}) exceeds your authorized profile budget (₹${(profileDefaultBudgetPaise / 100).toFixed(2)}). Update your profile explicitly to authorize a higher budget.`,
      {
        requestedBudgetPaise: requestedPaise,
        authorizedBudgetPaise: profileDefaultBudgetPaise,
      },
    );
  }
  return requestedPaise;
}

export function assertBudgetNotExceeded(totalPaise: number, activeBudgetPaise: number): void {
  if (totalPaise > activeBudgetPaise) {
    throw new AppError(
      400,
      ERROR_CODES.BUDGET_EXCEEDED,
      `Order total (₹${(totalPaise / 100).toFixed(2)}) exceeds active budget (₹${(activeBudgetPaise / 100).toFixed(2)}).`,
      {
        totalPaise,
        activeBudgetPaise,
        excessPaise: totalPaise - activeBudgetPaise,
      },
    );
  }
}

export function requiresHighValueConfirmation(totalPaise: number): boolean {
  return totalPaise > HIGH_VALUE_CONFIRMATION_THRESHOLD_PAISE;
}
