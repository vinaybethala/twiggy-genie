import Link from 'next/link';

const PHASE_STATUS = [
  {
    name: 'Auth & User Isolation',
    status: 'Implemented (Phase 1)',
    detail: 'JWT authentication, bcrypt hashing, dietary profile API, and isolated evaluation token endpoint.',
    active: true,
  },
  {
    name: 'Commerce Engine & Guardrails',
    status: 'Implemented (Phase 2)',
    detail: 'Profile-enforced search, menus, Haversine ETA, cart versioning, confirmation-bound atomic ordering, and simulated lifecycle.',
    active: true,
  },
  {
    name: 'Remote MCP Server',
    status: 'Implemented (Phase 3)',
    detail: 'Stateless Streamable HTTP /mcp endpoint exposing all 8 mandatory tools with bearer auth and Origin checks.',
    active: true,
  },
  {
    name: 'Genie AI Agent & Streaming Chat',
    status: 'Implemented (Phase 4)',
    detail: 'Free-tier Gemini agent connected directly to /mcp with SSE streaming and deterministic confirmation gates.',
    active: true,
  },
];

export default function HomePage() {
  return (
    <div className="space-y-10">
      <section className="rounded-2xl border border-stone-200 bg-white p-8 shadow-sm sm:p-10">
        <span className="inline-flex items-center rounded-full bg-brand-50 px-3 py-1 text-xs font-semibold text-brand-700">
          Phase 4 · Genie AI Agent &amp; Streaming Chat
        </span>
        <h1 className="mt-4 max-w-2xl text-3xl font-bold tracking-tight text-stone-900 sm:text-4xl">
          Twiggy Genie
        </h1>
        <p className="mt-3 max-w-2xl text-base leading-relaxed text-stone-600">
          Chat with Genie to discover safe restaurants and dishes, build your cart, preview
          totals, approve orders (with separate confirmation above ₹2,000), and track simulated
          deliveries via remote MCP tools.
        </p>
        <div className="mt-6 flex flex-wrap gap-3">
          <Link
            href="/genie"
            className="rounded-lg bg-brand-600 px-5 py-2.5 text-sm font-semibold text-white transition-colors hover:bg-brand-700"
          >
            Open Genie Chat
          </Link>
          <Link
            href="/restaurants"
            className="rounded-lg border border-stone-300 bg-white px-5 py-2.5 text-sm font-semibold text-stone-800 transition-colors hover:bg-stone-100"
          >
            Browse restaurants
          </Link>
          <Link
            href="/orders"
            className="rounded-lg px-4 py-2.5 text-sm font-semibold text-brand-700 transition-colors hover:bg-brand-50"
          >
            Cart &amp; orders →
          </Link>
        </div>
      </section>

      <section aria-labelledby="roadmap-heading">
        <h2 id="roadmap-heading" className="text-lg font-semibold text-stone-900">
          Implementation Status
        </h2>
        <div className="mt-4 grid gap-4 sm:grid-cols-2">
          {PHASE_STATUS.map((item) => (
            <div key={item.name} className="rounded-xl border border-stone-200 bg-white p-5">
              <div className="flex items-center justify-between gap-2">
                <h3 className="text-sm font-semibold text-stone-900">{item.name}</h3>
                <span className="rounded-full bg-emerald-50 px-2.5 py-0.5 text-[11px] font-medium text-emerald-700">
                  {item.status}
                </span>
              </div>
              <p className="mt-2 text-sm text-stone-600">{item.detail}</p>
            </div>
          ))}
        </div>
      </section>
    </div>
  );
}
