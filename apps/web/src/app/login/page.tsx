'use client';

import Image from 'next/image';
import Link from 'next/link';
import { useRouter } from 'next/navigation';
import { useState, type FormEvent } from 'react';
import { BrandMark } from '@/components/BrandMark';
import { useAuth } from '@/hooks/useAuth';
import { ApiClientError, apiClient } from '@/lib/api';
import { HERO_IMAGES } from '@/lib/food-images';

export default function LoginPage() {
  const router = useRouter();
  const { setSession } = useAuth();
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [showPassword, setShowPassword] = useState(false);
  const [submitting, setSubmitting] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const handleSubmit = async (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    setError(null);

    if (!email.trim() || !email.includes('@')) {
      setError('Enter a valid email address.');
      return;
    }
    if (!password) {
      setError('Enter your password.');
      return;
    }

    setSubmitting(true);
    try {
      const response = await apiClient.login({ email: email.trim(), password });
      setSession(response.token, response.user);
      router.push('/genie');
    } catch (err) {
      setError(
        err instanceof ApiClientError
          ? err.message
          : 'Unable to sign in right now. Please try again.',
      );
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <div className="mx-auto max-w-5xl py-4">
      <div className="tg-card grid overflow-hidden lg:grid-cols-12 shadow-elevated">
        {/* Left editorial food visual */}
        <div className="relative hidden flex-col justify-between bg-canvas p-8 lg:col-span-6 lg:flex overflow-hidden">
          <Image
            src={HERO_IMAGES.authBowl}
            alt="Fresh vegetarian grain and salad bowl (representative photo)"
            fill
            sizes="50vw"
            className="object-cover"
            priority
          />
          <div
            aria-hidden="true"
            className="absolute inset-0 bg-gradient-to-t from-ink/80 via-ink/35 to-ink/20"
          />
          <div className="relative z-10 flex items-center gap-2.5 text-white">
            <BrandMark size={34} />
            <span className="text-lg font-extrabold tracking-tight">Twiggy Genie</span>
          </div>
          <div className="relative z-10 space-y-3 text-white">
            <h2 className="text-3xl font-extrabold leading-tight tracking-tight">
              Crave it. Say it.
              <br />
              Order it safely.
            </h2>
            <p className="max-w-sm text-sm leading-relaxed text-white/90">
              Your dietary rules, listed allergen exclusions, delivery city, and authorized budget
              stay enforced across every AI conversation and MCP tool call.
            </p>
            <div className="flex flex-wrap gap-2 pt-1 text-[11px] font-medium">
              <span className="rounded-full bg-white/20 px-3 py-1 backdrop-blur-sm">
                Deterministic guardrails
              </span>
              <span className="rounded-full bg-white/20 px-3 py-1 backdrop-blur-sm">
                Explicit confirm gate
              </span>
            </div>
          </div>
        </div>

        {/* Right sign-in form */}
        <div className="flex flex-col justify-center bg-white p-7 sm:p-10 lg:col-span-6">
          <div className="mb-6">
            <Link href="/" className="text-xs font-medium text-stone-500 hover:text-brand-600">
              ← Back to Home
            </Link>
            <h1 className="mt-4 text-2xl font-extrabold tracking-tight text-ink">
              Welcome back
            </h1>
            <p className="mt-1 text-sm text-stone-600">
              Sign in to access Genie Chat, saved dietary rules, and live order tracking.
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

          <form onSubmit={handleSubmit} className="space-y-4" noValidate>
            <div>
              <label htmlFor="login-email" className="block text-sm font-medium text-stone-700">
                Email address
              </label>
              <input
                id="login-email"
                name="email"
                type="email"
                autoComplete="email"
                required
                value={email}
                onChange={(e) => setEmail(e.target.value)}
                placeholder="you@example.com"
                className="tg-input mt-1.5"
              />
            </div>

            <div>
              <label htmlFor="login-password" className="block text-sm font-medium text-stone-700">
                Password
              </label>
              <div className="relative mt-1.5">
                <input
                  id="login-password"
                  name="password"
                  type={showPassword ? 'text' : 'password'}
                  autoComplete="current-password"
                  required
                  value={password}
                  onChange={(e) => setPassword(e.target.value)}
                  placeholder="Enter your password"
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

            <button type="submit" disabled={submitting} className="tg-btn-primary w-full py-3">
              {submitting ? 'Signing in…' : 'Sign in to Genie'}
            </button>
          </form>

          <p className="mt-6 text-center text-sm text-stone-600">
            New to Twiggy Genie?{' '}
            <Link href="/signup" className="font-semibold text-brand-700 hover:underline">
              Create an account
            </Link>
          </p>
          <p className="mt-4 text-center text-[11px] text-stone-400">
            Demo order — no real payment or delivery occurs.
          </p>
        </div>
      </div>
    </div>
  );
}
