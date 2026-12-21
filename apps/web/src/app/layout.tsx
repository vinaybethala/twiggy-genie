import type { Metadata } from 'next';
import type { ReactNode } from 'react';
import { Navbar } from '@/components/Navbar';
import './globals.css';

export const metadata: Metadata = {
  title: 'Twiggy Genie — Food Ordering Foundation',
  description:
    'India AI Open 2026 Round 2 — Twiggy Genie Phase 1 authentication, dietary profile, and platform foundation.',
};

export default function RootLayout({ children }: { children: ReactNode }) {
  return (
    <html lang="en">
      <body className="flex min-h-screen flex-col font-sans">
        <Navbar />
        <main className="mx-auto w-full max-w-5xl flex-1 px-4 py-10 sm:px-6">{children}</main>
        <footer className="border-t border-stone-200 bg-white">
          <div className="mx-auto flex max-w-5xl flex-col gap-1 px-4 py-5 text-xs text-stone-500 sm:flex-row sm:items-center sm:justify-between sm:px-6">
            <span>Twiggy Genie · India AI Open 2026</span>
            <span>Phase 1: Foundation, Auth &amp; Dietary Profile (AI agent &amp; MCP planned)</span>
          </div>
        </footer>
      </body>
    </html>
  );
}
