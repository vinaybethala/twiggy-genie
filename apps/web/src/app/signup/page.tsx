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
import { useAuth } from '@/hooks/useAuth';
import { ApiClientError, apiClient } from '@/lib/api';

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
  const { setSession } = useAuth();
  const [name, setName] = useState('');
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [showPassword, setShowPassword] = useState(false);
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

    if (!email.trim() || !email.includes('@')) {
      setError('Enter a valid email address.');
      return;
    }
    if (password.length < 8) {
      setError('Password must be at least 8 characters.');
      return;
    }
    const parsedBudget = Number(budget);
    if (!Number.isInteger(parsedBudget) || parsedBudget < 50 || parsedBudget > 100000) {
      setError('Budget must be a whole rupee amount between ₹50 and ₹100,000.');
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
      setSession(response.token, response.user);
      router.push('/genie');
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
    <div className="mx-auto max-w-lg py-4">
      <div className="tg-card p-7 sm:p-8">
        <div className="mb-6">
          <h1 className="text-2xl font-bold tracking-tight text-ink">Create account</h1>
          <p className="mt-1 text-sm text-stone-600">
            Configure your dietary rules, allergen exclusions, city, and default budget.
          </p>
        </div>

        {error && (
          <div
            role="alert"
            className="mb-5 rounded-xl border border-danger/30 bg-red-50 px-4 py-3 text-sm text-danger"
          >
            {error}
          </div>
        )}

        <form onSubmit={handleSubmit} className="space-y-5" noValidate>
          <div className="grid gap-4 sm:grid-cols-2">
            <div className="sm:col-span-2">
              <label htmlFor="signup-name" className="block text-sm font-medium text-stone-700">
                Full name <span className="font-normal text-stone-400">(optional)</span>
              </label>
              <input
                id="signup-name"
                type="text"
                autoComplete="name"
                value={name}
                onChange={(e) => setName(e.target.value)}
                placeholder="Your name"
                className="tg-input mt-1.5"
              />
            </div>

            <div className="sm:col-span-2">
              <label htmlFor="signup-email" className="block text-sm font-medium text-stone-700">
                Email address
              </label>
              <input
                id="signup-email"
                type="email"
                autoComplete="email"
                required
                value={email}
                onChange={(e) => setEmail(e.target.value)}
                placeholder="you@example.com"
                className="tg-input mt-1.5"
              />
            </div>

            <div className="sm:col-span-2">
              <label htmlFor="signup-password" className="block text-sm font-medium text-stone-700">
                Password
              </label>
              <div className="relative mt-1.5">
                <input
                  id="signup-password"
                  type={showPassword ? 'text' : 'password'}
                  autoComplete="new-password"
                  minLength={8}
                  required
                  value={password}
                  onChange={(e) => setPassword(e.target.value)}
                  placeholder="Minimum 8 characters"
                  className="tg-input pr-16"
                />
                <button
                  type="button"
                  onClick={() => setShowPassword((prev) => !prev)}
                  aria-label={showPassword ? 'Hide password' : 'Show password'}
                  className="absolute right-2.5 top-1/2 -translate-y-1/2 rounded-md px-2 py-1 text-xs font-medium text-stone-600 hover:bg-stone-100"
                >
                  {showPassword ? 'Hide' : 'Show'}
                </button>
              </div>
            </div>

            <div>
              <label htmlFor="signup-city" className="block text-sm font-medium text-stone-700">
                City
              </label>
              <select
                id="signup-city"
                value={city}
                onChange={(e) => setCity(e.target.value as SupportedCity)}
                className="tg-input mt-1.5"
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
                className="tg-input mt-1.5"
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
                Authorized default budget (₹ INR)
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
                className="tg-input mt-1.5"
              />
            </div>
          </div>

          <fieldset>
            <legend className="text-sm font-medium text-stone-700">
              Allergens to exclude <span className="font-normal text-stone-400">(catalogue-listed)</span>
            </legend>
            <div className="mt-2 grid grid-cols-2 gap-2 sm:grid-cols-3">
              {CANONICAL_ALLERGENS.map((item) => {
                const checked = allergens.includes(item);
                return (
                  <label
                    key={item}
                    className={`flex cursor-pointer items-center gap-2 rounded-xl border px-3 py-2 text-sm transition-colors ${
                      checked
                        ? 'border-brand-500 bg-brand-50 text-brand-700 font-medium'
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

          <button type="submit" disabled={submitting} className="tg-btn-primary w-full py-2.5">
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
