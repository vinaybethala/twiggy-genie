import { z } from 'zod';
import {
  CANONICAL_ALLERGENS,
  DIET_VALUES,
  MAX_BUDGET_RUPEES,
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

export type SignupInput = z.infer<typeof signupSchema>;
export type LoginInput = z.infer<typeof loginSchema>;
export type UpdateProfileInput = z.infer<typeof updateProfileSchema>;
export type EvalTokenRequestInput = z.infer<typeof evalTokenRequestSchema>;
