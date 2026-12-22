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
    `rounded-md px-3 py-2 text-sm font-medium transition-colors ${
      pathname === href
        ? 'bg-brand-50 text-brand-700'
        : 'text-stone-700 hover:bg-stone-100 hover:text-stone-900'
    }`;

  return (
    <header className="sticky top-0 z-20 border-b border-stone-200 bg-white/95 backdrop-blur">
      <nav
        aria-label="Primary navigation"
        className="mx-auto flex h-16 max-w-5xl items-center justify-between px-4 sm:px-6"
      >
        <Link href="/" className="flex items-center gap-2.5 text-stone-900">
          <span
            aria-hidden="true"
            className="inline-flex h-8 w-8 items-center justify-center rounded-lg bg-brand-600 text-sm font-bold text-white"
          >
            TG
          </span>
          <span className="text-base font-semibold tracking-tight">Twiggy Genie</span>
          <span className="hidden rounded-full border border-stone-200 bg-stone-100 px-2 py-0.5 text-[11px] font-medium text-stone-600 sm:inline-block">
            Phase 4
          </span>
        </Link>

        <div className="hidden items-center gap-2 sm:flex">
          <Link href="/" className={navLinkClass('/')}>
            Overview
          </Link>
          {!loading && user ? (
            <>
              <Link href="/genie" className={navLinkClass('/genie')}>
                Genie Chat
              </Link>
              <Link href="/restaurants" className={navLinkClass('/restaurants')}>
                Restaurants
              </Link>
              <Link href="/orders" className={navLinkClass('/orders')}>
                Cart &amp; Orders
              </Link>
              <Link href="/profile" className={navLinkClass('/profile')}>
                Profile
              </Link>
              <button
                type="button"
                onClick={handleSignOut}
                className="rounded-md border border-stone-300 px-3 py-1.5 text-sm font-medium text-stone-700 transition-colors hover:bg-stone-100"
              >
                Sign out
              </button>
            </>
          ) : (
            <>
              <Link href="/login" className={navLinkClass('/login')}>
                Sign in
              </Link>
              <Link
                href="/signup"
                className="rounded-md bg-brand-600 px-3.5 py-2 text-sm font-medium text-white transition-colors hover:bg-brand-700"
              >
                Create account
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
          className="inline-flex items-center justify-center rounded-md border border-stone-300 p-2 text-stone-700 hover:bg-stone-100 sm:hidden"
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
              Overview
            </Link>
            {!loading && user ? (
              <>
                <Link
                  href="/genie"
                  onClick={() => setMenuOpen(false)}
                  className={navLinkClass('/genie')}
                >
                  Genie Chat
                </Link>
                <Link
                  href="/restaurants"
                  onClick={() => setMenuOpen(false)}
                  className={navLinkClass('/restaurants')}
                >
                  Restaurants
                </Link>
                <Link
                  href="/orders"
                  onClick={() => setMenuOpen(false)}
                  className={navLinkClass('/orders')}
                >
                  Cart &amp; Orders
                </Link>
                <Link
                  href="/profile"
                  onClick={() => setMenuOpen(false)}
                  className={navLinkClass('/profile')}
                >
                  Profile
                </Link>
                <button
                  type="button"
                  onClick={handleSignOut}
                  className="mt-1 rounded-md border border-stone-300 px-3 py-2 text-left text-sm font-medium text-stone-700 hover:bg-stone-100"
                >
                  Sign out
                </button>
              </>
            ) : (
              <>
                <Link
                  href="/login"
                  onClick={() => setMenuOpen(false)}
                  className={navLinkClass('/login')}
                >
                  Sign in
                </Link>
                <Link
                  href="/signup"
                  onClick={() => setMenuOpen(false)}
                  className="mt-1 rounded-md bg-brand-600 px-3 py-2 text-center text-sm font-medium text-white hover:bg-brand-700"
                >
                  Create account
                </Link>
              </>
            )}
          </div>
        </div>
      )}
    </header>
  );
}
