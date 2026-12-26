'use client';

/**
 * Original lightweight Twiggy Genie brand mark:
 * Warm serving cloche/bowl silhouette paired with a 4-point AI sparkle.
 */
export function BrandMark({ size = 34 }: { size?: number }) {
  return (
    <span
      aria-hidden="true"
      className="inline-flex shrink-0 items-center justify-center rounded-xl bg-brand-600 text-white shadow-sm"
      style={{ width: size, height: size }}
    >
      <svg
        width={Math.round(size * 0.68)}
        height={Math.round(size * 0.68)}
        viewBox="0 0 24 24"
        fill="none"
        xmlns="http://www.w3.org/2000/svg"
      >
        {/* Cloche dome */}
        <path
          d="M4 15.5C4 11.3579 7.58172 8 12 8C16.4183 8 20 11.3579 20 15.5"
          stroke="currentColor"
          strokeWidth="2"
          strokeLinecap="round"
        />
        {/* Serving plate */}
        <path
          d="M2.5 17.5H21.5"
          stroke="currentColor"
          strokeWidth="2"
          strokeLinecap="round"
        />
        {/* Top knob */}
        <circle cx="12" cy="6" r="1.3" fill="currentColor" />
        {/* AI sparkle accent */}
        <path
          d="M19.5 3.5L20.1 5.4L22 6L20.1 6.6L19.5 8.5L18.9 6.6L17 6L18.9 5.4L19.5 3.5Z"
          fill="#FFB347"
        />
      </svg>
    </span>
  );
}
