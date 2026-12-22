import { z } from 'zod';
import {
  CANONICAL_ALLERGENS,
  DEFAULT_PAGE_LIMIT,
  DIET_VALUES,
  MAX_BUDGET_RUPEES,
  MAX_ITEM_QUANTITY,
  MAX_PAGE_LIMIT,
  MIN_BUDGET_RUPEES,
  SUPPORTED_CITIES,
  normalizeAllergen,
  normalizeCity,
  type Allergen,
} from './constants.js';

export const dietSchema = z.preprocess(
  (value) => (typeof value === 'string' ? value.trim().toLowerCase() : value),
  z.enum(DIET_VALUES, {
    errorMap: () => ({
      message: `Diet must be one of: ${DIET_VALUES.join(', ')}`,
    }),
  }),
);

export const citySchema = z
  .string()
  .trim()
  .min(1, 'City is required')
  .transform((value, ctx) => {
    const normalized = normalizeCity(value);
    if (!normalized) {
      ctx.addIssue({
        code: z.ZodIssueCode.custom,
        message: `City must be one of: ${SUPPORTED_CITIES.join(', ')}`,
      });
      return z.NEVER;
    }
    return normalized;
  });

export const allergenSchema = z
  .string()
  .trim()
  .min(1, 'Allergen value cannot be empty')
  .transform((value, ctx): Allergen => {
    const normalized = normalizeAllergen(value);
    if (!normalized) {
      ctx.addIssue({
        code: z.ZodIssueCode.custom,
        message: `Unsupported allergen "${value}". Supported canonical values: ${CANONICAL_ALLERGENS.join(', ')}`,
      });
      return z.NEVER;
    }
    return normalized;
  });

export const allergenListSchema = z
  .array(allergenSchema)
  .max(20, 'Too many allergens specified')
  .transform((items) => Array.from(new Set(items)));

export const budgetRupeesSchema = z
  .number({ invalid_type_error: 'Budget must be a number' })
  .finite('Budget must be a finite number')
  .int('Budget must be a whole rupee amount')
  .min(MIN_BUDGET_RUPEES, `Budget must be at least ₹${MIN_BUDGET_RUPEES}`)
  .max(MAX_BUDGET_RUPEES, `Budget cannot exceed ₹${MAX_BUDGET_RUPEES}`);

export const emailSchema = z
  .string()
  .trim()
  .toLowerCase()
  .email('Enter a valid email address')
  .max(254, 'Email is too long');

export const passwordSchema = z
  .string()
  .min(8, 'Password must be at least 8 characters')
  .max(128, 'Password must be at most 128 characters');

export const optionalLatSchema = z.number().finite().min(-90).max(90).nullable().optional();
export const optionalLngSchema = z.number().finite().min(-180).max(180).nullable().optional();

export const signupSchema = z
  .object({
    email: emailSchema,
    password: passwordSchema,
    name: z.string().trim().min(1, 'Name cannot be empty').max(120).optional(),
    diet: dietSchema.optional(),
    allergens: allergenListSchema.optional(),
    city: citySchema.optional(),
    address: z.string().trim().max(300).nullable().optional(),
    budget: budgetRupeesSchema.optional(),
    lat: optionalLatSchema,
    lng: optionalLngSchema,
  })
  .strict();

export const loginSchema = z
  .object({
    email: emailSchema,
    password: z.string().min(1, 'Password is required').max(128),
  })
  .strict();

export const updateProfileSchema = z
  .object({
    name: z.string().trim().min(1, 'Name cannot be empty').max(120).optional(),
    diet: dietSchema.optional(),
    allergens: allergenListSchema.optional(),
    city: citySchema.optional(),
    address: z.string().trim().max(300).nullable().optional(),
    budget: budgetRupeesSchema.optional(),
    lat: optionalLatSchema,
    lng: optionalLngSchema,
  })
  .strict()
  .refine(
    (data) => Object.keys(data).length > 0,
    'At least one profile field must be provided for update',
  )
  .refine(
    (data) => {
      const hasLat = data.lat !== undefined && data.lat !== null;
      const hasLng = data.lng !== undefined && data.lng !== null;
      return hasLat === hasLng || (data.lat === undefined && data.lng === undefined);
    },
    'Both lat and lng must be provided together when updating coordinates',
  );

/**
 * Official competition contract for POST /api/eval/token.
 * Accepts diet, allergens, city, and optional budget.
 */
export const evalTokenRequestSchema = z
  .object({
    diet: dietSchema,
    allergens: allergenListSchema.default([]),
    city: citySchema,
    budget: budgetRupeesSchema.optional(),
  })
  .strict();

export const evalTokenResponseSchema = z.object({
  token: z.string().min(1),
});

// ---------------------------------------------------------------------------
// Phase 2 — Commerce Schemas
// ---------------------------------------------------------------------------

const optionalBooleanQuerySchema = z.preprocess((value) => {
  if (typeof value === 'boolean') return value;
  if (typeof value === 'string') {
    const lowered = value.trim().toLowerCase();
    if (lowered === 'true' || lowered === '1') return true;
    if (lowered === 'false' || lowered === '0') return false;
  }
  return value;
}, z.boolean().optional());

const optionalAllergensQuerySchema = z.preprocess((value) => {
  if (value === undefined || value === '') return undefined;
  if (Array.isArray(value)) return value;
  if (typeof value === 'string') {
    return value
      .split(',')
      .map((s) => s.trim())
      .filter((s) => s.length > 0);
  }
  return value;
}, allergenListSchema.optional());

export const restaurantIdParamSchema = z
  .string()
  .trim()
  .min(1)
  .max(32)
  .regex(/^[A-Za-z0-9_-]+$/, 'Invalid restaurant ID format');

export const dishIdParamSchema = z
  .string()
  .trim()
  .min(1)
  .max(32)
  .regex(/^[A-Za-z0-9_-]+$/, 'Invalid dish ID format');

export const orderIdParamSchema = z
  .string()
  .trim()
  .min(1)
  .max(64)
  .regex(/^[A-Za-z0-9_-]+$/, 'Invalid order ID format');

export const searchRestaurantsQuerySchema = z
  .object({
    city: citySchema.optional(),
    q: z.string().trim().max(120).optional(),
    restaurantName: z.string().trim().max(120).optional(),
    dishName: z.string().trim().max(120).optional(),
    cuisine: z.string().trim().max(80).optional(),
    diet: dietSchema.optional(),
    jainOnly: optionalBooleanQuerySchema,
    excludeAllergens: optionalAllergensQuerySchema,
    maxPriceRupees: z.coerce.number().int().min(1).max(MAX_BUDGET_RUPEES).optional(),
    minRating: z.coerce.number().min(0).max(5).optional(),
    minSpiceLevel: z.coerce.number().int().min(0).max(5).optional(),
    maxSpiceLevel: z.coerce.number().int().min(0).max(5).optional(),
    maxEtaMinutes: z.coerce.number().int().min(1).max(240).optional(),
    openOnly: optionalBooleanQuerySchema.default(true),
    limit: z.coerce.number().int().min(1).max(MAX_PAGE_LIMIT).default(DEFAULT_PAGE_LIMIT),
    offset: z.coerce.number().int().min(0).max(1000).default(0),
  })
  .strict()
  .refine(
    (data) =>
      data.minSpiceLevel === undefined ||
      data.maxSpiceLevel === undefined ||
      data.minSpiceLevel <= data.maxSpiceLevel,
    'minSpiceLevel must be less than or equal to maxSpiceLevel',
  );

export const menuQuerySchema = z
  .object({
    q: z.string().trim().max(120).optional(),
    diet: dietSchema.optional(),
    jainOnly: optionalBooleanQuerySchema,
    excludeAllergens: optionalAllergensQuerySchema,
    maxPriceRupees: z.coerce.number().int().min(1).max(MAX_BUDGET_RUPEES).optional(),
    minSpiceLevel: z.coerce.number().int().min(0).max(5).optional(),
    maxSpiceLevel: z.coerce.number().int().min(0).max(5).optional(),
    limit: z.coerce.number().int().min(1).max(MAX_PAGE_LIMIT).default(25),
    offset: z.coerce.number().int().min(0).max(500).default(0),
  })
  .strict()
  .refine(
    (data) =>
      data.minSpiceLevel === undefined ||
      data.maxSpiceLevel === undefined ||
      data.minSpiceLevel <= data.maxSpiceLevel,
    'minSpiceLevel must be less than or equal to maxSpiceLevel',
  );

export const quantitySchema = z
  .number({ invalid_type_error: 'Quantity must be a number' })
  .int('Quantity must be a whole number')
  .min(1, 'Quantity must be at least 1')
  .max(MAX_ITEM_QUANTITY, `Quantity cannot exceed ${MAX_ITEM_QUANTITY}`);

export const addCartItemSchema = z
  .object({
    dishId: dishIdParamSchema,
    quantity: quantitySchema.default(1),
    budgetRupees: budgetRupeesSchema.optional(),
    conversationId: z
      .string()
      .trim()
      .min(1)
      .max(64)
      .regex(/^[A-Za-z0-9_-]+$/, 'Invalid conversation ID format')
      .optional(),
  })
  .strict();

export const updateCartItemSchema = z
  .object({
    quantity: quantitySchema,
    budgetRupees: budgetRupeesSchema.optional(),
    conversationId: z
      .string()
      .trim()
      .min(1)
      .max(64)
      .regex(/^[A-Za-z0-9_-]+$/, 'Invalid conversation ID format')
      .optional(),
  })
  .strict();

export const confirmationIdSchema = z
  .string()
  .trim()
  .min(16, 'Confirmation ID is invalid')
  .max(256, 'Confirmation ID is invalid');

export const previewOrderSchema = z
  .object({
    budgetRupees: budgetRupeesSchema.optional(),
    /**
     * Stage 2 high-value (> ₹2,000) reconfirmation: pass the Stage 1
     * confirmationId returned by a previous preview_order call AFTER
     * obtaining explicit user consent. Consumes Stage 1 and issues a fresh
     * Stage 2 confirmation token accepted by place_order.
     */
    reconfirmConfirmationId: confirmationIdSchema.optional(),
  })
  .strict();

export const confirmHighValueSchema = z
  .object({
    confirmationId: confirmationIdSchema,
  })
  .strict();

export const placeOrderSchema = z
  .object({
    confirmationId: confirmationIdSchema,
    budgetRupees: budgetRupeesSchema.optional(),
  })
  .strict();

export const listOrdersQuerySchema = z
  .object({
    limit: z.coerce.number().int().min(1).max(MAX_PAGE_LIMIT).default(DEFAULT_PAGE_LIMIT),
    offset: z.coerce.number().int().min(0).max(1000).default(0),
  })
  .strict();

// ---------------------------------------------------------------------------
// Phase 4 — Agent Chat & Confirmation Schemas
// ---------------------------------------------------------------------------

export const conversationIdParamSchema = z
  .string()
  .trim()
  .min(1)
  .max(64)
  .regex(/^[A-Za-z0-9_-]+$/, 'Invalid conversation ID format');

export const agentChatRequestSchema = z
  .object({
    conversationId: conversationIdParamSchema.optional(),
    message: z
      .string()
      .trim()
      .min(1, 'Message cannot be empty')
      .max(2000, 'Message cannot exceed 2000 characters'),
  })
  .strict();

export const agentConfirmationActionSchema = z
  .object({
    action: z.enum(['confirm', 'cancel']),
    expectedStateVersion: z.number().int().min(1).optional(),
    expectedCartVersion: z.number().int().min(1).optional(),
  })
  .strict();

export type AgentChatRequestInput = z.infer<typeof agentChatRequestSchema>;
export type AgentConfirmationActionInput = z.infer<typeof agentConfirmationActionSchema>;

export type SignupInput = z.infer<typeof signupSchema>;
export type LoginInput = z.infer<typeof loginSchema>;
export type UpdateProfileInput = z.infer<typeof updateProfileSchema>;
export type EvalTokenRequestInput = z.infer<typeof evalTokenRequestSchema>;
export type SearchRestaurantsQuery = z.infer<typeof searchRestaurantsQuerySchema>;
export type MenuQuery = z.infer<typeof menuQuerySchema>;
export type AddCartItemInput = z.infer<typeof addCartItemSchema>;
export type UpdateCartItemInput = z.infer<typeof updateCartItemSchema>;
export type PreviewOrderInput = z.infer<typeof previewOrderSchema>;
export type ConfirmHighValueInput = z.infer<typeof confirmHighValueSchema>;
export type PlaceOrderInput = z.infer<typeof placeOrderSchema>;
export type ListOrdersQuery = z.infer<typeof listOrdersQuerySchema>;
