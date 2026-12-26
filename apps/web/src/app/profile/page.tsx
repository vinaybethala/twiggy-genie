'use client';

import {
  CANONICAL_ALLERGENS,
  DIET_VALUES,
  SUPPORTED_CITIES,
  type Allergen,
  type Diet,
  type SupportedCity,
} from '@twiggy/shared';
import Link from 'next/link';
import { useEffect, useState, type FormEvent } from 'react';
import { useAuth } from '@/hooks/useAuth';
import { VOICE_LANGUAGE_OPTIONS, type VoiceLanguage } from '@/hooks/useVoice';
import { ApiClientError, apiClient } from '@/lib/api';

const VOICE_PREFS_KEY = 'twiggy_genie_voice_prefs_v1';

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

export default function ProfilePage() {
  const { user, loading, error: authError, refresh } = useAuth();
  const [name, setName] = useState('');
  const [city, setCity] = useState<SupportedCity>('Bengaluru');
  const [diet, setDiet] = useState<Diet>('veg');
  const [address, setAddress] = useState('');
  const [budget, setBudget] = useState('500');
  const [allergens, setAllergens] = useState<Allergen[]>([]);
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [savedMessage, setSavedMessage] = useState<string | null>(null);
  const [voiceLang, setVoiceLang] = useState<VoiceLanguage>('en-IN');
  const [autoSpeak, setAutoSpeak] = useState(false);
  const [voiceSaved, setVoiceSaved] = useState(false);

  useEffect(() => {
    try {
      const raw = window.localStorage.getItem(VOICE_PREFS_KEY);
      if (!raw) return;
      const parsed = JSON.parse(raw) as { language?: VoiceLanguage; autoSpeak?: boolean };
      if (parsed.language === 'en-IN' || parsed.language === 'hi-IN' || parsed.language === 'te-IN') {
        setVoiceLang(parsed.language);
      }
      setAutoSpeak(Boolean(parsed.autoSpeak));
    } catch {
      // Ignore unavailable storage.
    }
  }, []);

  const persistVoicePrefs = (nextLang: VoiceLanguage, nextAutoSpeak: boolean) => {
    setVoiceLang(nextLang);
    setAutoSpeak(nextAutoSpeak);
    try {
      window.localStorage.setItem(
        VOICE_PREFS_KEY,
        JSON.stringify({ language: nextLang, autoSpeak: nextAutoSpeak }),
      );
      setVoiceSaved(true);
      setTimeout(() => setVoiceSaved(false), 2000);
    } catch {
      // Ignore unavailable storage.
    }
  };

  useEffect(() => {
    if (!user?.profile) return;
    setName(user.name ?? '');
    setCity(user.profile.city);
    setDiet(user.profile.diet);
    setAddress(user.profile.address ?? '');
    setBudget(String(user.profile.defaultBudgetRupees));
    setAllergens(user.profile.allergens);
  }, [user]);

  const toggleAllergen = (item: Allergen) => {
    setSavedMessage(null);
    setAllergens((prev) =>
      prev.includes(item) ? prev.filter((a) => a !== item) : [...prev, item],
    );
  };

  const handleSave = async (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    setError(null);
    setSavedMessage(null);

    const parsedBudget = Number(budget);
    if (!Number.isInteger(parsedBudget) || parsedBudget < 50) {
      setError('Budget must be a whole rupee amount of at least ₹50.');
      return;
    }

    setSaving(true);
    try {
      await apiClient.updateProfile({
        ...(name.trim() ? { name: name.trim() } : {}),
        city,
        diet,
        address: address.trim() ? address.trim() : null,
        budget: parsedBudget,
        allergens,
      });
      await refresh();
      setSavedMessage('Your dietary profile has been saved.');
    } catch (err) {
      setError(
        err instanceof ApiClientError
          ? err.message
          : 'Unable to save profile changes. Please try again.',
      );
    } finally {
      setSaving(false);
    }
  };

  if (loading) {
    return (
      <div className="mx-auto max-w-2xl rounded-2xl border border-stone-200 bg-white p-8">
        <p className="text-sm text-stone-600" role="status">
          Loading your profile…
        </p>
      </div>
    );
  }

  if (authError) {
    return (
      <div className="mx-auto max-w-2xl rounded-2xl border border-red-200 bg-red-50 p-8">
        <h1 className="text-lg font-semibold text-red-900">Unable to load profile</h1>
        <p className="mt-2 text-sm text-red-800">{authError}</p>
        <button
          type="button"
          onClick={() => void refresh()}
          className="mt-4 rounded-lg bg-red-700 px-4 py-2 text-sm font-medium text-white hover:bg-red-800"
        >
          Retry
        </button>
      </div>
    );
  }

  if (!user || !user.profile) {
    return (
      <div className="mx-auto max-w-lg rounded-2xl border border-stone-200 bg-white p-8 text-center shadow-sm">
        <h1 className="text-xl font-bold text-stone-900">Sign in required</h1>
        <p className="mt-2 text-sm text-stone-600">
          Your dietary profile and preferences are strictly private to your account.
        </p>
        <div className="mt-6 flex justify-center gap-3">
          <Link
            href="/login"
            className="rounded-lg bg-brand-600 px-5 py-2.5 text-sm font-semibold text-white hover:bg-brand-700"
          >
            Sign in
          </Link>
          <Link
            href="/signup"
            className="rounded-lg border border-stone-300 px-5 py-2.5 text-sm font-semibold text-stone-800 hover:bg-stone-100"
          >
            Create account
          </Link>
        </div>
      </div>
    );
  }

  return (
    <div className="mx-auto max-w-2xl space-y-6 py-2">
      <div className="tg-card p-7 sm:p-8">
        <div className="flex flex-wrap items-start justify-between gap-4 border-b border-stone-200 pb-5">
          <div>
            <h1 className="font-display text-3xl font-bold tracking-tight text-ink sm:text-4xl">Dietary Preferences</h1>
            <p className="mt-1 text-sm text-stone-600">{user.email}</p>
          </div>
          <span className="rounded-full bg-stone-100 px-3 py-1 text-xs font-medium text-stone-700">
            Authorized max budget: ₹{user.profile.defaultBudgetRupees}
          </span>
        </div>

        {error && (
          <div
            role="alert"
            className="mt-5 rounded-lg border border-red-200 bg-red-50 px-4 py-3 text-sm text-red-800"
          >
            {error}
          </div>
        )}

        {savedMessage && (
          <div
            role="status"
            className="mt-5 rounded-lg border border-emerald-200 bg-emerald-50 px-4 py-3 text-sm text-emerald-800"
          >
            {savedMessage}
          </div>
        )}

        <form onSubmit={handleSave} className="mt-6 space-y-5" noValidate>
          <div className="grid gap-4 sm:grid-cols-2">
            <div className="sm:col-span-2">
              <label htmlFor="profile-name" className="block text-sm font-medium text-stone-700">
                Full name
              </label>
              <input
                id="profile-name"
                type="text"
                value={name}
                onChange={(e) => {
                  setSavedMessage(null);
                  setName(e.target.value);
                }}
                placeholder="Your name"
                className="mt-1.5 block w-full rounded-lg border border-stone-300 bg-white px-3.5 py-2.5 text-sm text-stone-900"
              />
            </div>

            <div>
              <label htmlFor="profile-city" className="block text-sm font-medium text-stone-700">
                Delivery city
              </label>
              <select
                id="profile-city"
                value={city}
                onChange={(e) => {
                  setSavedMessage(null);
                  setCity(e.target.value as SupportedCity);
                }}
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
              <label htmlFor="profile-diet" className="block text-sm font-medium text-stone-700">
                Diet preference
              </label>
              <select
                id="profile-diet"
                value={diet}
                onChange={(e) => {
                  setSavedMessage(null);
                  setDiet(e.target.value as Diet);
                }}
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
              <label htmlFor="profile-address" className="block text-sm font-medium text-stone-700">
                Delivery address <span className="font-normal text-stone-400">(optional)</span>
              </label>
              <input
                id="profile-address"
                type="text"
                value={address}
                onChange={(e) => {
                  setSavedMessage(null);
                  setAddress(e.target.value);
                }}
                placeholder="Street, area, landmark"
                className="mt-1.5 block w-full rounded-lg border border-stone-300 bg-white px-3.5 py-2.5 text-sm text-stone-900"
              />
            </div>

            <div>
              <label htmlFor="profile-budget" className="block text-sm font-medium text-stone-700">
                Default budget (₹ INR)
              </label>
              <input
                id="profile-budget"
                type="number"
                min={50}
                max={100000}
                step={1}
                value={budget}
                onChange={(e) => {
                  setSavedMessage(null);
                  setBudget(e.target.value);
                }}
                className="mt-1.5 block w-full rounded-lg border border-stone-300 bg-white px-3.5 py-2.5 text-sm text-stone-900"
              />
            </div>

            <div className="rounded-lg border border-stone-200 bg-stone-50 px-3.5 py-2.5 text-xs text-stone-600">
              <p className="font-medium text-stone-700">ETA Coordinates</p>
              <p className="mt-1">
                {user.profile.lat !== null && user.profile.lng !== null
                  ? `${user.profile.lat.toFixed(4)}, ${user.profile.lng.toFixed(4)}`
                  : 'Not set'}
              </p>
              {user.profile.usesCityCenterFallback && (
                <p className="mt-0.5 text-stone-500">Using deterministic city-center fallback</p>
              )}
            </div>
          </div>

          <fieldset>
            <legend className="text-sm font-medium text-stone-700">
              Allergens to exclude{' '}
              <span className="font-normal text-stone-400">
                (matched against catalogue-listed info; never weakened by chat)
              </span>
            </legend>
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

          <div className="flex items-center justify-end gap-3 pt-2">
            <button
              type="submit"
              disabled={saving}
              className="tg-btn-primary px-5 py-2.5"
            >
              {saving ? 'Saving…' : 'Save changes'}
            </button>
          </div>
        </form>
      </div>

      {/* Voice Preferences (local browser storage, ₹0) */}
      <section className="tg-card p-6 sm:p-7">
        <div className="flex flex-wrap items-center justify-between gap-2 border-b border-stone-200 pb-4">
          <div>
            <h2 className="text-base font-extrabold text-ink">Voice Assistant Preferences</h2>
            <p className="mt-0.5 text-xs text-stone-500">
              Saved locally in your browser for Genie&apos;s built-in speech input and playback.
            </p>
          </div>
          {voiceSaved && (
            <span className="rounded-full bg-emerald-50 px-2.5 py-0.5 text-xs font-semibold text-ok">
              Saved
            </span>
          )}
        </div>

        <div className="mt-4 grid gap-4 sm:grid-cols-2">
          <div>
            <label htmlFor="voice-lang-pref" className="block text-sm font-medium text-stone-700">
              Preferred voice language
            </label>
            <select
              id="voice-lang-pref"
              value={voiceLang}
              onChange={(e) => persistVoicePrefs(e.target.value as VoiceLanguage, autoSpeak)}
              className="tg-input mt-1.5"
            >
              {VOICE_LANGUAGE_OPTIONS.map((opt) => (
                <option key={opt.code} value={opt.code}>
                  {opt.code === 'en-IN'
                    ? 'English (India) — en-IN'
                    : opt.code === 'hi-IN'
                      ? 'Hindi / Hinglish — hi-IN'
                      : 'Telugu — te-IN'}
                </option>
              ))}
            </select>
          </div>

          <label className="flex cursor-pointer items-center gap-3 rounded-xl border border-stone-200 bg-canvas px-4 py-3 text-sm text-ink self-end">
            <input
              type="checkbox"
              checked={autoSpeak}
              onChange={(e) => persistVoicePrefs(voiceLang, e.target.checked)}
              className="h-4 w-4 rounded border-stone-300 text-brand-600"
            />
            <span>Auto-speak assistant replies</span>
          </label>
        </div>
      </section>
    </div>
  );
}
