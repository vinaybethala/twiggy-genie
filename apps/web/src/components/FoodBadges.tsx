'use client';

import type { VegType } from '@twiggy/shared';

export function DietDot({ vegType, jainFriendly }: { vegType: VegType; jainFriendly?: boolean }) {
  const color =
    vegType === 'veg'
      ? 'border-ok text-ok'
      : vegType === 'egg'
        ? 'border-amber-600 text-amber-600'
        : 'border-danger text-danger';
  const fill =
    vegType === 'veg' ? 'bg-ok' : vegType === 'egg' ? 'bg-amber-600' : 'bg-danger';
  const label = jainFriendly
    ? 'Jain vegetarian'
    : vegType === 'veg'
      ? 'Vegetarian'
      : vegType === 'egg'
        ? 'Contains egg'
        : 'Non-vegetarian';

  return (
    <span className="inline-flex items-center gap-1.5" title={label}>
      <span
        aria-hidden="true"
        className={`inline-flex h-4 w-4 items-center justify-center rounded-sm border bg-white ${color}`}
      >
        <span className={`h-2 w-2 rounded-full ${fill}`} />
      </span>
      <span className="text-[11px] font-medium text-stone-700">
        {jainFriendly ? 'Jain' : vegType === 'veg' ? 'Veg' : vegType === 'egg' ? 'Egg' : 'Non-veg'}
      </span>
    </span>
  );
}

interface CuisinePalette {
  bg: string;
  accent: string;
  plate: string;
  tag: string;
}

const CUISINE_PALETTES: Record<string, CuisinePalette> = {
  'South Indian': { bg: '#FFF1E0', accent: '#F45D01', plate: '#FDE1C3', tag: 'Crispy & Savoury' },
  'North Indian': { bg: '#FFEBE0', accent: '#D9480F', plate: '#FCD5BC', tag: 'Rich & Spiced' },
  Biryani: { bg: '#FEF3C7', accent: '#C2410C', plate: '#FDE68A', tag: 'Aromatic Rice' },
  Chinese: { bg: '#FEE2E2', accent: '#DC2626', plate: '#FECACA', tag: 'Wok Tossed' },
  'Street Food': { bg: '#FFEDD5', accent: '#EA580C', plate: '#FED7AA', tag: 'Quick Bites' },
  Healthy: { bg: '#DCFCE7', accent: '#16A34A', plate: '#BBF7D0', tag: 'Fresh Bowls' },
  Desserts: { bg: '#FCE7F3', accent: '#DB2777', plate: '#FBCFE8', tag: 'Sweet Treats' },
  Seafood: { bg: '#E0F2FE', accent: '#0284C7', plate: '#BAE6FD', tag: 'Coastal Flavours' },
};

function getPalette(cuisine: string): CuisinePalette {
  return (
    CUISINE_PALETTES[cuisine] ?? {
      bg: '#FFF7ED',
      accent: '#F45D01',
      plate: '#FFEDD5',
      tag: 'Chef Special',
    }
  );
}

function CuisineGlyph({ cuisine, color }: { cuisine: string; color: string }) {
  switch (cuisine) {
    case 'South Indian':
      return (
        <g stroke={color} strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round" fill="none">
          <ellipse cx="32" cy="36" rx="20" ry="7" fill="#FFFFFF" fillOpacity="0.85" />
          <path d="M18 33L32 16L46 33Z" fill="#FFB347" fillOpacity="0.45" />
          <circle cx="24" cy="36" r="2.2" fill="#16A34A" stroke="none" />
          <circle cx="40" cy="36" r="2.2" fill={color} stroke="none" />
        </g>
      );
    case 'Biryani':
      return (
        <g stroke={color} strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round" fill="none">
          <path d="M14 31H50L46 43H18L14 31Z" fill="#FFFFFF" fillOpacity="0.85" />
          <path d="M17 31C20 22 44 22 47 31" fill="#FFB347" fillOpacity="0.5" />
          <path d="M25 18C25 15 27 14 27 11M32 17C32 14 34 13 34 10M39 18C39 15 41 14 41 11" />
        </g>
      );
    case 'Healthy':
      return (
        <g stroke={color} strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round" fill="none">
          <path d="M14 30C14 41 22 46 32 46C42 46 50 41 50 30H14Z" fill="#FFFFFF" fillOpacity="0.85" />
          <path d="M22 29C22 22 28 19 32 24C36 19 42 22 42 29" fill="#16A34A" fillOpacity="0.35" />
          <circle cx="26" cy="27" r="2" fill="#F45D01" stroke="none" />
          <circle cx="38" cy="27" r="2" fill="#FFB347" stroke="none" />
        </g>
      );
    case 'Chinese':
      return (
        <g stroke={color} strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round" fill="none">
          <path d="M14 31C14 41 22 45 32 45C42 45 50 41 50 31H14Z" fill="#FFFFFF" fillOpacity="0.85" />
          <path d="M20 31C23 26 27 28 32 26C37 24 41 27 44 31" />
          <path d="M36 14L48 27M41 13L50 23" />
        </g>
      );
    case 'Desserts':
      return (
        <g stroke={color} strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round" fill="none">
          <path d="M20 31H44L41 44H23L20 31Z" fill="#FFFFFF" fillOpacity="0.85" />
          <path d="M21 31C21 23 43 23 43 31" fill="#F472B6" fillOpacity="0.4" />
          <circle cx="32" cy="19" r="3" fill="#DC2626" stroke="none" />
        </g>
      );
    case 'Seafood':
      return (
        <g stroke={color} strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round" fill="none">
          <path
            d="M15 32C21 23 35 23 42 32C35 41 21 41 15 32Z"
            fill="#FFFFFF"
            fillOpacity="0.88"
          />
          <path d="M42 32L50 26V38L42 32Z" fill={color} fillOpacity="0.3" />
          <circle cx="24" cy="30.5" r="1.6" fill={color} stroke="none" />
        </g>
      );
    case 'Street Food':
      return (
        <g stroke={color} strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round" fill="none">
          <ellipse cx="32" cy="40" rx="18" ry="5" fill="#FFFFFF" fillOpacity="0.85" />
          <circle cx="24" cy="33" r="6" fill="#FFB347" fillOpacity="0.45" />
          <circle cx="39" cy="33" r="6" fill="#FFB347" fillOpacity="0.45" />
          <circle cx="31.5" cy="25" r="6" fill="#FFFFFF" fillOpacity="0.9" />
        </g>
      );
    default:
      return (
        <g stroke={color} strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round" fill="none">
          <path d="M14 33C14 41 22 45 32 45C42 45 50 41 50 33H14Z" fill="#FFFFFF" fillOpacity="0.85" />
          <path d="M18 33C20 26 44 26 46 33" fill="#FFB347" fillOpacity="0.45" />
          <path d="M27 21C27 18 29 17 29 15M36 21C36 18 38 17 38 15" />
        </g>
      );
  }
}

/**
 * Compact square cuisine illustration for chat cards, menus, and cart thumbnails.
 */
export function CuisineIcon({ cuisine, size = 42 }: { cuisine: string; size?: number }) {
  const palette = getPalette(cuisine);
  return (
    <span
      aria-hidden="true"
      className="inline-flex shrink-0 items-center justify-center overflow-hidden rounded-xl border border-black/5"
      style={{ width: size, height: size, backgroundColor: palette.bg }}
    >
      <svg viewBox="0 0 64 64" width={size} height={size}>
        <circle cx="32" cy="32" r="24" fill={palette.plate} opacity="0.65" />
        <CuisineGlyph cuisine={cuisine} color={palette.accent} />
      </svg>
    </span>
  );
}

/**
 * Wide representative cuisine banner illustration for restaurant discovery cards.
 * Clearly labeled as representative artwork (zero third-party hotlinks).
 */
export function CuisineArtwork({
  cuisine,
  rating,
  etaMinutes,
  openLabel,
}: {
  cuisine: string;
  rating: number;
  etaMinutes: number;
  openLabel?: string;
}) {
  const palette = getPalette(cuisine);
  return (
    <div
      className="relative flex h-28 w-full items-center justify-center overflow-hidden border-b border-stone-100"
      style={{ backgroundColor: palette.bg }}
    >
      <svg viewBox="0 0 280 112" className="h-full w-full" aria-hidden="true">
        <circle cx="44" cy="24" r="36" fill={palette.plate} opacity="0.55" />
        <circle cx="246" cy="96" r="44" fill={palette.plate} opacity="0.55" />
        <g transform="translate(108, 22)">
          <circle cx="32" cy="32" r="30" fill={palette.plate} opacity="0.7" />
          <CuisineGlyph cuisine={cuisine} color={palette.accent} />
        </g>
      </svg>

      <span className="absolute left-3 top-3 rounded-full bg-white/95 px-2.5 py-0.5 text-[10px] font-semibold text-ink shadow-sm">
        {palette.tag}
      </span>

      <span className="absolute right-3 top-3 inline-flex items-center gap-1 rounded-full bg-white/95 px-2 py-0.5 text-[11px] font-bold text-ok shadow-sm">
        <span>{rating.toFixed(1)}</span>
        <span aria-hidden="true">★</span>
      </span>

      <div className="absolute bottom-2.5 left-3 right-3 flex items-center justify-between gap-2 text-[10px]">
        <span className="rounded-full bg-white/90 px-2 py-0.5 font-medium text-stone-700">
          {openLabel ?? `~${etaMinutes} min ETA`}
        </span>
        <span className="rounded-full bg-white/80 px-2 py-0.5 text-[9px] text-stone-500">
          Representative illustration
        </span>
      </div>
    </div>
  );
}
