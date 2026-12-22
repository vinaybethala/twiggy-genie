import {
  CANCELLABLE_ORDER_STATUSES,
  type OrderStatus,
  type OrderTimelineEntryDto,
} from '@twiggy/shared';

export interface LifecycleTimings {
  acceptedAfterSeconds: number;
  preparingAfterSeconds: number;
  outForDeliveryAfterSeconds: number;
  deliveredAfterSeconds: number;
}

export const DEFAULT_LIFECYCLE_TIMINGS: LifecycleTimings = {
  acceptedAfterSeconds: 15,
  preparingAfterSeconds: 45,
  outForDeliveryAfterSeconds: 120,
  deliveredAfterSeconds: 240,
};

export interface OrderLifecycleRecord {
  status: OrderStatus;
  placedAt: Date;
  acceptedAt: Date | null;
  preparingAt: Date | null;
  outForDeliveryAt: Date | null;
  deliveredAt: Date | null;
  cancelledAt: Date | null;
}

const ACTIVE_SEQUENCE: readonly OrderStatus[] = [
  'PLACED',
  'ACCEPTED',
  'PREPARING',
  'OUT_FOR_DELIVERY',
  'DELIVERED',
];

function statusRank(status: OrderStatus): number {
  return ACTIVE_SEQUENCE.indexOf(status);
}

export function canCancelOrder(status: OrderStatus): boolean {
  return CANCELLABLE_ORDER_STATUSES.includes(status);
}

/**
 * Computes the simulated monotonic lifecycle state based strictly on
 * `placedAt` and `now` (works identically across server restarts with zero timers).
 * Never regresses delivered/later orders and never resurrects cancelled orders.
 */
export function computeSimulatedLifecycle(
  order: OrderLifecycleRecord,
  now: Date,
  timings: LifecycleTimings = DEFAULT_LIFECYCLE_TIMINGS,
): {
  nextStatus: OrderStatus;
  changed: boolean;
  timestamps: {
    acceptedAt: Date | null;
    preparingAt: Date | null;
    outForDeliveryAt: Date | null;
    deliveredAt: Date | null;
  };
} {
  const timestamps = {
    acceptedAt: order.acceptedAt,
    preparingAt: order.preparingAt,
    outForDeliveryAt: order.outForDeliveryAt,
    deliveredAt: order.deliveredAt,
  };

  if (order.status === 'CANCELLED' || order.status === 'DELIVERED') {
    return { nextStatus: order.status, changed: false, timestamps };
  }

  const placedMs = order.placedAt.getTime();
  const elapsedSeconds = Math.max(0, (now.getTime() - placedMs) / 1000);

  let derived: OrderStatus = 'PLACED';
  if (elapsedSeconds >= timings.deliveredAfterSeconds) {
    derived = 'DELIVERED';
  } else if (elapsedSeconds >= timings.outForDeliveryAfterSeconds) {
    derived = 'OUT_FOR_DELIVERY';
  } else if (elapsedSeconds >= timings.preparingAfterSeconds) {
    derived = 'PREPARING';
  } else if (elapsedSeconds >= timings.acceptedAfterSeconds) {
    derived = 'ACCEPTED';
  }

  const nextStatus = statusRank(derived) > statusRank(order.status) ? derived : order.status;
  const nextRank = statusRank(nextStatus);

  if (nextRank >= statusRank('ACCEPTED') && !timestamps.acceptedAt) {
    timestamps.acceptedAt = new Date(placedMs + timings.acceptedAfterSeconds * 1000);
  }
  if (nextRank >= statusRank('PREPARING') && !timestamps.preparingAt) {
    timestamps.preparingAt = new Date(placedMs + timings.preparingAfterSeconds * 1000);
  }
  if (nextRank >= statusRank('OUT_FOR_DELIVERY') && !timestamps.outForDeliveryAt) {
    timestamps.outForDeliveryAt = new Date(placedMs + timings.outForDeliveryAfterSeconds * 1000);
  }
  if (nextRank >= statusRank('DELIVERED') && !timestamps.deliveredAt) {
    timestamps.deliveredAt = new Date(placedMs + timings.deliveredAfterSeconds * 1000);
  }

  return {
    nextStatus,
    changed: nextStatus !== order.status,
    timestamps,
  };
}

export function buildOrderTimeline(order: OrderLifecycleRecord): OrderTimelineEntryDto[] {
  const timeline: OrderTimelineEntryDto[] = [
    { status: 'PLACED', timestamp: order.placedAt.toISOString(), reached: true },
  ];

  if (order.acceptedAt) {
    timeline.push({ status: 'ACCEPTED', timestamp: order.acceptedAt.toISOString(), reached: true });
  }
  if (order.preparingAt) {
    timeline.push({ status: 'PREPARING', timestamp: order.preparingAt.toISOString(), reached: true });
  }
  if (order.outForDeliveryAt) {
    timeline.push({
      status: 'OUT_FOR_DELIVERY',
      timestamp: order.outForDeliveryAt.toISOString(),
      reached: true,
    });
  }
  if (order.deliveredAt) {
    timeline.push({ status: 'DELIVERED', timestamp: order.deliveredAt.toISOString(), reached: true });
  }
  if (order.cancelledAt) {
    timeline.push({ status: 'CANCELLED', timestamp: order.cancelledAt.toISOString(), reached: true });
  }

  return timeline;
}
