'use client';

import type { VegType } from '@twiggy/shared';
import Image from 'next/image';
import { resolveFoodImage } from '@/lib/food-images';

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

/**
 * Compact square real food thumbnail for chat recommendation cards, menus, and cart items.
 * Guarantees vegetarian/Jain dishes NEVER show meat or seafood photos.
 */
export function CuisineIcon({
  cuisine,
  dishName,
  vegType,
  jainFriendly,
  size = 48,
}: {
  cuisine: string;
  dishName?: string;
  vegType?: VegType;
  jainFriendly?: boolean;
  size?: number;
}) {
  const { src, alt } = resolveFoodImage({ cuisine, dishName, vegType, jainFriendly });
  return (
    <span
      className="relative inline-block shrink-0 overflow-hidden rounded-xl border border-stone-200/80 bg-canvas shadow-sm"
      style={{ width: size, height: size }}
    >
      <Image
        src={src}
        alt={alt}
        fill
        sizes={`${size * 2}px`}
        className="object-cover"
        loading="lazy"
      />
    </span>
  );
}

/**
 * Full-bleed editorial cuisine photograph banner for restaurant discovery cards.
 * Clearly labeled as representative photography.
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
  const { src, alt } = resolveFoodImage({ cuisine });
  return (
    <div className="group relative h-52 w-full overflow-hidden bg-linen">
      <Image
        src={src}
        alt={alt}
        fill
        sizes="(max-width: 640px) 100vw, (max-width: 1024px) 50vw, 33vw"
        className="object-cover transition-transform duration-500 group-hover:scale-105"
        loading="lazy"
      />
      <div
        aria-hidden="true"
        className="absolute inset-x-0 bottom-0 h-20 bg-gradient-to-t from-ink/45 to-transparent"
      />

      <span className="absolute right-3 top-3 inline-flex items-center gap-1 rounded-full bg-white/95 px-2.5 py-1 text-[11px] font-bold text-ink shadow-sm">
        <span>{rating.toFixed(1)}</span>
        <span aria-hidden="true" className="text-ok">★</span>
      </span>

      <div className="absolute bottom-3 left-3 right-3 flex items-center justify-between gap-2">
        <span className="rounded-full bg-white/95 px-2.5 py-0.5 text-[11px] font-semibold text-ink shadow-sm">
          {openLabel ?? `~${etaMinutes} min`}
        </span>
        <span className="text-[9px] font-medium text-white/90 drop-shadow">
          Representative photo
        </span>
      </div>
    </div>
  );
}
