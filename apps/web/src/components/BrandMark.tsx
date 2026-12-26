'use client';

/**
 * Original Twiggy Genie brand mark:
 * Serving cloche/bowl, rising steam, and subtle AI sparkle.
 */
export function BrandMark({ size = 34 }: { size?: number }) {
  return (
    <span
      aria-hidden="true"
      className="inline-flex shrink-0 items-center justify-center rounded-xl bg-brand-600 text-white shadow-sm"
      style={{ width: size, height: size }}
    >
      <svg
        width={Math.round(size * 0.72)}
        height={Math.round(size * 0.72)}
        viewBox="0 0 24 24"
        fill="none"
        xmlns="http://www.w3.org/2000/svg"
      >
        {/* Cloche dome */}
        <path
          d="M4 16C4 11.8579 7.58172 8.5 12 8.5C16.4183 8.5 20 11.8579 20 16"
          stroke="currentColor"
          strokeWidth="2"
          strokeLinecap="round"
        />
        {/* Serving plate */}
        <path d="M2.5 18H21.5" stroke="currentColor" strokeWidth="2" strokeLinecap="round" />
        {/* Steam wisps */}
        <path d="M9.5 6.3C9.5 5 10.3 4.5 10.3 3.2" stroke="#FFB347" strokeWidth="1.4" strokeLinecap="round" />
        <path d="M13 6.1C13 4.8 13.8 4.2 13.8 2.9" stroke="#FFB347" strokeWidth="1.4" strokeLinecap="round" />
        {/* AI sparkle accent */}
        <path
          d="M19.5 2.5L20.1 4.4L22 5L20.1 5.6L19.5 7.5L18.9 5.6L17 5L18.9 4.4L19.5 2.5Z"
          fill="#FFB347"
        />
      </svg>
    </span>
  );
}
