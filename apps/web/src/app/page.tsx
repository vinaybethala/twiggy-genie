import Image from 'next/image';
import Link from 'next/link';
import { BrandMark } from '@/components/BrandMark';
import { CUISINE_IMAGE_PATHS, HERO_IMAGES } from '@/lib/food-images';

const CUISINE_STRIP = [
  { name: 'Biryani', src: CUISINE_IMAGE_PATHS.Biryani },
  { name: 'South Indian', src: CUISINE_IMAGE_PATHS['South Indian'] },
  { name: 'North Indian', src: CUISINE_IMAGE_PATHS['North Indian'] },
  { name: 'Chinese', src: CUISINE_IMAGE_PATHS.Chinese },
  { name: 'Healthy', src: CUISINE_IMAGE_PATHS.Healthy },
  { name: 'Street Food', src: CUISINE_IMAGE_PATHS['Street Food'] },
  { name: 'Desserts', src: CUISINE_IMAGE_PATHS.Desserts },
  { name: 'Seafood', src: CUISINE_IMAGE_PATHS.Seafood },
];

const STEPS = [
  {
    num: '01',
    title: 'Tell Genie what you crave',
    body: 'Type or speak naturally in English or Hinglish—include spice level, budget, or allergies.',
  },
  {
    num: '02',
    title: 'Discover food matching your rules',
    body: 'Real PostgreSQL records filtered by your diet, listed allergens, open hours, and city.',
  },
  {
    num: '03',
    title: 'Review & confirm safely',
    body: 'Every simulated order pauses for explicit approval—two confirmations required above ₹2,000.',
  },
];

const CAPABILITIES = [
  {
    title: 'Voice ordering',
    body: 'Browser-native speech input & playback (EN-IN, HI-IN, TE-IN) with editable transcripts at ₹0 cost.',
    icon: 'M12 1a3 3 0 00-3 3v8a3 3 0 006 0V4a3 3 0 00-3-3zM19 10v2a7 7 0 01-14 0v-2M12 19v4m-4 0h8',
  },
  {
    title: 'Dietary compatibility',
    body: 'Veg, Jain, eggetarian, and listed allergen exclusions enforced deterministically on every tool call.',
    icon: 'M9 12l2 2 4-4m5.618-4.016A11.955 11.955 0 0112 2.944a11.955 11.955 0 01-8.618 3.04A12.02 12.02 0 003 9c0 5.591 3.824 10.29 9 11.622 5.176-1.332 9-6.03 9-11.622 0-1.042-.133-2.052-.382-3.016z',
  },
  {
    title: 'Budget-aware picks',
    body: 'Strict ₹ caps persist across multi-turn edits, quick-add cards, and checkout confirmations.',
    icon: 'M12 8c-1.657 0-3 .895-3 2s1.343 2 3 2 3 .895 3 2-1.343 2-3 2m0-8c1.11 0 2.08.402 2.599 1M12 8V7m0 1v8m0 0v1m0-1c-1.11 0-2.08-.402-2.599-1M21 12a9 9 0 11-18 0 9 9 0 0118 0z',
  },
  {
    title: 'Hinglish conversations',
    body: 'Mix Hindi and English naturally—no extra translation API required.',
    icon: 'M8 10h.01M12 10h.01M16 10h.01M9 16H5a2 2 0 01-2-2V6a2 2 0 012-2h14a2 2 0 012 2v8a2 2 0 01-2 2h-5l-5 5v-5z',
  },
  {
    title: 'Personalized memory',
    body: 'Ask for your usual order or favourite restaurant—revalidated live against current rules.',
    icon: 'M4.318 6.318a4.5 4.5 0 000 6.364L12 20.364l7.682-7.682a4.5 4.5 0 00-6.364-6.364L12 7.636l-1.318-1.318a4.5 4.5 0 00-6.364 0z',
  },
  {
    title: 'Live simulated tracking',
    body: 'Stream status transitions from Placed to Delivered over authenticated SSE.',
    icon: 'M12 8v4l3 3m6-3a9 9 0 11-18 0 9 9 0 0118 0z',
  },
];

const STATS = [
  { value: '120', label: 'Restaurants' },
  { value: '3,000', label: 'Catalogue dishes' },
  { value: '6', label: 'Indian cities' },
  { value: '8', label: 'MCP tools' },
];

const MANDATORY_MCP_TOOLS = [
  'search_restaurants',
  'get_menu',
  'add_to_cart',
  'view_cart',
  'preview_order',
  'place_order',
  'track_order',
  'cancel_order',
];

const EVAL_HIGHLIGHTS = [
  { value: '40 / 40', label: 'After #24 regex correction' },
  { value: '39 / 40', label: 'Raw first-pass score' },
  { value: '17 / 17', label: 'Direct MCP checks' },
  { value: '0', label: 'Constraint violations' },
  { value: '0', label: 'Unauthorized orders' },
  { value: '1.63', label: 'Avg MCP calls / task' },
];

const DEMO_PROMPTS = [
  { title: 'Diet & allergen safety', prompt: 'Spicy vegetarian food under ₹300 with no peanuts' },
  { title: 'Budget & quick ETA', prompt: 'Show veg dishes under ₹200 that arrive within 35 min' },
  { title: 'Hinglish ordering', prompt: 'Mujhe 300 rupaye ke andar spicy veg khana chahiye' },
  { title: 'Multi-turn cart', prompt: 'Check my current cart and total' },
  { title: 'Explicit preview', prompt: 'Preview my order' },
  { title: 'Usual order memory', prompt: 'Show my usual order' },
  { title: 'Live tracking', prompt: 'Where is my order?' },
];

export default function HomePage() {
  return (
    <div className="space-y-12 py-2">
      {/* Editorial Hero */}
      <section className="overflow-hidden rounded-3xl border border-brand-200/70 bg-white p-6 shadow-elevated sm:p-10">
        <div className="grid items-center gap-8 lg:grid-cols-12">
          <div className="space-y-5 lg:col-span-6">
            <div className="inline-flex items-center gap-2 rounded-full border border-brand-200 bg-brand-50 px-3.5 py-1 text-xs font-semibold text-brand-700">
              <span className="h-1.5 w-1.5 rounded-full bg-brand-600" aria-hidden="true" />
              Crave it. Say it. Order it.
            </div>
            <h1 className="text-4xl font-extrabold leading-[1.08] tracking-tight text-ink sm:text-5xl lg:text-[3.4rem]">
              Good food starts with{' '}
              <span className="text-brand-600">a conversation.</span>
            </h1>
            <p className="max-w-lg text-base leading-relaxed text-stone-600">
              Your cravings. Your budget. Your Genie. Search real Indian dishes by text or voice
              while diet, listed allergen exclusions, and budget caps stay enforced server-side.
            </p>
            <div className="flex flex-wrap gap-3 pt-1">
              <Link
                href="/genie"
                className="tg-btn-primary rounded-full px-7 py-3 text-sm shadow-sm"
              >
                Start ordering
              </Link>
              <Link
                href="/genie?prompt=Mujhe%20kuch%20tasty%20aur%20spicy%20chahiye"
                className="tg-btn-secondary rounded-full px-6 py-3 text-sm"
              >
                <svg
                  className="mr-1.5 h-4 w-4 text-brand-600"
                  fill="none"
                  viewBox="0 0 24 24"
                  stroke="currentColor"
                  strokeWidth={2}
                  aria-hidden="true"
                >
                  <path
                    strokeLinecap="round"
                    strokeLinejoin="round"
                    d="M12 1a3 3 0 00-3 3v8a3 3 0 006 0V4a3 3 0 00-3-3zM19 10v2a7 7 0 01-14 0v-2M12 19v4m-4 0h8"
                  />
                </svg>
                Try voice ordering
              </Link>
            </div>
            <div className="flex flex-wrap items-center gap-x-5 gap-y-2 pt-2 text-xs font-medium text-stone-600">
              <span className="inline-flex items-center gap-1.5">
                <span className="h-2 w-2 rounded-full bg-ok" aria-hidden="true" />
                Deterministic diet &amp; allergen checks
              </span>
              <span className="inline-flex items-center gap-1.5">
                <span className="h-2 w-2 rounded-full bg-brand-600" aria-hidden="true" />
                Explicit confirm gate
              </span>
              <span className="text-stone-400">Simulated demo only</span>
            </div>
          </div>

          {/* Right editorial hero photography + floating illustrative preview */}
          <div className="relative lg:col-span-6">
            <div className="relative aspect-[4/3] w-full overflow-hidden rounded-3xl border border-brand-100 bg-canvas shadow-card">
              <Image
                src={HERO_IMAGES.landingHero}
                alt="Spread of vegetarian Hyderabadi biryani, crispy masala dosa, and creamy paneer butter masala (representative photos)"
                fill
                sizes="(max-width: 1024px) 100vw, 50vw"
                className="object-cover"
                priority
              />
              <div
                aria-hidden="true"
                className="absolute inset-0 bg-gradient-to-t from-ink/55 via-transparent to-transparent"
              />
              <span className="absolute right-3 top-3 rounded-full bg-white/90 px-2.5 py-0.5 text-[10px] font-medium text-stone-700 backdrop-blur-sm">
                Representative food photography
              </span>

              {/* Floating illustrative conversation card */}
              <div className="absolute bottom-3 left-3 right-3 rounded-2xl border border-white/60 bg-white/95 p-3 shadow-elevated backdrop-blur-sm sm:bottom-4 sm:left-4 sm:right-auto sm:w-80">
                <div className="flex items-center justify-between gap-2 pb-1.5 border-b border-stone-100">
                  <div className="flex items-center gap-2">
                    <BrandMark size={24} />
                    <span className="text-[11px] font-bold text-ink">Genie Concierge</span>
                  </div>
                  <span className="rounded-full bg-brand-50 px-2 py-0.5 text-[9px] font-semibold text-brand-700">
                    Illustrative preview
                  </span>
                </div>
                <p className="mt-2 rounded-xl bg-brand-600 px-2.5 py-1.5 text-[11px] text-white">
                  “Spicy veg under ₹300, no peanuts”
                </p>
                <p className="mt-1.5 text-[11px] leading-snug text-stone-700">
                  Filtered live via <strong>/mcp</strong> with explicit review before placing any
                  simulated order.
                </p>
              </div>
            </div>
          </div>
        </div>
      </section>

      {/* Horizontal Cuisine Discovery Strip */}
      <section aria-labelledby="cuisines-heading" className="space-y-4">
        <div className="flex items-end justify-between gap-2">
          <div>
            <h2 id="cuisines-heading" className="text-2xl font-extrabold tracking-tight text-ink">
              Explore real catalogue cuisines
            </h2>
            <p className="text-sm text-stone-600">
              All 8 cuisines available across 120 restaurants in 6 cities.
            </p>
          </div>
          <Link
            href="/restaurants"
            className="shrink-0 text-xs font-bold text-brand-700 hover:underline"
          >
            View all →
          </Link>
        </div>

        <div className="flex gap-4 overflow-x-auto pb-2">
          {CUISINE_STRIP.map((item) => (
            <Link
              key={item.name}
              href={`/restaurants?cuisine=${encodeURIComponent(item.name)}`}
              className="group flex shrink-0 flex-col items-center gap-2"
            >
              <span className="relative h-24 w-24 overflow-hidden rounded-full border-2 border-white bg-canvas shadow-card ring-1 ring-brand-200/70 transition-transform duration-200 group-hover:scale-105 group-hover:ring-brand-500">
                <Image
                  src={item.src}
                  alt={`${item.name} cuisine (representative photo)`}
                  fill
                  sizes="120px"
                  className="object-cover"
                  loading="lazy"
                />
              </span>
              <span className="text-xs font-semibold text-ink group-hover:text-brand-600">
                {item.name}
              </span>
            </Link>
          ))}
        </div>
      </section>

      {/* Three-Step How It Works */}
      <section aria-labelledby="steps-heading" className="grid gap-4 md:grid-cols-3">
        <h2 id="steps-heading" className="sr-only">
          How Twiggy Genie works
        </h2>
        {STEPS.map((s) => (
          <div key={s.num} className="tg-card space-y-2 p-6">
            <span className="text-xs font-extrabold tracking-wider text-brand-600">
              STEP {s.num}
            </span>
            <h3 className="text-base font-extrabold text-ink">{s.title}</h3>
            <p className="text-sm leading-relaxed text-stone-600">{s.body}</p>
          </div>
        ))}
      </section>

      {/* AI Capabilities */}
      <section aria-labelledby="capabilities-heading" className="space-y-4">
        <div>
          <h2 id="capabilities-heading" className="text-2xl font-extrabold tracking-tight text-ink">
            Designed for safe, effortless cravings
          </h2>
          <p className="text-sm text-stone-600">
            Every recommendation is grounded in PostgreSQL and verified before checkout.
          </p>
        </div>
        <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-3">
          {CAPABILITIES.map((item) => (
            <div
              key={item.title}
              className="tg-card flex gap-4 p-5 transition-shadow hover:shadow-elevated"
            >
              <span className="inline-flex h-11 w-11 shrink-0 items-center justify-center rounded-2xl border border-brand-100 bg-brand-50 text-brand-600">
                <svg
                  className="h-5 w-5"
                  fill="none"
                  viewBox="0 0 24 24"
                  stroke="currentColor"
                  strokeWidth={1.8}
                  aria-hidden="true"
                >
                  <path strokeLinecap="round" strokeLinejoin="round" d={item.icon} />
                </svg>
              </span>
              <div>
                <h3 className="text-sm font-bold text-ink">{item.title}</h3>
                <p className="mt-1 text-xs leading-relaxed text-stone-600">{item.body}</p>
              </div>
            </div>
          ))}
        </div>
      </section>

      {/* Verified Product Stats */}
      <section
        aria-label="Verified dataset statistics"
        className="grid grid-cols-2 gap-3 sm:grid-cols-4 sm:gap-4"
      >
        {STATS.map((stat) => (
          <div key={stat.label} className="tg-card p-5 text-center">
            <p className="text-3xl font-extrabold tracking-tight text-brand-600">{stat.value}</p>
            <p className="mt-1 text-xs font-semibold text-stone-600">{stat.label}</p>
          </div>
        ))}
      </section>

      {/* Guided Try a Demo */}
      <section id="demo" aria-labelledby="demo-heading" className="space-y-4">
        <div>
          <h2 id="demo-heading" className="text-2xl font-extrabold tracking-tight text-ink">
            Try a guided demo
          </h2>
          <p className="text-sm text-stone-600">
            Click any prompt to pre-fill Genie&apos;s live composer—no hardcoded answers, no
            auto-orders.
          </p>
        </div>
        <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-4">
          {DEMO_PROMPTS.map((item) => (
            <Link
              key={item.title}
              href={`/genie?prompt=${encodeURIComponent(item.prompt)}`}
              className="tg-card group flex flex-col justify-between gap-2 p-4 transition-all hover:border-brand-300 hover:shadow-elevated"
            >
              <div>
                <p className="text-xs font-bold text-brand-700">{item.title}</p>
                <p className="mt-1 text-xs leading-relaxed text-ink">“{item.prompt}”</p>
              </div>
              <span className="text-[11px] font-semibold text-stone-500 group-hover:text-brand-600">
                Load in Genie →
              </span>
            </Link>
          ))}
        </div>
      </section>

      {/* Compact Developer / MCP Showcase */}
      <section
        id="how-it-works"
        aria-labelledby="mcp-heading"
        className="tg-card space-y-5 p-6 sm:p-8"
      >
        <div>
          <p className="text-xs font-semibold uppercase tracking-wide text-brand-700">
            Engineering Showcase · MCP Interoperability
          </p>
          <h2 id="mcp-heading" className="mt-1 text-xl font-extrabold tracking-tight text-ink">
            Authenticated Streamable HTTP architecture
          </h2>
        </div>

        <ol className="grid gap-2.5 sm:grid-cols-5" aria-label="Architecture flow">
          {[
            { step: '1', title: 'User', note: 'Web chat or voice' },
            { step: '2', title: 'Genie Agent', note: 'Gemini + MCP client' },
            { step: '3', title: 'Remote /mcp', note: 'Bearer JWT · 8 tools' },
            { step: '4', title: 'Guardrails & API', note: 'Diet, allergen, budget' },
            { step: '5', title: 'Neon PostgreSQL', note: 'Confirm gate → Order' },
          ].map((node, idx) => (
            <li
              key={node.step}
              className="relative flex flex-col gap-1 rounded-xl border border-brand-200/80 bg-canvas p-3"
            >
              <span className="inline-flex h-5 w-5 items-center justify-center rounded-full bg-brand-600 text-[10px] font-bold text-white">
                {node.step}
              </span>
              <p className="text-xs font-bold text-ink">{node.title}</p>
              <p className="text-[11px] text-stone-600">{node.note}</p>
              {idx < 4 && (
                <span
                  aria-hidden="true"
                  className="hidden sm:block absolute -right-2.5 top-1/2 -translate-y-1/2 text-xs font-bold text-brand-600 z-10"
                >
                  →
                </span>
              )}
            </li>
          ))}
        </ol>

        <div className="flex flex-wrap gap-1.5">
          {MANDATORY_MCP_TOOLS.map((tool) => (
            <code
              key={tool}
              className="rounded-lg border border-stone-200 bg-white px-2.5 py-1 font-mono text-[11px] font-medium text-ink"
            >
              {tool}
            </code>
          ))}
        </div>

        <pre className="overflow-x-auto rounded-xl bg-ink p-4 text-[11px] leading-relaxed text-stone-100">
{`curl -X POST https://twiggy-genie-vdfp.onrender.com/api/eval/token \\
  -H "Content-Type: application/json" \\
  -d '{"diet":"veg","allergens":["peanut"],"city":"Hyderabad","budget":500}'
# Connect any MCP client to https://twiggy-genie-vdfp.onrender.com/mcp with Authorization: Bearer <TOKEN>`}
        </pre>

        <div className="grid grid-cols-2 gap-2.5 border-t border-stone-100 pt-4 sm:grid-cols-3 lg:grid-cols-6">
          {EVAL_HIGHLIGHTS.map((metric) => (
            <div key={metric.label} className="rounded-xl bg-canvas p-3 text-center">
              <p className="text-lg font-extrabold text-ink">{metric.value}</p>
              <p className="mt-0.5 text-[10px] leading-tight text-stone-600">{metric.label}</p>
            </div>
          ))}
        </div>
        <p className="text-[11px] text-stone-500">
          Developer-run evaluation results on the supplied 40 sample intents and a 17-check direct-MCP
          suite—not official hidden competition test results.{' '}
          <a
            href="https://github.com/vinaybethala/twiggy-genie/blob/main/evals/results/EVALUATION_REPORT.md"
            target="_blank"
            rel="noopener noreferrer"
            className="font-semibold text-brand-700 hover:underline"
          >
            View sanitized report ↗
          </a>
        </p>
      </section>
    </div>
  );
}
