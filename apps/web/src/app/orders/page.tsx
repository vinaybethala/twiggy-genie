'use client';

import type { CartDto, OrderDto, OrderPreviewDto } from '@twiggy/shared';
import Link from 'next/link';
import { useCallback, useEffect, useState } from 'react';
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
      if (nextQty <= 0) {
        const { cart: updated } = await apiClient.removeCartItem(dishId);
        setCart(updated);
      } else {
        const { cart: updated } = await apiClient.updateCartItem(dishId, nextQty, parsedBudget);
        setCart(updated);
      }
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
      setNotice(`Order ${order.id} placed successfully (status: ${order.status}).`);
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

  if (authLoading) {
    return <p className="text-sm text-stone-600">Loading…</p>;
  }

  if (!user) {
    return (
      <div className="mx-auto max-w-lg rounded-2xl border border-stone-200 bg-white p-8 text-center shadow-sm">
        <h1 className="text-xl font-bold text-stone-900">Sign in to view cart &amp; orders</h1>
        <Link
          href="/login"
          className="mt-5 inline-block rounded-lg bg-brand-600 px-5 py-2.5 text-sm font-semibold text-white hover:bg-brand-700"
        >
          Sign in
        </Link>
      </div>
    );
  }

  return (
    <div className="space-y-8">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <h1 className="text-2xl font-bold tracking-tight text-stone-900">Cart &amp; Orders</h1>
        <div className="flex items-center gap-2">
          <button
            type="button"
            onClick={() => void refreshAll()}
            className="rounded-lg border border-stone-300 px-3 py-1.5 text-xs font-medium text-stone-700 hover:bg-stone-100"
          >
            Refresh
          </button>
          <Link
            href="/restaurants"
            className="rounded-lg bg-stone-900 px-3.5 py-1.5 text-xs font-semibold text-white hover:bg-stone-800"
          >
            Browse restaurants
          </Link>
        </div>
      </div>

      {error && (
        <div role="alert" className="rounded-lg border border-red-200 bg-red-50 px-4 py-3 text-sm text-red-800">
          {error}
        </div>
      )}

      {notice && (
        <div role="status" className="rounded-lg border border-emerald-200 bg-emerald-50 px-4 py-3 text-sm text-emerald-800">
          {notice}
        </div>
      )}

      <section className="rounded-2xl border border-stone-200 bg-white p-6 shadow-sm">
        <div className="flex flex-wrap items-center justify-between gap-2 border-b border-stone-200 pb-4">
          <div>
            <h2 className="text-lg font-semibold text-stone-900">Your Cart</h2>
            {cart && (
              <p className="text-xs text-stone-500">
                {cart.restaurant ? `${cart.restaurant.name} (${cart.restaurant.id})` : 'Empty'} ·
                Cart v{cart.version} · Active budget ₹{cart.budgetRupees.toFixed(0)}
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
              title="Optional tighter cap (cannot exceed your profile budget)"
              aria-label="Optional lower budget cap in rupees"
              className="w-36 rounded-md border border-stone-300 px-2.5 py-1 text-xs"
            />
            {cart && cart.items.length > 0 && (
              <button
                type="button"
                disabled={busy}
                onClick={() => void handleClearCart()}
                className="rounded-md border border-stone-300 px-3 py-1 text-xs font-medium text-stone-700 hover:bg-stone-100"
              >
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
                    <p className="text-sm font-semibold text-stone-900">
                      {item.name} <span className="text-xs font-normal text-stone-500">({item.dishId})</span>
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
                      className="h-7 w-7 rounded border border-stone-300 text-sm hover:bg-stone-100"
                    >
                      −
                    </button>
                    <span className="w-6 text-center text-sm font-medium">{item.quantity}</span>
                    <button
                      type="button"
                      disabled={busy}
                      onClick={() => void handleQty(item.dishId, item.quantity + 1)}
                      aria-label={`Increase quantity of ${item.name}`}
                      className="h-7 w-7 rounded border border-stone-300 text-sm hover:bg-stone-100"
                    >
                      +
                    </button>
                    <span className="w-20 text-right text-sm font-semibold text-stone-900">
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
                    Simulated ETA: <strong>{cart.eta.totalMinutes} min</strong> ({cart.eta.prepMinutes}{' '}
                    min prep + {cart.eta.travelMinutes} min travel, {cart.eta.distanceKm} km)
                  </p>
                )}
              </div>
              <button
                type="button"
                disabled={busy}
                onClick={() => void handlePreview()}
                className="rounded-lg bg-brand-600 px-5 py-2 text-sm font-semibold text-white hover:bg-brand-700 disabled:opacity-60"
              >
                Preview Order (₹{cart.totalRupees.toFixed(0)})
              </button>
            </div>
          </div>
        )}

        {preview && (
          <div className="mt-6 rounded-xl border border-brand-200 bg-brand-50/50 p-5 space-y-3">
            <h3 className="text-sm font-bold text-stone-900">Order Preview Ready</h3>
            <p className="text-xs text-stone-700">
              Total: <strong>₹{preview.totalRupees.toFixed(2)}</strong> · Simulated ETA:{' '}
              <strong>{preview.eta.totalMinutes} min</strong> · Expires:{' '}
              {new Date(preview.expiresAt).toLocaleTimeString()}
            </p>
            {preview.requiresHighValueReconfirm && !highValueConfirmed && (
              <div className="rounded-lg border border-amber-300 bg-amber-50 p-3 text-xs text-amber-900">
                <p className="font-semibold">Additional confirmation required (&gt; ₹2,000)</p>
                <p className="mt-1">
                  Confirm this high-value order before placing it.
                </p>
                <button
                  type="button"
                  disabled={busy}
                  onClick={() => void handleHighValueConfirm()}
                  className="mt-2 rounded-md bg-amber-600 px-3 py-1.5 font-semibold text-white hover:bg-amber-700"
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
                className="rounded-lg bg-emerald-700 px-4 py-2 text-sm font-semibold text-white hover:bg-emerald-800 disabled:opacity-50"
              >
                Place Order
              </button>
              <button
                type="button"
                onClick={() => {
                  setPreview(null);
                  setHighValueConfirmed(false);
                }}
                className="rounded-lg border border-stone-300 bg-white px-4 py-2 text-sm font-medium text-stone-700 hover:bg-stone-100"
              >
                Cancel preview
              </button>
            </div>
          </div>
        )}
      </section>

      <section className="space-y-3">
        <h2 className="text-lg font-semibold text-stone-900">Your Orders (simulated lifecycle)</h2>
        {orders.length === 0 ? (
          <p className="rounded-xl border border-stone-200 bg-white p-6 text-sm text-stone-500">
            No orders placed yet.
          </p>
        ) : (
          orders.map((order) => (
            <div key={order.id} className="rounded-xl border border-stone-200 bg-white p-5 space-y-3">
              <div className="flex flex-wrap items-start justify-between gap-2">
                <div>
                  <p className="text-sm font-semibold text-stone-900">
                    {order.restaurant.name}{' '}
                    <span className="text-xs font-normal text-stone-500">({order.id})</span>
                  </p>
                  <p className="text-xs text-stone-600">
                    ₹{order.totalRupees.toFixed(2)} · ETA {order.etaMinutes} min ·{' '}
                    {new Date(order.placedAt).toLocaleString()}
                  </p>
                </div>
                <div className="flex items-center gap-2">
                  <span className="rounded-full bg-stone-100 px-2.5 py-1 text-xs font-semibold text-stone-800">
                    {order.status}
                  </span>
                  {order.canCancel && (
                    <button
                      type="button"
                      disabled={busy}
                      onClick={() => void handleCancelOrder(order.id)}
                      className="rounded-md border border-red-300 px-2.5 py-1 text-xs font-medium text-red-700 hover:bg-red-50"
                    >
                      Cancel
                    </button>
                  )}
                </div>
              </div>
              <ul className="text-xs text-stone-700 space-y-0.5">
                {order.items.map((item) => (
                  <li key={item.dishId}>
                    {item.quantity}× {item.name} — ₹{item.lineTotalRupees.toFixed(0)}
                  </li>
                ))}
              </ul>
              <div className="flex flex-wrap gap-2 pt-1 text-[11px] text-stone-500">
                {order.timeline.map((step) => (
                  <span key={step.status} className="rounded bg-stone-50 px-2 py-0.5 border border-stone-200">
                    {step.status} ({new Date(step.timestamp).toLocaleTimeString()})
                  </span>
                ))}
              </div>
            </div>
          ))
        )}
      </section>
    </div>
  );
}
