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
  requiresHighValueConfirmation,
  resolveActiveBudgetPaise,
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

type DbClient = Pick<
  PrismaClient,
  'profile' | 'cart' | 'cartItem' | 'dish'
>;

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

export function formatCartDto(
  params: {
    profile: Awaited<ReturnType<typeof loadCartWithDetails>>['profile'];
    cart: Awaited<ReturnType<typeof loadCartWithDetails>>['cart'];
    budgetPaise: number;
    deliverySpeedKmh: number;
  },
): CartDto {
  const { profile, cart, budgetPaise, deliverySpeedKmh } = params;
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
    updatedAt: cart.updatedAt.toISOString(),
  };
}

export function createCartService(prisma: PrismaClient, config: CartServiceConfig) {
  return {
    /**
     * Reusable for GET /api/cart and future MCP tool `view_cart`.
     */
    async getCart(userId: string, explicitBudgetRupees?: number): Promise<CartDto> {
      const { profile, cart } = await loadCartWithDetails(prisma, userId);
      const budgetPaise = resolveActiveBudgetPaise(profile.defaultBudgetPaise, explicitBudgetRupees);
      return formatCartDto({
        profile,
        cart,
        budgetPaise,
        deliverySpeedKmh: config.deliverySpeedKmh,
      });
    },

    /**
     * Reusable for POST /api/cart/items and future MCP tool `add_to_cart`.
     * Enforces single-restaurant cart policy (returns 409 RESTAURANT_CONFLICT
     * rather than silently clearing the existing cart).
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

        // Deterministic safety checks BEFORE mutating cart state.
        assertRestaurantOpen(dish.restaurant);
        assertDietCompatible(dish, profile.diet as Diet);
        assertAllergenSafe(dish, profile.allergens);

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
        const projectedSubtotal = existingSubtotal + dish.pricePaise * input.quantity;
        const projectedTotal = projectedSubtotal + DEFAULT_DELIVERY_FEE_PAISE;
        const activeBudgetPaise = resolveActiveBudgetPaise(
          profile.defaultBudgetPaise,
          input.budgetRupees,
        );
        assertBudgetNotExceeded(projectedTotal, activeBudgetPaise);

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

        await tx.cart.update({
          where: { id: cart.id },
          data: {
            restaurantId: dish.restaurantId,
            version: { increment: 1 },
          },
        });

        const updated = await loadCartWithDetails(tx, userId);
        return formatCartDto({
          profile: updated.profile,
          cart: updated.cart,
          budgetPaise: activeBudgetPaise,
          deliverySpeedKmh: config.deliverySpeedKmh,
        });
      });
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
          throw new AppError(
            404,
            ERROR_CODES.NOT_FOUND,
            `Dish "${dishId}" is not in your cart.`,
            { dishId },
          );
        }

        if (!cart.restaurant) {
          throw new AppError(404, ERROR_CODES.NOT_FOUND, 'Cart restaurant not found.');
        }

        assertRestaurantOpen(cart.restaurant);
        assertDietCompatible(existingItem.dish, profile.diet as Diet);
        assertAllergenSafe(existingItem.dish, profile.allergens);

        const projectedSubtotal = cart.items.reduce((sum, item) => {
          const qty = item.dishId === dishId ? input.quantity : item.quantity;
          return sum + item.dish.pricePaise * qty;
        }, 0);
        const projectedTotal = projectedSubtotal + DEFAULT_DELIVERY_FEE_PAISE;
        const activeBudgetPaise = resolveActiveBudgetPaise(
          profile.defaultBudgetPaise,
          input.budgetRupees,
        );
        assertBudgetNotExceeded(projectedTotal, activeBudgetPaise);

        await tx.cartItem.update({
          where: { id: existingItem.id },
          data: { quantity: input.quantity },
        });

        await tx.cart.update({
          where: { id: cart.id },
          data: { version: { increment: 1 } },
        });

        const updated = await loadCartWithDetails(tx, userId);
        return formatCartDto({
          profile: updated.profile,
          cart: updated.cart,
          budgetPaise: activeBudgetPaise,
          deliverySpeedKmh: config.deliverySpeedKmh,
        });
      });
    },

    async removeCartItem(userId: string, dishId: string): Promise<CartDto> {
      return prisma.$transaction(async (tx) => {
        const { profile, cart } = await loadCartWithDetails(tx, userId);
        const existingItem = cart.items.find((i) => i.dishId === dishId);

        if (!existingItem) {
          throw new AppError(
            404,
            ERROR_CODES.NOT_FOUND,
            `Dish "${dishId}" is not in your cart.`,
            { dishId },
          );
        }

        await tx.cartItem.delete({ where: { id: existingItem.id } });

        const remainingCount = cart.items.length - 1;
        await tx.cart.update({
          where: { id: cart.id },
          data: {
            restaurantId: remainingCount === 0 ? null : cart.restaurantId,
            version: { increment: 1 },
          },
        });

        const updated = await loadCartWithDetails(tx, userId);
        return formatCartDto({
          profile: updated.profile,
          cart: updated.cart,
          budgetPaise: profile.defaultBudgetPaise,
          deliverySpeedKmh: config.deliverySpeedKmh,
        });
      });
    },

    async clearCart(userId: string): Promise<CartDto> {
      return prisma.$transaction(async (tx) => {
        const { profile, cart } = await loadCartWithDetails(tx, userId);

        await tx.cartItem.deleteMany({ where: { cartId: cart.id } });
        await tx.cart.update({
          where: { id: cart.id },
          data: {
            restaurantId: null,
            version: { increment: 1 },
          },
        });

        const updated = await loadCartWithDetails(tx, userId);
        return formatCartDto({
          profile: updated.profile,
          cart: updated.cart,
          budgetPaise: profile.defaultBudgetPaise,
          deliverySpeedKmh: config.deliverySpeedKmh,
        });
      });
    },
  };
}
