'use client';

import type {
  DishSummaryDto,
  MenuResponseDto,
  RestaurantSearchResultDto,
} from '@twiggy/shared';
import Link from 'next/link';
import { useCallback, useEffect, useState, type FormEvent } from 'react';
import { useAuth } from '@/hooks/useAuth';
import { ApiClientError, apiClient } from '@/lib/api';

export default function RestaurantsPage() {
  const { user, loading: authLoading } = useAuth();
  const [query, setQuery] = useState('');
  const [cuisine, setCuisine] = useState('');
  const [maxPrice, setMaxPrice] = useState('');
  const [maxEta, setMaxEta] = useState('');
  const [results, setResults] = useState<RestaurantSearchResultDto[]>([]);
  const [total, setTotal] = useState(0);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [feedback, setFeedback] = useState<string | null>(null);
  const [selectedMenu, setSelectedMenu] = useState<MenuResponseDto | null>(null);
  const [menuLoading, setMenuLoading] = useState(false);
  const [addingDishId, setAddingDishId] = useState<string | null>(null);

  const runSearch = useCallback(async () => {
    setLoading(true);
    setError(null);
    try {
      const data = await apiClient.searchRestaurants({
        q: query.trim() || undefined,
        cuisine: cuisine.trim() || undefined,
        maxPriceRupees: maxPrice ? Number(maxPrice) : undefined,
        maxEtaMinutes: maxEta ? Number(maxEta) : undefined,
        openOnly: true,
        limit: 20,
      });
      setResults(data.results);
      setTotal(data.total);
    } catch (err) {
      setError(err instanceof ApiClientError ? err.message : 'Unable to search restaurants.');
    } finally {
      setLoading(false);
    }
  }, [cuisine, maxEta, maxPrice, query]);

  useEffect(() => {
    if (!authLoading && user) {
      void runSearch();
    }
  }, [authLoading, runSearch, user]);

  const handleSearchSubmit = (e: FormEvent<HTMLFormElement>) => {
    e.preventDefault();
    void runSearch();
  };

  const openMenu = async (restaurantId: string) => {
    setMenuLoading(true);
    setError(null);
    setFeedback(null);
    try {
      const menu = await apiClient.getMenu(restaurantId);
      setSelectedMenu(menu);
    } catch (err) {
      setError(err instanceof ApiClientError ? err.message : 'Unable to load menu.');
    } finally {
      setMenuLoading(false);
    }
  };

  const handleAddToCart = async (dish: DishSummaryDto) => {
    setAddingDishId(dish.id);
    setError(null);
    setFeedback(null);
    try {
      const { cart } = await apiClient.addToCart({ dishId: dish.id, quantity: 1 });
      setFeedback(
        `Added ${dish.name} to cart (${cart.itemCount} item${cart.itemCount === 1 ? '' : 's'}, ₹${cart.totalRupees.toFixed(2)}).`,
      );
    } catch (err) {
      setError(err instanceof ApiClientError ? err.message : 'Unable to add item to cart.');
    } finally {
      setAddingDishId(null);
    }
  };

  if (authLoading) {
    return <p className="text-sm text-stone-600">Loading…</p>;
  }

  if (!user) {
    return (
      <div className="mx-auto max-w-lg rounded-2xl border border-stone-200 bg-white p-8 text-center shadow-sm">
        <h1 className="text-xl font-bold text-stone-900">Sign in to browse restaurants</h1>
        <p className="mt-2 text-sm text-stone-600">
          Search results automatically enforce your dietary profile and allergen exclusions.
        </p>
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
    <div className="space-y-6">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <h1 className="text-2xl font-bold tracking-tight text-stone-900">Restaurants</h1>
          <p className="text-sm text-stone-600">
            Showing open options in <strong>{user.profile?.city}</strong> filtered for{' '}
            <strong>{user.profile?.diet}</strong>
            {user.profile?.allergens.length
              ? ` · excluding ${user.profile.allergens.join(', ')}`
              : ''}
            .
          </p>
        </div>
        <Link
          href="/orders"
          className="rounded-lg bg-brand-600 px-4 py-2 text-sm font-semibold text-white hover:bg-brand-700"
        >
          View Cart &amp; Orders →
        </Link>
      </div>

      <form
        onSubmit={handleSearchSubmit}
        className="grid gap-3 rounded-xl border border-stone-200 bg-white p-4 sm:grid-cols-5"
      >
        <input
          type="text"
          value={query}
          onChange={(e) => setQuery(e.target.value)}
          placeholder="Dish or restaurant"
          aria-label="Search dish or restaurant"
          className="rounded-lg border border-stone-300 px-3 py-2 text-sm"
        />
        <input
          type="text"
          value={cuisine}
          onChange={(e) => setCuisine(e.target.value)}
          placeholder="Cuisine (e.g. Biryani)"
          aria-label="Cuisine filter"
          className="rounded-lg border border-stone-300 px-3 py-2 text-sm"
        />
        <input
          type="number"
          min={1}
          value={maxPrice}
          onChange={(e) => setMaxPrice(e.target.value)}
          placeholder="Max price (₹)"
          aria-label="Max price in rupees"
          className="rounded-lg border border-stone-300 px-3 py-2 text-sm"
        />
        <input
          type="number"
          min={1}
          value={maxEta}
          onChange={(e) => setMaxEta(e.target.value)}
          placeholder="Max ETA (min)"
          aria-label="Max ETA in minutes"
          className="rounded-lg border border-stone-300 px-3 py-2 text-sm"
        />
        <button
          type="submit"
          disabled={loading}
          className="rounded-lg bg-stone-900 px-4 py-2 text-sm font-semibold text-white hover:bg-stone-800 disabled:opacity-60"
        >
          {loading ? 'Searching…' : 'Search'}
        </button>
      </form>

      {error && (
        <div role="alert" className="rounded-lg border border-red-200 bg-red-50 px-4 py-3 text-sm text-red-800">
          {error}
        </div>
      )}

      {feedback && (
        <div role="status" className="rounded-lg border border-emerald-200 bg-emerald-50 px-4 py-3 text-sm text-emerald-800">
          {feedback}
        </div>
      )}

      {selectedMenu && (
        <section className="rounded-xl border border-brand-200 bg-white p-6 shadow-sm">
          <div className="flex flex-wrap items-start justify-between gap-3 border-b border-stone-200 pb-4">
            <div>
              <h2 className="text-lg font-bold text-stone-900">
                {selectedMenu.restaurant.name} ({selectedMenu.restaurant.id})
              </h2>
              <p className="text-xs text-stone-600">
                {selectedMenu.restaurant.cuisine} · {selectedMenu.restaurant.rating.toFixed(1)}★ ·{' '}
                {selectedMenu.restaurant.distanceKm} km · Travel ~
                {selectedMenu.restaurant.estimatedTravelMinutes} min (simulated)
              </p>
            </div>
            <button
              type="button"
              onClick={() => setSelectedMenu(null)}
              className="rounded-md border border-stone-300 px-3 py-1 text-xs font-medium text-stone-700 hover:bg-stone-100"
            >
              Close menu
            </button>
          </div>
          <div className="mt-4 divide-y divide-stone-100">
            {selectedMenu.dishes.length === 0 ? (
              <p className="py-4 text-sm text-stone-500">No safe dishes match your profile here.</p>
            ) : (
              selectedMenu.dishes.map((dish) => (
                <div key={dish.id} className="flex flex-wrap items-center justify-between gap-3 py-3">
                  <div>
                    <p className="text-sm font-semibold text-stone-900">
                      {dish.name}{' '}
                      <span className="text-xs font-normal text-stone-500">({dish.id})</span>
                    </p>
                    <p className="text-xs text-stone-600">
                      {dish.vegType}
                      {dish.jainFriendly ? ' · Jain-friendly' : ''} · Spice {dish.spiceLevel}/5 ·{' '}
                      {dish.rating.toFixed(1)}★ · ~{dish.etaMinutes} min ETA
                      {dish.allergens.length ? ` · Allergens: ${dish.allergens.join(', ')}` : ''}
                    </p>
                  </div>
                  <div className="flex items-center gap-3">
                    <span className="text-sm font-semibold text-stone-900">
                      ₹{dish.priceRupees.toFixed(0)}
                    </span>
                    <button
                      type="button"
                      disabled={addingDishId === dish.id}
                      onClick={() => void handleAddToCart(dish)}
                      className="rounded-md bg-brand-600 px-3 py-1.5 text-xs font-semibold text-white hover:bg-brand-700 disabled:opacity-60"
                    >
                      {addingDishId === dish.id ? 'Adding…' : 'Add to cart'}
                    </button>
                  </div>
                </div>
              ))
            )}
          </div>
        </section>
      )}

      <p className="text-xs text-stone-500">
        {loading ? 'Loading restaurants…' : `${total} matching restaurant${total === 1 ? '' : 's'} found (simulated ETAs).`}
      </p>

      <div className="grid gap-4 sm:grid-cols-2">
        {results.map((r) => (
          <div key={r.id} className="flex flex-col justify-between rounded-xl border border-stone-200 bg-white p-5">
            <div>
              <div className="flex items-start justify-between gap-2">
                <h3 className="text-base font-semibold text-stone-900">{r.name}</h3>
                <span className="rounded bg-stone-100 px-2 py-0.5 text-xs font-medium text-stone-700">
                  {r.rating.toFixed(1)}★
                </span>
              </div>
              <p className="mt-1 text-xs text-stone-600">
                {r.id} · {r.cuisine} · {r.distanceKm} km · Fastest ~{r.minEtaMinutes} min (simulated)
              </p>
              <ul className="mt-3 space-y-1 text-xs text-stone-700">
                {r.matchingDishes.slice(0, 3).map((d) => (
                  <li key={d.id} className="flex justify-between gap-2">
                    <span className="truncate">{d.name}</span>
                    <span className="font-medium">₹{d.priceRupees.toFixed(0)}</span>
                  </li>
                ))}
              </ul>
            </div>
            <button
              type="button"
              disabled={menuLoading}
              onClick={() => void openMenu(r.id)}
              className="mt-4 w-full rounded-lg border border-stone-300 px-3 py-2 text-xs font-semibold text-stone-800 hover:bg-stone-100"
            >
              View full safe menu ({r.matchingDishCount})
            </button>
          </div>
        ))}
      </div>
    </div>
  );
}
