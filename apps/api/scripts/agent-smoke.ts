/**
 * Minimal live free-tier Gemini + remote /mcp smoke test.
 * Runs ONE lightweight prompt to verify real LLM tool calling, streaming SSE,
 * MCP invocation, and token/latency reporting without exhausting free quota.
 */
async function main(): Promise<void> {
  const baseUrl = (process.env.AGENT_TEST_BASE_URL ?? 'http://localhost:4000').replace(/\/$/, '');

  console.log(`1. Creating isolated eval user via ${baseUrl}/api/eval/token ...`);
  const tokenRes = await fetch(`${baseUrl}/api/eval/token`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({
      diet: 'veg',
      allergens: ['peanut'],
      city: 'Bengaluru',
      budget: 400,
    }),
  });
  if (!tokenRes.ok) throw new Error(`eval/token failed: HTTP ${tokenRes.status}`);
  const { token } = (await tokenRes.json()) as { token: string };

  console.log('2. Sending live streaming request to POST /api/agent/chat (token redacted) ...');
  const t0 = Date.now();
  const chatRes = await fetch(`${baseUrl}/api/agent/chat`, {
    method: 'POST',
    headers: {
      'Content-Type': 'application/json',
      Authorization: `Bearer ${token}`,
      Accept: 'text/event-stream',
    },
    body: JSON.stringify({
      message: 'Find 2 vegetarian dishes under 300 rupees with no peanuts. Do not add to cart yet.',
    }),
  });
  if (!chatRes.ok || !chatRes.body) {
    throw new Error(`agent/chat failed: HTTP ${chatRes.status}`);
  }

  const rawStream = await chatRes.text();
  const events = rawStream
    .split('\n\n')
    .map((chunk) => chunk.split('\n').find((l) => l.startsWith('data: ')))
    .filter((l): l is string => Boolean(l))
    .map((l) => JSON.parse(l.slice(6)) as Record<string, unknown>);

  const toolsCompleted = events.filter((e) => e.type === 'tool_completed');
  const errors = events.filter((e) => e.type === 'error');
  const text = events
    .filter((e) => e.type === 'text_delta')
    .map((e) => String(e.delta ?? ''))
    .join('');
  const doneEvent = events.find((e) => e.type === 'done') as
    | { confirmationState?: string; usage?: Record<string, unknown> }
    | undefined;

  console.log(`3. Elapsed: ${Date.now() - t0}ms`);
  console.log(`4. Tool calls completed: ${toolsCompleted.length}`);
  for (const tc of toolsCompleted) {
    console.log(
      `   - ${String(tc.toolName)} (success=${String(tc.success)}, ${String(tc.durationMs)}ms)`,
    );
  }
  if (errors.length > 0) {
    console.log('Errors:', JSON.stringify(errors));
    process.exit(1);
  }
  console.log(`5. Confirmation state: ${doneEvent?.confirmationState ?? 'unknown'}`);
  console.log(`6. Usage: ${JSON.stringify(doneEvent?.usage ?? {})}`);
  console.log(`7. Assistant reply preview:\n${text.slice(0, 500)}\n`);

  if (toolsCompleted.length === 0) {
    throw new Error('Expected Gemini to invoke at least one real MCP tool');
  }
  console.log('Genie live agent smoke test PASSED.');
}

main().catch((err) => {
  console.error('Genie live agent smoke test FAILED:', err instanceof Error ? err.message : err);
  process.exit(1);
});
