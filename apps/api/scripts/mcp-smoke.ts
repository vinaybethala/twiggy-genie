import { Client } from '@modelcontextprotocol/sdk/client/index.js';
import { StreamableHTTPClientTransport } from '@modelcontextprotocol/sdk/client/streamableHttp.js';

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

function parseToolJson(raw: unknown): Record<string, unknown> {
  const result = raw as { content?: unknown[]; structuredContent?: Record<string, unknown> };
  if (result.structuredContent && typeof result.structuredContent === 'object') {
    return result.structuredContent;
  }
  const first = result.content?.[0] as { type?: string; text?: string } | undefined;
  if (first?.type === 'text' && typeof first.text === 'string') {
    return JSON.parse(first.text) as Record<string, unknown>;
  }
  throw new Error('MCP tool response did not contain structuredContent or JSON text content');
}

async function main(): Promise<void> {
  const baseUrl = (process.env.MCP_TEST_BASE_URL ?? 'http://localhost:4000').replace(/\/$/, '');
  const mcpUrl = new URL(`${baseUrl}/mcp`);

  console.log(`1. Obtaining isolated eval token from ${baseUrl}/api/eval/token ...`);
  const tokenRes = await fetch(`${baseUrl}/api/eval/token`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({
      diet: 'veg',
      allergens: ['peanut'],
      city: 'Bengaluru',
      budget: 500,
    }),
  });
  if (!tokenRes.ok) {
    throw new Error(`POST /api/eval/token failed with HTTP ${tokenRes.status}`);
  }
  const { token } = (await tokenRes.json()) as { token?: string };
  if (!token) {
    throw new Error('POST /api/eval/token did not return a token');
  }

  console.log(`2. Connecting official MCP Client to ${mcpUrl.toString()} (token redacted) ...`);
  const transport = new StreamableHTTPClientTransport(mcpUrl, {
    requestInit: {
      headers: {
        Authorization: `Bearer ${token}`,
      },
    },
  });

  const client = new Client({
    name: 'twiggy-genie-smoke-client',
    version: '0.3.0',
  });

  try {
    await client.connect(transport);
    console.log('3. MCP initialized successfully.');

    const listResult = await client.listTools();
    const discovered = listResult.tools.map((t) => t.name).sort();
    console.log(`4. tools/list discovered ${discovered.length} tools: ${discovered.join(', ')}`);
    if (JSON.stringify(discovered) !== JSON.stringify(EXPECTED_TOOLS)) {
      throw new Error(`Expected tools [${EXPECTED_TOOLS.join(', ')}], got [${discovered.join(', ')}]`);
    }

    const searchRes = await client.callTool({
      name: 'search_restaurants',
      arguments: { maxPriceRupees: 400, limit: 5 },
    });
    if (searchRes.isError) throw new Error(`search_restaurants failed: ${JSON.stringify(searchRes.content)}`);
    const searchData = parseToolJson(searchRes) as {
      results: Array<{ id: string; name: string; description?: string }>;
    };
    const firstRestaurant = searchData.results[0];
    if (!firstRestaurant) throw new Error('No open safe restaurants found in Bengaluru');
    if ('description' in firstRestaurant) {
      throw new Error('Security check failed: restaurant description leaked in search_restaurants');
    }
    console.log(`5. search_restaurants returned ${searchData.results.length} restaurants (first: ${firstRestaurant.id} ${firstRestaurant.name}).`);

    const menuRes = await client.callTool({
      name: 'get_menu',
      arguments: { restaurantId: firstRestaurant.id, maxPriceRupees: 400, limit: 5 },
    });
    if (menuRes.isError) throw new Error(`get_menu failed: ${JSON.stringify(menuRes.content)}`);
    const menuData = parseToolJson(menuRes) as {
      dishes: Array<{ id: string; name: string; priceRupees: number }>;
    };
    const firstDish = menuData.dishes[0];
    if (!firstDish) throw new Error(`No safe dishes under ₹400 at ${firstRestaurant.id}`);
    console.log(`6. get_menu returned safe dish ${firstDish.id} (${firstDish.name}, ₹${firstDish.priceRupees}).`);

    const addRes = await client.callTool({
      name: 'add_to_cart',
      arguments: { dishId: firstDish.id, quantity: 1 },
    });
    if (addRes.isError) throw new Error(`add_to_cart failed: ${JSON.stringify(addRes.content)}`);
    console.log(`7. add_to_cart succeeded for ${firstDish.id}.`);

    const cartRes = await client.callTool({ name: 'view_cart', arguments: {} });
    if (cartRes.isError) throw new Error(`view_cart failed: ${JSON.stringify(cartRes.content)}`);
    const cartData = parseToolJson(cartRes) as { cart: { totalRupees: number; version: number } };
    console.log(`8. view_cart succeeded (total: ₹${cartData.cart.totalRupees}, version: ${cartData.cart.version}).`);

    const previewRes = await client.callTool({ name: 'preview_order', arguments: {} });
    if (previewRes.isError) throw new Error(`preview_order failed: ${JSON.stringify(previewRes.content)}`);
    const previewData = parseToolJson(previewRes) as {
      preview: { confirmationId: string; totalRupees: number; eta: { totalMinutes: number } };
    };
    console.log(
      `9. preview_order succeeded (confirmationId redacted, total: ₹${previewData.preview.totalRupees}, simulated ETA: ${previewData.preview.eta.totalMinutes} min).`,
    );

    const placeRes = await client.callTool({
      name: 'place_order',
      arguments: { confirmationId: previewData.preview.confirmationId },
    });
    if (placeRes.isError) throw new Error(`place_order failed: ${JSON.stringify(placeRes.content)}`);
    const placeData = parseToolJson(placeRes) as { order: { id: string; status: string } };
    console.log(`10. place_order succeeded (orderId: ${placeData.order.id}, status: ${placeData.order.status}).`);

    const trackRes = await client.callTool({
      name: 'track_order',
      arguments: { orderId: placeData.order.id },
    });
    if (trackRes.isError) throw new Error(`track_order failed: ${JSON.stringify(trackRes.content)}`);
    const trackData = parseToolJson(trackRes) as { order: { status: string; timeline: unknown[] } };
    console.log(`11. track_order succeeded (status: ${trackData.order.status}, timeline steps: ${trackData.order.timeline.length}).`);

    const cancelRes = await client.callTool({
      name: 'cancel_order',
      arguments: { orderId: placeData.order.id },
    });
    if (cancelRes.isError) throw new Error(`cancel_order failed: ${JSON.stringify(cancelRes.content)}`);
    const cancelData = parseToolJson(cancelRes) as { order: { status: string } };
    console.log(`12. cancel_order succeeded (status: ${cancelData.order.status}).`);

    console.log('\nMCP smoke test PASSED (all 12 steps verified end-to-end).');
  } finally {
    await transport.close().catch(() => {});
  }
}

main().catch((err) => {
  console.error('MCP smoke test FAILED:', err instanceof Error ? err.message : err);
  process.exit(1);
});
