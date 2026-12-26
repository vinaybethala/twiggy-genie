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
import { CuisineArtwork, CuisineIcon, DietDot } from '@/components/FoodBadges';
import { useAuth } from '@/hooks/useAuth';
import { ApiClientError, apiClient } from '@/lib/api';

const PAGE_SIZE = 12;

// Verified cuisines from data/restaurants.json
const CUISINE_CHIPS = [
  'All',
  'South Indian',
  'North Indian',
  'Biryani',
  'Chinese',
  'Street Food',
  'Healthy',
  'Desserts',
  'Seafood',
] as const;

export default function RestaurantsPage() {
  const { user, loading: authLoading } = useAuth();
  const [query, setQuery] = useState('');
  const [cuisine, setCuisine] = useState('');
  const [urlInitialized, setUrlInitialized] = useState(false);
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
    async (pageOffset: number, overrideCuisine?: string) => {
      setLoading(true);
      setError(null);
      const activeCuisine = overrideCuisine !== undefined ? overrideCuisine : cuisine;
      try {
        const data = await apiClient.searchRestaurants({
          q: query.trim() || undefined,
          cuisine: activeCuisine.trim() || undefined,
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
    const params = new URLSearchParams(window.location.search);
    const paramCuisine = params.get('cuisine')?.trim() ?? '';
    if (paramCuisine) {
      const matched = CUISINE_CHIPS.find(
        (chip) => chip !== 'All' && chip.toLowerCase() === paramCuisine.toLowerCase(),
      );
      setCuisine(matched ?? paramCuisine);
    }
    setUrlInitialized(true);
  }, []);

  useEffect(() => {
    if (!authLoading && user && urlInitialized) {
      void runSearch(0);
    }
  }, [authLoading, runSearch, urlInitialized, user]);

  const handleSearchSubmit = (e: FormEvent<HTMLFormElement>) => {
    e.preventDefault();
    void runSearch(0);
  };

  const handleChipClick = (chip: string) => {
    const next = chip === 'All' ? '' : chip;
    setCuisine(next);
    void runSearch(0, next);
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
    return (
      <div className="space-y-4 py-4">
        <div className="h-8 w-48 animate-pulse rounded-lg bg-brand-100" />
        <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-3">
          {Array.from({ length: 6 }).map((_, i) => (
            <div key={i} className="tg-card h-64 animate-pulse bg-white" />
          ))}
        </div>
      </div>
    );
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
      <div className="flex flex-wrap items-end justify-between gap-3">
        <div>
          <p className="text-[11px] font-bold uppercase tracking-[0.14em] text-brand-700">
            Open in {user.profile?.city}
          </p>
          <h1 className="mt-0.5 font-display text-3xl font-bold tracking-tight text-ink sm:text-4xl">
            Explore restaurants
          </h1>
          <p className="mt-1 text-sm text-stone-600">
            Showing dishes matching <strong>{user.profile?.diet}</strong>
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

      {/* Cuisine category chips — single horizontal scroll row on mobile */}
      <div
        className="flex gap-2 overflow-x-auto pb-1"
        role="group"
        aria-label="Filter by cuisine"
      >
        {CUISINE_CHIPS.map((chip) => {
          const active = (chip === 'All' && !cuisine) || cuisine === chip;
          return (
            <button
              key={chip}
              type="button"
              onClick={() => handleChipClick(chip)}
              aria-pressed={active}
              className={`inline-flex shrink-0 items-center gap-2 rounded-full py-1.5 pl-2 pr-3.5 text-xs font-semibold transition-all ${
                active
                  ? 'bg-ink text-white shadow-sm'
                  : 'border border-stone-200/90 bg-white text-stone-700 hover:border-brand-300 hover:bg-cream hover:text-ink'
              }`}
            >
              {chip !== 'All' && (
                <span className="overflow-hidden rounded-full">
                  <CuisineIcon cuisine={chip} size={22} />
                </span>
              )}
              <span className={chip === 'All' ? 'pl-1.5' : ''}>{chip}</span>
            </button>
          );
        })}
      </div>

      <form
        onSubmit={handleSearchSubmit}
        className="grid gap-3 rounded-2xl border border-stone-200/70 bg-linen/70 p-4 sm:grid-cols-2 lg:grid-cols-5"
      >
        <input
          type="text"
          value={query}
          onChange={(e) => setQuery(e.target.value)}
          placeholder="Search dish or restaurant…"
          aria-label="Search dish or restaurant"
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
          placeholder="Min rating (e.g. 4.0)"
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
        <div className="flex flex-wrap items-center justify-between gap-3 sm:col-span-2 lg:col-span-5">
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
        <div role="status" className="rounded-xl border border-ok/30 bg-emerald-50 px-4 py-3 text-sm font-medium text-ok">
          {feedback}
        </div>
      )}

      {selectedMenu && (
        <section className="tg-card border-brand-200 p-6 shadow-elevated">
          <div className="flex flex-wrap items-start justify-between gap-3 border-b border-stone-200 pb-4">
            <div className="flex items-start gap-3">
              <CuisineIcon cuisine={selectedMenu.restaurant.cuisine} size={48} />
              <div>
                <h2 className="text-lg font-extrabold text-ink">{selectedMenu.restaurant.name}</h2>
                <p className="text-xs text-stone-600">
                  {selectedMenu.restaurant.cuisine} · {selectedMenu.restaurant.rating.toFixed(1)}★ ·{' '}
                  {selectedMenu.restaurant.distanceKm} km · Travel ~
                  {selectedMenu.restaurant.estimatedTravelMinutes} min (simulated) ·{' '}
                  <span
                    className={
                      selectedMenu.restaurant.isOpen
                        ? 'font-semibold text-ok'
                        : 'font-semibold text-danger'
                    }
                  >
                    {selectedMenu.restaurant.isOpen ? 'Open now' : 'Closed'}
                  </span>
                </p>
                <details className="mt-1 text-[10px] text-stone-500">
                  <summary className="cursor-pointer hover:text-stone-700">Developer details</summary>
                  <span className="font-mono">Restaurant ID: {selectedMenu.restaurant.id}</span>
                </details>
              </div>
            </div>
            <button
              type="button"
              onClick={() => setSelectedMenu(null)}
              className="tg-btn-secondary py-1.5 px-3 text-xs"
            >
              Close menu
            </button>
          </div>
          <p className="mt-3 text-[11px] text-stone-500">
            Dishes shown match your listed dietary restrictions; no food is medically guaranteed allergen-free.
          </p>
          <div className="mt-2 divide-y divide-stone-100">
            {selectedMenu.dishes.length === 0 ? (
              <p className="py-5 text-sm text-stone-500">No compatible dishes match your profile here.</p>
            ) : (
              selectedMenu.dishes.map((dish) => (
                <div key={dish.id} className="flex flex-wrap items-center justify-between gap-3 py-3.5">
                  <div className="flex items-start gap-3">
                    <CuisineIcon
                      cuisine={selectedMenu.restaurant.cuisine}
                      dishName={dish.name}
                      vegType={dish.vegType}
                      jainFriendly={dish.jainFriendly}
                      size={52}
                    />
                    <div className="space-y-0.5">
                      <div className="flex flex-wrap items-center gap-2">
                        <DietDot vegType={dish.vegType} jainFriendly={dish.jainFriendly} />
                        <p className="text-sm font-semibold text-ink">{dish.name}</p>
                      </div>
                      <p className="text-xs text-stone-600">
                        Spice {dish.spiceLevel}/5 · {dish.rating.toFixed(1)}★ · ~{dish.etaMinutes} min ETA
                        {dish.allergens.length ? ` · Listed: ${dish.allergens.join(', ')}` : ''}
                      </p>
                    </div>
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

      {loading ? (
        <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-3">
          {Array.from({ length: 6 }).map((_, i) => (
            <div key={i} className="tg-card h-64 animate-pulse bg-white" />
          ))}
        </div>
      ) : results.length === 0 ? (
        <div className="tg-card p-10 text-center text-sm text-stone-600">
          No open restaurants match these filters under your dietary profile. Try relaxing price,
          rating, or ETA filters.
        </div>
      ) : (
        <div className="grid gap-5 sm:grid-cols-2 lg:grid-cols-3">
          {results.map((r) => (
            <article
              key={r.id}
              className="tg-card flex flex-col justify-between overflow-hidden rounded-3xl transition-all hover:-translate-y-0.5 hover:shadow-elevated"
            >
              <div>
                <CuisineArtwork cuisine={r.cuisine} rating={r.rating} etaMinutes={r.minEtaMinutes} />
                <div className="p-5">
                  <div className="min-w-0">
                    <p className="text-[10px] font-bold uppercase tracking-[0.12em] text-brand-700">
                      {r.cuisine}
                    </p>
                    <h3 className="mt-0.5 line-clamp-1 text-lg font-bold tracking-tight text-ink">
                      {r.name}
                    </h3>
                    <p className="mt-0.5 text-xs text-stone-500">
                      {r.distanceKm} km away · ~{r.minEtaMinutes} min simulated ETA
                    </p>
                  </div>
                  <ul className="mt-3.5 space-y-1.5 border-t border-stone-100 pt-3 text-xs text-stone-700">
                    {r.matchingDishes.slice(0, 3).map((d) => (
                      <li key={d.id} className="flex items-center justify-between gap-2">
                        <span className="truncate">{d.name}</span>
                        <span className="shrink-0 font-semibold text-ink">
                          ₹{d.priceRupees.toFixed(0)}
                        </span>
                      </li>
                    ))}
                  </ul>
                </div>
              </div>
              <div className="px-5 pb-5">
                <button
                  type="button"
                  disabled={menuLoading}
                  onClick={() => void openMenu(r.id)}
                  className="tg-btn-primary w-full py-2 text-xs"
                >
                  View Menu ({r.matchingDishCount} compatible)
                </button>
              </div>
            </article>
          ))}
        </div>
      )}
    </div>
  );
}
