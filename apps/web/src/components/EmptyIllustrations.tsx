'use client';

export function EmptyCartIllustration() {
  return (
    <svg viewBox="0 0 120 96" className="mx-auto h-20 w-24" fill="none" aria-hidden="true">
      <circle cx="60" cy="48" r="38" fill="#FFF5E8" />
      <path d="M30 48H90L83 74H37L30 48Z" fill="#FFFFFF" stroke="#F45D01" strokeWidth="2.5" strokeLinejoin="round" />
      <path d="M42 48L50 28M78 48L70 28" stroke="#F45D01" strokeWidth="2.5" strokeLinecap="round" />
      <path d="M44 58H76" stroke="#FFB347" strokeWidth="2.5" strokeLinecap="round" />
      <circle cx="48" cy="24" r="3" fill="#FFB347" />
      <path d="M88 26L89.2 29.8L93 31L89.2 32.2L88 36L86.8 32.2L83 31L86.8 29.8L88 26Z" fill="#F45D01" />
    </svg>
  );
}

export function EmptyOrdersIllustration() {
  return (
    <svg viewBox="0 0 140 96" className="mx-auto h-20 w-28" fill="none" aria-hidden="true">
      <circle cx="70" cy="48" r="38" fill="#FFF5E8" />
      <rect x="44" y="22" width="52" height="54" rx="8" fill="#FFFFFF" stroke="#172033" strokeWidth="2" />
      <path d="M56 36H84M56 46H80M56 56H72" stroke="#FFB347" strokeWidth="2.5" strokeLinecap="round" />
      <circle cx="96" cy="26" r="10" fill="#F45D01" />
      <path d="M96 22V26.5L99 28" stroke="#FFFFFF" strokeWidth="2" strokeLinecap="round" />
    </svg>
  );
}

export function SimulatedScooterIcon({ className = 'h-7 w-7' }: { className?: string }) {
  return (
    <svg viewBox="0 0 48 36" className={className} fill="none" aria-hidden="true">
      <circle cx="11" cy="27" r="5.5" fill="#FFF5E8" stroke="#172033" strokeWidth="2" />
      <circle cx="37" cy="27" r="5.5" fill="#FFF5E8" stroke="#172033" strokeWidth="2" />
      <path d="M16.5 27H30L33 17H23L20 27" stroke="#F45D01" strokeWidth="2.5" strokeLinecap="round" strokeLinejoin="round" />
      <rect x="10" y="13" width="11" height="10" rx="2.5" fill="#F45D01" />
      <path d="M31 11H36L38 22" stroke="#172033" strokeWidth="2.2" strokeLinecap="round" strokeLinejoin="round" />
      <path d="M3 16H7M4 21H7" stroke="#FFB347" strokeWidth="2" strokeLinecap="round" />
    </svg>
  );
}
