'use client';

import {
  DIET_VALUES,
  type Diet,
  type DishSummaryDto,
  type MenuResponseDto,
  type RestaurantSearchResultDto,
} from '@twiggy/shared';
import Link from 'next/link';
import { useCallback, useEffect, useState, type FormEvent } from 'react';
import { CuisineIcon, DietDot } from '@/components/FoodBadges';
import { useAuth } from '@/hooks/useAuth';
import { ApiClientError, apiClient } from '@/lib/api';

const PAGE_SIZE = 12;

export default function RestaurantsPage() {
  const { user, loading: authLoading } = useAuth();
  const [query, setQuery] = useState('');
  const [cuisine, setCuisine] = useState('');
  const [dietFilter, setDietFilter] = useState<string>('');
  const [maxPrice, setMaxPrice] = useState('');
  const [minRating, setMinRating] = useState('');
  const [maxEta, setMaxEta] = useState('');
  const [jainOnly, setJainOnly] = useState(false);
  const [offset, setOffset] = useState(0);

  const [results, setResults] = useState<RestaurantSearchResultDto[]>([]);
  const [total, setTotal] = useState(0);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [feedback, setFeedback] = useState<string | null>(null);
  const [selectedMenu, setSelectedMenu] = useState<MenuResponseDto | null>(null);
  const [menuLoading, setMenuLoading] = useState(false);
  const [addingDishId, setAddingDishId] = useState<string | null>(null);

  const runSearch = useCallback(
    async (pageOffset: number) => {
      setLoading(true);
      setError(null);
      try {
        const data = await apiClient.searchRestaurants({
          q: query.trim() || undefined,
          cuisine: cuisine.trim() || undefined,
          diet: (dietFilter as Diet) || undefined,
          jainOnly: jainOnly || undefined,
          maxPriceRupees: maxPrice ? Number(maxPrice) : undefined,
          minRating: minRating ? Number(minRating) : undefined,
          maxEtaMinutes: maxEta ? Number(maxEta) : undefined,
          openOnly: true,
          limit: PAGE_SIZE,
          offset: pageOffset,
        });
        setResults(data.results);
        setTotal(data.total);
        setOffset(pageOffset);
      } catch (err) {
        setError(err instanceof ApiClientError ? err.message : 'Unable to search restaurants.');
      } finally {
        setLoading(false);
      }
    },
    [cuisine, dietFilter, jainOnly, maxEta, maxPrice, minRating, query],
  );

  useEffect(() => {
    if (!authLoading && user) {
      void runSearch(0);
    }
  }, [authLoading, runSearch, user]);

  const handleSearchSubmit = (e: FormEvent<HTMLFormElement>) => {
    e.preventDefault();
    void runSearch(0);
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
    return <p className="py-10 text-center text-sm text-stone-600">Loading restaurants…</p>;
  }

  if (!user) {
    return (
      <div className="mx-auto max-w-lg py-10">
        <div className="tg-card p-8 text-center">
          <h1 className="text-xl font-bold text-ink">Sign in to explore restaurants</h1>
          <p className="mt-2 text-sm text-stone-600">
            Search automatically enforces your dietary profile and catalogue-listed allergen exclusions.
          </p>
          <div className="mt-6 flex justify-center gap-3">
            <Link href="/login" className="tg-btn-primary">
              Sign in
            </Link>
            <Link href="/signup" className="tg-btn-secondary">
              Create account
            </Link>
          </div>
        </div>
      </div>
    );
  }

  const pageStart = total === 0 ? 0 : offset + 1;
  const pageEnd = Math.min(total, offset + results.length);

  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <h1 className="text-2xl font-bold tracking-tight text-ink">Restaurants</h1>
          <p className="text-sm text-stone-600">
            Open restaurants in <strong>{user.profile?.city}</strong> filtered for{' '}
            <strong>{user.profile?.diet}</strong>
            {user.profile?.allergens.length
              ? ` · excluding listed ${user.profile.allergens.join(', ')}`
              : ''}
            .
          </p>
        </div>
        <div className="flex gap-2">
          <Link href="/genie" className="tg-btn-secondary py-2 text-xs">
            Ask Genie
          </Link>
          <Link href="/orders" className="tg-btn-primary py-2 text-xs">
            Cart &amp; Orders →
          </Link>
        </div>
      </div>

      <form onSubmit={handleSearchSubmit} className="tg-card grid gap-3 p-4 sm:grid-cols-2 lg:grid-cols-6">
        <input
          type="text"
          value={query}
          onChange={(e) => setQuery(e.target.value)}
          placeholder="Dish or restaurant"
          aria-label="Search dish or restaurant"
          className="tg-input py-2"
        />
        <input
          type="text"
          value={cuisine}
          onChange={(e) => setCuisine(e.target.value)}
          placeholder="Cuisine (e.g. Biryani)"
          aria-label="Cuisine filter"
          className="tg-input py-2"
        />
        <select
          value={dietFilter}
          onChange={(e) => setDietFilter(e.target.value)}
          aria-label="Stricter diet filter"
          className="tg-input py-2"
        >
          <option value="">Profile diet ({user.profile?.diet})</option>
          {DIET_VALUES.map((d) => (
            <option key={d} value={d}>
              {d}
            </option>
          ))}
        </select>
        <input
          type="number"
          min={1}
          value={maxPrice}
          onChange={(e) => setMaxPrice(e.target.value)}
          placeholder="Max price (₹)"
          aria-label="Max price in rupees"
          className="tg-input py-2"
        />
        <input
          type="number"
          min={0}
          max={5}
          step={0.1}
          value={minRating}
          onChange={(e) => setMinRating(e.target.value)}
          placeholder="Min rating"
          aria-label="Minimum rating"
          className="tg-input py-2"
        />
        <input
          type="number"
          min={1}
          value={maxEta}
          onChange={(e) => setMaxEta(e.target.value)}
          placeholder="Max ETA (min)"
          aria-label="Max ETA in minutes"
          className="tg-input py-2"
        />
        <div className="flex flex-wrap items-center justify-between gap-3 sm:col-span-2 lg:col-span-6">
          <label className="inline-flex cursor-pointer items-center gap-2 text-xs font-medium text-stone-700">
            <input
              type="checkbox"
              checked={jainOnly}
              onChange={(e) => setJainOnly(e.target.checked)}
              className="h-4 w-4 rounded border-stone-300 text-brand-600"
            />
            <span>Jain-friendly dishes only</span>
          </label>
          <button type="submit" disabled={loading} className="tg-btn-primary py-2 px-5 text-xs">
            {loading ? 'Searching…' : 'Apply filters'}
          </button>
        </div>
      </form>

      {error && (
        <div role="alert" className="rounded-xl border border-danger/30 bg-red-50 px-4 py-3 text-sm text-danger">
          {error}
        </div>
      )}

      {feedback && (
        <div role="status" className="rounded-xl border border-ok/30 bg-emerald-50 px-4 py-3 text-sm text-ok font-medium">
          {feedback}
        </div>
      )}

      {selectedMenu && (
        <section className="tg-card border-brand-200 p-6">
          <div className="flex flex-wrap items-start justify-between gap-3 border-b border-stone-200 pb-4">
            <div className="flex items-start gap-3">
              <CuisineIcon cuisine={selectedMenu.restaurant.cuisine} />
              <div>
                <h2 className="text-lg font-bold text-ink">
                  {selectedMenu.restaurant.name}{' '}
                  <span className="text-xs font-normal text-stone-500">({selectedMenu.restaurant.id})</span>
                </h2>
                <p className="text-xs text-stone-600">
                  {selectedMenu.restaurant.cuisine} · {selectedMenu.restaurant.rating.toFixed(1)}★ ·{' '}
                  {selectedMenu.restaurant.distanceKm} km · Travel ~
                  {selectedMenu.restaurant.estimatedTravelMinutes} min (simulated) ·{' '}
                  <span className={selectedMenu.restaurant.isOpen ? 'text-ok font-semibold' : 'text-danger font-semibold'}>
                    {selectedMenu.restaurant.isOpen ? 'Open' : 'Closed'}
                  </span>
                </p>
              </div>
            </div>
            <button type="button" onClick={() => setSelectedMenu(null)} className="tg-btn-secondary py-1.5 px-3 text-xs">
              Close menu
            </button>
          </div>
          <p className="mt-3 text-[11px] text-stone-500">
            Recommendations match the catalogue&apos;s listed allergen information; no food is guaranteed allergen-free.
          </p>
          <div className="mt-2 divide-y divide-stone-100">
            {selectedMenu.dishes.length === 0 ? (
              <p className="py-5 text-sm text-stone-500">No safe dishes match your profile here.</p>
            ) : (
              selectedMenu.dishes.map((dish) => (
                <div key={dish.id} className="flex flex-wrap items-center justify-between gap-3 py-3.5">
                  <div className="space-y-1">
                    <div className="flex flex-wrap items-center gap-2">
                      <DietDot vegType={dish.vegType} jainFriendly={dish.jainFriendly} />
                      <p className="text-sm font-semibold text-ink">
                        {dish.name}{' '}
                        <span className="text-xs font-normal text-stone-400">({dish.id})</span>
                      </p>
                    </div>
                    <p className="text-xs text-stone-600">
                      Spice {dish.spiceLevel}/5 · {dish.rating.toFixed(1)}★ · ~{dish.etaMinutes} min ETA (simulated)
                      {dish.allergens.length ? ` · Listed allergens: ${dish.allergens.join(', ')}` : ''}
                    </p>
                  </div>
                  <div className="flex items-center gap-3">
                    <span className="text-sm font-bold text-ink">₹{dish.priceRupees.toFixed(0)}</span>
                    <button
                      type="button"
                      disabled={addingDishId === dish.id || !selectedMenu.restaurant.isOpen}
                      onClick={() => void handleAddToCart(dish)}
                      className="tg-btn-primary py-1.5 px-3.5 text-xs"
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

      <div className="flex flex-wrap items-center justify-between gap-2 text-xs text-stone-500">
        <span>
          {loading
            ? 'Loading restaurants…'
            : total === 0
              ? 'No matching restaurants found.'
              : `Showing ${pageStart}–${pageEnd} of ${total} matching restaurants (simulated ETAs)`}
        </span>
        {total > PAGE_SIZE && (
          <div className="flex items-center gap-2">
            <button
              type="button"
              disabled={offset === 0 || loading}
              onClick={() => void runSearch(Math.max(0, offset - PAGE_SIZE))}
              className="tg-btn-secondary py-1 px-3 text-xs"
            >
              Prev
            </button>
            <button
              type="button"
              disabled={offset + PAGE_SIZE >= total || loading}
              onClick={() => void runSearch(offset + PAGE_SIZE)}
              className="tg-btn-secondary py-1 px-3 text-xs"
            >
              Next
            </button>
          </div>
        )}
      </div>

      {!loading && results.length === 0 ? (
        <div className="tg-card p-10 text-center text-sm text-stone-600">
          No open restaurants match these filters under your dietary profile. Try relaxing price, rating, or ETA filters.
        </div>
      ) : (
        <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-3">
          {results.map((r) => (
            <div key={r.id} className="tg-card flex flex-col justify-between p-5">
              <div>
                <div className="flex items-start gap-3">
                  <CuisineIcon cuisine={r.cuisine} />
                  <div className="min-w-0 flex-1">
                    <div className="flex items-start justify-between gap-2">
                      <h3 className="truncate text-sm font-bold text-ink">{r.name}</h3>
                      <span className="shrink-0 rounded-md bg-emerald-50 px-1.5 py-0.5 text-[11px] font-semibold text-ok">
                        {r.rating.toFixed(1)}★
                      </span>
                    </div>
                    <p className="mt-0.5 text-[11px] text-stone-500">
                      {r.id} · {r.cuisine} · {r.distanceKm} km · ~{r.minEtaMinutes} min
                    </p>
                  </div>
                </div>
                <ul className="mt-3.5 space-y-1.5 border-t border-stone-100 pt-3 text-xs text-stone-700">
                  {r.matchingDishes.slice(0, 3).map((d) => (
                    <li key={d.id} className="flex items-center justify-between gap-2">
                      <span className="truncate">{d.name}</span>
                      <span className="shrink-0 font-semibold text-ink">₹{d.priceRupees.toFixed(0)}</span>
                    </li>
                  ))}
                </ul>
              </div>
              <button
                type="button"
                disabled={menuLoading}
                onClick={() => void openMenu(r.id)}
                className="tg-btn-secondary mt-4 w-full py-2 text-xs"
              >
                View safe menu ({r.matchingDishCount})
              </button>
            </div>
          ))}
        </div>
      )}
    </div>
  );
}
