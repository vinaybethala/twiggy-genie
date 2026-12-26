'use client';

import Link from 'next/link';
import { usePathname, useRouter } from 'next/navigation';
import { useEffect, useRef, useState } from 'react';
import { BrandMark } from '@/components/BrandMark';
import { LocationSelectorModal } from '@/components/LocationSelectorModal';
import { useAuth } from '@/hooks/useAuth';

export function Navbar() {
  const pathname = usePathname();
  const router = useRouter();
  const { user, loading, signOut } = useAuth();
  const [menuOpen, setMenuOpen] = useState(false);
  const [profileOpen, setProfileOpen] = useState(false);
  const [locationOpen, setLocationOpen] = useState(false);
  const profileRef = useRef<HTMLDivElement | null>(null);

  useEffect(() => {
    const onDocClick = (event: MouseEvent) => {
      if (profileRef.current && !profileRef.current.contains(event.target as Node)) {
        setProfileOpen(false);
      }
    };
    const onEsc = (event: KeyboardEvent) => {
      if (event.key === 'Escape') {
        setProfileOpen(false);
        setMenuOpen(false);
      }
    };
    document.addEventListener('mousedown', onDocClick);
    document.addEventListener('keydown', onEsc);
    return () => {
      document.removeEventListener('mousedown', onDocClick);
      document.removeEventListener('keydown', onEsc);
    };
  }, []);

  const handleSignOut = () => {
    signOut();
    setProfileOpen(false);
    setMenuOpen(false);
    router.push('/login');
  };

  const navLinkClass = (href: string) =>
    `rounded-full px-3.5 py-1.5 text-sm font-medium transition-colors whitespace-nowrap ${
      pathname === href
        ? 'bg-cream text-brand-700 font-semibold'
        : 'text-stone-700 hover:bg-cream/80 hover:text-ink'
    }`;

  const displayName = user?.name?.trim() || user?.email?.split('@')[0] || 'Account';
  const initials = displayName
    .split(/\s+/)
    .slice(0, 2)
    .map((part) => part[0]?.toUpperCase() ?? '')
    .join('') || 'U';

  return (
    <header className="sticky top-0 z-30 h-16 shrink-0 border-b border-stone-200/60 bg-canvas/90 backdrop-blur-md">
      <nav
        aria-label="Primary navigation"
        className="mx-auto flex h-full max-w-[1440px] items-center justify-between gap-3 px-4 sm:px-6"
      >
        <div className="flex items-center gap-3 min-w-0">
          <Link href={user ? '/genie' : '/'} className="flex items-center gap-2.5 text-ink shrink-0">
            <BrandMark size={36} />
            <span className="font-display text-lg font-bold tracking-tight">Twiggy Genie</span>
          </Link>

          {!loading && user?.profile?.city && (
            <button
              type="button"
              onClick={() => setLocationOpen(true)}
              title={user.profile.address ?? 'Change simulated delivery location'}
              className="hidden items-center gap-1 rounded-full border border-stone-200 bg-canvas px-2.5 py-1 text-xs font-medium text-stone-700 transition-colors hover:border-brand-300 hover:bg-brand-50/70 md:inline-flex"
            >
              <svg
                className="h-3.5 w-3.5 text-brand-600"
                fill="none"
                viewBox="0 0 24 24"
                stroke="currentColor"
                strokeWidth={2}
                aria-hidden="true"
              >
                <path
                  strokeLinecap="round"
                  strokeLinejoin="round"
                  d="M17.657 16.657L13.414 20.9a1.998 1.998 0 01-2.827 0l-4.244-4.243a8 8 0 1111.314 0z"
                />
                <path strokeLinecap="round" strokeLinejoin="round" d="M15 11a3 3 0 11-6 0 3 3 0 016 0z" />
              </svg>
              <span>{user.profile.city}</span>
              <span className="text-[10px] text-stone-400" aria-hidden="true">▾</span>
            </button>
          )}
        </div>

        {/* Desktop Navigation */}
        <div className="hidden items-center gap-1 sm:flex">
          {loading ? (
            <div
              aria-label="Loading account navigation"
              className="flex items-center gap-2"
            >
              <div className="h-7 w-20 animate-pulse rounded-lg bg-stone-100" />
              <div className="h-7 w-20 animate-pulse rounded-lg bg-stone-100" />
              <div className="h-8 w-8 animate-pulse rounded-full bg-stone-100" />
            </div>
          ) : user ? (
            <>
              <Link href="/genie" className={navLinkClass('/genie')}>
                Genie Chat
              </Link>
              <Link href="/restaurants" className={navLinkClass('/restaurants')}>
                Restaurants
              </Link>
              <Link href="/orders" className={navLinkClass('/orders')}>
                Orders
              </Link>

              <div ref={profileRef} className="relative ml-2">
                <button
                  type="button"
                  aria-expanded={profileOpen}
                  aria-haspopup="menu"
                  onClick={() => setProfileOpen((prev) => !prev)}
                  className="flex items-center gap-2 rounded-full border border-stone-200 bg-white py-1 pl-1 pr-2.5 text-xs font-medium text-ink transition-colors hover:border-stone-300 hover:bg-stone-50"
                >
                  <span
                    aria-hidden="true"
                    className="inline-flex h-6 w-6 items-center justify-center rounded-full bg-brand-100 text-[11px] font-bold text-brand-700"
                  >
                    {initials}
                  </span>
                  <span className="max-w-[120px] truncate">{displayName}</span>
                  <svg
                    className={`h-3.5 w-3.5 text-stone-500 transition-transform ${profileOpen ? 'rotate-180' : ''}`}
                    fill="none"
                    viewBox="0 0 24 24"
                    stroke="currentColor"
                    strokeWidth={2}
                    aria-hidden="true"
                  >
                    <path strokeLinecap="round" strokeLinejoin="round" d="M19 9l-7 7-7-7" />
                  </svg>
                </button>

                {profileOpen && (
                  <div
                    role="menu"
                    className="absolute right-0 mt-2 w-56 rounded-2xl border border-stone-200 bg-white p-1.5 shadow-lg"
                  >
                    <div className="border-b border-stone-100 px-3 py-2">
                      <p className="truncate text-xs font-semibold text-ink">{displayName}</p>
                      <p className="truncate text-[11px] text-stone-500">{user.email}</p>
                      {user.profile && (
                        <p className="mt-1 text-[11px] text-stone-600">
                          {user.profile.city} · {user.profile.diet} · ₹{user.profile.defaultBudgetRupees}
                        </p>
                      )}
                    </div>
                    <Link
                      href="/profile"
                      role="menuitem"
                      onClick={() => setProfileOpen(false)}
                      className="mt-1 block rounded-xl px-3 py-2 text-xs font-medium text-stone-700 hover:bg-stone-100"
                    >
                      Profile &amp; dietary preferences
                    </Link>
                    <Link
                      href="/orders"
                      role="menuitem"
                      onClick={() => setProfileOpen(false)}
                      className="block rounded-xl px-3 py-2 text-xs font-medium text-stone-700 hover:bg-stone-100"
                    >
                      Orders &amp; live tracking
                    </Link>
                    <button
                      type="button"
                      role="menuitem"
                      onClick={handleSignOut}
                      className="mt-1 block w-full rounded-xl px-3 py-2 text-left text-xs font-medium text-danger hover:bg-red-50"
                    >
                      Sign out
                    </button>
                  </div>
                )}
              </div>
            </>
          ) : (
            <>
              <Link href="/login" className={navLinkClass('/login')}>
                Sign in
              </Link>
              <Link href="/signup" className="tg-btn-primary ml-1.5 px-5 py-2 text-xs">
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
          className="inline-flex items-center justify-center rounded-lg border border-stone-300 p-1.5 text-stone-700 hover:bg-stone-100 sm:hidden"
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
        <div id="mobile-nav" className="border-t border-stone-200 bg-white px-4 py-3 shadow-md sm:hidden">
          <div className="flex flex-col gap-1">
            {loading ? (
              <div className="py-2 text-xs text-stone-500">Checking account…</div>
            ) : user ? (
              <>
                <div className="mb-1 rounded-xl bg-canvas px-3 py-2 text-xs">
                  <p className="font-semibold text-ink">{displayName}</p>
                  <p className="text-[11px] text-stone-500">
                    {user.profile?.city} · {user.profile?.diet}
                  </p>
                </div>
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
                  Profile &amp; preferences
                </Link>
                <button
                  type="button"
                  onClick={() => {
                    setMenuOpen(false);
                    setLocationOpen(true);
                  }}
                  className="rounded-lg px-3 py-1.5 text-left text-sm font-medium text-brand-700 hover:bg-brand-50"
                >
                  Change location ({user.profile?.city})
                </button>
                <button
                  type="button"
                  onClick={handleSignOut}
                  className="mt-2 rounded-lg border border-red-200 bg-red-50 px-3 py-2 text-left text-sm font-medium text-danger"
                >
                  Sign out
                </button>
              </>
            ) : (
              <>
                <Link href="/" onClick={() => setMenuOpen(false)} className={navLinkClass('/')}>
                  Home
                </Link>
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
      <LocationSelectorModal open={locationOpen} onClose={() => setLocationOpen(false)} />
    </header>
  );
}
