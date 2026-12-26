import type { PrismaClient } from '@prisma/client';
import {
  DEFAULT_DELIVERY_FEE_PAISE,
  ERROR_CODES,
  paiseToRupees,
  type Allergen,
  type ConfirmHighValueInput,
  type Diet,
  type HighValueConfirmationDto,
  type ListOrdersQuery,
  type ListOrdersResponseDto,
  type OrderDto,
  type OrderPreviewDto,
  type OrderStatus,
  type PlaceOrderInput,
  type PreviewOrderInput,
  type SupportedCity,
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
  buildOrderTimeline,
  canCancelOrder,
  computeSimulatedLifecycle,
  type LifecycleTimings,
} from '../simulator/lifecycle.js';
import { formatCartDto, loadCartWithDetails } from './cart.service.js';
import {
  computePreviewFingerprint,
  generateConfirmationToken,
  hashConfirmationToken,
} from './confirmation.js';
import { resolveUserCoordinates } from './eta.js';

export interface OrderServiceConfig {
  deliverySpeedKmh: number;
  confirmationTtlSeconds: number;
  lifecycleTimings: LifecycleTimings;
  clock?: () => Date;
}

const ORDER_INCLUDE = {
  restaurant: {
    select: {
      id: true,
      name: true,
      city: true,
      cuisine: true,
    },
  },
  items: {
    orderBy: { createdAt: 'asc' as const },
  },
};

function toOrderDto(order: {
  id: string;
  status: string;
  restaurant: { id: string; name: string; city: string; cuisine: string };
  items: {
    dishId: string;
    dishNameSnapshot: string;
    vegTypeSnapshot: string;
    jainFriendlySnapshot: boolean;
    allergensSnapshot: string[];
    unitPricePaise: number;
    quantity: number;
    lineTotalPaise: number;
  }[];
  subtotalPaise: number;
  deliveryFeePaise: number;
  totalPaise: number;
  etaMinutes: number;
  deliveryAddress: string | null;
  dietSnapshot: string;
  allergensSnapshot: string[];
  placedAt: Date;
  acceptedAt: Date | null;
  preparingAt: Date | null;
  outForDeliveryAt: Date | null;
  deliveredAt: Date | null;
  cancelledAt: Date | null;
}): OrderDto {
  const status = order.status as OrderStatus;
  return {
    id: order.id,
    status,
    restaurant: {
      id: order.restaurant.id,
      name: order.restaurant.name,
      city: order.restaurant.city as SupportedCity,
      cuisine: order.restaurant.cuisine,
    },
    items: order.items.map((item) => ({
      dishId: item.dishId,
      name: item.dishNameSnapshot,
      vegType: item.vegTypeSnapshot as VegType,
      jainFriendly: item.jainFriendlySnapshot,
      allergens: item.allergensSnapshot as Allergen[],
      unitPricePaise: item.unitPricePaise,
      unitPriceRupees: paiseToRupees(item.unitPricePaise),
      quantity: item.quantity,
      lineTotalPaise: item.lineTotalPaise,
      lineTotalRupees: paiseToRupees(item.lineTotalPaise),
    })),
    subtotalPaise: order.subtotalPaise,
    subtotalRupees: paiseToRupees(order.subtotalPaise),
    deliveryFeePaise: order.deliveryFeePaise,
    deliveryFeeRupees: paiseToRupees(order.deliveryFeePaise),
    totalPaise: order.totalPaise,
    totalRupees: paiseToRupees(order.totalPaise),
    etaMinutes: order.etaMinutes,
    deliveryAddress: order.deliveryAddress,
    dietSnapshot: order.dietSnapshot as Diet,
    allergensSnapshot: order.allergensSnapshot as Allergen[],
    canCancel: canCancelOrder(status),
    simulated: true,
    placedAt: order.placedAt.toISOString(),
    cancelledAt: order.cancelledAt ? order.cancelledAt.toISOString() : null,
    timeline: buildOrderTimeline({
      status,
      placedAt: order.placedAt,
      acceptedAt: order.acceptedAt,
      preparingAt: order.preparingAt,
      outForDeliveryAt: order.outForDeliveryAt,
      deliveredAt: order.deliveredAt,
      cancelledAt: order.cancelledAt,
    }),
  };
}

const TX_OPTIONS = { maxWait: 10_000, timeout: 20_000 } as const;

export function createOrderService(prisma: PrismaClient, config: OrderServiceConfig) {
  const now = (): Date => (config.clock ? config.clock() : new Date());

  async function validateCartForCheckout(
    client: Parameters<Parameters<PrismaClient['$transaction']>[0]>[0] | PrismaClient,
    userId: string,
    requestedBudgetRupees?: number,
  ) {
    const { profile, cart } = await loadCartWithDetails(client, userId);

    if (cart.items.length === 0 || !cart.restaurant) {
      throw new AppError(400, ERROR_CODES.EMPTY_CART, 'Your cart is empty. Add items before ordering.');
    }

    assertRestaurantOpen(cart.restaurant);

    const diet = profile.diet as Diet;
    const allergens = profile.allergens as Allergen[];
    for (const item of cart.items) {
      assertQuantityValid(item.quantity);
      assertDietCompatible(item.dish, diet);
      assertAllergenSafe(item.dish, allergens);
    }

    // Hardened budget policy: requestedBudgetRupees may only tighten the persisted profile budget.
    const activeBudgetPaise = resolveActiveBudgetPaise(
      profile.defaultBudgetPaise,
      requestedBudgetRupees,
    );
    const cartDto = formatCartDto({
      profile,
      cart,
      budgetPaise: activeBudgetPaise,
      deliverySpeedKmh: config.deliverySpeedKmh,
    });

    assertBudgetNotExceeded(cartDto.totalPaise, activeBudgetPaise);

    const userCoords = resolveUserCoordinates(profile);
    const previewFingerprint = computePreviewFingerprint({
      userId,
      cartId: cart.id,
      cartVersion: cart.version,
      restaurantId: cart.restaurant.id,
      items: cart.items.map((item) => ({
        dishId: item.dishId,
        quantity: item.quantity,
        unitPricePaise: item.dish.pricePaise,
      })),
      subtotalPaise: cartDto.subtotalPaise,
      deliveryFeePaise: cartDto.deliveryFeePaise,
      totalPaise: cartDto.totalPaise,
      budgetPaise: activeBudgetPaise,
      deliveryAddress: profile.address,
      deliveryLat: userCoords.lat,
      deliveryLng: userCoords.lng,
      diet,
      allergens,
    });

    return {
      profile,
      cart,
      cartDto,
      diet,
      allergens,
      userCoords,
      activeBudgetPaise,
      previewFingerprint,
    };
  }

  /**
   * Synchronizes an order's monotonic timestamp-based simulated status atomically.
   */
  async function syncOrderLifecycle(orderId: string, userId: string, currentTime: Date) {
    const order = await prisma.order.findFirst({
      where: { id: orderId, userId },
      include: ORDER_INCLUDE,
    });
    if (!order) {
      return null;
    }

    const computed = computeSimulatedLifecycle(
      {
        status: order.status as OrderStatus,
        placedAt: order.placedAt,
        acceptedAt: order.acceptedAt,
        preparingAt: order.preparingAt,
        outForDeliveryAt: order.outForDeliveryAt,
        deliveredAt: order.deliveredAt,
        cancelledAt: order.cancelledAt,
      },
      currentTime,
      config.lifecycleTimings,
    );

    if (!computed.changed) {
      return order;
    }

    await prisma.order.updateMany({
      where: { id: order.id, userId, status: order.status },
      data: {
        status: computed.nextStatus,
        acceptedAt: computed.timestamps.acceptedAt,
        preparingAt: computed.timestamps.preparingAt,
        outForDeliveryAt: computed.timestamps.outForDeliveryAt,
        deliveredAt: computed.timestamps.deliveredAt,
      },
    });

    return prisma.order.findFirst({
      where: { id: orderId, userId },
      include: ORDER_INCLUDE,
    });
  }

  return {
    /**
     * Reusable for POST /api/orders/preview and MCP tool `preview_order`.
     * NEVER creates an Order row.
     *
     * Supports two-stage high-value (> ₹2,000) confirmation within the 8 mandatory MCP tools:
     * - Stage 1 (no `reconfirmConfirmationId`): creates preview Confirmation (unconfirmed).
     * - Stage 2 (with `reconfirmConfirmationId` = Stage 1 token): validates Stage 1,
     *   atomically consumes Stage 1, and mints a fresh Stage 2 Confirmation marked
     *   with `highValueConfirmedAt` so `place_order` can proceed.
     */
    async previewOrder(userId: string, input: PreviewOrderInput = {}): Promise<OrderPreviewDto> {
      const currentTime = now();

      if (input.reconfirmConfirmationId) {
        return prisma.$transaction(async (tx) => {
          const checked = await validateCartForCheckout(tx, userId, input.budgetRupees);
          const stage1Hash = hashConfirmationToken(input.reconfirmConfirmationId!);
          const stage1 = await tx.confirmation.findUnique({ where: { tokenHash: stage1Hash } });

          if (!stage1) {
            throw new AppError(
              400,
              ERROR_CODES.CONFIRMATION_INVALID,
              'Stage 1 confirmation ID is invalid.',
            );
          }
          if (stage1.userId !== userId) {
            throw new AppError(
              403,
              ERROR_CODES.CONFIRMATION_MISMATCH,
              'Confirmation ID does not belong to the authenticated user.',
            );
          }
          if (stage1.consumedAt !== null) {
            throw new AppError(
              409,
              ERROR_CODES.CONFIRMATION_CONSUMED,
              'Stage 1 confirmation ID has already been used.',
            );
          }
          if (stage1.expiresAt.getTime() <= currentTime.getTime()) {
            throw new AppError(
              400,
              ERROR_CODES.CONFIRMATION_EXPIRED,
              'Stage 1 confirmation ID has expired. Preview the order again.',
            );
          }
          if (
            stage1.cartId !== checked.cart.id ||
            stage1.cartVersion !== checked.cart.version ||
            stage1.previewFingerprint !== checked.previewFingerprint ||
            stage1.amountPaise !== checked.cartDto.totalPaise
          ) {
            throw new AppError(
              409,
              ERROR_CODES.CONFIRMATION_MISMATCH,
              'Order terms changed after Stage 1 preview. Preview the order again.',
            );
          }

          // Consume Stage 1 atomically so it cannot be replayed.
          const consumed = await tx.confirmation.updateMany({
            where: {
              id: stage1.id,
              userId,
              consumedAt: null,
              expiresAt: { gt: currentTime },
            },
            data: { consumedAt: currentTime },
          });
          if (consumed.count !== 1) {
            throw new AppError(
              409,
              ERROR_CODES.CONFIRMATION_CONSUMED,
              'Stage 1 confirmation ID has already been consumed.',
            );
          }

          const stage2Token = generateConfirmationToken();
          const stage2Hash = hashConfirmationToken(stage2Token);
          const expiresAt = new Date(currentTime.getTime() + config.confirmationTtlSeconds * 1000);
          const requiresHighValue = requiresHighValueConfirmation(checked.cartDto.totalPaise);

          await tx.confirmation.create({
            data: {
              tokenHash: stage2Hash,
              userId,
              cartId: checked.cart.id,
              cartVersion: checked.cart.version,
              previewFingerprint: checked.previewFingerprint,
              amountPaise: checked.cartDto.totalPaise,
              requiresHighValueReconfirm: requiresHighValue,
              highValueConfirmedAt: currentTime,
              expiresAt,
            },
          });

          return {
            confirmationId: stage2Token,
            expiresAt: expiresAt.toISOString(),
            cartId: checked.cart.id,
            cartVersion: checked.cart.version,
            restaurant: checked.cartDto.restaurant!,
            items: checked.cartDto.items,
            subtotalPaise: checked.cartDto.subtotalPaise,
            subtotalRupees: checked.cartDto.subtotalRupees,
            deliveryFeePaise: checked.cartDto.deliveryFeePaise,
            deliveryFeeRupees: checked.cartDto.deliveryFeeRupees,
            totalPaise: checked.cartDto.totalPaise,
            totalRupees: checked.cartDto.totalRupees,
            eta: checked.cartDto.eta!,
            budgetPaise: checked.activeBudgetPaise,
            budgetRupees: paiseToRupees(checked.activeBudgetPaise),
            requiresHighValueReconfirm: requiresHighValue,
            highValueConfirmed: true,
            deliveryAddress: checked.profile.address,
            usesCityCenterFallback: checked.userCoords.usesCityCenterFallback,
            dietSnapshot: checked.diet,
            allergensSnapshot: checked.allergens,
          };
        }, TX_OPTIONS);
      }

      const checked = await validateCartForCheckout(prisma, userId, input.budgetRupees);
      const rawToken = generateConfirmationToken();
      const tokenHash = hashConfirmationToken(rawToken);
      const expiresAt = new Date(currentTime.getTime() + config.confirmationTtlSeconds * 1000);
      const requiresHighValue = requiresHighValueConfirmation(checked.cartDto.totalPaise);

      await prisma.confirmation.create({
        data: {
          tokenHash,
          userId,
          cartId: checked.cart.id,
          cartVersion: checked.cart.version,
          previewFingerprint: checked.previewFingerprint,
          amountPaise: checked.cartDto.totalPaise,
          requiresHighValueReconfirm: requiresHighValue,
          highValueConfirmedAt: null,
          expiresAt,
        },
      });

      return {
        confirmationId: rawToken,
        expiresAt: expiresAt.toISOString(),
        cartId: checked.cart.id,
        cartVersion: checked.cart.version,
        restaurant: checked.cartDto.restaurant!,
        items: checked.cartDto.items,
        subtotalPaise: checked.cartDto.subtotalPaise,
        subtotalRupees: checked.cartDto.subtotalRupees,
        deliveryFeePaise: checked.cartDto.deliveryFeePaise,
        deliveryFeeRupees: checked.cartDto.deliveryFeeRupees,
        totalPaise: checked.cartDto.totalPaise,
        totalRupees: checked.cartDto.totalRupees,
        eta: checked.cartDto.eta!,
        budgetPaise: checked.activeBudgetPaise,
        budgetRupees: paiseToRupees(checked.activeBudgetPaise),
        requiresHighValueReconfirm: requiresHighValue,
        highValueConfirmed: false,
        deliveryAddress: checked.profile.address,
        usesCityCenterFallback: checked.userCoords.usesCityCenterFallback,
        dietSnapshot: checked.diet,
        allergensSnapshot: checked.allergens,
      };
    },

    /**
     * Explicit REST high-value confirmation endpoint (kept for Phase 2 UI compatibility).
     */
    async confirmHighValueOrder(
      userId: string,
      input: ConfirmHighValueInput,
    ): Promise<HighValueConfirmationDto> {
      const currentTime = now();
      const tokenHash = hashConfirmationToken(input.confirmationId);

      const confirmation = await prisma.confirmation.findUnique({
        where: { tokenHash },
      });

      if (!confirmation) {
        throw new AppError(400, ERROR_CODES.CONFIRMATION_INVALID, 'Confirmation ID is invalid.');
      }
      if (confirmation.userId !== userId) {
        throw new AppError(
          403,
          ERROR_CODES.CONFIRMATION_MISMATCH,
          'Confirmation ID does not belong to the authenticated user.',
        );
      }
      if (confirmation.consumedAt !== null) {
        throw new AppError(
          409,
          ERROR_CODES.CONFIRMATION_CONSUMED,
          'Confirmation ID has already been used.',
        );
      }
      if (confirmation.expiresAt.getTime() <= currentTime.getTime()) {
        throw new AppError(
          400,
          ERROR_CODES.CONFIRMATION_EXPIRED,
          'Confirmation ID has expired. Please preview the order again.',
        );
      }

      const confirmedAt = confirmation.highValueConfirmedAt ?? currentTime;
      if (!confirmation.highValueConfirmedAt) {
        const result = await prisma.confirmation.updateMany({
          where: {
            id: confirmation.id,
            userId,
            consumedAt: null,
            expiresAt: { gt: currentTime },
          },
          data: {
            highValueConfirmedAt: confirmedAt,
          },
        });
        if (result.count !== 1) {
          throw new AppError(
            409,
            ERROR_CODES.CONCURRENT_MODIFICATION,
            'Confirmation state changed concurrently. Please preview the order again.',
          );
        }
      }

      return {
        confirmationId: input.confirmationId,
        highValueConfirmed: true,
        highValueConfirmedAt: confirmedAt.toISOString(),
        expiresAt: confirmation.expiresAt.toISOString(),
        totalPaise: confirmation.amountPaise,
        totalRupees: paiseToRupees(confirmation.amountPaise),
      };
    },

    /**
     * Reusable for POST /api/orders/place and MCP tool `place_order`.
     * Concurrency hardening (Phase 3):
     *   Atomically claims the Cart row by expected `version` FIRST inside the
     *   transaction (row-level lock in PostgreSQL), AND atomically consumes the
     *   Confirmation row. Even two concurrent calls using *DIFFERENT* valid
     *   confirmation IDs for the same cart version cannot produce duplicate orders.
     */
    async placeOrder(userId: string, input: PlaceOrderInput): Promise<OrderDto> {
      const currentTime = now();
      const tokenHash = hashConfirmationToken(input.confirmationId);

      return prisma.$transaction(async (tx) => {
        const confirmation = await tx.confirmation.findUnique({
          where: { tokenHash },
        });

        if (!confirmation) {
          throw new AppError(400, ERROR_CODES.CONFIRMATION_INVALID, 'Confirmation ID is invalid.');
        }
        if (confirmation.userId !== userId) {
          throw new AppError(
            403,
            ERROR_CODES.CONFIRMATION_MISMATCH,
            'Confirmation ID does not belong to the authenticated user.',
          );
        }
        if (confirmation.consumedAt !== null) {
          throw new AppError(
            409,
            ERROR_CODES.CONFIRMATION_CONSUMED,
            'Confirmation ID has already been consumed.',
          );
        }
        if (confirmation.expiresAt.getTime() <= currentTime.getTime()) {
          throw new AppError(
            400,
            ERROR_CODES.CONFIRMATION_EXPIRED,
            'Confirmation ID has expired. Please preview the order again.',
          );
        }

        const checked = await validateCartForCheckout(tx, userId, input.budgetRupees);

        if (confirmation.cartId !== checked.cart.id) {
          throw new AppError(
            409,
            ERROR_CODES.CONFIRMATION_MISMATCH,
            'Confirmation ID does not match the current cart.',
          );
        }
        if (confirmation.cartVersion !== checked.cart.version) {
          throw new AppError(
            409,
            ERROR_CODES.CONFIRMATION_MISMATCH,
            'Your cart changed after preview. Please preview the order again.',
          );
        }
        if (
          confirmation.previewFingerprint !== checked.previewFingerprint ||
          confirmation.amountPaise !== checked.cartDto.totalPaise
        ) {
          throw new AppError(
            409,
            ERROR_CODES.CONFIRMATION_MISMATCH,
            'Order terms (prices, items, budget, delivery details, or dietary profile) changed after preview. Please preview again.',
          );
        }

        if (
          (confirmation.requiresHighValueReconfirm ||
            requiresHighValueConfirmation(checked.cartDto.totalPaise)) &&
          confirmation.highValueConfirmedAt === null
        ) {
          throw new AppError(
            409,
            ERROR_CODES.HIGH_VALUE_CONFIRMATION_REQUIRED,
            'Orders above ₹2,000 require explicit second-step confirmation. Ask the user to confirm, then call preview_order with reconfirmConfirmationId set to this confirmationId to obtain the final placement token.',
            {
              totalPaise: checked.cartDto.totalPaise,
              thresholdPaise: 200_000,
            },
          );
        }

        // 1) Atomic cart version claim — blocks concurrent calls even with DIFFERENT confirmation IDs!
        const claimedCart = await tx.cart.updateMany({
          where: {
            id: checked.cart.id,
            userId,
            version: confirmation.cartVersion,
          },
          data: {
            restaurantId: null,
            version: { increment: 1 },
          },
        });
        if (claimedCart.count !== 1) {
          throw new AppError(
            409,
            ERROR_CODES.CONCURRENT_MODIFICATION,
            'Another order or cart mutation was processed concurrently. Please preview again.',
          );
        }

        // 2) Atomic single-use confirmation consumption.
        const consumed = await tx.confirmation.updateMany({
          where: {
            id: confirmation.id,
            userId,
            consumedAt: null,
            expiresAt: { gt: currentTime },
            cartVersion: confirmation.cartVersion,
          },
          data: {
            consumedAt: currentTime,
          },
        });
        if (consumed.count !== 1) {
          throw new AppError(
            409,
            ERROR_CODES.CONFIRMATION_CONSUMED,
            'Confirmation ID has already been consumed or invalidated.',
          );
        }

        const order = await tx.order.create({
          data: {
            userId,
            restaurantId: checked.cart.restaurant!.id,
            confirmationId: confirmation.id,
            status: 'PLACED',
            subtotalPaise: checked.cartDto.subtotalPaise,
            deliveryFeePaise: DEFAULT_DELIVERY_FEE_PAISE,
            totalPaise: checked.cartDto.totalPaise,
            etaMinutes: checked.cartDto.eta!.totalMinutes,
            deliveryAddress: checked.profile.address,
            deliveryLat: checked.userCoords.lat,
            deliveryLng: checked.userCoords.lng,
            dietSnapshot: checked.diet,
            allergensSnapshot: checked.allergens,
            placedAt: currentTime,
            items: {
              create: checked.cart.items.map((item) => ({
                dishId: item.dishId,
                dishNameSnapshot: item.dish.name,
                vegTypeSnapshot: item.dish.vegType,
                jainFriendlySnapshot: item.dish.jainFriendly,
                allergensSnapshot: item.dish.allergens,
                unitPricePaise: item.dish.pricePaise,
                quantity: item.quantity,
                lineTotalPaise: item.dish.pricePaise * item.quantity,
              })),
            },
          },
          include: ORDER_INCLUDE,
        });

        await tx.cartItem.deleteMany({ where: { cartId: checked.cart.id } });

        return toOrderDto(order);
      }, TX_OPTIONS);
    },

    async listOrders(userId: string, query: ListOrdersQuery): Promise<ListOrdersResponseDto> {
      const currentTime = now();
      const [total, rawOrders] = await Promise.all([
        prisma.order.count({ where: { userId } }),
        prisma.order.findMany({
          where: { userId },
          orderBy: [{ placedAt: 'desc' }, { id: 'desc' }],
          skip: query.offset,
          take: query.limit,
          select: { id: true },
        }),
      ]);

      const orders: OrderDto[] = [];
      for (const entry of rawOrders) {
        const synced = await syncOrderLifecycle(entry.id, userId, currentTime);
        if (synced) {
          orders.push(toOrderDto(synced));
        }
      }

      return {
        orders,
        total,
        limit: query.limit,
        offset: query.offset,
      };
    },

    /**
     * Reusable for GET /api/orders/:orderId and MCP tool `track_order`.
     */
    async trackOrder(userId: string, orderId: string): Promise<OrderDto> {
      const synced = await syncOrderLifecycle(orderId, userId, now());
      if (!synced) {
        throw new AppError(404, ERROR_CODES.NOT_FOUND, `Order "${orderId}" was not found.`, {
          orderId,
        });
      }
      return toOrderDto(synced);
    },

    /**
     * Reusable for POST /api/orders/:orderId/cancel and MCP tool `cancel_order`.
     */
    async cancelOrder(userId: string, orderId: string): Promise<OrderDto> {
      const currentTime = now();
      const synced = await syncOrderLifecycle(orderId, userId, currentTime);

      if (!synced) {
        throw new AppError(404, ERROR_CODES.NOT_FOUND, `Order "${orderId}" was not found.`, {
          orderId,
        });
      }

      if (synced.status === 'CANCELLED') {
        return toOrderDto(synced);
      }

      if (!canCancelOrder(synced.status as OrderStatus)) {
        throw new AppError(
          409,
          ERROR_CODES.ORDER_NOT_CANCELLABLE,
          `Order "${orderId}" cannot be cancelled once it is ${synced.status}.`,
          { orderId, status: synced.status },
        );
      }

      const updated = await prisma.order.updateMany({
        where: {
          id: orderId,
          userId,
          status: { in: ['PLACED', 'ACCEPTED', 'PREPARING'] },
        },
        data: {
          status: 'CANCELLED',
          cancelledAt: currentTime,
        },
      });

      const finalOrder = await prisma.order.findFirst({
        where: { id: orderId, userId },
        include: ORDER_INCLUDE,
      });

      if (!finalOrder) {
        throw new AppError(404, ERROR_CODES.NOT_FOUND, `Order "${orderId}" was not found.`);
      }

      if (updated.count === 0 && finalOrder.status !== 'CANCELLED') {
        throw new AppError(
          409,
          ERROR_CODES.ORDER_NOT_CANCELLABLE,
          `Order "${orderId}" transitioned to ${finalOrder.status} and can no longer be cancelled.`,
          { orderId, status: finalOrder.status },
        );
      }

      return toOrderDto(finalOrder);
    },
  };
}
