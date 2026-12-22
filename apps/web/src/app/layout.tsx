import type { Metadata } from 'next';
import type { ReactNode } from 'react';
import { Navbar } from '@/components/Navbar';
import './globals.css';

export const metadata: Metadata = {
  title: 'Twiggy Genie — AI-First Food Ordering',
  description:
    'India AI Open 2026 — Natural-language food ordering powered by MCP tools, deterministic dietary guardrails, and live simulated order tracking.',
};

export default function RootLayout({ children }: { children: ReactNode }) {
  return (
    <html lang="en">
      <body className="flex min-h-screen flex-col font-sans bg-canvas text-ink">
        <Navbar />
        <main className="mx-auto w-full max-w-7xl flex-1 px-4 py-6 sm:px-6">{children}</main>
        <footer className="border-t border-stone-200/80 bg-white">
          <div className="mx-auto flex max-w-7xl flex-col gap-1 px-4 py-4 text-xs text-stone-500 sm:flex-row sm:items-center sm:justify-between sm:px-6">
            <span className="font-medium text-stone-700">Twiggy Genie · India AI Open 2026</span>
            <span>Simulated orders &amp; delivery ETAs only · No real payments occur</span>
          </div>
        </footer>
      </body>
    </html>
  );
}
