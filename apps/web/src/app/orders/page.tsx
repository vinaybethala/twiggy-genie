'use client';

import type { CartDto, OrderDto, OrderPreviewDto } from '@twiggy/shared';
import Link from 'next/link';
import { useCallback, useEffect, useState } from 'react';
import { LiveOrderTracker } from '@/components/OrderTracker';
import { useAuth } from '@/hooks/useAuth';
import { ApiClientError, apiClient } from '@/lib/api';

export default function OrdersPage() {
  const { user, loading: authLoading } = useAuth();
  const [cart, setCart] = useState<CartDto | null>(null);
  const [orders, setOrders] = useState<OrderDto[]>([]);
  const [preview, setPreview] = useState<OrderPreviewDto | null>(null);
  const [highValueConfirmed, setHighValueConfirmed] = useState(false);
  const [budgetOverride, setBudgetOverride] = useState('');
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [notice, setNotice] = useState<string | null>(null);

  const parsedBudget = budgetOverride.trim() ? Number(budgetOverride) : undefined;

  const refreshAll = useCallback(async () => {
    try {
      const [{ cart: fetchedCart }, { orders: fetchedOrders }] = await Promise.all([
        apiClient.getCart(
          parsedBudget && Number.isInteger(parsedBudget) && parsedBudget >= 50
            ? parsedBudget
            : undefined,
        ),
        apiClient.listOrders(20, 0),
      ]);
      setCart(fetchedCart);
      setOrders(fetchedOrders);
    } catch (err) {
      setError(err instanceof ApiClientError ? err.message : 'Unable to load cart or orders.');
    }
  }, [parsedBudget]);

  useEffect(() => {
    if (!authLoading && user) {
      void refreshAll();
    }
  }, [authLoading, refreshAll, user]);

  const handleQty = async (dishId: string, nextQty: number) => {
    setBusy(true);
    setError(null);
    setNotice(null);
    setPreview(null);
    setHighValueConfirmed(false);
    try {
      const { cart: updated } =
        nextQty <= 0
          ? await apiClient.removeCartItem(dishId)
          : await apiClient.updateCartItem(dishId, nextQty, parsedBudget);
      setCart(updated);
    } catch (err) {
      setError(err instanceof ApiClientError ? err.message : 'Unable to update quantity.');
    } finally {
      setBusy(false);
    }
  };

  const handleClearCart = async () => {
    setBusy(true);
    setError(null);
    setPreview(null);
    setHighValueConfirmed(false);
    try {
      const { cart: cleared } = await apiClient.clearCart();
      setCart(cleared);
      setNotice('Cart cleared.');
    } catch (err) {
      setError(err instanceof ApiClientError ? err.message : 'Unable to clear cart.');
    } finally {
      setBusy(false);
    }
  };

  const handlePreview = async () => {
    setBusy(true);
    setError(null);
    setNotice(null);
    setHighValueConfirmed(false);
    try {
      const { preview: generated } = await apiClient.previewOrder(parsedBudget);
      setPreview(generated);
    } catch (err) {
      setError(err instanceof ApiClientError ? err.message : 'Unable to preview order.');
    } finally {
      setBusy(false);
    }
  };

  const handleHighValueConfirm = async () => {
    if (!preview) return;
    setBusy(true);
    setError(null);
    try {
      await apiClient.confirmHighValueOrder(preview.confirmationId);
      setHighValueConfirmed(true);
      setNotice('Additional high-value confirmation recorded. You may now place the order.');
    } catch (err) {
      setError(err instanceof ApiClientError ? err.message : 'Unable to confirm high-value order.');
    } finally {
      setBusy(false);
    }
  };

  const handlePlaceOrder = async () => {
    if (!preview) return;
    setBusy(true);
    setError(null);
    try {
      const { order } = await apiClient.placeOrder(preview.confirmationId, parsedBudget);
      setPreview(null);
      setHighValueConfirmed(false);
      setNotice(`Simulated order ${order.id} placed (status: ${order.status}).`);
      await refreshAll();
    } catch (err) {
      setError(err instanceof ApiClientError ? err.message : 'Unable to place order.');
    } finally {
      setBusy(false);
    }
  };

  const handleCancelOrder = async (orderId: string) => {
    setBusy(true);
    setError(null);
    setNotice(null);
    try {
      const { order } = await apiClient.cancelOrder(orderId);
      setNotice(`Order ${order.id} is now ${order.status}.`);
      await refreshAll();
    } catch (err) {
      setError(err instanceof ApiClientError ? err.message : 'Unable to cancel order.');
    } finally {
      setBusy(false);
    }
  };

  const handleOrderUpdated = useCallback((updated: OrderDto) => {
    setOrders((prev) => prev.map((o) => (o.id === updated.id ? updated : o)));
  }, []);

  if (authLoading) {
    return <p className="py-10 text-center text-sm text-stone-600">Loading orders…</p>;
  }

  if (!user) {
    return (
      <div className="mx-auto max-w-lg py-10">
        <div className="tg-card p-8 text-center">
          <h1 className="text-xl font-bold text-ink">Sign in to view cart &amp; live orders</h1>
          <Link href="/login" className="tg-btn-primary mt-5">
            Sign in
          </Link>
        </div>
      </div>
    );
  }

  return (
    <div className="space-y-8">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <h1 className="text-2xl font-bold tracking-tight text-ink">Orders &amp; Cart</h1>
          <p className="text-sm text-stone-600">
            Live status tracking streams over authenticated SSE with automatic polling fallback.
          </p>
        </div>
        <div className="flex gap-2">
          <button type="button" onClick={() => void refreshAll()} className="tg-btn-secondary py-2 text-xs">
            Refresh
          </button>
          <Link href="/restaurants" className="tg-btn-primary py-2 text-xs">
            Browse restaurants
          </Link>
        </div>
      </div>

      {error && (
        <div role="alert" className="rounded-xl border border-danger/30 bg-red-50 px-4 py-3 text-sm text-danger">
          {error}
        </div>
      )}

      {notice && (
        <div role="status" className="rounded-xl border border-ok/30 bg-emerald-50 px-4 py-3 text-sm font-medium text-ok">
          {notice}
        </div>
      )}

      <section className="tg-card p-6">
        <div className="flex flex-wrap items-center justify-between gap-3 border-b border-stone-200 pb-4">
          <div>
            <h2 className="text-lg font-bold text-ink">Your Cart</h2>
            {cart && (
              <p className="text-xs text-stone-500">
                {cart.restaurant ? `${cart.restaurant.name} (${cart.restaurant.id})` : 'Empty'} ·
                v{cart.version} · Authorized cap ₹{cart.budgetRupees.toFixed(0)}
              </p>
            )}
          </div>
          <div className="flex items-center gap-2">
            <input
              type="number"
              min={50}
              value={budgetOverride}
              onChange={(e) => setBudgetOverride(e.target.value)}
              placeholder="Lower cap (₹)"
              title="Optional tighter budget cap (cannot exceed your authorized profile budget)"
              aria-label="Optional lower budget cap in rupees"
              className="tg-input w-36 py-1.5 text-xs"
            />
            {cart && cart.items.length > 0 && (
              <button type="button" disabled={busy} onClick={() => void handleClearCart()} className="tg-btn-secondary py-1.5 px-3 text-xs">
                Clear
              </button>
            )}
          </div>
        </div>

        {!cart || cart.items.length === 0 ? (
          <p className="py-6 text-sm text-stone-500">Your cart is empty.</p>
        ) : (
          <div className="mt-4 space-y-4">
            <div className="divide-y divide-stone-100">
              {cart.items.map((item) => (
                <div key={item.dishId} className="flex flex-wrap items-center justify-between gap-3 py-3">
                  <div>
                    <p className="text-sm font-semibold text-ink">
                      {item.name} <span className="text-xs font-normal text-stone-400">({item.dishId})</span>
                    </p>
                    <p className="text-xs text-stone-600">
                      ₹{item.unitPriceRupees.toFixed(0)} each · {item.vegType}
                    </p>
                  </div>
                  <div className="flex items-center gap-2">
                    <button
                      type="button"
                      disabled={busy}
                      onClick={() => void handleQty(item.dishId, item.quantity - 1)}
                      aria-label={`Decrease quantity of ${item.name}`}
                      className="h-7 w-7 rounded-lg border border-stone-300 text-sm hover:bg-stone-100"
                    >
                      −
                    </button>
                    <span className="w-6 text-center text-sm font-semibold">{item.quantity}</span>
                    <button
                      type="button"
                      disabled={busy}
                      onClick={() => void handleQty(item.dishId, item.quantity + 1)}
                      aria-label={`Increase quantity of ${item.name}`}
                      className="h-7 w-7 rounded-lg border border-stone-300 text-sm hover:bg-stone-100"
                    >
                      +
                    </button>
                    <span className="w-20 text-right text-sm font-bold text-ink">
                      ₹{item.lineTotalRupees.toFixed(0)}
                    </span>
                  </div>
                </div>
              ))}
            </div>

            <div className="flex flex-wrap items-center justify-between gap-3 border-t border-stone-200 pt-4 text-sm">
              <div className="space-y-0.5 text-stone-600">
                <p>
                  Subtotal: <strong>₹{cart.subtotalRupees.toFixed(2)}</strong> · Delivery fee:{' '}
                  <strong>₹{cart.deliveryFeeRupees.toFixed(2)}</strong>
                </p>
                {cart.eta && (
                  <p className="text-xs">
                    Simulated ETA: <strong>{cart.eta.totalMinutes} min</strong> ({cart.eta.prepMinutes} prep + {cart.eta.travelMinutes} travel, {cart.eta.distanceKm} km)
                  </p>
                )}
              </div>
              <button type="button" disabled={busy} onClick={() => void handlePreview()} className="tg-btn-primary">
                Preview Order (₹{cart.totalRupees.toFixed(0)})
              </button>
            </div>
          </div>
        )}

        {preview && (
          <div className="mt-6 rounded-2xl border border-brand-300 bg-brand-50/70 p-5 space-y-3">
            <h3 className="text-sm font-bold text-ink">Order Preview Ready (Simulated)</h3>
            <p className="text-xs text-stone-700">
              Total: <strong>₹{preview.totalRupees.toFixed(2)}</strong> · ETA:{' '}
              <strong>{preview.eta.totalMinutes} min</strong> · Expires:{' '}
              {new Date(preview.expiresAt).toLocaleTimeString()}
            </p>
            {preview.requiresHighValueReconfirm && !highValueConfirmed && (
              <div className="rounded-xl border border-amber-300 bg-amber-50 p-3.5 text-xs text-amber-950">
                <p className="font-bold">Additional confirmation required (&gt; ₹2,000)</p>
                <p className="mt-1">Confirm this high-value simulated order before placing it.</p>
                <button
                  type="button"
                  disabled={busy}
                  onClick={() => void handleHighValueConfirm()}
                  className="mt-2.5 rounded-lg bg-amber-600 px-3.5 py-1.5 font-semibold text-white hover:bg-amber-700 disabled:opacity-50"
                >
                  Confirm High-Value Order
                </button>
              </div>
            )}
            <div className="flex flex-wrap gap-2">
              <button
                type="button"
                disabled={busy || (preview.requiresHighValueReconfirm && !highValueConfirmed)}
                onClick={() => void handlePlaceOrder()}
                className="rounded-xl bg-ok px-4 py-2 text-sm font-semibold text-white hover:bg-emerald-700 disabled:opacity-50"
              >
                Place Order
              </button>
              <button
                type="button"
                onClick={() => {
                  setPreview(null);
                  setHighValueConfirmed(false);
                }}
                className="tg-btn-secondary py-2"
              >
                Cancel preview
              </button>
            </div>
          </div>
        )}
      </section>

      <section className="space-y-4">
        <h2 className="text-lg font-bold text-ink">Order History &amp; Live Tracking</h2>
        {orders.length === 0 ? (
          <div className="tg-card p-6 text-sm text-stone-500">No orders placed yet.</div>
        ) : (
          orders.map((order) => (
            <div key={order.id} className="tg-card p-5 space-y-4">
              <div className="flex flex-wrap items-start justify-between gap-2">
                <div>
                  <p className="text-sm font-bold text-ink">
                    {order.restaurant.name}{' '}
                    <span className="text-xs font-normal text-stone-400">({order.id})</span>
                  </p>
                  <p className="text-xs text-stone-600">
                    ₹{order.totalRupees.toFixed(2)} · {new Date(order.placedAt).toLocaleString()}
                  </p>
                </div>
                <div className="flex items-center gap-2">
                  <span className="rounded-full bg-stone-100 px-3 py-1 text-xs font-semibold text-ink">
                    {order.status}
                  </span>
                  {order.canCancel && (
                    <button
                      type="button"
                      disabled={busy}
                      onClick={() => void handleCancelOrder(order.id)}
                      className="rounded-lg border border-danger/40 px-3 py-1 text-xs font-semibold text-danger hover:bg-red-50 disabled:opacity-50"
                    >
                      Cancel
                    </button>
                  )}
                </div>
              </div>

              <ul className="space-y-0.5 text-xs text-stone-700">
                {order.items.map((item) => (
                  <li key={item.dishId}>
                    {item.quantity}× {item.name} — ₹{item.lineTotalRupees.toFixed(0)}
                  </li>
                ))}
              </ul>

              <LiveOrderTracker initialOrder={order} onOrderUpdated={handleOrderUpdated} />
            </div>
          ))
        )}
      </section>
    </div>
  );
}
