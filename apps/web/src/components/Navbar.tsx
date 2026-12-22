'use client';

import Link from 'next/link';
import { usePathname, useRouter } from 'next/navigation';
import { useState } from 'react';
import { useAuth } from '@/hooks/useAuth';

export function Navbar() {
  const pathname = usePathname();
  const router = useRouter();
  const { user, loading, signOut } = useAuth();
  const [menuOpen, setMenuOpen] = useState(false);

  const handleSignOut = () => {
    signOut();
    setMenuOpen(false);
    router.push('/login');
  };

  const navLinkClass = (href: string) =>
    `rounded-lg px-3 py-2 text-sm font-medium transition-colors whitespace-nowrap ${
      pathname === href
        ? 'bg-brand-50 text-brand-700'
        : 'text-stone-700 hover:bg-stone-100 hover:text-ink'
    }`;

  return (
    <header className="sticky top-0 z-30 border-b border-stone-200/90 bg-white/95 backdrop-blur">
      <nav
        aria-label="Primary navigation"
        className="mx-auto flex h-16 max-w-7xl items-center justify-between gap-4 px-4 sm:px-6"
      >
        <Link href="/" className="flex items-center gap-2.5 text-ink shrink-0">
          <span
            aria-hidden="true"
            className="inline-flex h-9 w-9 items-center justify-center rounded-xl bg-brand-600 text-sm font-bold text-white shadow-sm"
          >
            TG
          </span>
          <span className="text-base font-bold tracking-tight">Twiggy Genie</span>
        </Link>

        <div className="hidden items-center gap-1.5 sm:flex">
          {!loading && user ? (
            <>
              <Link href="/genie" className={navLinkClass('/genie')}>
                Genie Chat
              </Link>
              <Link href="/restaurants" className={navLinkClass('/restaurants')}>
                Restaurants
              </Link>
              <Link href="/orders" className={navLinkClass('/orders')}>
                Orders &amp; Cart
              </Link>
              <Link href="/profile" className={navLinkClass('/profile')}>
                Preferences
              </Link>
              <button
                type="button"
                onClick={handleSignOut}
                className="ml-2 rounded-lg border border-stone-300 px-3 py-1.5 text-sm font-medium text-stone-700 transition-colors hover:bg-stone-100"
              >
                Sign out
              </button>
            </>
          ) : (
            <>
              <Link href="/login" className={navLinkClass('/login')}>
                Sign in
              </Link>
              <Link href="/signup" className="tg-btn-primary ml-1 px-4 py-2">
                Get started
              </Link>
            </>
          )}
        </div>

        <button
          type="button"
          aria-expanded={menuOpen}
          aria-controls="mobile-nav"
          aria-label="Toggle navigation menu"
          onClick={() => setMenuOpen((prev) => !prev)}
          className="inline-flex items-center justify-center rounded-lg border border-stone-300 p-2 text-stone-700 hover:bg-stone-100 sm:hidden"
        >
          <svg className="h-5 w-5" fill="none" viewBox="0 0 24 24" stroke="currentColor" strokeWidth={2}>
            {menuOpen ? (
              <path strokeLinecap="round" strokeLinejoin="round" d="M6 18L18 6M6 6l12 12" />
            ) : (
              <path strokeLinecap="round" strokeLinejoin="round" d="M4 6h16M4 12h16M4 18h16" />
            )}
          </svg>
        </button>
      </nav>

      {menuOpen && (
        <div id="mobile-nav" className="border-t border-stone-200 bg-white px-4 py-3 sm:hidden">
          <div className="flex flex-col gap-1">
            <Link href="/" onClick={() => setMenuOpen(false)} className={navLinkClass('/')}>
              Home
            </Link>
            {!loading && user ? (
              <>
                <Link href="/genie" onClick={() => setMenuOpen(false)} className={navLinkClass('/genie')}>
                  Genie Chat
                </Link>
                <Link
                  href="/restaurants"
                  onClick={() => setMenuOpen(false)}
                  className={navLinkClass('/restaurants')}
                >
                  Restaurants
                </Link>
                <Link href="/orders" onClick={() => setMenuOpen(false)} className={navLinkClass('/orders')}>
                  Orders &amp; Cart
                </Link>
                <Link
                  href="/profile"
                  onClick={() => setMenuOpen(false)}
                  className={navLinkClass('/profile')}
                >
                  Preferences
                </Link>
                <button
                  type="button"
                  onClick={handleSignOut}
                  className="mt-2 rounded-lg border border-stone-300 px-3 py-2 text-left text-sm font-medium text-stone-700 hover:bg-stone-100"
                >
                  Sign out
                </button>
              </>
            ) : (
              <>
                <Link href="/login" onClick={() => setMenuOpen(false)} className={navLinkClass('/login')}>
                  Sign in
                </Link>
                <Link
                  href="/signup"
                  onClick={() => setMenuOpen(false)}
                  className="tg-btn-primary mt-2 w-full"
                >
                  Get started
                </Link>
              </>
            )}
          </div>
        </div>
      )}
    </header>
  );
}
