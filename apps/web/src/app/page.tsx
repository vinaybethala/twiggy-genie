import Link from 'next/link';

const PILLARS = [
  {
    title: 'How Genie works',
    body: 'Describe cravings, diet, spice level, and budget in plain language. Genie discovers real dishes through authenticated MCP tools and keeps every price grounded in PostgreSQL.',
  },
  {
    title: 'MCP interoperability',
    body: 'Exposes eight standard Model Context Protocol tools over Streamable HTTP (/mcp), letting both our web assistant and external MCP clients share the exact same backend.',
  },
  {
    title: 'Deterministic safety',
    body: 'Diet compatibility, listed allergen exclusions, closed-restaurant blocking, and authorized budgets are enforced in server code—never left solely to an AI prompt.',
  },
  {
    title: 'Explicit confirmation',
    body: 'Every order pauses for your approval after preview, using encrypted single-use tokens. Orders strictly above ₹2,000 require a second distinct confirmation step.',
  },
];

export default function HomePage() {
  return (
    <div className="space-y-8 py-4">
      <section className="tg-card p-7 sm:p-10">
        <div className="max-w-2xl space-y-4">
          <p className="inline-flex items-center rounded-full border border-brand-200 bg-brand-50 px-3 py-1 text-xs font-semibold text-brand-700">
            India AI Open 2026 · Built on MCP
          </p>
          <h1 className="text-3xl font-bold tracking-tight text-ink sm:text-4xl">
            Order food in plain language, backed by strict safety guardrails.
          </h1>
          <p className="text-base leading-relaxed text-stone-600">
            Twiggy Genie pairs a conversational AI assistant with a deterministic commerce backend
            so your dietary rules, allergen exclusions, and budgets stay enforced from search to
            order confirmation.
          </p>
          <div className="flex flex-wrap gap-3 pt-2">
            <Link href="/genie" className="tg-btn-primary px-5 py-3">
              Start ordering with Genie
            </Link>
            <Link href="/restaurants" className="tg-btn-secondary px-5 py-3">
              Explore restaurants
            </Link>
          </div>
          <p className="pt-1 text-xs text-stone-500">
            Disclosure: All orders, payments, and delivery ETAs in Twiggy Genie are simulated for
            demonstration and evaluation. No real charges or deliveries occur.
          </p>
        </div>
      </section>

      <section aria-labelledby="features-heading" className="grid gap-4 sm:grid-cols-2">
        <h2 id="features-heading" className="sr-only">
          Platform capabilities
        </h2>
        {PILLARS.map((item) => (
          <div key={item.title} className="tg-card p-6">
            <h3 className="text-sm font-bold text-ink">{item.title}</h3>
            <p className="mt-2 text-sm leading-relaxed text-stone-600">{item.body}</p>
          </div>
        ))}
      </section>

      <section className="tg-card flex flex-col items-start justify-between gap-4 p-6 sm:flex-row sm:items-center">
        <div>
          <h2 className="text-base font-bold text-ink">Ready to set your dietary profile?</h2>
          <p className="mt-0.5 text-sm text-stone-600">
            Create an isolated account or sign in to browse restaurants in Bengaluru, Mumbai, Delhi,
            Hyderabad, Chennai, or Pune.
          </p>
        </div>
        <div className="flex shrink-0 gap-2.5">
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
