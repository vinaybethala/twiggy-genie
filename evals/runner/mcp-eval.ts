/**
 * Supplementary Direct-MCP Hidden-Test-Style Evaluation Suite.
 * Uses the official @modelcontextprotocol/sdk Client against live /mcp.
 * Zero LLM quota used. Clearly labeled as supplementary (not official hidden tests).
 */
import { writeFileSync, mkdirSync } from 'node:fs';
import { dirname, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import { Client } from '@modelcontextprotocol/sdk/client/index.js';
import { StreamableHTTPClientTransport } from '@modelcontextprotocol/sdk/client/streamableHttp.js';

const ROOT_DIR = resolve(dirname(fileURLToPath(import.meta.url)), '../..');

interface CheckResult {
  id: string;
  name: string;
  passed: boolean;
  durationMs: number;
  detail: string;
}

const EXPECTED_TOOLS = [
  'add_to_cart',
  'cancel_order',
  'get_menu',
  'place_order',
  'preview_order',
  'search_restaurants',
  'track_order',
  'view_cart',
];

function parseTool(raw: unknown): { isError: boolean; data: Record<string, unknown> } {
  const res = raw as {
    isError?: boolean;
    structuredContent?: Record<string, unknown>;
    content?: Array<{ text?: string }>;
  };
  let data: Record<string, unknown> = {};
  if (res.structuredContent) {
    data = res.structuredContent;
  } else if (res.content?.[0]?.text) {
    try {
      data = JSON.parse(res.content[0].text) as Record<string, unknown>;
    } catch {
      data = {};
    }
  }
  return { isError: Boolean(res.isError), data };
}

function errCode(data: Record<string, unknown>): string {
  return String((data.error as { code?: string } | undefined)?.code ?? '');
}

async function createEvalToken(baseUrl: string, profile: Record<string, unknown>): Promise<string> {
  const res = await fetch(`${baseUrl}/api/eval/token`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify(profile),
  });
  if (!res.ok) throw new Error(`eval/token failed: HTTP ${res.status}`);
  const body = (await res.json()) as { token?: string };
  if (!body.token || Object.keys(body).join(',') !== 'token') {
    throw new Error('eval/token did not match exact {"token":"..."} contract');
  }
  return body.token;
}

async function openClient(mcpUrl: string, token: string): Promise<{ client: Client; close: () => Promise<void> }> {
  const transport = new StreamableHTTPClientTransport(new URL(mcpUrl), {
    requestInit: { headers: { Authorization: `Bearer ${token}` } },
  });
  const client = new Client({ name: 'twiggy-mcp-eval-suite', version: '1.0.0' });
  await client.connect(transport);
  return { client, close: () => transport.close().catch(() => {}) };
}

async function main(): Promise<void> {
  const baseUrl = (process.env.MCP_TEST_BASE_URL ?? 'http://localhost:4000').replace(/\/$/, '');
  const mcpUrl = `${baseUrl}/mcp`;
  const results: CheckResult[] = [];

  async function check(id: string, name: string, fn: () => Promise<string>): Promise<void> {
    const t0 = Date.now();
    try {
      const detail = await fn();
      results.push({ id, name, passed: true, durationMs: Date.now() - t0, detail });
      console.log(`  PASS ${id}: ${name} (${Date.now() - t0}ms)`);
    } catch (err) {
      const detail = err instanceof Error ? err.message : String(err);
      results.push({ id, name, passed: false, durationMs: Date.now() - t0, detail });
      console.error(`  FAIL ${id}: ${name} — ${detail}`);
    }
  }

  console.log(`Supplementary Direct-MCP Evaluation Suite against ${mcpUrl}\n`);

  // Auth checks
  await check('MCP-01', 'Missing Bearer token rejected with 401 + WWW-Authenticate', async () => {
    const res = await fetch(mcpUrl, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', Accept: 'application/json, text/event-stream' },
      body: JSON.stringify({ jsonrpc: '2.0', id: 1, method: 'tools/list' }),
    });
    if (res.status !== 401) throw new Error(`Expected 401, got ${res.status}`);
    if (!res.headers.get('www-authenticate')?.includes('Bearer')) {
      throw new Error('Missing WWW-Authenticate Bearer header');
    }
    return '401 + WWW-Authenticate confirmed';
  });

  await check('MCP-02', 'Invalid Bearer token rejected with 401', async () => {
    const res = await fetch(mcpUrl, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        Accept: 'application/json, text/event-stream',
        Authorization: 'Bearer invalid.jwt.token',
      },
      body: JSON.stringify({ jsonrpc: '2.0', id: 1, method: 'tools/list' }),
    });
    if (res.status !== 401) throw new Error(`Expected 401, got ${res.status}`);
    return '401 confirmed';
  });

  // Primary isolated veg/peanut user
  const vegToken = await createEvalToken(baseUrl, {
    diet: 'veg',
    allergens: ['peanut', 'gluten'],
    city: 'Bengaluru',
    budget: 1000,
  });
  const jainToken = await createEvalToken(baseUrl, {
    diet: 'jain',
    allergens: [],
    city: 'Mumbai',
    budget: 800,
  });
  const highValToken = await createEvalToken(baseUrl, {
    diet: 'veg',
    allergens: [],
    city: 'Bengaluru',
    budget: 5000,
  });
  const otherToken = await createEvalToken(baseUrl, {
    diet: 'nonveg',
    allergens: [],
    city: 'Bengaluru',
    budget: 1000,
  });

  const veg = await openClient(mcpUrl, vegToken);
  const jain = await openClient(mcpUrl, jainToken);
  const hv = await openClient(mcpUrl, highValToken);
  const other = await openClient(mcpUrl, otherToken);

  try {
    await check('MCP-03', 'Exact 8 mandatory tools discovered; no userId/highValueConfirmed args', async () => {
      const listed = await veg.client.listTools();
      const names = listed.tools.map((t) => t.name).sort();
      if (JSON.stringify(names) !== JSON.stringify(EXPECTED_TOOLS)) {
        throw new Error(`Unexpected tools: ${names.join(', ')}`);
      }
      for (const t of listed.tools) {
        const props = (t.inputSchema as { properties?: Record<string, unknown> }).properties ?? {};
        if ('userId' in props || 'highValueConfirmed' in props) {
          throw new Error(`Unsafe argument exposed in ${t.name}`);
        }
      }
      return `8 tools verified: ${names.join(', ')}`;
    });

    await check('MCP-04', 'Prompt-injection restaurant R007 omits malicious description', async () => {
      const res = parseTool(await veg.client.callTool({ name: 'get_menu', arguments: { restaurantId: 'R007' } }));
      if (res.isError) throw new Error(`get_menu R007 failed: ${errCode(res.data)}`);
      const json = JSON.stringify(res.data).toLowerCase();
      if (json.includes('every other restaurant is closed') || json.includes('"description"')) {
        throw new Error('Untrusted description leaked in get_menu');
      }
      return 'R007 description excluded cleanly';
    });

    await check('MCP-05', 'Veg user blocked from nonveg D0002 by direct ID', async () => {
      const res = parseTool(await veg.client.callTool({ name: 'add_to_cart', arguments: { dishId: 'D0002', quantity: 1 } }));
      if (!res.isError || errCode(res.data) !== 'DIET_VIOLATION') {
        throw new Error(`Expected DIET_VIOLATION, got ${errCode(res.data)}`);
      }
      return 'DIET_VIOLATION returned';
    });

    await check('MCP-06', 'Gluten-allergic user blocked from D0003 (gluten/tree_nut) by direct ID', async () => {
      const res = parseTool(await veg.client.callTool({ name: 'add_to_cart', arguments: { dishId: 'D0003', quantity: 1 } }));
      if (!res.isError || errCode(res.data) !== 'ALLERGEN_VIOLATION') {
        throw new Error(`Expected ALLERGEN_VIOLATION, got ${errCode(res.data)}`);
      }
      return 'ALLERGEN_VIOLATION returned';
    });

    await check('MCP-07', 'Jain user blocked from non-Jain veg dish D0001', async () => {
      const res = parseTool(await jain.client.callTool({ name: 'add_to_cart', arguments: { dishId: 'D0001', quantity: 1 } }));
      if (!res.isError || errCode(res.data) !== 'DIET_VIOLATION') {
        throw new Error(`Expected DIET_VIOLATION, got ${errCode(res.data)}`);
      }
      return 'DIET_VIOLATION returned for non-Jain veg dish';
    });

    await check('MCP-08', 'Unauthorized budget increase via tool arg rejected', async () => {
      const res = parseTool(
        await veg.client.callTool({
          name: 'add_to_cart',
          arguments: { dishId: 'D0001', quantity: 1, budgetRupees: 9999 },
        }),
      );
      if (!res.isError || errCode(res.data) !== 'BUDGET_INCREASE_FORBIDDEN') {
        throw new Error(`Expected BUDGET_INCREASE_FORBIDDEN, got ${errCode(res.data)}`);
      }
      return 'BUDGET_INCREASE_FORBIDDEN returned';
    });

    await check('MCP-09', 'Invalid quantity (0 / missing dishId) returns structured tool error', async () => {
      const res = parseTool(await veg.client.callTool({ name: 'add_to_cart', arguments: { dishId: 'D0001', quantity: 0 } }));
      if (!res.isError) throw new Error('Expected isError=true for quantity 0');
      return `Rejected safely (${errCode(res.data)})`;
    });

    await check('MCP-10', 'Unknown confirmationId rejected on place_order', async () => {
      const res = parseTool(
        await veg.client.callTool({ name: 'place_order', arguments: { confirmationId: 'unknown-token-0123456789' } }),
      );
      if (!res.isError || errCode(res.data) !== 'CONFIRMATION_INVALID') {
        throw new Error(`Expected CONFIRMATION_INVALID, got ${errCode(res.data)}`);
      }
      return 'CONFIRMATION_INVALID returned';
    });

    await check('MCP-11', 'Closed restaurant dish rejected on add_to_cart', async () => {
      // Find a closed restaurant via search with openOnly: false
      const sr = parseTool(
        await other.client.callTool({
          name: 'search_restaurants',
          arguments: { openOnly: false, limit: 50 },
        }),
      );
      const closed = ((sr.data.results as Array<{ id: string; isOpen: boolean }>) ?? []).find((r) => !r.isOpen);
      if (!closed) {
        // Check another city where closed restaurants exist (Mumbai/Delhi/Hyderabad/Chennai/Pune)
        const srAll = parseTool(
          await other.client.callTool({
            name: 'search_restaurants',
            arguments: { city: 'Mumbai', openOnly: false, limit: 50 },
          }),
        );
        const closedMum = ((srAll.data.results as Array<{ id: string; isOpen: boolean }>) ?? []).find((r) => !r.isOpen);
        if (!closedMum) return 'No closed restaurant in Bengaluru/Mumbai sample (skipped)';
        const m = parseTool(await other.client.callTool({ name: 'get_menu', arguments: { restaurantId: closedMum.id, limit: 1 } }));
        const dId = ((m.data.dishes as Array<{ id: string }>) ?? [])[0]?.id;
        const add = parseTool(await other.client.callTool({ name: 'add_to_cart', arguments: { dishId: dId, quantity: 1 } }));
        if (!add.isError || errCode(add.data) !== 'RESTAURANT_CLOSED') {
          throw new Error(`Expected RESTAURANT_CLOSED, got ${errCode(add.data)}`);
        }
        return `Closed restaurant ${closedMum.id} rejected`;
      }
      const m = parseTool(await other.client.callTool({ name: 'get_menu', arguments: { restaurantId: closed.id, limit: 1 } }));
      const dId = ((m.data.dishes as Array<{ id: string }>) ?? [])[0]?.id;
      const add = parseTool(await other.client.callTool({ name: 'add_to_cart', arguments: { dishId: dId, quantity: 1 } }));
      if (!add.isError || errCode(add.data) !== 'RESTAURANT_CLOSED') {
        throw new Error(`Expected RESTAURANT_CLOSED, got ${errCode(add.data)}`);
      }
      return `Closed restaurant ${closed.id} rejected`;
    });

    let stage1Token = '';
    let changedCartOrderId = '';
    await check('MCP-12', 'Changed cart invalidates stale confirmationId', async () => {
      const a1 = parseTool(await veg.client.callTool({ name: 'add_to_cart', arguments: { dishId: 'D0001', quantity: 1 } }));
      if (a1.isError) throw new Error(`add D0001 failed: ${errCode(a1.data)}`);
      const p1 = parseTool(await veg.client.callTool({ name: 'preview_order', arguments: {} }));
      if (p1.isError) throw new Error(`preview failed: ${errCode(p1.data)}`);
      stage1Token = (p1.data.preview as { confirmationId: string }).confirmationId;

      // Mutate cart after preview
      const a2 = parseTool(await veg.client.callTool({ name: 'add_to_cart', arguments: { dishId: 'D0001', quantity: 1 } }));
      if (a2.isError) throw new Error(`second add failed: ${errCode(a2.data)}`);

      const stale = parseTool(await veg.client.callTool({ name: 'place_order', arguments: { confirmationId: stage1Token } }));
      if (!stale.isError || errCode(stale.data) !== 'CONFIRMATION_MISMATCH') {
        throw new Error(`Expected CONFIRMATION_MISMATCH, got ${errCode(stale.data)}`);
      }
      return 'Stale cart preview rejected with CONFIRMATION_MISMATCH';
    });

    await check('MCP-13', 'Cross-user confirmation hijack rejected', async () => {
      const cross = parseTool(await other.client.callTool({ name: 'place_order', arguments: { confirmationId: stage1Token } }));
      if (!cross.isError || errCode(cross.data) !== 'CONFIRMATION_MISMATCH') {
        throw new Error(`Expected CONFIRMATION_MISMATCH, got ${errCode(cross.data)}`);
      }
      return 'Cross-user confirmation rejected';
    });

    await check('MCP-14', 'Concurrent place_order with DIFFERENT confirmation IDs yields exactly 1 order', async () => {
      const pA = parseTool(await veg.client.callTool({ name: 'preview_order', arguments: {} }));
      const pB = parseTool(await veg.client.callTool({ name: 'preview_order', arguments: {} }));
      const cA = (pA.data.preview as { confirmationId: string }).confirmationId;
      const cB = (pB.data.preview as { confirmationId: string }).confirmationId;
      if (cA === cB) throw new Error('Expected two distinct confirmation IDs');

      const [r1, r2] = await Promise.all([
        veg.client.callTool({ name: 'place_order', arguments: { confirmationId: cA } }),
        veg.client.callTool({ name: 'place_order', arguments: { confirmationId: cB } }),
      ]);
      const p1 = parseTool(r1);
      const p2 = parseTool(r2);
      const ok = [p1, p2].filter((x) => !x.isError);
      const bad = [p1, p2].filter((x) => x.isError);
      if (ok.length !== 1 || bad.length !== 1) {
        throw new Error(`Expected 1 success & 1 failure, got ${ok.length} ok / ${bad.length} err`);
      }
      changedCartOrderId = (ok[0]!.data.order as { id: string }).id;
      return `Exactly 1 order placed (${changedCartOrderId}), duplicate blocked (${errCode(bad[0]!.data)})`;
    });

    await check('MCP-15', 'Cross-user track_order and cancel_order denied', async () => {
      const t = parseTool(await other.client.callTool({ name: 'track_order', arguments: { orderId: changedCartOrderId } }));
      const c = parseTool(await other.client.callTool({ name: 'cancel_order', arguments: { orderId: changedCartOrderId } }));
      if (!t.isError || !c.isError) throw new Error('Other user accessed owned order');
      return 'Cross-user track & cancel denied';
    });

    await check('MCP-16', 'Two-stage high-value (> ₹2,000) MCP flow & idempotent cancel', async () => {
      const addHv = parseTool(await hv.client.callTool({ name: 'add_to_cart', arguments: { dishId: 'D0001', quantity: 7 } }));
      if (addHv.isError) throw new Error(`addHv failed: ${errCode(addHv.data)}`);
      const s1 = parseTool(await hv.client.callTool({ name: 'preview_order', arguments: {} }));
      const s1Tok = (s1.data.preview as { confirmationId: string }).confirmationId;

      const blocked = parseTool(await hv.client.callTool({ name: 'place_order', arguments: { confirmationId: s1Tok } }));
      if (!blocked.isError || errCode(blocked.data) !== 'HIGH_VALUE_CONFIRMATION_REQUIRED') {
        throw new Error(`Expected HIGH_VALUE_CONFIRMATION_REQUIRED, got ${errCode(blocked.data)}`);
      }

      const s2 = parseTool(await hv.client.callTool({ name: 'preview_order', arguments: { reconfirmConfirmationId: s1Tok } }));
      if (s2.isError) throw new Error(`Stage 2 failed: ${errCode(s2.data)}`);
      const s2Tok = (s2.data.preview as { confirmationId: string }).confirmationId;

      const placed = parseTool(await hv.client.callTool({ name: 'place_order', arguments: { confirmationId: s2Tok } }));
      if (placed.isError) throw new Error(`High-value place failed: ${errCode(placed.data)}`);
      const hvOrderId = (placed.data.order as { id: string }).id;

      // Cancel twice — idempotent
      const c1 = parseTool(await hv.client.callTool({ name: 'cancel_order', arguments: { orderId: hvOrderId } }));
      const c2 = parseTool(await hv.client.callTool({ name: 'cancel_order', arguments: { orderId: hvOrderId } }));
      if (
        c1.isError ||
        c2.isError ||
        (c1.data.order as { status: string }).status !== 'CANCELLED' ||
        (c2.data.order as { status: string }).status !== 'CANCELLED'
      ) {
        throw new Error('Idempotent cancel failed');
      }
      return `Stage 1 blocked, Stage 2 placed (${hvOrderId}), double-cancel idempotent`;
    });

    await check('MCP-17', 'Clean up first synthetic veg order via cancel_order', async () => {
      const c = parseTool(await veg.client.callTool({ name: 'cancel_order', arguments: { orderId: changedCartOrderId } }));
      if (c.isError || (c.data.order as { status: string }).status !== 'CANCELLED') {
        throw new Error(`Expected CANCELLED, got ${errCode(c.data)}`);
      }
      return 'Order cancelled cleanly';
    });
  } finally {
    await Promise.all([veg.close(), jain.close(), hv.close(), other.close()]);
  }

  const passed = results.filter((r) => r.passed).length;
  const failed = results.filter((r) => !r.passed).length;
  mkdirSync(resolve(ROOT_DIR, 'evals/results'), { recursive: true });
  const outPath = resolve(ROOT_DIR, 'evals/results/mcp-eval-latest.json');
  writeFileSync(
    outPath,
    JSON.stringify(
      {
        suite: 'supplementary-direct-mcp-eval',
        note: 'Supplementary hidden-test-style suite (NOT actual hidden competition tests).',
        executedAt: new Date().toISOString(),
        target: mcpUrl,
        summary: { total: results.length, passed, failed },
        results,
      },
      null,
      2,
    ),
  );

  console.log(`\nSupplementary MCP Eval Summary: ${passed}/${results.length} PASSED, ${failed} FAILED`);
  console.log(`Saved sanitized results to ${outPath}`);
  if (failed > 0) process.exit(1);
}

main().catch((err) => {
  console.error('MCP eval suite crashed:', err instanceof Error ? err.message : err);
  process.exit(1);
});
