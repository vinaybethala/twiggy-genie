import { createHash, randomBytes } from 'node:crypto';
import type { Allergen, Diet } from '@twiggy/shared';

export interface PreviewFingerprintInput {
  userId: string;
  cartId: string;
  cartVersion: number;
  restaurantId: string;
  items: readonly {
    dishId: string;
    quantity: number;
    unitPricePaise: number;
  }[];
  subtotalPaise: number;
  deliveryFeePaise: number;
  totalPaise: number;
  budgetPaise: number;
  deliveryAddress: string | null;
  deliveryLat: number;
  deliveryLng: number;
  diet: Diet;
  allergens: readonly Allergen[];
}

export function generateConfirmationToken(): string {
  return randomBytes(32).toString('base64url');
}

export function hashConfirmationToken(rawToken: string): string {
  return createHash('sha256').update(rawToken, 'utf8').digest('hex');
}

/**
 * Computes a deterministic SHA-256 fingerprint over every material term of the
 * previewed order so any change in items, quantities, prices, address, coords,
 * diet, or allergens invalidates the confirmation token.
 */
export function computePreviewFingerprint(input: PreviewFingerprintInput): string {
  const canonical = {
    userId: input.userId,
    cartId: input.cartId,
    cartVersion: input.cartVersion,
    restaurantId: input.restaurantId,
    items: [...input.items]
      .sort((a, b) => a.dishId.localeCompare(b.dishId))
      .map((item) => ({
        dishId: item.dishId,
        quantity: item.quantity,
        unitPricePaise: item.unitPricePaise,
      })),
    subtotalPaise: input.subtotalPaise,
    deliveryFeePaise: input.deliveryFeePaise,
    totalPaise: input.totalPaise,
    budgetPaise: input.budgetPaise,
    deliveryAddress: input.deliveryAddress ?? null,
    deliveryLat: Number(input.deliveryLat.toFixed(6)),
    deliveryLng: Number(input.deliveryLng.toFixed(6)),
    diet: input.diet,
    allergens: [...input.allergens].sort(),
  };

  return createHash('sha256').update(JSON.stringify(canonical), 'utf8').digest('hex');
}
