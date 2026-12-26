'use client';

import { CITY_CENTERS, SUPPORTED_CITIES, type SupportedCity } from '@twiggy/shared';
import { useEffect, useState, type FormEvent } from 'react';
import { useAuth } from '@/hooks/useAuth';
import { ApiClientError, apiClient } from '@/lib/api';

function haversineKm(lat1: number, lng1: number, lat2: number, lng2: number): number {
  const rad = (deg: number) => (deg * Math.PI) / 180;
  const dLat = rad(lat2 - lat1);
  const dLng = rad(lng2 - lng1);
  const a =
    Math.sin(dLat / 2) * Math.sin(dLat / 2) +
    Math.cos(rad(lat1)) * Math.cos(rad(lat2)) * Math.sin(dLng / 2) * Math.sin(dLng / 2);
  return 6371 * 2 * Math.atan2(Math.sqrt(a), Math.sqrt(1 - a));
}

function findNearestSupportedCity(lat: number, lng: number): {
  city: SupportedCity;
  distanceKm: number;
} {
  let bestCity: SupportedCity = 'Bengaluru';
  let bestDist = Number.POSITIVE_INFINITY;
  for (const city of SUPPORTED_CITIES) {
    const center = CITY_CENTERS[city];
    const dist = haversineKm(lat, lng, center.lat, center.lng);
    if (dist < bestDist) {
      bestDist = dist;
      bestCity = city;
    }
  }
  return { city: bestCity, distanceKm: Math.round(bestDist) };
}

function parseSavedAddress(raw: string | null | undefined): {
  label: string;
  street: string;
  postalCode: string;
} {
  if (!raw?.trim()) return { label: '', street: '', postalCode: '' };
  let working = raw.trim();
  let label = '';
  let postalCode = '';

  const labelMatch = working.match(/^([^:]{1,24}):\s*(.+)$/);
  if (labelMatch?.[1] && labelMatch[2]) {
    label = labelMatch[1].trim();
    working = labelMatch[2].trim();
  }

  const pinMatch = working.match(/^(.*?)(?:,?\s*-\s*|\s+)(\d{6})$/);
  if (pinMatch?.[1] && pinMatch[2]) {
    working = pinMatch[1].trim().replace(/,+$/, '');
    postalCode = pinMatch[2];
  }

  return { label, street: working, postalCode };
}

function formatSavedAddress(label: string, street: string, postalCode: string): string | null {
  const s = street.trim();
  const p = postalCode.trim();
  const l = label.trim();
  const body = [s, p ? `- ${p}` : ''].filter(Boolean).join(' ').trim();
  if (!body) return null;
  return l ? `${l}: ${body}` : body;
}

export function LocationSelectorModal({
  open,
  onClose,
}: {
  open: boolean;
  onClose: () => void;
}) {
  const { user, refresh } = useAuth();
  const profile = user?.profile;

  const [city, setCity] = useState<SupportedCity>('Bengaluru');
  const [label, setLabel] = useState('');
  const [street, setStreet] = useState('');
  const [postalCode, setPostalCode] = useState('');
  const [coords, setCoords] = useState<{ lat: number; lng: number } | null>(null);
  const [geoMessage, setGeoMessage] = useState<string | null>(null);
  const [geoBusy, setGeoBusy] = useState(false);
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    if (!open || !profile) return;
    setCity(profile.city);
    const parsed = parseSavedAddress(profile.address);
    setLabel(parsed.label);
    setStreet(parsed.street);
    setPostalCode(parsed.postalCode);
    setCoords(
      !profile.usesCityCenterFallback && profile.lat !== null && profile.lng !== null
        ? { lat: profile.lat, lng: profile.lng }
        : null,
    );
    setGeoMessage(null);
    setError(null);
  }, [open, profile]);

  useEffect(() => {
    if (!open) return;
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') onClose();
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [onClose, open]);

  if (!open || !profile) return null;

  const handleUseCurrentLocation = () => {
    setError(null);
    setGeoMessage(null);
    if (typeof window === 'undefined' || !('geolocation' in navigator)) {
      setGeoMessage(
        'Browser geolocation is unavailable here. Please select your city and enter a simulated locality manually.',
      );
      return;
    }

    setGeoBusy(true);
    navigator.geolocation.getCurrentPosition(
      (position) => {
        setGeoBusy(false);
        const lat = Number(position.coords.latitude.toFixed(5));
        const lng = Number(position.coords.longitude.toFixed(5));
        const nearest = findNearestSupportedCity(lat, lng);
        if (nearest.distanceKm > 120) {
          setGeoMessage(
            `Your current location is ~${nearest.distanceKm} km from the nearest supported city (${nearest.city}). Choose a supported city manually to explore simulated ordering.`,
          );
          return;
        }
        setCity(nearest.city);
        setCoords({ lat, lng });
        setGeoMessage(
          `Captured coordinates (${lat.toFixed(4)}, ${lng.toFixed(4)}) near ${nearest.city}. No exact street address is invented — enter a label/locality below if desired.`,
        );
      },
      (geoErr) => {
        setGeoBusy(false);
        if (geoErr.code === geoErr.PERMISSION_DENIED) {
          setGeoMessage(
            'Location permission denied. Enter your simulated city and locality manually — ETA will use approximate city-center coordinates.',
          );
        } else {
          setGeoMessage(
            'Could not read your current location. Enter your simulated city and locality manually.',
          );
        }
      },
      { enableHighAccuracy: false, timeout: 10_000, maximumAge: 60_000 },
    );
  };

  const handleSave = async (e: FormEvent<HTMLFormElement>) => {
    e.preventDefault();
    setError(null);
    const pin = postalCode.trim();
    if (pin && !/^\d{6}$/.test(pin)) {
      setError('Postal code should be 6 digits (or leave it blank).');
      return;
    }

    setSaving(true);
    try {
      const formattedAddress = formatSavedAddress(label, street, pin);
      await apiClient.updateProfile({
        city,
        address: formattedAddress,
        lat: coords ? coords.lat : null,
        lng: coords ? coords.lng : null,
      });
      await refresh();
      window.dispatchEvent(new CustomEvent('twiggy:location-updated'));
      onClose();
    } catch (err) {
      setError(
        err instanceof ApiClientError ? err.message : 'Unable to save delivery location.',
      );
    } finally {
      setSaving(false);
    }
  };

  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center bg-ink/40 p-4 backdrop-blur-[1px]"
      role="dialog"
      aria-modal="true"
      aria-labelledby="location-modal-title"
      onClick={(e) => {
        if (e.target === e.currentTarget) onClose();
      }}
    >
      <div className="tg-card w-full max-w-md space-y-4 p-5 sm:p-6 shadow-elevated">
        <div className="flex items-start justify-between gap-3 border-b border-stone-200 pb-3">
          <div>
            <h2 id="location-modal-title" className="text-base font-extrabold text-ink">
              Simulated delivery location
            </h2>
            <p className="mt-0.5 text-xs text-stone-500">
              Used for restaurant city filtering and simulated Haversine ETAs.
            </p>
          </div>
          <button
            type="button"
            aria-label="Close delivery location dialog"
            onClick={onClose}
            className="rounded-lg p-1 text-stone-500 hover:bg-stone-100 hover:text-ink"
          >
            <svg className="h-5 w-5" fill="none" viewBox="0 0 24 24" stroke="currentColor" strokeWidth={2}>
              <path strokeLinecap="round" strokeLinejoin="round" d="M6 18L18 6M6 6l12 12" />
            </svg>
          </button>
        </div>

        <form onSubmit={handleSave} className="space-y-3.5" noValidate>
          <div className="grid gap-3 sm:grid-cols-2">
            <div className="sm:col-span-2">
              <label htmlFor="loc-city" className="block text-xs font-semibold text-stone-700">
                City (6 supported cities)
              </label>
              <select
                id="loc-city"
                value={city}
                onChange={(e) => {
                  const next = e.target.value as SupportedCity;
                  setCity(next);
                  // Switching city clears coordinates from the previous city cleanly.
                  setCoords(null);
                  setGeoMessage(null);
                }}
                className="tg-input mt-1 py-2"
              >
                {SUPPORTED_CITIES.map((c) => (
                  <option key={c} value={c}>
                    {c}
                  </option>
                ))}
              </select>
            </div>

            <div>
              <label htmlFor="loc-label" className="block text-xs font-semibold text-stone-700">
                Address label <span className="font-normal text-stone-400">(optional)</span>
              </label>
              <input
                id="loc-label"
                type="text"
                maxLength={24}
                value={label}
                onChange={(e) => setLabel(e.target.value)}
                placeholder="Home / Campus"
                className="tg-input mt-1 py-2"
              />
            </div>

            <div>
              <label htmlFor="loc-pin" className="block text-xs font-semibold text-stone-700">
                Postal code <span className="font-normal text-stone-400">(optional)</span>
              </label>
              <input
                id="loc-pin"
                type="text"
                inputMode="numeric"
                maxLength={6}
                value={postalCode}
                onChange={(e) => setPostalCode(e.target.value.replace(/\D/g, ''))}
                placeholder="560001"
                className="tg-input mt-1 py-2"
              />
            </div>

            <div className="sm:col-span-2">
              <label htmlFor="loc-street" className="block text-xs font-semibold text-stone-700">
                Street or locality <span className="font-normal text-stone-400">(optional)</span>
              </label>
              <input
                id="loc-street"
                type="text"
                maxLength={220}
                value={street}
                onChange={(e) => setStreet(e.target.value)}
                placeholder="e.g. Indiranagar 12th Main"
                className="tg-input mt-1 py-2"
              />
            </div>
          </div>

          <div className="rounded-xl border border-stone-200 bg-canvas p-3 text-[11px] text-stone-600 space-y-2">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <span className="font-semibold text-ink">
                ETA coordinates:{' '}
                {coords
                  ? `GPS (${coords.lat.toFixed(4)}, ${coords.lng.toFixed(4)})`
                  : `${city} center (approx.)`}
              </span>
              <div className="flex gap-1.5">
                {coords && (
                  <button
                    type="button"
                    onClick={() => setCoords(null)}
                    className="rounded-md border border-stone-300 bg-white px-2 py-1 text-[10px] font-medium text-stone-700 hover:bg-stone-50"
                  >
                    Use city center
                  </button>
                )}
                <button
                  type="button"
                  disabled={geoBusy}
                  onClick={handleUseCurrentLocation}
                  className="rounded-md border border-brand-300 bg-brand-50 px-2.5 py-1 text-[10px] font-semibold text-brand-700 hover:bg-brand-100 disabled:opacity-50"
                >
                  {geoBusy ? 'Locating…' : 'Use current location'}
                </button>
              </div>
            </div>
            <p className="leading-relaxed text-stone-500">
              Manual addresses are not geocoded (no paid Maps API). Simulated ETAs use approximate
              city-center coordinates unless you explicitly share browser location.
            </p>
            {geoMessage && <p className="font-medium text-ink">{geoMessage}</p>}
          </div>

          {error && (
            <div role="alert" className="rounded-xl border border-danger/30 bg-red-50 px-3 py-2 text-xs text-danger">
              {error}
            </div>
          )}

          <p className="text-[11px] text-stone-500">
            Changing location invalidates any pending order preview so ETA and address stay accurate.
          </p>

          <div className="flex justify-end gap-2 pt-1">
            <button type="button" onClick={onClose} className="tg-btn-secondary py-2 text-xs">
              Cancel
            </button>
            <button type="submit" disabled={saving} className="tg-btn-primary py-2 text-xs">
              {saving ? 'Saving…' : 'Save location'}
            </button>
          </div>
        </form>
      </div>
    </div>
  );
}
