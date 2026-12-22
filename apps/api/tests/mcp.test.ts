import type { PrismaClient } from '@prisma/client';
import request from 'supertest';
import { describe, expect, it } from 'vitest';
import { createApp } from '../src/app.js';
import { signAccessToken } from '../src/auth/jwt.js';
import type { AppEnv } from '../src/config/env.js';

const TEST_SECRET = 'mcp-http-test-jwt-secret-minimum-32-characters-long';

const TEST_ENV: AppEnv = {
  NODE_ENV: 'test',
  PORT: 0,
  DATABASE_URL: 'postgresql://unused:unused@localhost:5432/unused',
  JWT_SECRET: TEST_SECRET,
  JWT_EXPIRES_IN: '1h',
  BCRYPT_ROUNDS: 6,
  corsOrigins: ['http://localhost:3000'],
  RATE_LIMIT_WINDOW_MS: 60_000,
  RATE_LIMIT_AUTH_MAX: 200,
  RATE_LIMIT_EVAL_TOKEN_MAX: 200,
  CONFIRMATION_TTL_SECONDS: 300,
  DELIVERY_SPEED_KMH: 25,
  SIM_ACCEPTED_AFTER_SECONDS: 15,
  SIM_PREPARING_AFTER_SECONDS: 45,
  SIM_OUT_FOR_DELIVERY_AFTER_SECONDS: 120,
  SIM_DELIVERED_AFTER_SECONDS: 240,
  LLM_PROVIDER: 'gemini',
  GEMINI_MODEL: 'gemini-3.5-flash-lite',
  AGENT_MAX_STEPS: 6,
  AGENT_MAX_TOOL_CALLS: 10,
  AGENT_TIMEOUT_MS: 45_000,
};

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

function createStubPrisma(): PrismaClient {
  return {
    $queryRaw: async () => [{ '?column?': 1 }],
    user: {
      findUnique: async ({ where }: { where: { id: string } }) =>
        where.id === 'usr_mcp_test' ? { id: 'usr_mcp_test', isEvalUser: true } : null,
    },
    profile: {
      findUnique: async () => null,
    },
  } as unknown as PrismaClient;
}

describe('MCP Streamable HTTP transport, auth, Origin & tool discovery', () => {
  const app = createApp({ env: TEST_ENV, prisma: createStubPrisma() });
  const validToken = signAccessToken(
    { userId: 'usr_mcp_test', isEvalUser: true },
    TEST_SECRET,
    '1h',
  );
  const expiredToken = signAccessToken(
    { userId: 'usr_mcp_test', isEvalUser: true },
    TEST_SECRET,
    '-10s',
  );

  it('rejects missing, invalid, and expired bearer tokens on /mcp with WWW-Authenticate', async () => {
    const missing = await request(app)
      .post('/mcp')
      .set('Accept', 'application/json, text/event-stream')
      .send({ jsonrpc: '2.0', id: 1, method: 'tools/list' });
    expect(missing.status).toBe(401);
    expect(missing.headers['www-authenticate']).toMatch(/Bearer/i);

    const invalid = await request(app)
      .post('/mcp')
      .set('Authorization', 'Bearer bad.jwt.token')
      .set('Accept', 'application/json, text/event-stream')
      .send({ jsonrpc: '2.0', id: 1, method: 'tools/list' });
    expect(invalid.status).toBe(401);
    expect(invalid.headers['www-authenticate']).toMatch(/Bearer/i);

    const expired = await request(app)
      .post('/mcp')
      .set('Authorization', `Bearer ${expiredToken}`)
      .set('Accept', 'application/json, text/event-stream')
      .send({ jsonrpc: '2.0', id: 1, method: 'tools/list' });
    expect(expired.status).toBe(401);
    expect(expired.body.error.code).toBe('TOKEN_EXPIRED');
  });

  it('blocks disallowed Origin headers against DNS rebinding and returns 405 for GET/DELETE', async () => {
    const badOrigin = await request(app)
      .post('/mcp')
      .set('Origin', 'https://attacker.example.com')
      .set('Authorization', `Bearer ${validToken}`)
      .send({ jsonrpc: '2.0', id: 1, method: 'tools/list' });
    expect(badOrigin.status).toBe(403);

    const getRes = await request(app)
      .get('/mcp')
      .set('Authorization', `Bearer ${validToken}`);
    expect(getRes.status).toBe(405);
    expect(getRes.headers.allow).toBe('POST');

    const delRes = await request(app)
      .delete('/mcp')
      .set('Authorization', `Bearer ${validToken}`);
    expect(delRes.status).toBe(405);
  });

  it('initializes over Streamable HTTP and exposes exactly the 8 mandatory tools without userId args', async () => {
    const initRes = await request(app)
      .post('/mcp')
      .set('Authorization', `Bearer ${validToken}`)
      .set('Accept', 'application/json, text/event-stream')
      .set('Content-Type', 'application/json')
      .send({
        jsonrpc: '2.0',
        id: 1,
        method: 'initialize',
        params: {
          protocolVersion: '2025-03-26',
          capabilities: {},
          clientInfo: { name: 'vitest-mcp-client', version: '1.0.0' },
        },
      });

    expect(initRes.status).toBe(200);
    expect(initRes.body.result.serverInfo.name).toBe('twiggy-genie-mcp');
    expect(initRes.body.result.capabilities.tools).toBeDefined();

    const listRes = await request(app)
      .post('/mcp')
      .set('Authorization', `Bearer ${validToken}`)
      .set('Accept', 'application/json, text/event-stream')
      .set('Content-Type', 'application/json')
      .send({
        jsonrpc: '2.0',
        id: 2,
        method: 'tools/list',
        params: {},
      });

    expect(listRes.status).toBe(200);
    const tools: Array<{
      name: string;
      inputSchema: { properties?: Record<string, unknown> };
      annotations?: Record<string, unknown>;
    }> = listRes.body.result.tools;
    expect(tools.map((t) => t.name).sort()).toEqual(EXPECTED_TOOLS);

    for (const tool of tools) {
      expect(tool.inputSchema.properties ?? {}).not.toHaveProperty('userId');
      expect(tool.inputSchema.properties ?? {}).not.toHaveProperty('highValueConfirmed');
      expect(tool.annotations).toBeDefined();
    }
  });

  it('returns structured MCP tool errors (isError=true) for invalid tool arguments', async () => {
    const badCall = await request(app)
      .post('/mcp')
      .set('Authorization', `Bearer ${validToken}`)
      .set('Accept', 'application/json, text/event-stream')
      .set('Content-Type', 'application/json')
      .send({
        jsonrpc: '2.0',
        id: 3,
        method: 'tools/call',
        params: {
          name: 'add_to_cart',
          arguments: { action: 'add', quantity: 0 },
        },
      });

    expect(badCall.status).toBe(200);
    expect(badCall.body.result.isError).toBe(true);
  });
});
