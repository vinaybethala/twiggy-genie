import {
  ALLERGEN_ALIASES,
  normalizeAllergen,
  rupeesToPaise,
  type Allergen,
  type Diet,
  type FoodRecommendationDto,
  type VegType,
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

const HINGLISH_ALLERGEN_TERMS: ReadonlyArray<{ term: string; allergen: Allergen }> = [
  { term: 'moongfali', allergen: 'peanut' },
  { term: 'mungfali', allergen: 'peanut' },
  { term: 'singdana', allergen: 'peanut' },
  { term: 'doodh', allergen: 'dairy' },
  { term: 'dudh', allergen: 'dairy' },
  { term: 'anda', allergen: 'egg' },
  { term: 'ande', allergen: 'egg' },
];

/**
 * Deterministic extractor for explicit safety/budget constraints mentioned in chat.
 * Supports English AND Hinglish (e.g. "300 rupaye ke andar spicy veg khana",
 * "peanuts nahi hona chahiye", "bina moongfali").
 * Restrictions extracted here are persisted on Conversation and can only TIGHTEN
 * safety — never weaken the user's stored profile.
 */
export function extractConstraintsFromMessage(text: string): ExtractedConstraints {
  const lowered = text.toLowerCase();
  let diet: Diet | undefined;

  if (/\bjain\b/.test(lowered)) {
    diet = 'jain';
  } else if (
    /\b(vegetarian|pure veg|shakahari|i am veg|veg food|veg khana|veg only|veg dish|veg option|spicy veg)\b/.test(
      lowered,
    )
  ) {
    diet = 'veg';
  } else if (/\beggetarian\b/.test(lowered)) {
    diet = 'eggetarian';
  }

  const allergenSet = new Set<Allergen>();
  const exclusionPatterns = [
    /(?:no|without|avoid|allergic to|allergy to|exclude|free of|bina|nahi|nhi)\s+([a-z][a-z\s-]{1,24})/g,
    /([a-z][a-z\s_-]{2,18})\s+(?:nahi|nhi|nahin|mat|bina|se allergy|allergy)\b/g,
  ];
  for (const pattern of exclusionPatterns) {
    for (const match of lowered.matchAll(pattern)) {
      const phrase = match[1]?.trim() ?? '';
      for (const alias of ALLERGEN_KEYS) {
        if (
          phrase === alias ||
          phrase.startsWith(`${alias} `) ||
          phrase.startsWith(`${alias},`) ||
          phrase.startsWith(`${alias}.`) ||
          phrase.endsWith(` ${alias}`)
        ) {
          const canonical = normalizeAllergen(alias);
          if (canonical) allergenSet.add(canonical);
        }
      }
      for (const { term, allergen } of HINGLISH_ALLERGEN_TERMS) {
        if (phrase === term || phrase.includes(term)) {
          allergenSet.add(allergen);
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
  const budgetMatch =
    lowered.match(
      /(?:under|below|max|maximum|budget(?:\s+of|\s+is)?|within|at most|less than)\s*(?:₹|rs\.?|inr|rupaye|rupees?)?\s*(\d{2,6})\b/,
    ) ??
    lowered.match(
      /(?:₹|rs\.?|inr)?\s*(\d{2,6})\s*(?:₹|rs\.?|inr|rupaye|rupees?)?\s*(?:ke andar|ke neeche|ke niche|se kam|tak|mein|me\b|budget|max)\b/,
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
    'haan confirm',
    'haan order confirm karo',
    'order confirm karo',
    'haan place order',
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
    'nahi cancel',
    'cancel karo',
    'mat order karo',
    'order mat karo',
    'rehne do',
  ]);
  if (cancelExact.has(cleaned)) {
    return 'cancel';
  }

  return 'other';
}

/**
 * Classifies unambiguous zero-LLM intents that map directly to a single
 * authenticated MCP tool call (saves tokens and eliminates unnecessary latency).
 * Anything ambiguous or involving search/multi-step editing returns 'none'.
 */
export function classifyDeterministicAction(
  text: string,
): 'preview' | 'view_cart' | 'track_order' | 'preference_memory' | 'none' {
  const cleaned = text.trim().toLowerCase().replace(/[.!?]+$/g, '').trim();

  if (
    /^(?:please\s+)?(?:preview|review)\s+(?:my\s+)?(?:current\s+)?(?:order|cart)$/.test(cleaned) ||
    /^(?:order\s+preview|show\s+(?:my\s+)?order\s+preview|checkout|ready\s+to\s+order|prepare\s+(?:my\s+)?order)$/.test(
      cleaned,
    ) ||
    /^(?:order\s+preview\s+dikhao|order\s+preview\s+karo|bill\s+dikhao|order\s+review\s+karo)$/.test(
      cleaned,
    )
  ) {
    return 'preview';
  }

  if (
    /^(?:please\s+)?(?:view|show|check)\s+(?:my\s+)?(?:current\s+)?cart(?:\s+and\s+total)?$/.test(
      cleaned,
    ) ||
    /^(?:what(?:'s|\s+is)\s+in\s+my\s+cart|cart\s+total|my\s+cart)$/.test(cleaned) ||
    /^(?:mera\s+cart\s+dikhao|cart\s+dikhao|cart\s+check\s+karo|mera\s+cart\s+kya\s+hai|cart\s+batao)$/.test(
      cleaned,
    )
  ) {
    return 'view_cart';
  }

  if (
    /^(?:please\s+)?(?:track\s+(?:my\s+)?(?:latest\s+)?order|where\s+is\s+my\s+order|order\s+status|status\s+of\s+my\s+order)$/.test(
      cleaned,
    ) ||
    /^(?:mera\s+order\s+kahan\s+hai|order\s+kahan\s+hai|mera\s+order\s+track\s+karo|order\s+status\s+batao)$/.test(
      cleaned,
    )
  ) {
    return 'track_order';
  }

  if (
    /(?:what(?:'s|\s+is)\s+my\s+usual(?:\s+order)?|my\s+usual(?:\s+order)?|ordered\s+previously|order(?:ed)?\s+before|favou?rite\s+restaurant|mera\s+usual\s+order|mera\s+favou?rite\s+restaurant)/.test(
      cleaned,
    )
  ) {
    return 'preference_memory';
  }

  return 'none';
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
    const results = (data.results as Array<Record<string, unknown>>).slice(0, 4).map((r) => ({
      id: r.id,
      name: r.name,
      cuisine: r.cuisine,
      rating: r.rating,
      eta: r.minEtaMinutes,
      dishes: Array.isArray(r.matchingDishes)
        ? (r.matchingDishes as Array<Record<string, unknown>>).slice(0, 2).map((d) => ({
            id: d.id,
            name: d.name,
            veg: d.vegType,
            jain: d.jainFriendly || undefined,
            spice: d.spiceLevel,
            allergens: Array.isArray(d.allergens) && d.allergens.length > 0 ? d.allergens : undefined,
            price: d.priceRupees,
            eta: d.etaMinutes,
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
            open: restaurant.isOpen,
            rating: restaurant.rating,
          }
        : undefined,
      total: data.total,
      dishes: (data.dishes as Array<Record<string, unknown>>).slice(0, 8).map((d) => ({
        id: d.id,
        name: d.name,
        veg: d.vegType,
        jain: d.jainFriendly || undefined,
        spice: d.spiceLevel,
        allergens: Array.isArray(d.allergens) && d.allergens.length > 0 ? d.allergens : undefined,
        price: d.priceRupees,
        eta: d.etaMinutes,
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

/**
 * Extracts structured UI food recommendation cards strictly from real MCP outputs.
 */
export function extractFoodRecommendations(
  toolName: string,
  data: Record<string, unknown>,
): FoodRecommendationDto[] {
  const out: FoodRecommendationDto[] = [];

  if (toolName === 'search_restaurants' && Array.isArray(data.results)) {
    for (const r of (data.results as Array<Record<string, unknown>>).slice(0, 4)) {
      const dishes = Array.isArray(r.matchingDishes)
        ? (r.matchingDishes as Array<Record<string, unknown>>).slice(0, 2)
        : [];
      for (const d of dishes) {
        out.push({
          dishId: String(d.id),
          dishName: String(d.name),
          restaurantId: String(r.id),
          restaurantName: String(r.name),
          cuisine: String(r.cuisine),
          priceRupees: Number(d.priceRupees),
          rating: typeof d.rating === 'number' ? d.rating : null,
          vegType: d.vegType as VegType,
          jainFriendly: Boolean(d.jainFriendly),
          spiceLevel: Number(d.spiceLevel ?? 0),
          allergens: (Array.isArray(d.allergens) ? d.allergens : []) as Allergen[],
          etaMinutes: Number(d.etaMinutes ?? r.minEtaMinutes ?? 0),
        });
      }
    }
  } else if (toolName === 'get_menu' && Array.isArray(data.dishes)) {
    const r = (data.restaurant as Record<string, unknown> | undefined) ?? {};
    for (const d of (data.dishes as Array<Record<string, unknown>>).slice(0, 8)) {
      out.push({
        dishId: String(d.id),
        dishName: String(d.name),
        restaurantId: String(r.id ?? d.restaurantId ?? ''),
        restaurantName: String(r.name ?? ''),
        cuisine: String(r.cuisine ?? ''),
        priceRupees: Number(d.priceRupees),
        rating: typeof d.rating === 'number' ? d.rating : null,
        vegType: d.vegType as VegType,
        jainFriendly: Boolean(d.jainFriendly),
        spiceLevel: Number(d.spiceLevel ?? 0),
        allergens: (Array.isArray(d.allergens) ? d.allergens : []) as Allergen[],
        etaMinutes: Number(d.etaMinutes ?? 0),
      });
    }
  }

  return out;
}
