import Image from 'next/image';
import Link from 'next/link';
import { BrandMark } from '@/components/BrandMark';
import { CUISINE_IMAGE_PATHS, HERO_IMAGES } from '@/lib/food-images';

const CUISINE_GALLERY = [
  { name: 'Biryani', note: 'Fragrant saffron & dum rice', src: CUISINE_IMAGE_PATHS.Biryani },
  { name: 'South Indian', note: 'Crisp dosas & temple sambar', src: CUISINE_IMAGE_PATHS['South Indian'] },
  { name: 'North Indian', note: 'Rich curries & blistered naan', src: CUISINE_IMAGE_PATHS['North Indian'] },
  { name: 'Chinese', note: 'Wok-tossed noodles & bowls', src: CUISINE_IMAGE_PATHS.Chinese },
  { name: 'Healthy', note: 'Fresh grain & salad bowls', src: CUISINE_IMAGE_PATHS.Healthy },
  { name: 'Street Food', note: 'Crispy chaat & evening bites', src: CUISINE_IMAGE_PATHS['Street Food'] },
  { name: 'Desserts', note: 'Saffron sweets & classics', src: CUISINE_IMAGE_PATHS.Desserts },
  { name: 'Seafood', note: 'Coastal curries & catches', src: CUISINE_IMAGE_PATHS.Seafood },
];

const STEPS = [
  {
    num: '01',
    title: 'Say what you crave',
    body: 'Type or speak in English or Hinglish—include spice level, delivery time, budget, or allergies.',
  },
  {
    num: '02',
    title: 'Filtered by real rules',
    body: 'Every dish comes from PostgreSQL and passes deterministic veg, Jain, allergen, city, and budget checks.',
  },
  {
    num: '03',
    title: 'Review before placing',
    body: 'Nothing orders automatically. Preview totals, address, and ETA—orders over ₹2,000 require two confirmations.',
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
    title: 'Usual-order memory',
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
  { value: '120', label: 'Restaurants across India' },
  { value: '3,000', label: 'Verified catalogue dishes' },
  { value: '6', label: 'Supported metro cities' },
  { value: '8', label: 'Authenticated MCP tools' },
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
  { value: '40/40', label: 'After #24 regex fix' },
  { value: '39/40', label: 'Raw first-pass' },
  { value: '17/17', label: 'Direct MCP checks' },
  { value: '0', label: 'Constraint violations' },
  { value: '0', label: 'Unauthorized orders' },
  { value: '1.63', label: 'Avg MCP calls/task' },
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
    <div className="w-full">
      {/* 1. Open Editorial Hero — cream canvas, zero outer box, unobstructed flat-lay */}
      <section className="mx-auto max-w-7xl px-4 pb-16 pt-8 sm:px-6 lg:pb-24 lg:pt-14">
        <div className="grid items-center gap-10 lg:grid-cols-12 lg:gap-12">
          <div className="space-y-6 lg:col-span-5">
            <p className="inline-flex items-center gap-2 text-xs font-bold uppercase tracking-[0.14em] text-brand-700">
              <span className="h-1.5 w-1.5 rounded-full bg-brand-600" aria-hidden="true" />
              Crave it. Say it. Order it.
            </p>
            <h1 className="font-display text-5xl font-bold leading-[1.03] tracking-tight text-ink sm:text-6xl">
              Good food starts with{' '}
              <em className="font-semibold italic text-brand-600">a conversation.</em>
            </h1>
            <p className="max-w-md text-base leading-relaxed text-stone-600">
              Your cravings. Your budget. Your Genie. Order from real Indian menus by text or
              voice—with diet, listed allergen exclusions, and spend limits enforced deterministically.
            </p>
            <div className="flex flex-wrap items-center gap-3 pt-1">
              <Link href="/genie" className="tg-btn-primary px-7 py-3.5 text-sm">
                Start ordering
              </Link>
              <Link href="/restaurants" className="tg-btn-secondary px-6 py-3.5 text-sm">
                Explore menus
              </Link>
            </div>
            <div className="flex flex-wrap items-center gap-x-5 gap-y-2 border-t border-stone-200/80 pt-5 text-xs font-medium text-stone-600">
              <span className="inline-flex items-center gap-1.5">
                <span className="h-2 w-2 rounded-full bg-ok" aria-hidden="true" />
                Veg, Jain &amp; allergen checks
              </span>
              <span className="inline-flex items-center gap-1.5">
                <span className="h-2 w-2 rounded-full bg-brand-600" aria-hidden="true" />
                Voice &amp; Hinglish
              </span>
              <span className="text-stone-400">Simulated demo</span>
            </div>
          </div>

          {/* Unobstructed full-bleed editorial food photography */}
          <div className="lg:col-span-7">
            <div className="relative aspect-[16/10] w-full overflow-hidden rounded-[2rem] bg-linen shadow-elevated">
              <Image
                src={HERO_IMAGES.landingHero}
                alt="Overhead table spread of steaming vegetarian Hyderabadi biryani, crispy masala dosa, and paneer butter masala"
                fill
                sizes="(max-width: 1024px) 100vw, 58vw"
                className="object-cover"
                priority
              />
              <span className="absolute bottom-3 right-3 rounded-full bg-white/90 px-2.5 py-0.5 text-[10px] font-medium text-stone-700 backdrop-blur-sm">
                Representative photography
              </span>
            </div>

            {/* Compact illustrative prompt strip nestled cleanly BELOW the photo */}
            <Link
              href="/genie?prompt=Spicy%20vegetarian%20food%20under%20%E2%82%B9300%2C%20no%20peanuts"
              className="mt-4 flex flex-wrap items-center justify-between gap-3 rounded-2xl border border-stone-200/80 bg-white px-4 py-3 shadow-card transition-colors hover:border-brand-300"
            >
              <div className="flex min-w-0 items-center gap-3">
                <BrandMark size={28} />
                <div className="min-w-0">
                  <p className="text-[10px] font-bold uppercase tracking-wide text-brand-700">
                    Illustrative prompt · Try live
                  </p>
                  <p className="truncate text-sm font-medium text-ink">
                    “Spicy veg under ₹300, no peanuts”
                  </p>
                </div>
              </div>
              <span className="shrink-0 text-xs font-semibold text-brand-600">Ask Genie →</span>
            </Link>
          </div>
        </div>
      </section>

      {/* 2. Verified Stats Hairline Strip */}
      <section aria-label="Verified dataset statistics" className="border-y border-stone-200/70 bg-white">
        <div className="mx-auto grid max-w-7xl grid-cols-2 divide-stone-200/70 px-4 sm:grid-cols-4 sm:divide-x sm:px-6">
          {STATS.map((stat) => (
            <div key={stat.label} className="px-4 py-7 text-center">
              <p className="font-display text-4xl font-bold tracking-tight text-ink">{stat.value}</p>
              <p className="mt-1 text-xs font-medium text-stone-500">{stat.label}</p>
            </div>
          ))}
        </div>
      </section>

      {/* 3. Editorial Cuisine Photo Gallery — rich 4x2 grid inspired by curated food photography */}
      <section aria-labelledby="cuisines-heading" className="mx-auto max-w-7xl px-4 py-16 sm:px-6 lg:py-20">
        <div className="mb-8 flex flex-wrap items-end justify-between gap-3">
          <div>
            <p className="text-xs font-bold uppercase tracking-[0.14em] text-brand-700">
              Curated Catalogue
            </p>
            <h2
              id="cuisines-heading"
              className="mt-1 font-display text-3xl font-bold tracking-tight text-ink sm:text-4xl"
            >
              What are you in the mood for?
            </h2>
          </div>
          <Link href="/restaurants" className="text-sm font-semibold text-brand-700 hover:underline">
            Browse all 120 restaurants →
          </Link>
        </div>

        <div className="grid grid-cols-2 gap-x-4 gap-y-7 sm:gap-x-6 lg:grid-cols-4">
          {CUISINE_GALLERY.map((item) => (
            <Link
              key={item.name}
              href={`/restaurants?cuisine=${encodeURIComponent(item.name)}`}
              className="group block"
            >
              <div className="relative aspect-[4/3] w-full overflow-hidden rounded-2xl bg-linen shadow-card">
                <Image
                  src={item.src}
                  alt={`${item.name} cuisine (representative photo)`}
                  fill
                  sizes="(max-width: 1024px) 50vw, 25vw"
                  className="object-cover transition-transform duration-500 group-hover:scale-105"
                  loading="lazy"
                />
              </div>
              <div className="mt-2.5 flex items-baseline justify-between gap-2">
                <h3 className="text-sm font-bold text-ink transition-colors group-hover:text-brand-600">
                  {item.name}
                </h3>
                <span className="text-xs text-stone-400 transition-transform group-hover:translate-x-0.5 group-hover:text-brand-600">
                  →
                </span>
              </div>
              <p className="text-xs text-stone-500">{item.note}</p>
            </Link>
          ))}
        </div>
      </section>

      {/* 4. Three-Step Editorial Band — pure white, hairline rhythm, zero box soup */}
      <section aria-labelledby="steps-heading" className="border-y border-stone-200/70 bg-white">
        <div className="mx-auto max-w-7xl px-4 py-16 sm:px-6 lg:py-20">
          <div className="mb-10 max-w-xl">
            <p className="text-xs font-bold uppercase tracking-[0.14em] text-brand-700">
              How it works
            </p>
            <h2
              id="steps-heading"
              className="mt-1 font-display text-3xl font-bold tracking-tight text-ink sm:text-4xl"
            >
              From craving to simulated doorstep in three steps.
            </h2>
          </div>

          <div className="grid gap-10 md:grid-cols-3 md:gap-8">
            {STEPS.map((s) => (
              <div key={s.num} className="border-t-2 border-brand-600/25 pt-5">
                <span className="font-display text-2xl font-bold text-brand-600">{s.num}</span>
                <h3 className="mt-2 text-lg font-bold text-ink">{s.title}</h3>
                <p className="mt-2 text-sm leading-relaxed text-stone-600">{s.body}</p>
              </div>
            ))}
          </div>
        </div>
      </section>

      {/* 5. Capabilities — clean open grid on warm cream */}
      <section aria-labelledby="capabilities-heading" className="mx-auto max-w-7xl px-4 py-16 sm:px-6 lg:py-20">
        <div className="mb-10 max-w-xl">
          <p className="text-xs font-bold uppercase tracking-[0.14em] text-brand-700">
            Built for trust
          </p>
          <h2
            id="capabilities-heading"
            className="mt-1 font-display text-3xl font-bold tracking-tight text-ink sm:text-4xl"
          >
            Conversational speed. Deterministic safety.
          </h2>
        </div>

        <div className="grid gap-x-10 gap-y-8 sm:grid-cols-2 lg:grid-cols-3">
          {CAPABILITIES.map((item) => (
            <div key={item.title} className="flex gap-4">
              <span className="inline-flex h-10 w-10 shrink-0 items-center justify-center rounded-xl bg-cream text-brand-600">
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

      {/* 6. Guided Try a Demo — refined editorial pill list */}
      <section id="demo" aria-labelledby="demo-heading" className="border-t border-stone-200/70 bg-white">
        <div className="mx-auto max-w-7xl px-4 py-16 sm:px-6 lg:py-20">
          <div className="mb-8 flex flex-wrap items-end justify-between gap-3">
            <div>
              <p className="text-xs font-bold uppercase tracking-[0.14em] text-brand-700">
                Try a live prompt
              </p>
              <h2
                id="demo-heading"
                className="mt-1 font-display text-3xl font-bold tracking-tight text-ink"
              >
                Start with a real scenario
              </h2>
            </div>
            <p className="text-xs text-stone-500">
              Loads directly into Genie—no hardcoded answers, no auto-orders.
            </p>
          </div>

          <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-4">
            {DEMO_PROMPTS.map((item) => (
              <Link
                key={item.title}
                href={`/genie?prompt=${encodeURIComponent(item.prompt)}`}
                className="group flex flex-col justify-between gap-3 rounded-2xl border border-stone-200/80 bg-canvas p-4 transition-all hover:border-brand-400 hover:bg-cream"
              >
                <div>
                  <p className="text-[11px] font-bold uppercase tracking-wide text-brand-700">
                    {item.title}
                  </p>
                  <p className="mt-1.5 text-sm font-medium leading-snug text-ink">
                    “{item.prompt}”
                  </p>
                </div>
                <span className="text-xs font-semibold text-stone-500 group-hover:text-brand-600">
                  Open in Genie →
                </span>
              </Link>
            ))}
          </div>
        </div>
      </section>

      {/* 7. Dark Midnight-Navy MCP Engineering & Evaluation Band */}
      <section id="how-it-works" aria-labelledby="mcp-heading" className="bg-ink text-white">
        <div className="mx-auto max-w-7xl space-y-8 px-4 py-16 sm:px-6 lg:py-20">
          <div className="flex flex-wrap items-end justify-between gap-4">
            <div>
              <p className="text-xs font-bold uppercase tracking-[0.14em] text-accent">
                Engineering Showcase · MCP Interoperability
              </p>
              <h2
                id="mcp-heading"
                className="mt-1 font-display text-3xl font-bold tracking-tight text-white sm:text-4xl"
              >
                Authenticated Streamable HTTP at <code className="font-mono text-2xl sm:text-3xl text-accent">/mcp</code>
              </h2>
            </div>
            <a
              href="https://github.com/vinaybethala/twiggy-genie/blob/main/evals/results/EVALUATION_REPORT.md"
              target="_blank"
              rel="noopener noreferrer"
              className="rounded-full border border-white/20 px-4 py-2 text-xs font-semibold text-white transition-colors hover:border-accent hover:text-accent"
            >
              View sanitized evaluation report ↗
            </a>
          </div>

          <ol className="grid gap-3 sm:grid-cols-5" aria-label="Architecture flow">
            {[
              { step: '1', title: 'User', note: 'Web chat or voice' },
              { step: '2', title: 'Genie Agent', note: 'Gemini + MCP client' },
              { step: '3', title: 'Remote /mcp', note: 'Bearer JWT · 8 tools' },
              { step: '4', title: 'Guardrails & API', note: 'Diet, allergen, budget' },
              { step: '5', title: 'Neon PostgreSQL', note: 'Confirm gate → Order' },
            ].map((node) => (
              <li
                key={node.step}
                className="rounded-2xl border border-white/10 bg-white/5 p-4"
              >
                <span className="inline-flex h-6 w-6 items-center justify-center rounded-full bg-brand-600 text-[11px] font-bold text-white">
                  {node.step}
                </span>
                <p className="mt-2.5 text-sm font-bold text-white">{node.title}</p>
                <p className="mt-0.5 text-xs text-stone-300">{node.note}</p>
              </li>
            ))}
          </ol>

          <div className="flex flex-wrap gap-2">
            {MANDATORY_MCP_TOOLS.map((tool) => (
              <code
                key={tool}
                className="rounded-full border border-white/15 bg-white/5 px-3 py-1 font-mono text-[11px] text-stone-200"
              >
                {tool}
              </code>
            ))}
          </div>

          <pre className="overflow-x-auto rounded-2xl border border-white/10 bg-black/40 p-4 text-[11px] leading-relaxed text-stone-200">
{`curl -X POST https://twiggy-genie-vdfp.onrender.com/api/eval/token \\
  -H "Content-Type: application/json" \\
  -d '{"diet":"veg","allergens":["peanut"],"city":"Hyderabad","budget":500}'
# Connect any MCP client to https://twiggy-genie-vdfp.onrender.com/mcp with Authorization: Bearer <TOKEN>`}
          </pre>

          <div className="grid grid-cols-2 gap-4 border-t border-white/10 pt-8 sm:grid-cols-3 lg:grid-cols-6">
            {EVAL_HIGHLIGHTS.map((metric) => (
              <div key={metric.label}>
                <p className="font-display text-2xl font-bold text-white">{metric.value}</p>
                <p className="mt-0.5 text-[11px] text-stone-400">{metric.label}</p>
              </div>
            ))}
          </div>
          <p className="text-[11px] text-stone-400">
            Developer-run evaluations on the 40 supplied sample intents and 17 direct-MCP checks—not
            official hidden competition test results.
          </p>
        </div>
      </section>
    </div>
  );
}
