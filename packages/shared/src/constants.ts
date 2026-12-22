export const SUPPORTED_CITIES = [
  'Bengaluru',
  'Mumbai',
  'Delhi',
  'Hyderabad',
  'Chennai',
  'Pune',
] as const;

export type SupportedCity = (typeof SUPPORTED_CITIES)[number];

/**
 * Deterministic city-center coordinates used ONLY as a fallback when a user
 * (such as an isolated evaluation user) does not supply an address or lat/lng.
 * These are approximate public municipal centers, never residential addresses.
 */
export const CITY_CENTERS: Readonly<
  Record<SupportedCity, { readonly lat: number; readonly lng: number; readonly label: string }>
> = {
  Bengaluru: { lat: 12.9716, lng: 77.5946, label: 'Bengaluru City Center (fallback)' },
  Mumbai: { lat: 19.076, lng: 72.8777, label: 'Mumbai City Center (fallback)' },
  Delhi: { lat: 28.6139, lng: 77.209, label: 'Delhi City Center (fallback)' },
  Hyderabad: { lat: 17.385, lng: 78.4867, label: 'Hyderabad City Center (fallback)' },
  Chennai: { lat: 13.0827, lng: 80.2707, label: 'Chennai City Center (fallback)' },
  Pune: { lat: 18.5204, lng: 73.8567, label: 'Pune City Center (fallback)' },
};

export const DIET_VALUES = ['veg', 'jain', 'eggetarian', 'nonveg'] as const;
export type Diet = (typeof DIET_VALUES)[number];

export const VEG_TYPES = ['veg', 'egg', 'nonveg'] as const;
export type VegType = (typeof VEG_TYPES)[number];

/**
 * Official Phase 2 simulated order lifecycle:
 * PLACED -> ACCEPTED -> PREPARING -> OUT_FOR_DELIVERY -> DELIVERED
 * Plus CANCELLED (allowed strictly before OUT_FOR_DELIVERY).
 */
export const ORDER_STATUSES = [
  'PLACED',
  'ACCEPTED',
  'PREPARING',
  'OUT_FOR_DELIVERY',
  'DELIVERED',
  'CANCELLED',
] as const;
export type OrderStatus = (typeof ORDER_STATUSES)[number];

export const CANCELLABLE_ORDER_STATUSES: readonly OrderStatus[] = [
  'PLACED',
  'ACCEPTED',
  'PREPARING',
];

/**
 * Canonical allergen identifiers present in the supplied Twiggy Genie dataset.
 */
export const CANONICAL_ALLERGENS = [
  'dairy',
  'gluten',
  'soy',
  'peanut',
  'tree_nut',
  'egg',
  'shellfish',
] as const;
export type Allergen = (typeof CANONICAL_ALLERGENS)[number];

/**
 * Unambiguous synonym mapping that normalizes user-supplied allergen labels
 * onto canonical identifiers without ever weakening or dropping restrictions.
 */
export const ALLERGEN_ALIASES: Readonly<Record<string, Allergen>> = {
  dairy: 'dairy',
  milk: 'dairy',
  lactose: 'dairy',
  gluten: 'gluten',
  wheat: 'gluten',
  soy: 'soy',
  soya: 'soy',
  soybean: 'soy',
  soybeans: 'soy',
  peanut: 'peanut',
  peanuts: 'peanut',
  groundnut: 'peanut',
  groundnuts: 'peanut',
  tree_nut: 'tree_nut',
  tree_nuts: 'tree_nut',
  'tree nut': 'tree_nut',
  'tree nuts': 'tree_nut',
  'tree-nut': 'tree_nut',
  'tree-nuts': 'tree_nut',
  treenut: 'tree_nut',
  treenuts: 'tree_nut',
  egg: 'egg',
  eggs: 'egg',
  shellfish: 'shellfish',
  shellfishes: 'shellfish',
  shrimp: 'shellfish',
  prawn: 'shellfish',
  prawns: 'shellfish',
  crustacean: 'shellfish',
  crustaceans: 'shellfish',
};

export const HIGH_VALUE_CONFIRMATION_THRESHOLD_PAISE = 200_000; // ₹2,000
export const DEFAULT_BUDGET_RUPEES = 500;
export const MAX_BUDGET_RUPEES = 100_000;
export const MIN_BUDGET_RUPEES = 50;

export const MAX_ITEM_QUANTITY = 50;

export const CONFIRMATION_STATES = [
  'IDLE',
  'CART_READY',
  'AWAITING_CONFIRMATION',
  'AWAITING_HIGH_VALUE_CONFIRMATION',
  'PLACING_ORDER',
  'ORDER_PLACED',
  'CANCELLED',
] as const;
export type ConfirmationState = (typeof CONFIRMATION_STATES)[number];

export const MAX_CHAT_MESSAGE_LENGTH = 2000;
export const DEFAULT_GEMINI_MODEL = 'gemini-3.5-flash-lite';
export const DEFAULT_DELIVERY_FEE_PAISE = 0; // Transparent ₹0 simulated delivery fee (no hidden fees)
export const DEFAULT_CONFIRMATION_TTL_SECONDS = 300; // 5 minutes
export const DEFAULT_DELIVERY_SPEED_KMH = 25;
export const MIN_TRAVEL_MINUTES = 5;
export const MAX_TRAVEL_MINUTES = 90;

export const DEFAULT_PAGE_LIMIT = 10;
export const MAX_PAGE_LIMIT = 50;

export function rupeesToPaise(rupees: number): number {
  return Math.round(rupees * 100);
}

export function paiseToRupees(paise: number): number {
  return paise / 100;
}

export function normalizeAllergen(input: string): Allergen | null {
  const key = input.trim().toLowerCase().replace(/\s+/g, ' ');
  return ALLERGEN_ALIASES[key] ?? null;
}

export function normalizeCity(input: string): SupportedCity | null {
  const lowered = input.trim().toLowerCase();
  const match = SUPPORTED_CITIES.find((c) => c.toLowerCase() === lowered);
  return match ?? null;
}

export const ERROR_CODES = {
  VALIDATION_ERROR: 'VALIDATION_ERROR',
  INVALID_JSON: 'INVALID_JSON',
  PAYLOAD_TOO_LARGE: 'PAYLOAD_TOO_LARGE',
  UNAUTHORIZED: 'UNAUTHORIZED',
  INVALID_CREDENTIALS: 'INVALID_CREDENTIALS',
  INVALID_TOKEN: 'INVALID_TOKEN',
  TOKEN_EXPIRED: 'TOKEN_EXPIRED',
  FORBIDDEN: 'FORBIDDEN',
  NOT_FOUND: 'NOT_FOUND',
  EMAIL_ALREADY_EXISTS: 'EMAIL_ALREADY_EXISTS',
  RATE_LIMITED: 'RATE_LIMITED',
  INTERNAL_ERROR: 'INTERNAL_ERROR',

  // Phase 2 — Commerce & Guardrail error codes
  DIET_VIOLATION: 'DIET_VIOLATION',
  ALLERGEN_VIOLATION: 'ALLERGEN_VIOLATION',
  RESTAURANT_CLOSED: 'RESTAURANT_CLOSED',
  RESTAURANT_CONFLICT: 'RESTAURANT_CONFLICT',
  BUDGET_EXCEEDED: 'BUDGET_EXCEEDED',
  BUDGET_INCREASE_FORBIDDEN: 'BUDGET_INCREASE_FORBIDDEN',
  EMPTY_CART: 'EMPTY_CART',
  INVALID_QUANTITY: 'INVALID_QUANTITY',
  CONFIRMATION_REQUIRED: 'CONFIRMATION_REQUIRED',
  CONFIRMATION_INVALID: 'CONFIRMATION_INVALID',
  CONFIRMATION_EXPIRED: 'CONFIRMATION_EXPIRED',
  CONFIRMATION_CONSUMED: 'CONFIRMATION_CONSUMED',
  CONFIRMATION_MISMATCH: 'CONFIRMATION_MISMATCH',
  HIGH_VALUE_CONFIRMATION_REQUIRED: 'HIGH_VALUE_CONFIRMATION_REQUIRED',
  ORDER_NOT_CANCELLABLE: 'ORDER_NOT_CANCELLABLE',
  CONCURRENT_MODIFICATION: 'CONCURRENT_MODIFICATION',

  // Phase 4 — Agent & Confirmation state machine error codes
  CONFIRMATION_STATE_INVALID: 'CONFIRMATION_STATE_INVALID',
  LLM_UNAVAILABLE: 'LLM_UNAVAILABLE',
  LLM_RATE_LIMITED: 'LLM_RATE_LIMITED',
  AGENT_LOOP_LIMIT: 'AGENT_LOOP_LIMIT',
  CONCURRENT_CHAT_TURN: 'CONCURRENT_CHAT_TURN',
} as const;

export type ErrorCode = (typeof ERROR_CODES)[keyof typeof ERROR_CODES];
