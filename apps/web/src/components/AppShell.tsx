'use client';

import Link from 'next/link';
import { usePathname } from 'next/navigation';
import type { ReactNode } from 'react';
import { BrandMark } from '@/components/BrandMark';
import { Navbar } from '@/components/Navbar';

export function AppShell({ children }: { children: ReactNode }) {
  const pathname = usePathname();
  const isGenieWorkspace = pathname === '/genie';

  return (
    <div
      className={`flex flex-col bg-canvas text-ink ${
        isGenieWorkspace ? 'min-h-dvh lg:h-dvh lg:overflow-hidden' : 'min-h-dvh'
      }`}
    >
      <Navbar />
      <main
        className={
          isGenieWorkspace
            ? 'mx-auto flex w-full max-w-[1440px] min-h-0 flex-1 flex-col px-3 py-2.5 sm:px-4 lg:overflow-hidden'
            : pathname === '/'
              ? 'w-full flex-1'
              : 'mx-auto w-full max-w-7xl flex-1 px-4 py-7 sm:px-6'
        }
      >
        {children}
      </main>
      {!isGenieWorkspace && (
        <footer className="border-t border-stone-200/70 bg-white">
          <div className="mx-auto grid max-w-7xl gap-8 px-4 py-12 text-xs text-stone-600 sm:grid-cols-3 sm:px-6">
            <div className="space-y-3">
              <div className="flex items-center gap-2.5 text-ink">
                <BrandMark size={30} />
                <span className="font-display text-base font-bold tracking-tight">Twiggy Genie</span>
              </div>
              <p className="max-w-xs leading-relaxed text-stone-500">
                AI-first food ordering built for India AI Open 2026 on the Model Context Protocol
                (MCP) with deterministic safety guardrails.
              </p>
            </div>

            <div className="space-y-2">
              <p className="font-semibold text-ink">Platform</p>
              <ul className="space-y-1.5">
                <li>
                  <Link href="/genie" className="hover:text-brand-600">
                    Genie Assistant
                  </Link>
                </li>
                <li>
                  <Link href="/restaurants" className="hover:text-brand-600">
                    Explore Restaurants
                  </Link>
                </li>
                <li>
                  <Link href="/orders" className="hover:text-brand-600">
                    Orders &amp; Live Tracking
                  </Link>
                </li>
                <li>
                  <Link href="/profile" className="hover:text-brand-600">
                    Dietary &amp; Voice Preferences
                  </Link>
                </li>
              </ul>
            </div>

            <div className="space-y-2">
              <p className="font-semibold text-ink">Architecture &amp; Disclosure</p>
              <ul className="space-y-1.5">
                <li>
                  <a
                    href="https://github.com/vinaybethala/twiggy-genie"
                    target="_blank"
                    rel="noopener noreferrer"
                    className="hover:text-brand-600"
                  >
                    GitHub Repository ↗
                  </a>
                </li>
                <li>
                  <a
                    href="https://github.com/vinaybethala/twiggy-genie/blob/main/ARCHITECTURE.md"
                    target="_blank"
                    rel="noopener noreferrer"
                    className="hover:text-brand-600"
                  >
                    MCP &amp; Safety Architecture ↗
                  </a>
                </li>
                <li className="pt-1 text-[11px] leading-relaxed text-stone-500">
                  Simulated orders, payments, and delivery ETAs only. No real charges or deliveries
                  occur.
                </li>
              </ul>
            </div>
          </div>
        </footer>
      )}
    </div>
  );
}
