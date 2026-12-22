'use client';

import { usePathname } from 'next/navigation';
import type { ReactNode } from 'react';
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
            : 'mx-auto w-full max-w-7xl flex-1 px-4 py-6 sm:px-6'
        }
      >
        {children}
      </main>
      {!isGenieWorkspace && (
        <footer className="border-t border-stone-200/80 bg-white">
          <div className="mx-auto flex max-w-7xl flex-col gap-1 px-4 py-4 text-xs text-stone-500 sm:flex-row sm:items-center sm:justify-between sm:px-6">
            <span className="font-medium text-stone-700">Twiggy Genie · India AI Open 2026</span>
            <span>Simulated orders &amp; delivery ETAs only · No real payments occur</span>
          </div>
        </footer>
      )}
    </div>
  );
}
