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
  PLACED: 'Order placed',
  ACCEPTED: 'Accepted',
  PREPARING: 'Preparing',
  OUT_FOR_DELIVERY: 'Out for delivery',
  DELIVERED: 'Delivered',
  CANCELLED: 'Cancelled',
};

const STEP_ICONS: Record<OrderStatus, string> = {
  PLACED: 'M9 5H7a2 2 0 00-2 2v12a2 2 0 002 2h10a2 2 0 002-2V7a2 2 0 00-2-2h-2M9 5a2 2 0 002 2h2a2 2 0 002-2',
  ACCEPTED: 'M5 13l4 4L19 7',
  PREPARING: 'M12 6v6l4 2m6-2a10 10 0 11-20 0 10 10 0 0120 0z',
  OUT_FOR_DELIVERY: 'M13 16V6a1 1 0 00-1-1H4a1 1 0 00-1 1v10m10 0H3m10 0h2m4 0a2 2 0 104 0m-4 0h-2m0-6h3l3 4v2',
  DELIVERED: 'M3 12l2-2m0 0l7-7 7 7M5 10v10a1 1 0 001 1h3m10-11l2 2m-2-2v10a1 1 0 01-1 1h-3',
  CANCELLED: 'M6 18L18 6M6 6l12 12',
};

export function formatReadableOrderStatus(status: OrderStatus): string {
  return STEP_LABELS[status] ?? status.replaceAll('_', ' ');
}

export function LiveOrderTracker({
  initialOrder,
  onOrderUpdated,
}: {
  initialOrder: OrderDto;
  onOrderUpdated?: (order: OrderDto) => void;
}) {
  const [order, setOrder] = useState<OrderDto>(initialOrder);
  const [mode, setMode] = useState<'streaming' | 'polling' | 'done'>(
    initialOrder.status === 'DELIVERED' || initialOrder.status === 'CANCELLED'
      ? 'done'
      : 'streaming',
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
    <div className="space-y-3">
      <div className="flex flex-wrap items-center justify-between gap-2 text-[11px]">
        <span className="font-medium text-stone-600">
          Simulated lifecycle{' '}
          {mode === 'streaming' && (
            <span className="ml-1 inline-flex items-center gap-1 rounded-full bg-emerald-50 px-2 py-0.5 font-semibold text-ok">
              <span className="h-1.5 w-1.5 animate-pulse rounded-full bg-ok" aria-hidden="true" />
              Live
            </span>
          )}
          {mode === 'polling' && (
            <span className="ml-1 rounded-full bg-amber-50 px-2 py-0.5 font-medium text-amber-800">
              Auto-refresh
            </span>
          )}
        </span>
        <span className="font-semibold text-ink">Simulated ETA ~{order.etaMinutes} min</span>
      </div>

      {order.status === 'CANCELLED' ? (
        <div className="flex items-center gap-2 rounded-xl border border-danger/25 bg-red-50 px-3 py-2 text-xs font-medium text-danger">
          <svg className="h-4 w-4 shrink-0" fill="none" viewBox="0 0 24 24" stroke="currentColor" strokeWidth={2} aria-hidden="true">
            <path strokeLinecap="round" strokeLinejoin="round" d={STEP_ICONS.CANCELLED} />
          </svg>
          <span>
            Order cancelled
            {order.cancelledAt ? ` at ${new Date(order.cancelledAt).toLocaleTimeString()}` : ''}.
          </span>
        </div>
      ) : (
        <ol className="grid grid-cols-5 gap-1.5" aria-label="Order progress timeline">
          {ACTIVE_STEPS.map((step, idx) => {
            const reached = idx <= currentIdx;
            const current = idx === currentIdx;
            const ts = reachedMap.get(step);
            return (
              <li key={step} className="flex flex-col items-start gap-1">
                <div className="flex w-full items-center gap-1">
                  <span
                    className={`inline-flex h-6 w-6 shrink-0 items-center justify-center rounded-full border ${
                      reached
                        ? 'border-brand-600 bg-brand-600 text-white'
                        : 'border-stone-200 bg-white text-stone-400'
                    } ${current ? 'ring-2 ring-brand-200' : ''}`}
                  >
                    <svg className="h-3.5 w-3.5" fill="none" viewBox="0 0 24 24" stroke="currentColor" strokeWidth={2} aria-hidden="true">
                      <path strokeLinecap="round" strokeLinejoin="round" d={STEP_ICONS[step]} />
                    </svg>
                  </span>
                  {idx < ACTIVE_STEPS.length - 1 && (
                    <span
                      className={`h-0.5 flex-1 rounded-full ${
                        idx < currentIdx ? 'bg-brand-600' : 'bg-stone-200'
                      }`}
                    />
                  )}
                </div>
                <span
                  className={`text-[10px] leading-tight ${
                    reached ? 'font-semibold text-ink' : 'text-stone-400'
                  }`}
                >
                  {STEP_LABELS[step]}
                </span>
                {ts && (
                  <span className="text-[9px] text-stone-500">
                    {new Date(ts).toLocaleTimeString([], {
                      hour: '2-digit',
                      minute: '2-digit',
                      second: '2-digit',
                    })}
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
