'use client';

import type { OrderDto, OrderStatus } from '@twiggy/shared';
import { useEffect, useState } from 'react';
import { apiClient, streamOrderTrack } from '@/lib/api';

const ACTIVE_STEPS: readonly OrderStatus[] = [
  'PLACED',
  'ACCEPTED',
  'PREPARING',
  'OUT_FOR_DELIVERY',
  'DELIVERED',
];

const STEP_LABELS: Record<OrderStatus, string> = {
  PLACED: 'Placed',
  ACCEPTED: 'Accepted',
  PREPARING: 'Preparing',
  OUT_FOR_DELIVERY: 'On the way',
  DELIVERED: 'Delivered',
  CANCELLED: 'Cancelled',
};

export function LiveOrderTracker({
  initialOrder,
  onOrderUpdated,
}: {
  initialOrder: OrderDto;
  onOrderUpdated?: (order: OrderDto) => void;
}) {
  const [order, setOrder] = useState<OrderDto>(initialOrder);
  const [mode, setMode] = useState<'streaming' | 'polling' | 'done'>(
    initialOrder.status === 'DELIVERED' || initialOrder.status === 'CANCELLED' ? 'done' : 'streaming',
  );

  useEffect(() => {
    setOrder(initialOrder);
    if (initialOrder.status === 'DELIVERED' || initialOrder.status === 'CANCELLED') {
      setMode('done');
    } else {
      setMode('streaming');
    }
  }, [initialOrder]);

  useEffect(() => {
    const isTerminal = order.status === 'DELIVERED' || order.status === 'CANCELLED';
    if (isTerminal) {
      setMode('done');
      return;
    }

    const controller = new AbortController();
    let pollTimer: NodeJS.Timeout | null = null;
    let active = true;

    const startPollingFallback = () => {
      if (!active) return;
      setMode('polling');
      pollTimer = setInterval(() => {
        void apiClient
          .trackOrder(order.id)
          .then(({ order: fresh }) => {
            if (!active) return;
            setOrder(fresh);
            onOrderUpdated?.(fresh);
            if (fresh.status === 'DELIVERED' || fresh.status === 'CANCELLED') {
              setMode('done');
              if (pollTimer) clearInterval(pollTimer);
            }
          })
          .catch(() => {});
      }, 10_000);
    };

    void streamOrderTrack({
      orderId: order.id,
      signal: controller.signal,
      onEvent: (event) => {
        if (!active) return;
        if (event.type === 'order_update') {
          setOrder(event.order);
          onOrderUpdated?.(event.order);
          if (event.order.status === 'DELIVERED' || event.order.status === 'CANCELLED') {
            setMode('done');
          }
        } else if (event.type === 'done' && event.terminal) {
          setMode('done');
        }
      },
    }).catch(() => {
      if (!controller.signal.aborted && active) {
        startPollingFallback();
      }
    });

    return () => {
      active = false;
      controller.abort();
      if (pollTimer) clearInterval(pollTimer);
    };
  }, [order.id, order.status, onOrderUpdated]);

  const currentIdx = ACTIVE_STEPS.indexOf(order.status);
  const reachedMap = new Map(order.timeline.map((t) => [t.status, t.timestamp]));

  return (
    <div className="space-y-2.5">
      <div className="flex flex-wrap items-center justify-between gap-2 text-[11px]">
        <span className="font-medium text-stone-600">
          Simulated lifecycle{' '}
          {mode === 'streaming' && (
            <span className="ml-1 inline-flex items-center gap-1 rounded-full bg-emerald-50 px-2 py-0.5 text-ok font-semibold">
              <span className="h-1.5 w-1.5 rounded-full bg-ok" aria-hidden="true" />
              Live
            </span>
          )}
          {mode === 'polling' && (
            <span className="ml-1 rounded-full bg-amber-50 px-2 py-0.5 text-amber-800 font-medium">
              Auto-refresh
            </span>
          )}
        </span>
        <span className="font-semibold text-ink">ETA ~{order.etaMinutes} min</span>
      </div>

      {order.status === 'CANCELLED' ? (
        <div className="rounded-xl border border-danger/20 bg-red-50 px-3 py-2 text-xs text-danger font-medium">
          Order cancelled
          {order.cancelledAt ? ` at ${new Date(order.cancelledAt).toLocaleTimeString()}` : ''}.
        </div>
      ) : (
        <ol className="grid grid-cols-5 gap-1.5" aria-label="Order progress timeline">
          {ACTIVE_STEPS.map((step, idx) => {
            const reached = idx <= currentIdx;
            const ts = reachedMap.get(step);
            return (
              <li key={step} className="flex flex-col gap-1">
                <span
                  className={`h-1.5 w-full rounded-full ${
                    reached ? 'bg-brand-600' : 'bg-stone-200'
                  }`}
                />
                <span
                  className={`text-[10px] leading-tight ${
                    reached ? 'font-semibold text-ink' : 'text-stone-400'
                  }`}
                >
                  {STEP_LABELS[step]}
                </span>
                {ts && (
                  <span className="text-[9px] text-stone-500">
                    {new Date(ts).toLocaleTimeString([], { hour: '2-digit', minute: '2-digit', second: '2-digit' })}
                  </span>
                )}
              </li>
            );
          })}
        </ol>
      )}
    </div>
  );
}
