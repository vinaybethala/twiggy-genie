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
    status: 'Planned (Phase 3)',
    detail: 'Streamable HTTP /mcp endpoint exposing the 8 mandatory tools backed directly by Phase 2 services.',
    active: false,
  },
  {
    name: 'Genie AI Agent & Evals',
    status: 'Planned (Phase 4+)',
    detail: 'Tool-calling ordering assistant and reproducible evaluation suite across the 40 supplied intents.',
    active: false,
  },
];

export default function HomePage() {
  return (
    <div className="space-y-10">
      <section className="rounded-2xl border border-stone-200 bg-white p-8 shadow-sm sm:p-10">
        <span className="inline-flex items-center rounded-full bg-brand-50 px-3 py-1 text-xs font-semibold text-brand-700">
          Phase 2 · Commerce Engine &amp; Guardrails
        </span>
        <h1 className="mt-4 max-w-2xl text-3xl font-bold tracking-tight text-stone-900 sm:text-4xl">
          Twiggy Genie
        </h1>
        <p className="mt-3 max-w-2xl text-base leading-relaxed text-stone-600">
          Browse safety-filtered restaurants and menus, manage your single-restaurant cart, preview
          and confirm orders (including two-step approval above ₹2,000), and track simulated
          deliveries with deterministic guardrails.
        </p>
        <div className="mt-6 flex flex-wrap gap-3">
          <Link
            href="/restaurants"
            className="rounded-lg bg-brand-600 px-5 py-2.5 text-sm font-semibold text-white transition-colors hover:bg-brand-700"
          >
            Browse restaurants
          </Link>
          <Link
            href="/orders"
            className="rounded-lg border border-stone-300 bg-white px-5 py-2.5 text-sm font-semibold text-stone-800 transition-colors hover:bg-stone-100"
          >
            Cart &amp; orders
          </Link>
          <Link
            href="/profile"
            className="rounded-lg px-4 py-2.5 text-sm font-semibold text-brand-700 transition-colors hover:bg-brand-50"
          >
            Dietary profile →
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
                <span
                  className={`rounded-full px-2.5 py-0.5 text-[11px] font-medium ${
                    item.active
                      ? 'bg-emerald-50 text-emerald-700'
                      : 'bg-stone-100 text-stone-600'
                  }`}
                >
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
