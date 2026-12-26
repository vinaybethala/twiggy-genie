import Link from 'next/link';
import { BrandMark } from '@/components/BrandMark';

const STATS = [
  { value: '120', label: 'Restaurants across India' },
  { value: '3,000', label: 'Catalogue dishes' },
  { value: '6', label: 'Cities supported' },
  { value: '8', label: 'Standard MCP tools' },
];

const CAPABILITIES = [
  {
    title: 'Order in natural language',
    body: 'Ask for cravings, spice level, or budgets in English or Hinglish. Genie queries live catalogue records over MCP.',
    icon: 'M8 10h.01M12 10h.01M16 10h.01M9 16H5a2 2 0 01-2-2V6a2 2 0 012-2h14a2 2 0 012 2v8a2 2 0 01-2 2h-5l-5 5v-5z',
  },
  {
    title: 'Dietary & allergen guardrails',
    body: 'Veg, Jain, eggetarian, listed allergen exclusions, closed-restaurant blocking, and budget caps run deterministically on the server.',
    icon: 'M9 12l2 2 4-4m5.618-4.016A11.955 11.955 0 0112 2.944a11.955 11.955 0 01-8.618 3.04A12.02 12.02 0 003 9c0 5.591 3.824 10.29 9 11.622 5.176-1.332 9-6.03 9-11.622 0-1.042-.133-2.052-.382-3.016z',
  },
  {
    title: 'Speak instead of typing',
    body: 'Browser-native voice input (English India, Hindi/Hinglish, Telugu) keeps transcripts editable before sending—at ₹0 cost.',
    icon: 'M12 1a3 3 0 00-3 3v8a3 3 0 006 0V4a3 3 0 00-3-3zM19 10v2a7 7 0 01-14 0v-2M12 19v4m-4 0h8',
  },
  {
    title: 'Review before confirming',
    body: 'Every simulated order pauses for explicit approval after preview. Totals above ₹2,000 require a second distinct confirmation.',
    icon: 'M9 5H7a2 2 0 00-2 2v12a2 2 0 002 2h10a2 2 0 002-2V7a2 2 0 00-2-2h-2M9 5a2 2 0 002 2h2a2 2 0 002-2M9 5a2 2 0 012-2h2a2 2 0 012 2m-6 9l2 2 4-4',
  },
  {
    title: 'Track simulated orders live',
    body: 'Follow status changes from Placed to Delivered over authenticated Server-Sent Events with automatic polling fallback.',
    icon: 'M12 8v4l3 3m6-3a9 9 0 11-18 0 9 9 0 0118 0z',
  },
  {
    title: 'Connect through MCP',
    body: 'Eight standard Streamable HTTP tools (/mcp) let external AI assistants and evaluators share the exact same safe backend.',
    icon: 'M13.828 10.172a4 4 0 00-5.656 0l-4 4a4 4 0 105.656 5.656l1.102-1.101m-.758-4.899a4 4 0 005.656 0l4-4a4 4 0 00-5.656-5.656l-1.1 1.1',
  },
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
  {
    title: 'Diet & allergen safety',
    prompt: 'Spicy vegetarian food under ₹300 with no peanuts',
  },
  {
    title: 'Budget enforcement',
    prompt: 'Show veg dishes under ₹200 that arrive within 35 min',
  },
  {
    title: 'Hinglish & voice',
    prompt: 'Mujhe 300 rupaye ke andar spicy veg khana chahiye',
  },
  {
    title: 'Multi-turn cart edit',
    prompt: 'Check my current cart and total',
  },
  {
    title: 'Explicit confirmation',
    prompt: 'Preview my order',
  },
  {
    title: 'Past-order memory',
    prompt: 'Show my usual order',
  },
  {
    title: 'Live order tracking',
    prompt: 'Where is my order?',
  },
];

export default function HomePage() {
  return (
    <div className="space-y-8 py-2">
      {/* Hero */}
      <section className="tg-card overflow-hidden p-6 sm:p-10 shadow-elevated">
        <div className="grid items-center gap-8 lg:grid-cols-12">
          <div className="space-y-5 lg:col-span-7">
            <p className="inline-flex items-center gap-2 rounded-full border border-brand-200 bg-brand-50 px-3 py-1 text-xs font-semibold text-brand-700">
              <span className="h-1.5 w-1.5 rounded-full bg-brand-600" aria-hidden="true" />
              India AI Open 2026 · Powered by MCP
            </p>
            <h1 className="text-3xl font-extrabold tracking-tight text-ink sm:text-5xl sm:leading-[1.1]">
              Hungry? <span className="text-brand-600">Just ask Genie.</span>
            </h1>
            <p className="max-w-xl text-base leading-relaxed text-stone-600">
              Order food using plain language or voice—with your diet, listed allergen exclusions,
              and budget enforced deterministically before any simulated order is placed.
            </p>
            <div className="flex flex-wrap gap-3 pt-1">
              <Link href="/genie" className="tg-btn-primary px-6 py-3 shadow-sm">
                Start ordering
              </Link>
              <Link href="/restaurants" className="tg-btn-secondary px-6 py-3">
                Explore restaurants
              </Link>
            </div>
            <p className="text-xs text-stone-500">
              Simulated orders, payments, and delivery ETAs only · No real charges or deliveries occur.
            </p>
          </div>

          {/* Illustrative conversation preview */}
          <div className="lg:col-span-5">
            <div className="rounded-2xl border border-brand-200/80 bg-canvas p-4 shadow-card space-y-3">
              <div className="flex items-center justify-between border-b border-brand-200/60 pb-2.5">
                <div className="flex items-center gap-2">
                  <BrandMark size={28} />
                  <div>
                    <p className="text-xs font-bold text-ink">Genie Assistant</p>
                    <p className="text-[10px] text-stone-500">Illustrative preview</p>
                  </div>
                </div>
                <span className="rounded-full bg-emerald-50 px-2 py-0.5 text-[10px] font-semibold text-ok">
                  Matches restrictions
                </span>
              </div>

              <div className="space-y-2.5 text-xs">
                <div className="ml-auto max-w-[85%] rounded-2xl rounded-tr-sm bg-brand-600 px-3.5 py-2 text-white">
                  Spicy vegetarian food under ₹300, no peanuts
                </div>
                <div className="max-w-[92%] space-y-2 rounded-2xl rounded-tl-sm border border-stone-200 bg-white px-3.5 py-2.5 text-ink">
                  <div className="flex flex-wrap gap-1">
                    <span className="rounded-full bg-brand-50 px-2 py-0.5 text-[10px] font-medium text-brand-700">
                      Searched restaurants
                    </span>
                    <span className="rounded-full bg-emerald-50 px-2 py-0.5 text-[10px] font-medium text-ok">
                      Checked diet &amp; budget
                    </span>
                  </div>
                  <p className="leading-relaxed text-stone-700">
                    Found compatible vegetarian options matching your listed peanut exclusion and
                    ₹300 cap. Sign in to view live dishes and prices in your city.
                  </p>
                  <div className="flex items-center justify-between rounded-xl border border-brand-200 bg-brand-50/60 px-3 py-2 text-[11px]">
                    <span className="font-semibold text-ink">Explicit preview &amp; confirm</span>
                    <span className="rounded-md bg-ok px-2 py-0.5 text-[10px] font-semibold text-white">
                      Safe checkout
                    </span>
                  </div>
                </div>
              </div>

              <div className="flex items-center justify-between rounded-xl border border-stone-200 bg-white px-3 py-2 text-[11px] text-stone-400">
                <span>Type or speak in English / Hinglish…</span>
                <span className="rounded-lg bg-brand-600 px-2.5 py-1 text-[10px] font-semibold text-white">
                  Send
                </span>
              </div>
            </div>
          </div>
        </div>
      </section>

      {/* Verified dataset stats */}
      <section aria-label="Verified dataset statistics" className="grid grid-cols-2 gap-3 sm:grid-cols-4 sm:gap-4">
        {STATS.map((stat) => (
          <div key={stat.label} className="tg-card p-5 text-center">
            <p className="text-2xl font-extrabold tracking-tight text-brand-600 sm:text-3xl">
              {stat.value}
            </p>
            <p className="mt-1 text-xs font-medium text-stone-600">{stat.label}</p>
          </div>
        ))}
      </section>

      {/* Capabilities grid */}
      <section aria-labelledby="capabilities-heading" className="space-y-4">
        <div className="flex flex-wrap items-end justify-between gap-2">
          <div>
            <h2 id="capabilities-heading" className="text-xl font-extrabold tracking-tight text-ink">
              Built for safe, effortless food ordering
            </h2>
            <p className="mt-0.5 text-sm text-stone-600">
              Every recommendation and action runs through real PostgreSQL data and deterministic server rules.
            </p>
          </div>
        </div>

        <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-3">
          {CAPABILITIES.map((item) => (
            <div key={item.title} className="tg-card flex flex-col gap-3 p-5 transition-shadow hover:shadow-elevated">
              <span className="inline-flex h-10 w-10 items-center justify-center rounded-xl bg-brand-50 text-brand-600 border border-brand-100">
                <svg className="h-5 w-5" fill="none" viewBox="0 0 24 24" stroke="currentColor" strokeWidth={1.8} aria-hidden="true">
                  <path strokeLinecap="round" strokeLinejoin="round" d={item.icon} />
                </svg>
              </span>
              <div>
                <h3 className="text-sm font-bold text-ink">{item.title}</h3>
                <p className="mt-1.5 text-xs leading-relaxed text-stone-600">{item.body}</p>
              </div>
            </div>
          ))}
        </div>
      </section>

      {/* Guided Try a Demo */}
      <section id="demo" aria-labelledby="demo-heading" className="space-y-4">
        <div>
          <h2 id="demo-heading" className="text-xl font-extrabold tracking-tight text-ink">
            Try a guided demo
          </h2>
          <p className="mt-0.5 text-sm text-stone-600">
            Click any prompt to pre-fill Genie&apos;s live composer. Every response runs against the real backend — nothing is hardcoded or auto-ordered.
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

      {/* MCP Developer Showcase */}
      <section id="how-it-works" aria-labelledby="mcp-heading" className="tg-card space-y-5 p-6 sm:p-8">
        <div>
          <p className="text-xs font-semibold uppercase tracking-wide text-brand-700">
            MCP Developer Showcase
          </p>
          <h2 id="mcp-heading" className="mt-1 text-xl font-extrabold tracking-tight text-ink">
            How Genie stays safe from prompt to order
          </h2>
          <p className="mt-1 text-sm text-stone-600">
            All ordering actions travel through authenticated Streamable HTTP MCP tools with an explicit server-enforced confirmation gate before placement.
          </p>
        </div>

        {/* Responsive Architecture Flow */}
        <ol className="grid gap-2.5 sm:grid-cols-5" aria-label="Architecture flow">
          {[
            { step: '1', title: 'User', note: 'Chat or browser voice' },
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

        <div className="space-y-2">
          <p className="text-xs font-semibold text-ink">All 8 mandatory MCP tools</p>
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
        </div>

        <div className="space-y-1.5">
          <p className="text-xs font-semibold text-ink">
            Connect an external MCP client (isolated evaluation token)
          </p>
          <pre className="overflow-x-auto rounded-xl bg-ink p-4 text-[11px] leading-relaxed text-stone-100">
{`# 1. Obtain a fresh isolated user token (exact competition contract)
curl -X POST https://twiggy-genie-vdfp.onrender.com/api/eval/token \\
  -H "Content-Type: application/json" \\
  -d '{"diet":"veg","allergens":["peanut"],"city":"Hyderabad","budget":500}'

# 2. Connect your MCP client to Streamable HTTP /mcp using the returned token
#    URL:    https://twiggy-genie-vdfp.onrender.com/mcp
#    Header: Authorization: Bearer <TOKEN>`}
          </pre>
        </div>
      </section>

      {/* Evaluation Transparency */}
      <section id="evaluations" aria-labelledby="eval-heading" className="tg-card space-y-4 p-6 sm:p-7">
        <div className="flex flex-wrap items-end justify-between gap-2">
          <div>
            <p className="text-xs font-semibold uppercase tracking-wide text-brand-700">
              Evaluation Transparency
            </p>
            <h2 id="eval-heading" className="mt-1 text-xl font-extrabold tracking-tight text-ink">
              Recorded developer-run evaluation metrics
            </h2>
          </div>
          <a
            href="https://github.com/vinaybethala/twiggy-genie/blob/main/evals/results/EVALUATION_REPORT.md"
            target="_blank"
            rel="noopener noreferrer"
            className="text-xs font-semibold text-brand-700 hover:underline"
          >
            View sanitized report ↗
          </a>
        </div>

        <div className="grid grid-cols-2 gap-3 sm:grid-cols-3 lg:grid-cols-6">
          {EVAL_HIGHLIGHTS.map((metric) => (
            <div key={metric.label} className="rounded-xl border border-stone-200 bg-canvas p-3.5 text-center">
              <p className="text-xl font-extrabold text-ink">{metric.value}</p>
              <p className="mt-1 text-[10px] font-medium leading-tight text-stone-600">
                {metric.label}
              </p>
            </div>
          ))}
        </div>

        <p className="text-xs leading-relaxed text-stone-500">
          Disclosure: These figures are developer-run evaluations against the supplied 40 sample
          intents and a supplementary 17-check direct-MCP suite using{' '}
          <code className="font-mono text-[11px]">gemini-3.5-flash-lite</code> (free tier). They
          are <strong>not</strong> official hidden competition test results or judge-awarded scores.
        </p>
      </section>

      {/* CTA Banner */}
      <section className="tg-card flex flex-col items-start justify-between gap-4 border-brand-200 bg-white p-6 sm:flex-row sm:items-center sm:p-7">
        <div>
          <h2 className="text-base font-extrabold text-ink">Set your dietary profile in seconds</h2>
          <p className="mt-1 text-sm text-stone-600">
            Browse real open restaurants across Bengaluru, Mumbai, Delhi, Hyderabad, Chennai, and Pune.
          </p>
        </div>
        <div className="flex shrink-0 flex-wrap gap-2.5">
          <Link href="/login" className="tg-btn-secondary">
            Sign in
          </Link>
          <Link href="/signup" className="tg-btn-primary">
            Create account
          </Link>
        </div>
      </section>
    </div>
  );
}
