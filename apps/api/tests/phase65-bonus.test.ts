import { describe, expect, it } from 'vitest';
import {
  classifyDeterministicAction,
  classifyUserConfirmationReply,
  extractConstraintsFromMessage,
} from '../src/agent/intent-guards.js';
import { resolveMealPeriod } from '../src/commerce/time-suggestions.js';

describe('Phase 6.5 — zero-cost bonus features', () => {
  it('extracts Hinglish diet, allergen, and budget constraints strictly', () => {
    const r1 = extractConstraintsFromMessage(
      'Mujhe 300 rupaye ke andar spicy veg khana chahiye',
    );
    expect(r1.diet).toBe('veg');
    expect(r1.budgetRupees).toBe(300);

    const r2 = extractConstraintsFromMessage('Peanuts nahi hona chahiye');
    expect(r2.allergens).toContain('peanut');

    const r3 = extractConstraintsFromMessage('Bina moongfali aur doodh nahi');
    expect(r3.allergens).toEqual(['dairy', 'peanut']);

    const r4 = extractConstraintsFromMessage('Pure veg 250 ke niche');
    expect(r4.diet).toBe('veg');
    expect(r4.budgetRupees).toBe(250);
  });

  it('classifies unambiguous Hinglish deterministic actions and protects confirmation gate', () => {
    expect(classifyDeterministicAction('Mera order kahan hai?')).toBe('track_order');
    expect(classifyDeterministicAction('Cart dikhao')).toBe('view_cart');
    expect(classifyDeterministicAction('Order preview dikhao')).toBe('preview');
    expect(classifyDeterministicAction('Paneer ki jagah kuch kam spicy suggest karo')).toBe(
      'none',
    );
    expect(classifyDeterministicAction('Isko do kar do')).toBe('none');

    // Safe exact confirmations vs ambiguous voice-like phrases
    expect(classifyUserConfirmationReply('haan confirm')).toBe('confirm');
    expect(classifyUserConfirmationReply('cancel karo')).toBe('cancel');
    expect(classifyUserConfirmationReply('haan lekin do kar do')).toBe('other');
    expect(classifyUserConfirmationReply('maybe confirm later')).toBe('other');
  });

  it('maps local time deterministically to real catalogue meal periods', () => {
    expect(resolveMealPeriod(8, 30).mealPeriod).toBe('breakfast');
    expect(resolveMealPeriod(13, 0).mealPeriod).toBe('lunch');
    expect(resolveMealPeriod(17, 15).mealPeriod).toBe('evening_snacks');
    expect(resolveMealPeriod(20, 45).mealPeriod).toBe('dinner');
    expect(resolveMealPeriod(1, 0).mealPeriod).toBe('dinner');

    const validCuisines = new Set([
      'South Indian',
      'Chinese',
      'Biryani',
      'Street Food',
      'Healthy',
      'Desserts',
      'North Indian',
      'Seafood',
    ]);
    for (const h of [7, 12, 17, 21]) {
      const spec = resolveMealPeriod(h, 0);
      for (const cuisine of spec.cuisines) {
        expect(validCuisines.has(cuisine)).toBe(true);
      }
    }
  });
});
