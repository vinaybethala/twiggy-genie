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
  const label = jainFriendly ? 'Jain vegetarian' : vegType === 'veg' ? 'Vegetarian' : vegType === 'egg' ? 'Contains egg' : 'Non-vegetarian';

  return (
    <span className="inline-flex items-center gap-1.5" title={label}>
      <span
        aria-hidden="true"
        className={`inline-flex h-4 w-4 items-center justify-center rounded-sm border ${color}`}
      >
        <span className={`h-2 w-2 rounded-full ${fill}`} />
      </span>
      <span className="text-[11px] font-medium text-stone-600">
        {jainFriendly ? 'Jain' : vegType === 'veg' ? 'Veg' : vegType === 'egg' ? 'Egg' : 'Non-veg'}
      </span>
    </span>
  );
}

/**
 * Lightweight, accurate category badge (no unrelated stock photos).
 */
export function CuisineIcon({ cuisine }: { cuisine: string }) {
  const initial = (cuisine.trim().charAt(0) || 'T').toUpperCase();
  return (
    <span
      aria-hidden="true"
      className="inline-flex h-10 w-10 shrink-0 items-center justify-center rounded-xl bg-brand-50 text-sm font-bold text-brand-600 border border-brand-100"
    >
      {initial}
    </span>
  );
}
