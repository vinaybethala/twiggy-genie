import type { PrismaClient } from '@prisma/client';
import {
  DEFAULT_DELIVERY_FEE_PAISE,
  ERROR_CODES,
  paiseToRupees,
  type AddCartItemInput,
  type Allergen,
  type CartDto,
  type CartItemDto,
  type Diet,
  type UpdateCartItemInput,
  type VegType,
} from '@twiggy/shared';
import {
  assertAllergenSafe,
  assertBudgetNotExceeded,
  assertDietCompatible,
  assertQuantityValid,
  assertRestaurantOpen,
  mergeAllergensStrict,
  requiresHighValueConfirmation,
  resolveActiveBudgetPaise,
  resolveEffectiveDiet,
} from '../guardrails/index.js';
import { AppError } from '../middleware/error.js';
import {
  calculateDeliveryEta,
  calculateTravelMinutes,
  resolveUserCoordinates,
} from './eta.js';
import { SAFE_RESTAURANT_SELECT, toRestaurantSummaryDto } from './mappers.js';

export interface CartServiceConfig {
  deliverySpeedKmh: number;
}

type DbClient = Pick<PrismaClient, 'profile' | 'cart' | 'cartItem' | 'dish' | 'conversation'>;

export async function loadCartWithDetails(client: DbClient, userId: string) {
  const [profile, existingCart] = await Promise.all([
    client.profile.findUnique({
      where: { userId },
      select: {
        userId: true,
        diet: true,
        allergens: true,
        city: true,
        address: true,
        defaultBudgetPaise: true,
        lat: true,
        lng: true,
        usesCityCenterFallback: true,
      },
    }),
    client.cart.findUnique({
      where: { userId },
      include: {
        restaurant: { select: SAFE_RESTAURANT_SELECT },
        items: {
          orderBy: { createdAt: 'asc' },
          include: {
            dish: {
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
        },
      },
    }),
  ]);

  if (!profile) {
    throw new AppError(404, ERROR_CODES.NOT_FOUND, 'User profile not found');
  }

  let cart = existingCart;
  if (!cart) {
    cart = await client.cart.create({
      data: { userId, version: 1 },
      include: {
        restaurant: { select: SAFE_RESTAURANT_SELECT },
        items: {
          orderBy: { createdAt: 'asc' },
          include: {
            dish: {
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
        },
      },
    });
  }

  return { profile, cart };
}

async function resolveEffectiveConstraints(
  client: Pick<PrismaClient, 'conversation'>,
  userId: string,
  profile: {
    diet: string;
    allergens: string[];
    defaultBudgetPaise: number;
  },
  conversationId?: string,
  requestedBudgetRupees?: number,
): Promise<{
  effectiveDiet: Diet;
  effectiveAllergens: Allergen[];
  effectiveBudgetPaise: number;
  effectiveBudgetSource: 'profile' | 'conversation' | 'request';
}> {
  let effectiveDiet = profile.diet as Diet;
  let effectiveAllergens = profile.allergens as Allergen[];
  let maxBudgetPaise = profile.defaultBudgetPaise;
  let effectiveBudgetSource: 'profile' | 'conversation' | 'request' = 'profile';

  if (conversationId) {
    const conv = await client.conversation.findFirst({
      where: { id: conversationId, userId },
      select: {
        activeDiet: true,
        activeAllergens: true,
        activeBudgetPaise: true,
      },
    });
    if (conv) {
      if (conv.activeDiet) {
        effectiveDiet = resolveEffectiveDiet(effectiveDiet, conv.activeDiet as Diet);
      }
      if (conv.activeAllergens.length > 0) {
        effectiveAllergens = mergeAllergensStrict(effectiveAllergens, conv.activeAllergens);
      }
      if (conv.activeBudgetPaise !== null && conv.activeBudgetPaise < maxBudgetPaise) {
        maxBudgetPaise = conv.activeBudgetPaise;
        effectiveBudgetSource = 'conversation';
      }
    }
  }

  const effectiveBudgetPaise = resolveActiveBudgetPaise(maxBudgetPaise, requestedBudgetRupees);
  if (requestedBudgetRupees !== undefined && effectiveBudgetPaise < maxBudgetPaise) {
    effectiveBudgetSource = 'request';
  }

  return {
    effectiveDiet,
    effectiveAllergens,
    effectiveBudgetPaise,
    effectiveBudgetSource,
  };
}

export function formatCartDto(params: {
  profile: Awaited<ReturnType<typeof loadCartWithDetails>>['profile'];
  cart: Awaited<ReturnType<typeof loadCartWithDetails>>['cart'];
  budgetPaise: number;
  effectiveBudgetSource?: 'profile' | 'conversation' | 'request';
  deliverySpeedKmh: number;
}): CartDto {
  const { profile, cart, budgetPaise, deliverySpeedKmh } = params;
  const effectiveBudgetSource =
    params.effectiveBudgetSource ??
    (budgetPaise < profile.defaultBudgetPaise ? 'conversation' : 'profile');
  const userCoords = resolveUserCoordinates(profile);

  const items: CartItemDto[] = cart.items.map((entry) => {
    const lineTotalPaise = entry.dish.pricePaise * entry.quantity;
    return {
      dishId: entry.dish.id,
      name: entry.dish.name,
      vegType: entry.dish.vegType as VegType,
      jainFriendly: entry.dish.jainFriendly,
      spiceLevel: entry.dish.spiceLevel,
      allergens: entry.dish.allergens as Allergen[],
      unitPricePaise: entry.dish.pricePaise,
      unitPriceRupees: paiseToRupees(entry.dish.pricePaise),
      quantity: entry.quantity,
      lineTotalPaise,
      lineTotalRupees: paiseToRupees(lineTotalPaise),
      prepMinutes: entry.dish.prepMinutes,
    };
  });

  const subtotalPaise = items.reduce((sum, item) => sum + item.lineTotalPaise, 0);
  const deliveryFeePaise = items.length > 0 ? DEFAULT_DELIVERY_FEE_PAISE : 0;
  const totalPaise = subtotalPaise + deliveryFeePaise;
  const itemCount = items.reduce((sum, item) => sum + item.quantity, 0);

  let restaurantDto = null;
  let eta = null;

  if (cart.restaurant) {
    const { distanceKm, travelMinutes } = calculateTravelMinutes(
      cart.restaurant.lat,
      cart.restaurant.lng,
      userCoords.lat,
      userCoords.lng,
      deliverySpeedKmh,
    );
    restaurantDto = toRestaurantSummaryDto(cart.restaurant, distanceKm, travelMinutes);
    if (items.length > 0) {
      eta = calculateDeliveryEta({
        restaurantLat: cart.restaurant.lat,
        restaurantLng: cart.restaurant.lng,
        userCoords,
        items,
        speedKmh: deliverySpeedKmh,
      });
    }
  }

  return {
    id: cart.id,
    userId: cart.userId,
    version: cart.version,
    restaurant: restaurantDto,
    items,
    itemCount,
    subtotalPaise,
    subtotalRupees: paiseToRupees(subtotalPaise),
    deliveryFeePaise,
    deliveryFeeRupees: paiseToRupees(deliveryFeePaise),
    totalPaise,
    totalRupees: paiseToRupees(totalPaise),
    eta,
    requiresHighValueReconfirm: requiresHighValueConfirmation(totalPaise),
    budgetPaise,
    budgetRupees: paiseToRupees(budgetPaise),
    defaultBudgetPaise: profile.defaultBudgetPaise,
    defaultBudgetRupees: paiseToRupees(profile.defaultBudgetPaise),
    effectiveBudgetSource,
    updatedAt: cart.updatedAt.toISOString(),
  };
}

/**
 * Atomically bumps cart.version using optimistic concurrency control.
 * If another transaction mutated the cart simultaneously, throws 409 so the
 * current transaction rolls back cleanly with zero partial writes.
 */
async function claimCartVersion(
  tx: Parameters<Parameters<PrismaClient['$transaction']>[0]>[0],
  cartId: string,
  userId: string,
  expectedVersion: number,
  restaurantId: string | null,
): Promise<void> {
  const claimed = await tx.cart.updateMany({
    where: { id: cartId, userId, version: expectedVersion },
    data: { restaurantId, version: { increment: 1 } },
  });
  if (claimed.count !== 1) {
    throw new AppError(
      409,
      ERROR_CODES.CONCURRENT_MODIFICATION,
      'Your cart was modified concurrently. Please retry the operation.',
    );
  }
}

const TX_OPTIONS = { maxWait: 10_000, timeout: 20_000 } as const;

export function createCartService(prisma: PrismaClient, config: CartServiceConfig) {
  return {
    /**
     * Reusable for GET /api/cart and MCP tool `view_cart`.
     */
    async getCart(
      userId: string,
      requestedBudgetRupees?: number,
      conversationId?: string,
    ): Promise<CartDto> {
      const { profile, cart } = await loadCartWithDetails(prisma, userId);
      const constraints = await resolveEffectiveConstraints(
        prisma,
        userId,
        profile,
        conversationId,
        requestedBudgetRupees,
      );
      return formatCartDto({
        profile,
        cart,
        budgetPaise: constraints.effectiveBudgetPaise,
        effectiveBudgetSource: constraints.effectiveBudgetSource,
        deliverySpeedKmh: config.deliverySpeedKmh,
      });
    },

    /**
     * Reusable for POST /api/cart/items and MCP tool `add_to_cart` (action: add).
     * Enforces single-restaurant cart policy and optimistic version locking.
     */
    async addToCart(userId: string, input: AddCartItemInput): Promise<CartDto> {
      assertQuantityValid(input.quantity);

      return prisma.$transaction(async (tx) => {
        const { profile, cart } = await loadCartWithDetails(tx, userId);

        const dish = await tx.dish.findUnique({
          where: { id: input.dishId },
          include: {
            restaurant: { select: SAFE_RESTAURANT_SELECT },
          },
        });

        if (!dish) {
          throw new AppError(404, ERROR_CODES.NOT_FOUND, `Dish "${input.dishId}" was not found.`, {
            dishId: input.dishId,
          });
        }

        const constraints = await resolveEffectiveConstraints(
          tx,
          userId,
          profile,
          input.conversationId,
          input.budgetRupees,
        );

        assertRestaurantOpen(dish.restaurant);
        assertDietCompatible(dish, constraints.effectiveDiet);
        assertAllergenSafe(dish, constraints.effectiveAllergens);

        if (cart.items.length > 0 && cart.restaurantId && cart.restaurantId !== dish.restaurantId) {
          throw new AppError(
            409,
            ERROR_CODES.RESTAURANT_CONFLICT,
            `Your cart currently has items from "${cart.restaurant?.name ?? cart.restaurantId}" (${cart.restaurantId}). Clear your cart explicitly before adding dishes from "${dish.restaurant.name}" (${dish.restaurantId}).`,
            {
              currentRestaurantId: cart.restaurantId,
              requestedRestaurantId: dish.restaurantId,
            },
          );
        }

        const existingItem = cart.items.find((i) => i.dishId === dish.id);
        const nextItemQuantity = (existingItem?.quantity ?? 0) + input.quantity;
        assertQuantityValid(nextItemQuantity);

        const existingSubtotal = cart.items.reduce(
          (sum, item) => sum + item.dish.pricePaise * item.quantity,
          0,
        );
        const projectedTotal =
          existingSubtotal + dish.pricePaise * input.quantity + DEFAULT_DELIVERY_FEE_PAISE;
        assertBudgetNotExceeded(projectedTotal, constraints.effectiveBudgetPaise);

        await claimCartVersion(tx, cart.id, userId, cart.version, dish.restaurantId);

        if (existingItem) {
          await tx.cartItem.update({
            where: { id: existingItem.id },
            data: { quantity: nextItemQuantity },
          });
        } else {
          await tx.cartItem.create({
            data: {
              cartId: cart.id,
              dishId: dish.id,
              quantity: input.quantity,
            },
          });
        }

        const updated = await loadCartWithDetails(tx, userId);
        return formatCartDto({
          profile: updated.profile,
          cart: updated.cart,
          budgetPaise: constraints.effectiveBudgetPaise,
          effectiveBudgetSource: constraints.effectiveBudgetSource,
          deliverySpeedKmh: config.deliverySpeedKmh,
        });
      }, TX_OPTIONS);
    },

    /**
     * Atomically replaces one dish in the cart with another dish.
     * Supports multi-turn conversational modifications without silently clearing unrelated items.
     */
    async replaceCartItem(
      userId: string,
      removeDishId: string,
      newDishId: string,
      quantity: number,
      requestedBudgetRupees?: number,
    ): Promise<CartDto> {
      assertQuantityValid(quantity);

      return prisma.$transaction(async (tx) => {
        const { profile, cart } = await loadCartWithDetails(tx, userId);
        const oldItem = cart.items.find((i) => i.dishId === removeDishId);
        if (!oldItem) {
          throw new AppError(
            404,
            ERROR_CODES.NOT_FOUND,
            `Dish "${removeDishId}" is not in your cart.`,
            { dishId: removeDishId },
          );
        }

        const newDish = await tx.dish.findUnique({
          where: { id: newDishId },
          include: { restaurant: { select: SAFE_RESTAURANT_SELECT } },
        });
        if (!newDish) {
          throw new AppError(404, ERROR_CODES.NOT_FOUND, `Dish "${newDishId}" was not found.`, {
            dishId: newDishId,
          });
        }

        assertRestaurantOpen(newDish.restaurant);
        assertDietCompatible(newDish, profile.diet as Diet);
        assertAllergenSafe(newDish, profile.allergens);

        const remainingItems = cart.items.filter((i) => i.dishId !== removeDishId);
        if (remainingItems.length > 0 && cart.restaurantId && cart.restaurantId !== newDish.restaurantId) {
          throw new AppError(
            409,
            ERROR_CODES.RESTAURANT_CONFLICT,
            `Replacement dish belongs to "${newDish.restaurant.name}" (${newDish.restaurantId}), which conflicts with other items from ${cart.restaurantId}.`,
            {
              currentRestaurantId: cart.restaurantId,
              requestedRestaurantId: newDish.restaurantId,
            },
          );
        }

        const existingTarget = remainingItems.find((i) => i.dishId === newDishId);
        const nextQty = (existingTarget?.quantity ?? 0) + quantity;
        assertQuantityValid(nextQty);

        const remainingSubtotal = remainingItems.reduce(
          (sum, item) => sum + item.dish.pricePaise * item.quantity,
          0,
        );
        const projectedTotal =
          remainingSubtotal + newDish.pricePaise * quantity + DEFAULT_DELIVERY_FEE_PAISE;
        const activeBudgetPaise = resolveActiveBudgetPaise(
          profile.defaultBudgetPaise,
          requestedBudgetRupees,
        );
        assertBudgetNotExceeded(projectedTotal, activeBudgetPaise);

        await claimCartVersion(tx, cart.id, userId, cart.version, newDish.restaurantId);
        await tx.cartItem.delete({ where: { id: oldItem.id } });

        if (existingTarget) {
          await tx.cartItem.update({
            where: { id: existingTarget.id },
            data: { quantity: nextQty },
          });
        } else {
          await tx.cartItem.create({
            data: { cartId: cart.id, dishId: newDish.id, quantity },
          });
        }

        const updated = await loadCartWithDetails(tx, userId);
        return formatCartDto({
          profile: updated.profile,
          cart: updated.cart,
          budgetPaise: activeBudgetPaise,
          deliverySpeedKmh: config.deliverySpeedKmh,
        });
      }, TX_OPTIONS);
    },

    async updateCartItem(
      userId: string,
      dishId: string,
      input: UpdateCartItemInput,
    ): Promise<CartDto> {
      assertQuantityValid(input.quantity);

      return prisma.$transaction(async (tx) => {
        const { profile, cart } = await loadCartWithDetails(tx, userId);
        const existingItem = cart.items.find((i) => i.dishId === dishId);

        if (!existingItem) {
          throw new AppError(404, ERROR_CODES.NOT_FOUND, `Dish "${dishId}" is not in your cart.`, {
            dishId,
          });
        }

        if (!cart.restaurant) {
          throw new AppError(404, ERROR_CODES.NOT_FOUND, 'Cart restaurant not found.');
        }

        const constraints = await resolveEffectiveConstraints(
          tx,
          userId,
          profile,
          input.conversationId,
          input.budgetRupees,
        );

        assertRestaurantOpen(cart.restaurant);
        assertDietCompatible(existingItem.dish, constraints.effectiveDiet);
        assertAllergenSafe(existingItem.dish, constraints.effectiveAllergens);

        const projectedSubtotal = cart.items.reduce((sum, item) => {
          const qty = item.dishId === dishId ? input.quantity : item.quantity;
          return sum + item.dish.pricePaise * qty;
        }, 0);
        const projectedTotal = projectedSubtotal + DEFAULT_DELIVERY_FEE_PAISE;
        assertBudgetNotExceeded(projectedTotal, constraints.effectiveBudgetPaise);

        await claimCartVersion(tx, cart.id, userId, cart.version, cart.restaurantId);

        await tx.cartItem.update({
          where: { id: existingItem.id },
          data: { quantity: input.quantity },
        });

        const updated = await loadCartWithDetails(tx, userId);
        return formatCartDto({
          profile: updated.profile,
          cart: updated.cart,
          budgetPaise: constraints.effectiveBudgetPaise,
          effectiveBudgetSource: constraints.effectiveBudgetSource,
          deliverySpeedKmh: config.deliverySpeedKmh,
        });
      }, TX_OPTIONS);
    },

    async removeCartItem(
      userId: string,
      dishId: string,
      conversationId?: string,
    ): Promise<CartDto> {
      return prisma.$transaction(async (tx) => {
        const { cart } = await loadCartWithDetails(tx, userId);
        const existingItem = cart.items.find((i) => i.dishId === dishId);

        if (!existingItem) {
          throw new AppError(404, ERROR_CODES.NOT_FOUND, `Dish "${dishId}" is not in your cart.`, {
            dishId,
          });
        }

        const remainingCount = cart.items.length - 1;
        await claimCartVersion(
          tx,
          cart.id,
          userId,
          cart.version,
          remainingCount === 0 ? null : cart.restaurantId,
        );
        await tx.cartItem.delete({ where: { id: existingItem.id } });

        const updated = await loadCartWithDetails(tx, userId);
        const constraints = await resolveEffectiveConstraints(
          tx,
          userId,
          updated.profile,
          conversationId,
        );
        return formatCartDto({
          profile: updated.profile,
          cart: updated.cart,
          budgetPaise: constraints.effectiveBudgetPaise,
          effectiveBudgetSource: constraints.effectiveBudgetSource,
          deliverySpeedKmh: config.deliverySpeedKmh,
        });
      }, TX_OPTIONS);
    },

    async clearCart(userId: string, conversationId?: string): Promise<CartDto> {
      return prisma.$transaction(async (tx) => {
        const { cart } = await loadCartWithDetails(tx, userId);

        await claimCartVersion(tx, cart.id, userId, cart.version, null);
        await tx.cartItem.deleteMany({ where: { cartId: cart.id } });

        const updated = await loadCartWithDetails(tx, userId);
        const constraints = await resolveEffectiveConstraints(
          tx,
          userId,
          updated.profile,
          conversationId,
        );
        return formatCartDto({
          profile: updated.profile,
          cart: updated.cart,
          budgetPaise: constraints.effectiveBudgetPaise,
          effectiveBudgetSource: constraints.effectiveBudgetSource,
          deliverySpeedKmh: config.deliverySpeedKmh,
        });
      }, TX_OPTIONS);
    },
  };
}
