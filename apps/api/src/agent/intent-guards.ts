import {
  ALLERGEN_ALIASES,
  normalizeAllergen,
  rupeesToPaise,
  type Allergen,
  type Diet,
} from '@twiggy/shared';
import { mergeAllergensStrict, resolveEffectiveDiet } from '../guardrails/index.js';

export const TOOL_LABELS: Readonly<Record<string, string>> = {
  search_restaurants: 'Searching restaurants…',
  get_menu: 'Checking menu and dietary safety…',
  add_to_cart: 'Updating your cart…',
  view_cart: 'Checking your cart…',
  preview_order: 'Preparing order preview…',
  place_order: 'Placing your simulated order…',
  track_order: 'Tracking your order…',
  cancel_order: 'Cancelling your order…',
};

export interface ExtractedConstraints {
  diet?: Diet;
  allergens: Allergen[];
  budgetRupees?: number;
}

const ALLERGEN_KEYS = Object.keys(ALLERGEN_ALIASES).sort((a, b) => b.length - a.length);

/**
 * Deterministic extractor for explicit safety/budget constraints mentioned in chat.
 * Restrictions extracted here are persisted on Conversation and can only TIGHTEN
 * safety — never weaken the user's stored profile.
 */
export function extractConstraintsFromMessage(text: string): ExtractedConstraints {
  const lowered = text.toLowerCase();
  let diet: Diet | undefined;

  if (/\bjain\b/.test(lowered)) {
    diet = 'jain';
  } else if (/\b(vegetarian|pure veg|i am veg|veg food|veg only)\b/.test(lowered)) {
    diet = 'veg';
  } else if (/\beggetarian\b/.test(lowered)) {
    diet = 'eggetarian';
  }

  const allergenSet = new Set<Allergen>();
  const exclusionPatterns = [
    /(?:no|without|avoid|allergic to|allergy to|exclude|free of)\s+([a-z][a-z\s-]{1,24})/g,
  ];
  for (const pattern of exclusionPatterns) {
    for (const match of lowered.matchAll(pattern)) {
      const phrase = match[1]?.trim() ?? '';
      for (const alias of ALLERGEN_KEYS) {
        if (phrase === alias || phrase.startsWith(`${alias} `) || phrase.startsWith(`${alias},`) || phrase.startsWith(`${alias}.`)) {
          const canonical = normalizeAllergen(alias);
          if (canonical) allergenSet.add(canonical);
        }
      }
    }
  }
  for (const alias of ['peanut-free', 'gluten-free', 'dairy-free', 'nut-free', 'soy-free', 'egg-free', 'shellfish-free']) {
    if (lowered.includes(alias)) {
      const base = alias.replace('-free', '');
      const canonical = normalizeAllergen(base === 'nut' ? 'tree_nut' : base);
      if (canonical) allergenSet.add(canonical);
    }
  }

  let budgetRupees: number | undefined;
  const budgetMatch = lowered.match(
    /(?:under|below|max|maximum|budget(?:\s+of|\s+is)?|within|at most|less than)\s*(?:₹|rs\.?|inr)?\s*(\d{2,6})\b/,
  );
  if (budgetMatch?.[1]) {
    const parsed = Number.parseInt(budgetMatch[1], 10);
    if (Number.isInteger(parsed) && parsed >= 50 && parsed <= 100_000) {
      budgetRupees = parsed;
    }
  }

  return {
    diet,
    allergens: Array.from(allergenSet).sort(),
    budgetRupees,
  };
}

export function mergeConversationConstraints(params: {
  profileDiet: Diet;
  profileAllergens: readonly string[];
  profileBudgetPaise: number;
  convDiet: Diet | null;
  convAllergens: readonly string[];
  convBudgetPaise: number | null;
  extracted: ExtractedConstraints;
}): {
  effectiveDiet: Diet;
  effectiveAllergens: Allergen[];
  effectiveBudgetPaise: number;
  requestedHigherBudgetRupees: number | null;
} {
  let effectiveDiet = params.profileDiet;
  if (params.convDiet) effectiveDiet = resolveEffectiveDiet(effectiveDiet, params.convDiet);
  if (params.extracted.diet) {
    effectiveDiet = resolveEffectiveDiet(effectiveDiet, params.extracted.diet);
  }

  const effectiveAllergens = mergeAllergensStrict(
    mergeAllergensStrict(params.profileAllergens, params.convAllergens),
    params.extracted.allergens,
  );

  let effectiveBudgetPaise = params.convBudgetPaise
    ? Math.min(params.profileBudgetPaise, params.convBudgetPaise)
    : params.profileBudgetPaise;

  let requestedHigherBudgetRupees: number | null = null;
  if (params.extracted.budgetRupees !== undefined) {
    const requestedPaise = rupeesToPaise(params.extracted.budgetRupees);
    if (requestedPaise > params.profileBudgetPaise) {
      requestedHigherBudgetRupees = params.extracted.budgetRupees;
    } else {
      effectiveBudgetPaise = Math.min(effectiveBudgetPaise, requestedPaise);
    }
  }

  return {
    effectiveDiet,
    effectiveAllergens,
    effectiveBudgetPaise,
    requestedHigherBudgetRupees,
  };
}

/**
 * Strictly classifies unambiguous confirmation or cancellation replies.
 * Anything ambiguous (e.g. "yes, make it two" or "maybe") returns 'other'
 * so the confirmation gate NEVER places an order accidentally.
 */
export function classifyUserConfirmationReply(text: string): 'confirm' | 'cancel' | 'other' {
  const cleaned = text.trim().toLowerCase().replace(/[.!?,]+$/g, '').trim();

  const confirmExact = new Set([
    'yes',
    'y',
    'confirm',
    'confirmed',
    'approve',
    'approved',
    'yes confirm',
    'yes, confirm',
    'yes please confirm',
    'yes place order',
    'yes place the order',
    'yes, place the order',
    'place order',
    'place the order',
    'confirm order',
    'confirm the order',
    'yes go ahead',
    'go ahead and order',
    'yes i confirm',
    'i confirm',
  ]);
  if (confirmExact.has(cleaned)) {
    return 'confirm';
  }

  const cancelExact = new Set([
    'no',
    'n',
    'cancel',
    'cancel it',
    'cancel preview',
    'no cancel',
    'no, cancel',
    "no don't order",
    "no, don't order",
    "don't order",
    'do not order',
    "don't place",
    'do not place',
    'stop',
    'nevermind',
    'never mind',
  ]);
  if (cancelExact.has(cleaned)) {
    return 'cancel';
  }

  return 'other';
}

/**
 * Trims verbose MCP tool outputs before sending back to the LLM to stay
 * lightweight on free-tier token quotas, and ALWAYS strips raw confirmation tokens.
 */
export function compactToolResultForModel(
  toolName: string,
  data: Record<string, unknown>,
): Record<string, unknown> {
  if (data.error) {
    return data;
  }

  if (toolName === 'search_restaurants' && Array.isArray(data.results)) {
    const results = (data.results as Array<Record<string, unknown>>).slice(0, 6).map((r) => ({
      id: r.id,
      name: r.name,
      cuisine: r.cuisine,
      rating: r.rating,
      minEtaMinutes: r.minEtaMinutes,
      matchingDishes: Array.isArray(r.matchingDishes)
        ? (r.matchingDishes as Array<Record<string, unknown>>).slice(0, 3).map((d) => ({
            id: d.id,
            name: d.name,
            vegType: d.vegType,
            jainFriendly: d.jainFriendly,
            spiceLevel: d.spiceLevel,
            allergens: d.allergens,
            priceRupees: d.priceRupees,
            etaMinutes: d.etaMinutes,
          }))
        : [],
    }));
    return { total: data.total, results };
  }

  if (toolName === 'get_menu' && Array.isArray(data.dishes)) {
    const restaurant = data.restaurant as Record<string, unknown> | undefined;
    return {
      restaurant: restaurant
        ? {
            id: restaurant.id,
            name: restaurant.name,
            cuisine: restaurant.cuisine,
            isOpen: restaurant.isOpen,
            rating: restaurant.rating,
            estimatedTravelMinutes: restaurant.estimatedTravelMinutes,
          }
        : undefined,
      total: data.total,
      dishes: (data.dishes as Array<Record<string, unknown>>).slice(0, 12).map((d) => ({
        id: d.id,
        name: d.name,
        vegType: d.vegType,
        jainFriendly: d.jainFriendly,
        spiceLevel: d.spiceLevel,
        allergens: d.allergens,
        priceRupees: d.priceRupees,
        etaMinutes: d.etaMinutes,
      })),
    };
  }

  if (toolName === 'preview_order' && data.preview && typeof data.preview === 'object') {
    const p = { ...(data.preview as Record<string, unknown>) };
    // Never expose raw confirmationId to the LLM!
    delete p.confirmationId;
    return {
      preview: p,
      confirmationStatus: 'PENDING_EXPLICIT_USER_APPROVAL',
    };
  }

  return data;
}
