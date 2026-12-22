import type { PrismaClient } from '@prisma/client';
import type { AgentSseEvent } from '@twiggy/shared';
import { describe, expect, it, vi } from 'vitest';
import type { McpSessionClient } from '../src/agent/mcp-client.js';
import { classifyDeterministicAction } from '../src/agent/intent-guards.js';
import { createAgentService } from '../src/agent/service.js';
import type { AppEnv } from '../src/config/env.js';

const SECRET = 'phase51-test-secret-key-minimum-32-characters-long';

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

function makeInMemoryPrisma(initialConv: Record<string, unknown>, profileBudgetPaise = 50_000) {
  let state: Record<string, unknown> = { ...initialConv };
  const messages: Array<Record<string, unknown>> = [];

  const prisma = {
    profile: {
      findUnique: async ({ where }: { where: { userId: string } }) => ({
        userId: where.userId,
        diet: 'veg',
        allergens: ['peanut'],
        city: 'Bengaluru',
        defaultBudgetPaise: profileBudgetPaise,
      }),
    },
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
        return { ...state, messages };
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

describe('Phase 5.1 deterministic preview and active budget enforcement', () => {
  it('classifies unambiguous zero-LLM intents accurately and ignores ambiguous text', () => {
    expect(classifyDeterministicAction('Preview my order')).toBe('preview');
    expect(classifyDeterministicAction('checkout!')).toBe('preview');
    expect(classifyDeterministicAction('Check my current cart and total')).toBe('view_cart');
    expect(classifyDeterministicAction("what's in my cart?")).toBe('view_cart');
    expect(classifyDeterministicAction('Where is my order?')).toBe('track_order');
    expect(classifyDeterministicAction('Find spicy dosa under 300')).toBe('none');
    expect(classifyDeterministicAction('Add dosa and preview my order')).toBe('none');
  });

  it('executes preview in 1 MCP call with 0 LLM tokens and binds active ₹300 budget through place_order', async () => {
    const now = new Date('2026-12-22T15:00:00.000Z');
    const expiresAt = new Date(now.getTime() + 300_000).toISOString();
    const providerFactory = vi.fn(() => {
      throw new Error('LLM provider must NOT be invoked for deterministic preview');
    });

    const mockMcp: McpSessionClient = {
      listTools: vi.fn(async () => []),
      callTool: vi.fn(async (name: string, args: Record<string, unknown>) => {
        if (name === 'preview_order') {
          expect(args.budgetRupees).toBe(300);
          return {
            isError: false,
            data: {
              preview: {
                confirmationId: 'tok-300-preview-123456',
                cartVersion: 2,
                restaurant: { id: 'R001', name: 'Tiffin Express', city: 'Bengaluru', cuisine: 'South Indian' },
                items: [
                  {
                    dishId: 'D0001',
                    name: 'Masala Dosa',
                    vegType: 'veg',
                    jainFriendly: false,
                    spiceLevel: 2,
                    allergens: [],
                    unitPricePaise: 18000,
                    unitPriceRupees: 180,
                    quantity: 1,
                    lineTotalPaise: 18000,
                    lineTotalRupees: 180,
                    prepMinutes: 15,
                  },
                ],
                subtotalPaise: 18000,
                subtotalRupees: 180,
                deliveryFeePaise: 2900,
                deliveryFeeRupees: 29,
                totalPaise: 20900,
                totalRupees: 209,
                eta: { totalMinutes: 25 },
                expiresAt,
                requiresHighValueReconfirm: false,
                dietSnapshot: 'veg',
                allergensSnapshot: ['peanut'],
              },
            },
          };
        }
        if (name === 'place_order') {
          // Critical check: active ₹300 budget MUST be passed so fingerprint matches!
          expect(args.confirmationId).toBe('tok-300-preview-123456');
          expect(args.budgetRupees).toBe(300);
          return {
            isError: false,
            data: {
              order: {
                id: 'ord_300_ok',
                status: 'PLACED',
                totalRupees: 209,
                etaMinutes: 25,
                restaurant: { id: 'R001', name: 'Tiffin Express', city: 'Bengaluru', cuisine: 'South Indian' },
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
      id: 'conv_300',
      userId: 'usr_a',
      title: 'Under 300',
      confirmationState: 'CART_READY',
      activeDiet: 'veg',
      activeAllergens: ['peanut'],
      activeBudgetPaise: 30_000, // ₹300 chat budget (stricter than ₹500 profile default)
      stateVersion: 1,
      createdAt: now,
      updatedAt: now,
    }, 50_000);

    const service = createAgentService({
      env: ENV,
      prisma,
      clock: () => now,
      providerFactory,
      mcpClientFactory: async () => mockMcp,
    });

    // Natural-language "Preview my order" takes the deterministic zero-LLM fast path.
    const events: AgentSseEvent[] = [];
    await service.runChatTurn({
      userId: 'usr_a',
      bearerToken: 'tok',
      conversationId: 'conv_300',
      message: 'Preview my order',
      emit: (e) => events.push(e),
    });

    expect(providerFactory).not.toHaveBeenCalled();
    expect(mockMcp.callTool).toHaveBeenCalledTimes(1);
    expect(mockMcp.callTool).toHaveBeenCalledWith('preview_order', { budgetRupees: 300 });
    expect(getState().confirmationState).toBe('AWAITING_CONFIRMATION');

    const doneEvent = events.find((e) => e.type === 'done');
    expect(doneEvent?.type === 'done' && doneEvent.usage?.totalTokens).toBe(0);

    // Raw confirmation token must NEVER leak into SSE events.
    expect(JSON.stringify(events)).not.toContain('tok-300-preview-123456');

    // Confirming passes budgetRupees=300 to place_order so previewFingerprint matches.
    const confirmEvents: AgentSseEvent[] = [];
    const confirmRes = await service.handleConfirmationAction({
      userId: 'usr_a',
      conversationId: 'conv_300',
      action: 'confirm',
      expectedStateVersion: 2,
      expectedCartVersion: 2,
      bearerToken: 'tok',
      emit: (e) => confirmEvents.push(e),
    });
    expect(confirmRes.confirmationState).toBe('ORDER_PLACED');
    expect(confirmRes.order?.id).toBe('ord_300_ok');
    expect(mockMcp.callTool).toHaveBeenCalledTimes(2);
  });

  it('explains budget conflict without placing an order when cart exceeds active ₹300 limit', async () => {
    const now = new Date('2026-12-22T15:00:00.000Z');
    const mockMcp: McpSessionClient = {
      listTools: vi.fn(async () => []),
      callTool: vi.fn(async () => ({
        isError: true,
        data: {
          error: {
            code: 'BUDGET_EXCEEDED',
            message: 'Cart total ₹389 exceeds active budget ₹300.',
          },
        },
      })),
      close: vi.fn(async () => {}),
    };

    const { prisma, getState } = makeInMemoryPrisma({
      id: 'conv_conflict',
      userId: 'usr_a',
      title: 'Over budget',
      confirmationState: 'CART_READY',
      activeDiet: 'veg',
      activeAllergens: [],
      activeBudgetPaise: 30_000,
      stateVersion: 1,
      createdAt: now,
      updatedAt: now,
    }, 50_000);

    const service = createAgentService({
      env: ENV,
      prisma,
      clock: () => now,
      mcpClientFactory: async () => mockMcp,
    });

    const events: AgentSseEvent[] = [];
    await service.runDeterministicPreview({
      userId: 'usr_a',
      conversationId: 'conv_conflict',
      bearerToken: 'tok',
      emit: (e) => events.push(e),
    });

    expect(getState().confirmationState).toBe('CART_READY');
    const text = events
      .filter((e) => e.type === 'text_delta')
      .map((e) => (e.type === 'text_delta' ? e.delta : ''))
      .join('');
    expect(text).toMatch(/exceeds your active budget of \*\*₹300\*\*/i);
    expect(events.some((e) => e.type === 'order_placed')).toBe(false);
  });
});
