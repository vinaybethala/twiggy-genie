import type { PrismaClient } from '@prisma/client';
import type { AgentSseEvent } from '@twiggy/shared';
import { describe, expect, it, vi } from 'vitest';
import { encryptSecret } from '../src/agent/crypto.js';
import type { McpSessionClient } from '../src/agent/mcp-client.js';
import { createAgentService } from '../src/agent/service.js';
import type { AppEnv } from '../src/config/env.js';

const SECRET = 'state-machine-test-secret-key-minimum-32-characters';

const ENV: AppEnv = {
  NODE_ENV: 'test',
  PORT: 4000,
  DATABASE_URL: 'postgresql://unused:unused@localhost:5432/unused',
  JWT_SECRET: SECRET,
  JWT_EXPIRES_IN: '1h',
  BCRYPT_ROUNDS: 6,
  corsOrigins: ['http://localhost:3000'],
  RATE_LIMIT_WINDOW_MS: 60_000,
  RATE_LIMIT_AUTH_MAX: 60,
  RATE_LIMIT_EVAL_TOKEN_MAX: 120,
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

function makeInMemoryPrisma(initialConv: Record<string, unknown>) {
  let state: Record<string, unknown> = { ...initialConv };
  const messages: Array<Record<string, unknown>> = [];

  const prisma = {
    conversation: {
      findFirst: async ({ where }: { where: { id?: string; userId?: string } }) => {
        if (where.id === state.id && where.userId === state.userId) {
          return { ...state, messages };
        }
        return null;
      },
      updateMany: async ({
        where,
        data,
      }: {
        where: { id: string; userId: string; stateVersion?: number; confirmationState?: string };
        data: Record<string, unknown>;
      }) => {
        if (
          where.id !== state.id ||
          where.userId !== state.userId ||
          (where.stateVersion !== undefined && where.stateVersion !== state.stateVersion) ||
          (where.confirmationState !== undefined &&
            where.confirmationState !== state.confirmationState)
        ) {
          return { count: 0 };
        }
        const next: Record<string, unknown> = { ...state, ...data };
        if (
          typeof data.stateVersion === 'object' &&
          data.stateVersion !== null &&
          'increment' in data.stateVersion
        ) {
          next.stateVersion =
            Number(state.stateVersion) +
            Number((data.stateVersion as { increment: number }).increment);
        }
        state = next;
        return { count: 1 };
      },
      update: async ({ data }: { data: Record<string, unknown> }) => {
        const next: Record<string, unknown> = { ...state, ...data };
        if (
          typeof data.stateVersion === 'object' &&
          data.stateVersion !== null &&
          'increment' in data.stateVersion
        ) {
          next.stateVersion =
            Number(state.stateVersion) +
            Number((data.stateVersion as { increment: number }).increment);
        }
        state = next;
        return { ...state };
      },
    },
    message: {
      create: async ({ data }: { data: Record<string, unknown> }) => {
        messages.push(data);
        return data;
      },
    },
  } as unknown as PrismaClient;

  return { prisma, getState: () => state, messages };
}

describe('deterministic confirmation state machine (mocked MCP + zero LLM quota)', () => {
  const now = new Date('2026-12-22T15:00:00.000Z');
  const future = new Date(now.getTime() + 180_000);

  it('requires TWO distinct confirmations for high-value orders (> ₹2,000) and invokes real MCP Stage 2 + place_order', async () => {
    const mockMcp: McpSessionClient = {
      listTools: vi.fn(async () => []),
      callTool: vi.fn(async (name: string, args: Record<string, unknown>) => {
        if (name === 'preview_order' && args.reconfirmConfirmationId === 'stage1-tok') {
          return {
            isError: false,
            data: { preview: { confirmationId: 'stage2-tok' } },
          };
        }
        if (name === 'place_order' && args.confirmationId === 'stage2-tok') {
          return {
            isError: false,
            data: {
              order: {
                id: 'ord_hv_1',
                status: 'PLACED',
                totalRupees: 2401,
                etaMinutes: 28,
                restaurant: { id: 'R001', name: 'Chaat Hub 1', city: 'Bengaluru', cuisine: 'South Indian' },
                items: [],
                timeline: [],
              },
            },
          };
        }
        return { isError: true, data: { error: { code: 'UNEXPECTED', message: 'unexpected' } } };
      }),
      close: vi.fn(async () => {}),
    };

    const { prisma, getState } = makeInMemoryPrisma({
      id: 'conv_hv',
      userId: 'usr_a',
      title: 'Bulk order',
      confirmationState: 'AWAITING_CONFIRMATION',
      activeDiet: 'veg',
      activeAllergens: [],
      activeBudgetPaise: 500_000,
      pendingConfirmationEnc: encryptSecret('stage1-tok', SECRET),
      pendingPreviewJson: {
        cartVersion: 2,
        totalRupees: 2401,
        totalPaise: 240100,
        requiresHighValueReconfirm: true,
        restaurant: { id: 'R001', name: 'Chaat Hub 1', city: 'Bengaluru', cuisine: 'South Indian' },
        items: [],
        etaMinutes: 28,
        expiresAt: future.toISOString(),
      },
      pendingExpiresAt: future,
      pendingRequiresHighValue: true,
      pendingCartVersion: 2,
      stateVersion: 1,
      createdAt: now,
      updatedAt: now,
    });

    const service = createAgentService({
      env: ENV,
      prisma,
      clock: () => now,
      mcpClientFactory: async () => mockMcp,
    });

    // Cross-user confirm must fail.
    await expect(
      service.handleConfirmationAction({
        userId: 'usr_b',
        conversationId: 'conv_hv',
        action: 'confirm',
        bearerToken: 'tok',
        emit: () => {},
      }),
    ).rejects.toThrow(/not found/i);

    // Delayed/replayed confirm with stale expectedStateVersion MUST be rejected!
    await expect(
      service.handleConfirmationAction({
        userId: 'usr_a',
        conversationId: 'conv_hv',
        action: 'confirm',
        expectedStateVersion: 99,
        bearerToken: 'tok',
        emit: () => {},
      }),
    ).rejects.toThrow(/outdated/i);

    // Mismatched expectedCartVersion MUST be rejected!
    await expect(
      service.handleConfirmationAction({
        userId: 'usr_a',
        conversationId: 'conv_hv',
        action: 'confirm',
        expectedCartVersion: 1,
        bearerToken: 'tok',
        emit: () => {},
      }),
    ).rejects.toThrow(/cart version/i);

    // First approval moves to AWAITING_HIGH_VALUE_CONFIRMATION WITHOUT calling place_order!
    const events1: AgentSseEvent[] = [];
    const r1 = await service.handleConfirmationAction({
      userId: 'usr_a',
      conversationId: 'conv_hv',
      action: 'confirm',
      expectedStateVersion: 1,
      bearerToken: 'tok',
      emit: (e) => events1.push(e),
    });
    expect(r1.confirmationState).toBe('AWAITING_HIGH_VALUE_CONFIRMATION');
    expect(mockMcp.callTool).not.toHaveBeenCalled();
    expect(events1.some((e) => e.type === 'high_value_confirmation_required')).toBe(true);

    // Second distinct approval runs Stage 2 preview_order then place_order!
    const events2: AgentSseEvent[] = [];
    const r2 = await service.handleConfirmationAction({
      userId: 'usr_a',
      conversationId: 'conv_hv',
      action: 'confirm',
      expectedStateVersion: 2,
      bearerToken: 'tok',
      emit: (e) => events2.push(e),
    });
    expect(r2.confirmationState).toBe('ORDER_PLACED');
    expect(r2.order?.id).toBe('ord_hv_1');
    expect(mockMcp.callTool).toHaveBeenCalledTimes(2);
    expect(getState().pendingConfirmationEnc).toBeNull();

    // Repeated confirmation must be rejected (cannot place duplicate order).
    await expect(
      service.handleConfirmationAction({
        userId: 'usr_a',
        conversationId: 'conv_hv',
        action: 'confirm',
        bearerToken: 'tok',
        emit: () => {},
      }),
    ).rejects.toThrow(/No pending order confirmation/i);
  });

  it('rejects expired previews and handles cancel cleanly without calling place_order', async () => {
    const mockMcp: McpSessionClient = {
      listTools: vi.fn(async () => []),
      callTool: vi.fn(),
      close: vi.fn(async () => {}),
    };

    const expiredAt = new Date(now.getTime() - 10_000);
    const { prisma } = makeInMemoryPrisma({
      id: 'conv_exp',
      userId: 'usr_a',
      confirmationState: 'AWAITING_CONFIRMATION',
      pendingConfirmationEnc: encryptSecret('old-tok', SECRET),
      pendingExpiresAt: expiredAt,
      pendingRequiresHighValue: false,
      stateVersion: 1,
      createdAt: now,
      updatedAt: now,
    });

    const service = createAgentService({
      env: ENV,
      prisma,
      clock: () => now,
      mcpClientFactory: async () => mockMcp,
    });

    await expect(
      service.handleConfirmationAction({
        userId: 'usr_a',
        conversationId: 'conv_exp',
        action: 'confirm',
        bearerToken: 'tok',
        emit: () => {},
      }),
    ).rejects.toThrow(/expired/i);
    expect(mockMcp.callTool).not.toHaveBeenCalled();

    const { prisma: cancelPrisma, getState } = makeInMemoryPrisma({
      id: 'conv_cancel',
      userId: 'usr_a',
      confirmationState: 'AWAITING_CONFIRMATION',
      pendingConfirmationEnc: encryptSecret('tok-2', SECRET),
      pendingExpiresAt: future,
      pendingRequiresHighValue: false,
      stateVersion: 1,
      createdAt: now,
      updatedAt: now,
    });
    const cancelService = createAgentService({
      env: ENV,
      prisma: cancelPrisma,
      clock: () => now,
      mcpClientFactory: async () => mockMcp,
    });
    const cancelRes = await cancelService.handleConfirmationAction({
      userId: 'usr_a',
      conversationId: 'conv_cancel',
      action: 'cancel',
      bearerToken: 'tok',
      emit: () => {},
    });
    expect(cancelRes.confirmationState).toBe('CANCELLED');
    expect(getState().pendingConfirmationEnc).toBeNull();
    expect(mockMcp.callTool).not.toHaveBeenCalled();
  });
});
