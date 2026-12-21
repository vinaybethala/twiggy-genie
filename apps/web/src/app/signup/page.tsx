'use client';

import {
  CANONICAL_ALLERGENS,
  DEFAULT_BUDGET_RUPEES,
  DIET_VALUES,
  SUPPORTED_CITIES,
  type Allergen,
  type Diet,
  type SupportedCity,
} from '@twiggy/shared';
import Link from 'next/link';
import { useRouter } from 'next/navigation';
import { useState, type FormEvent } from 'react';
import { ApiClientError, apiClient, setStoredToken } from '@/lib/api';

const DIET_LABELS: Record<Diet, string> = {
  veg: 'Vegetarian',
  jain: 'Jain',
  eggetarian: 'Eggetarian',
  nonveg: 'Non-vegetarian',
};

const ALLERGEN_LABELS: Record<Allergen, string> = {
  dairy: 'Dairy',
  gluten: 'Gluten',
  soy: 'Soy',
  peanut: 'Peanut',
  tree_nut: 'Tree nut',
  egg: 'Egg',
  shellfish: 'Shellfish',
};

export default function SignupPage() {
  const router = useRouter();
  const [name, setName] = useState('');
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [city, setCity] = useState<SupportedCity>('Bengaluru');
  const [diet, setDiet] = useState<Diet>('veg');
  const [budget, setBudget] = useState(String(DEFAULT_BUDGET_RUPEES));
  const [allergens, setAllergens] = useState<Allergen[]>([]);
  const [submitting, setSubmitting] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const toggleAllergen = (item: Allergen) => {
    setAllergens((prev) =>
      prev.includes(item) ? prev.filter((a) => a !== item) : [...prev, item],
    );
  };

  const handleSubmit = async (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    setError(null);

    const parsedBudget = Number(budget);
    if (!Number.isInteger(parsedBudget) || parsedBudget < 50) {
      setError('Budget must be a whole rupee amount of at least ₹50.');
      return;
    }

    setSubmitting(true);
    try {
      const response = await apiClient.signup({
        email: email.trim(),
        password,
        ...(name.trim() ? { name: name.trim() } : {}),
        city,
        diet,
        allergens,
        budget: parsedBudget,
      });
      setStoredToken(response.token);
      router.push('/profile');
      router.refresh();
    } catch (err) {
      setError(
        err instanceof ApiClientError
          ? err.message
          : 'Unable to create your account right now. Please try again.',
      );
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <div className="mx-auto max-w-lg">
      <div className="rounded-2xl border border-stone-200 bg-white p-8 shadow-sm">
        <h1 className="text-2xl font-bold tracking-tight text-stone-900">Create account</h1>
        <p className="mt-1.5 text-sm text-stone-600">
          Set up your isolated account with dietary preferences and allergen exclusions.
        </p>

        {error && (
          <div
            role="alert"
            className="mt-5 rounded-lg border border-red-200 bg-red-50 px-4 py-3 text-sm text-red-800"
          >
            {error}
          </div>
        )}

        <form onSubmit={handleSubmit} className="mt-6 space-y-5" noValidate>
          <div className="grid gap-4 sm:grid-cols-2">
            <div className="sm:col-span-2">
              <label htmlFor="signup-name" className="block text-sm font-medium text-stone-700">
                Full name <span className="font-normal text-stone-400">(optional)</span>
              </label>
              <input
                id="signup-name"
                name="name"
                type="text"
                autoComplete="name"
                value={name}
                onChange={(e) => setName(e.target.value)}
                placeholder="Aarav Sharma"
                className="mt-1.5 block w-full rounded-lg border border-stone-300 bg-white px-3.5 py-2.5 text-sm text-stone-900 placeholder:text-stone-400"
              />
            </div>

            <div className="sm:col-span-2">
              <label htmlFor="signup-email" className="block text-sm font-medium text-stone-700">
                Email address
              </label>
              <input
                id="signup-email"
                name="email"
                type="email"
                autoComplete="email"
                required
                value={email}
                onChange={(e) => setEmail(e.target.value)}
                placeholder="you@example.com"
                className="mt-1.5 block w-full rounded-lg border border-stone-300 bg-white px-3.5 py-2.5 text-sm text-stone-900 placeholder:text-stone-400"
              />
            </div>

            <div className="sm:col-span-2">
              <label htmlFor="signup-password" className="block text-sm font-medium text-stone-700">
                Password
              </label>
              <input
                id="signup-password"
                name="password"
                type="password"
                autoComplete="new-password"
                minLength={8}
                required
                value={password}
                onChange={(e) => setPassword(e.target.value)}
                placeholder="Minimum 8 characters"
                className="mt-1.5 block w-full rounded-lg border border-stone-300 bg-white px-3.5 py-2.5 text-sm text-stone-900 placeholder:text-stone-400"
              />
            </div>

            <div>
              <label htmlFor="signup-city" className="block text-sm font-medium text-stone-700">
                City
              </label>
              <select
                id="signup-city"
                value={city}
                onChange={(e) => setCity(e.target.value as SupportedCity)}
                className="mt-1.5 block w-full rounded-lg border border-stone-300 bg-white px-3 py-2.5 text-sm text-stone-900"
              >
                {SUPPORTED_CITIES.map((option) => (
                  <option key={option} value={option}>
                    {option}
                  </option>
                ))}
              </select>
            </div>

            <div>
              <label htmlFor="signup-diet" className="block text-sm font-medium text-stone-700">
                Diet
              </label>
              <select
                id="signup-diet"
                value={diet}
                onChange={(e) => setDiet(e.target.value as Diet)}
                className="mt-1.5 block w-full rounded-lg border border-stone-300 bg-white px-3 py-2.5 text-sm text-stone-900"
              >
                {DIET_VALUES.map((option) => (
                  <option key={option} value={option}>
                    {DIET_LABELS[option]}
                  </option>
                ))}
              </select>
            </div>

            <div className="sm:col-span-2">
              <label htmlFor="signup-budget" className="block text-sm font-medium text-stone-700">
                Default budget (₹ INR)
              </label>
              <input
                id="signup-budget"
                type="number"
                min={50}
                max={100000}
                step={1}
                required
                value={budget}
                onChange={(e) => setBudget(e.target.value)}
                className="mt-1.5 block w-full rounded-lg border border-stone-300 bg-white px-3.5 py-2.5 text-sm text-stone-900"
              />
            </div>
          </div>

          <fieldset>
            <legend className="text-sm font-medium text-stone-700">Allergens to avoid</legend>
            <div className="mt-2 grid grid-cols-2 gap-2 sm:grid-cols-3">
              {CANONICAL_ALLERGENS.map((item) => {
                const checked = allergens.includes(item);
                return (
                  <label
                    key={item}
                    className={`flex cursor-pointer items-center gap-2 rounded-lg border px-3 py-2 text-sm transition-colors ${
                      checked
                        ? 'border-brand-500 bg-brand-50 text-brand-700'
                        : 'border-stone-200 bg-stone-50 text-stone-700 hover:bg-stone-100'
                    }`}
                  >
                    <input
                      type="checkbox"
                      checked={checked}
                      onChange={() => toggleAllergen(item)}
                      className="h-4 w-4 rounded border-stone-300 text-brand-600"
                    />
                    <span>{ALLERGEN_LABELS[item]}</span>
                  </label>
                );
              })}
            </div>
          </fieldset>

          <button
            type="submit"
            disabled={submitting}
            className="w-full rounded-lg bg-brand-600 px-4 py-2.5 text-sm font-semibold text-white transition-colors hover:bg-brand-700 disabled:cursor-not-allowed disabled:opacity-60"
          >
            {submitting ? 'Creating account…' : 'Create account'}
          </button>
        </form>

        <p className="mt-6 text-center text-sm text-stone-600">
          Already have an account?{' '}
          <Link href="/login" className="font-semibold text-brand-700 hover:underline">
            Sign in
          </Link>
        </p>
      </div>
    </div>
  );
}
