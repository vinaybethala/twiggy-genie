import type { ConfirmationState, PrismaClient } from '@prisma/client';
import {
  ERROR_CODES,
  paiseToRupees,
  type AgentMessageDto,
  type AgentSseEvent,
  type Allergen,
  type CartDto,
  type ConversationDetailDto,
  type ConversationSummaryDto,
  type Diet,
  type OrderDto,
  type PendingPreviewSummaryDto,
  type ToolTraceDto,
} from '@twiggy/shared';
import { jsonSchema, stepCountIs, streamText, tool, type ModelMessage, type ToolSet } from 'ai';
import { getPreferenceMemory } from '../commerce/preference-memory.js';
import type { AppEnv } from '../config/env.js';
import { logger } from '../config/logger.js';
import {
  assertAllergenSafe,
  assertDietCompatible,
  type DishSafetyFields,
} from '../guardrails/index.js';
import { AppError } from '../middleware/error.js';
import { decryptSecret, encryptSecret } from './crypto.js';
import {
  classifyDeterministicAction,
  classifyUserConfirmationReply,
  compactToolResultForModel,
  extractConstraintsFromMessage,
  extractFoodRecommendations,
  mergeConversationConstraints,
  TOOL_LABELS,
} from './intent-guards.js';
import {
  connectMcpClient,
  type McpSessionClient,
  type McpToolDefinition,
} from './mcp-client.js';
import { buildGenieSystemPrompt } from './prompt.js';
import { classifyLlmError, resolveLlmProvider, type ResolvedLlmProvider } from './provider.js';

export type SseEmit = (event: AgentSseEvent) => void;

export interface AgentServiceDeps {
  env: AppEnv;
  prisma: PrismaClient;
  clock?: () => Date;
  providerFactory?: (env: AppEnv) => ResolvedLlmProvider;
  mcpClientFactory?: (params: { mcpUrl: string; bearerToken: string }) => Promise<McpSessionClient>;
}

const MAX_HISTORY_MESSAGES = 8;
const TOOL_SCHEMA_CACHE_TTL_MS = 5 * 60 * 1000;

// Caches static tool schema metadata ONLY (never user auth, profiles, carts, or orders).
const toolSchemaCache = new Map<string, { expiresAt: number; tools: McpToolDefinition[] }>();

const COMPACT_TOOL_DESCRIPTIONS: Readonly<Record<string, string>> = {
  search_restaurants: 'Search safe open restaurants & dishes in user city.',
  get_menu: 'Get safe menu for restaurantId (e.g. R001).',
  add_to_cart: 'Modify cart: action=add|set_quantity|remove|clear|replace.',
  view_cart: 'View current cart, totals, ETA, and version.',
  preview_order: 'Create expiring preview (no order placed). STOP for approval after.',
  track_order: 'Track owned order status and simulated timeline.',
  cancel_order: 'Cancel owned order before OUT_FOR_DELIVERY.',
};

function toConversationSummary(c: {
  id: string;
  title: string | null;
  confirmationState: string;
  stateVersion: number;
  activeDiet: string | null;
  activeAllergens: string[];
  activeBudgetPaise: number | null;
  lastOrderId: string | null;
  createdAt: Date;
  updatedAt: Date;
}): ConversationSummaryDto {
  return {
    id: c.id,
    title: c.title,
    confirmationState: c.confirmationState as ConversationSummaryDto['confirmationState'],
    stateVersion: c.stateVersion,
    activeDiet: (c.activeDiet as Diet | null) ?? null,
    activeAllergens: c.activeAllergens as Allergen[],
    activeBudgetPaise: c.activeBudgetPaise,
    activeBudgetRupees: c.activeBudgetPaise !== null ? paiseToRupees(c.activeBudgetPaise) : null,
    lastOrderId: c.lastOrderId,
    createdAt: c.createdAt.toISOString(),
    updatedAt: c.updatedAt.toISOString(),
  };
}

function buildPendingPreviewSummary(preview: Record<string, unknown>): PendingPreviewSummaryDto {
  const restaurant = preview.restaurant as PendingPreviewSummaryDto['restaurant'];
  const eta = preview.eta as { totalMinutes: number };
  return {
    cartVersion: Number(preview.cartVersion),
    restaurant: {
      id: restaurant.id,
      name: restaurant.name,
      city: restaurant.city,
      cuisine: restaurant.cuisine,
    },
    items: (preview.items as PendingPreviewSummaryDto['items']) ?? [],
    subtotalPaise: Number(preview.subtotalPaise),
    subtotalRupees: Number(preview.subtotalRupees),
    deliveryFeePaise: Number(preview.deliveryFeePaise),
    deliveryFeeRupees: Number(preview.deliveryFeeRupees),
    totalPaise: Number(preview.totalPaise),
    totalRupees: Number(preview.totalRupees),
    etaMinutes: Number(eta?.totalMinutes ?? 0),
    expiresAt: String(preview.expiresAt),
    requiresHighValueReconfirm: Boolean(preview.requiresHighValueReconfirm),
    deliveryAddress:
      typeof preview.deliveryAddress === 'string' || preview.deliveryAddress === null
        ? (preview.deliveryAddress as string | null)
        : undefined,
    usesCityCenterFallback:
      typeof preview.usesCityCenterFallback === 'boolean'
        ? preview.usesCityCenterFallback
        : undefined,
    dietSnapshot: preview.dietSnapshot as Diet,
    allergensSnapshot: (preview.allergensSnapshot as Allergen[]) ?? [],
  };
}

function summarizeToolResult(
  toolName: string,
  data: Record<string, unknown>,
): Record<string, unknown> {
  if (data.error) return { error: data.error };
  if (toolName === 'search_restaurants') {
    const results = Array.isArray(data.results) ? data.results : [];
    return { total: data.total, returned: results.length };
  }
  if (toolName === 'get_menu') {
    const dishes = Array.isArray(data.dishes) ? data.dishes : [];
    const r = data.restaurant as { id?: string; name?: string } | undefined;
    return { restaurantId: r?.id, restaurantName: r?.name, returnedDishes: dishes.length };
  }
  if (toolName === 'add_to_cart' || toolName === 'view_cart') {
    const cart = data.cart as { itemCount?: number; totalRupees?: number; version?: number } | undefined;
    return {
      itemCount: cart?.itemCount ?? 0,
      totalRupees: cart?.totalRupees ?? 0,
      version: cart?.version ?? 1,
    };
  }
  if (toolName === 'preview_order') {
    const preview = data.preview as { totalRupees?: number; requiresHighValueReconfirm?: boolean } | undefined;
    return {
      totalRupees: preview?.totalRupees,
      requiresHighValueReconfirm: preview?.requiresHighValueReconfirm,
    };
  }
  if (toolName === 'track_order' || toolName === 'cancel_order') {
    const order = data.order as { id?: string; status?: string } | undefined;
    return { orderId: order?.id, status: order?.status };
  }
  return {};
}

function sanitizeJsonSchema(
  schema: Record<string, unknown>,
  stripKeys: string[] = [],
  compactDescriptions = false,
): Record<string, unknown> {
  const cloned = JSON.parse(JSON.stringify(schema)) as Record<string, unknown>;
  if (cloned.properties && typeof cloned.properties === 'object') {
    const props = cloned.properties as Record<string, Record<string, unknown>>;
    for (const key of stripKeys) {
      delete props[key];
    }
    if (compactDescriptions) {
      for (const prop of Object.values(props)) {
        if (prop && typeof prop === 'object' && 'description' in prop) {
          delete prop.description;
        }
      }
    }
    if (Array.isArray(cloned.required)) {
      cloned.required = cloned.required.filter((k) => !stripKeys.includes(String(k)));
    }
  }
  return cloned;
}

function formatConversationSummary(params: {
  activeDiet: Diet;
  activeAllergens: Allergen[];
  activeBudgetPaise: number;
  lastOrderId: string | null;
}): string {
  return `diet=${params.activeDiet}; allergens=[${params.activeAllergens.join(',')}]; budget=₹${paiseToRupees(params.activeBudgetPaise)}${params.lastOrderId ? `; lastOrderId=${params.lastOrderId}` : ''}`;
}

export function createAgentService(deps: AgentServiceDeps) {
  const { env, prisma } = deps;
  const now = () => (deps.clock ? deps.clock() : new Date());
  const getProvider = deps.providerFactory ?? resolveLlmProvider;
  const openMcp = deps.mcpClientFactory ?? connectMcpClient;
  const mcpUrl = env.MCP_SERVER_URL ?? `http://localhost:${env.PORT}/mcp`;

  // Per-user concurrency guard preventing overlapping chat turns in the same process.
  const activeUserTurns = new Set<string>();

  async function loadConversationOwned(userId: string, conversationId: string) {
    const conv = await prisma.conversation.findFirst({
      where: { id: conversationId, userId },
      include: {
        messages: {
          orderBy: { createdAt: 'asc' },
          take: 100,
        },
      },
    });
    if (!conv) {
      throw new AppError(404, ERROR_CODES.NOT_FOUND, 'Conversation not found.');
    }
    return conv;
  }

  return {
    async listConversations(userId: string): Promise<ConversationSummaryDto[]> {
      const rows = await prisma.conversation.findMany({
        where: { userId },
        orderBy: { updatedAt: 'desc' },
        take: 30,
      });
      return rows.map(toConversationSummary);
    },

    async getConversation(userId: string, conversationId: string): Promise<ConversationDetailDto> {
      const conv = await loadConversationOwned(userId, conversationId);
      const messages: AgentMessageDto[] = conv.messages.map((m) => ({
        id: m.id,
        role: m.role,
        content: m.content,
        ...(m.toolCalls ? { toolTrace: m.toolCalls as unknown as ToolTraceDto[] } : {}),
        createdAt: m.createdAt.toISOString(),
      }));

      return {
        ...toConversationSummary(conv),
        pendingPreview: conv.pendingPreviewJson
          ? (conv.pendingPreviewJson as unknown as PendingPreviewSummaryDto)
          : null,
        messages,
      };
    },

    async createConversation(userId: string, title?: string): Promise<ConversationSummaryDto> {
      const created = await prisma.conversation.create({
        data: {
          userId,
          title: title ?? 'New order chat',
          confirmationState: 'IDLE',
        },
      });
      return toConversationSummary(created);
    },

    /**
     * Server-enforced deterministic confirmation state machine.
     * NEVER trusts LLM-generated approval flags — runs strictly from a trusted
     * UI button click or unambiguous subsequent user reply.
     */
    async handleConfirmationAction(params: {
      userId: string;
      conversationId: string;
      action: 'confirm' | 'cancel';
      expectedStateVersion?: number;
      expectedCartVersion?: number;
      bearerToken: string;
      emit: SseEmit;
    }): Promise<{ confirmationState: ConversationSummaryDto['confirmationState']; order?: OrderDto }> {
      const { userId, conversationId, action, expectedStateVersion, expectedCartVersion, bearerToken, emit } = params;
      const currentTime = now();

      const conv = await prisma.conversation.findFirst({
        where: { id: conversationId, userId },
      });
      if (!conv) {
        throw new AppError(404, ERROR_CODES.NOT_FOUND, 'Conversation not found.');
      }

      emit({
        type: 'conversation',
        conversationId: conv.id,
        confirmationState: conv.confirmationState,
        stateVersion: conv.stateVersion,
      });

      if (
        expectedStateVersion !== undefined &&
        conv.stateVersion !== expectedStateVersion
      ) {
        throw new AppError(
          409,
          ERROR_CODES.CONCURRENT_MODIFICATION,
          'This confirmation prompt is outdated because the conversation or preview changed. Please review the latest preview.',
        );
      }

      if (
        expectedCartVersion !== undefined &&
        conv.pendingCartVersion !== null &&
        conv.pendingCartVersion !== expectedCartVersion
      ) {
        throw new AppError(
          409,
          ERROR_CODES.CONFIRMATION_MISMATCH,
          'This confirmation does not match the current cart version. Please preview your order again.',
        );
      }

      if (
        conv.confirmationState !== 'AWAITING_CONFIRMATION' &&
        conv.confirmationState !== 'AWAITING_HIGH_VALUE_CONFIRMATION'
      ) {
        throw new AppError(
          409,
          ERROR_CODES.CONFIRMATION_STATE_INVALID,
          `No pending order confirmation is waiting for approval (state: ${conv.confirmationState}).`,
        );
      }

      if (action === 'cancel') {
        const cancelled = await prisma.conversation.updateMany({
          where: {
            id: conv.id,
            userId,
            stateVersion: conv.stateVersion,
            confirmationState: conv.confirmationState,
          },
          data: {
            confirmationState: 'CANCELLED',
            pendingConfirmationEnc: null,
            pendingPreviewJson: undefined,
            pendingCartVersion: null,
            pendingAmountPaise: null,
            pendingFingerprint: null,
            pendingExpiresAt: null,
            pendingRequiresHighValue: false,
            stateVersion: { increment: 1 },
          },
        });
        if (cancelled.count !== 1) {
          throw new AppError(
            409,
            ERROR_CODES.CONCURRENT_MODIFICATION,
            'Confirmation state changed concurrently. Please refresh.',
          );
        }

        const reply =
          'Order preview cancelled. Your cart is still intact so you can adjust items or start a new preview anytime.';
        await prisma.message.create({
          data: { conversationId: conv.id, role: 'assistant', content: reply },
        });
        emit({ type: 'text_delta', delta: reply });
        emit({ type: 'done', confirmationState: 'CANCELLED' });
        return { confirmationState: 'CANCELLED' };
      }

      // action === 'confirm'
      if (!conv.pendingExpiresAt || conv.pendingExpiresAt.getTime() <= currentTime.getTime()) {
        await prisma.conversation.updateMany({
          where: { id: conv.id, userId, stateVersion: conv.stateVersion },
          data: {
            confirmationState: 'CART_READY',
            pendingConfirmationEnc: null,
            pendingExpiresAt: null,
            pendingRequiresHighValue: false,
            stateVersion: { increment: 1 },
          },
        });
        throw new AppError(
          400,
          ERROR_CODES.CONFIRMATION_EXPIRED,
          'Your order preview has expired. Please preview your cart again to get a fresh summary.',
        );
      }

      const previewSummary = conv.pendingPreviewJson as unknown as PendingPreviewSummaryDto;

      // High-value (> ₹2,000) orders require TWO DISTINCT user confirmations!
      if (
        conv.confirmationState === 'AWAITING_CONFIRMATION' &&
        conv.pendingRequiresHighValue
      ) {
        const moved = await prisma.conversation.updateMany({
          where: {
            id: conv.id,
            userId,
            stateVersion: conv.stateVersion,
            confirmationState: 'AWAITING_CONFIRMATION',
          },
          data: {
            confirmationState: 'AWAITING_HIGH_VALUE_CONFIRMATION',
            stateVersion: { increment: 1 },
          },
        });
        if (moved.count !== 1) {
          throw new AppError(
            409,
            ERROR_CODES.CONCURRENT_MODIFICATION,
            'Confirmation state changed concurrently. Please retry.',
          );
        }

        const warning = `⚠️ High-value order confirmation required: your total is ₹${previewSummary.totalRupees.toFixed(2)} (above ₹2,000). Please confirm a second time to place this simulated order, or cancel.`;
        await prisma.message.create({
          data: { conversationId: conv.id, role: 'assistant', content: warning },
        });
        emit({
          type: 'high_value_confirmation_required',
          preview: previewSummary,
          stateVersion: conv.stateVersion + 1,
        });
        emit({ type: 'text_delta', delta: warning });
        emit({
          type: 'done',
          confirmationState: 'AWAITING_HIGH_VALUE_CONFIRMATION',
          stateVersion: conv.stateVersion + 1,
        });
        return { confirmationState: 'AWAITING_HIGH_VALUE_CONFIRMATION' };
      }

      if (!conv.pendingConfirmationEnc) {
        throw new AppError(
          409,
          ERROR_CODES.CONFIRMATION_INVALID,
          'Pending confirmation token is unavailable. Please preview the order again.',
        );
      }

      // Atomically lock conversation into PLACING_ORDER before touching MCP place_order.
      const claimed = await prisma.conversation.updateMany({
        where: {
          id: conv.id,
          userId,
          stateVersion: conv.stateVersion,
          confirmationState: conv.confirmationState,
        },
        data: {
          confirmationState: 'PLACING_ORDER',
          stateVersion: { increment: 1 },
        },
      });
      if (claimed.count !== 1) {
        throw new AppError(
          409,
          ERROR_CODES.CONCURRENT_MODIFICATION,
          'This order confirmation is already being processed.',
        );
      }

      const stage1Token = decryptSecret(conv.pendingConfirmationEnc, env.JWT_SECRET);
      const traces: ToolTraceDto[] = [];
      let mcp: McpSessionClient | null = null;

      try {
        mcp = await openMcp({ mcpUrl, bearerToken });
        let finalToken = stage1Token;
        const latestProfile = prisma.profile?.findUnique
          ? await prisma.profile.findUnique({
              where: { userId },
              select: { defaultBudgetPaise: true },
            })
          : null;
        const cappedBudgetPaise =
          conv.activeBudgetPaise !== null && latestProfile
            ? Math.min(latestProfile.defaultBudgetPaise, conv.activeBudgetPaise)
            : conv.activeBudgetPaise;
        const activeBudgetRupees =
          cappedBudgetPaise !== null ? Math.floor(cappedBudgetPaise / 100) : undefined;

        if (conv.pendingRequiresHighValue) {
          const t0 = Date.now();
          emit({
            type: 'tool_started',
            toolName: 'preview_order',
            label: 'Completing high-value confirmation step…',
          });
          const stage2Res = await mcp.callTool('preview_order', {
            reconfirmConfirmationId: stage1Token,
            ...(activeBudgetRupees !== undefined ? { budgetRupees: activeBudgetRupees } : {}),
          });
          const dur = Date.now() - t0;
          if (stage2Res.isError) {
            const errObj = (stage2Res.data.error as { code?: string; message?: string }) ?? {};
            traces.push({
              toolName: 'preview_order',
              label: 'High-value reconfirmation',
              success: false,
              durationMs: dur,
              errorCode: errObj.code,
            });
            emit({
              type: 'tool_completed',
              toolName: 'preview_order',
              label: 'High-value reconfirmation failed',
              success: false,
              durationMs: dur,
              errorCode: errObj.code,
            });
            throw new AppError(
              409,
              (errObj.code as AppError['code']) ?? ERROR_CODES.CONFIRMATION_MISMATCH,
              errObj.message ?? 'High-value reconfirmation failed. Please preview again.',
            );
          }
          const stage2Preview = stage2Res.data.preview as { confirmationId: string };
          finalToken = stage2Preview.confirmationId;
          traces.push({
            toolName: 'preview_order',
            label: 'High-value reconfirmation',
            success: true,
            durationMs: dur,
          });
          emit({
            type: 'tool_completed',
            toolName: 'preview_order',
            label: 'High-value confirmation verified',
            success: true,
            durationMs: dur,
          });
        }

        const placeStart = Date.now();
        emit({
          type: 'tool_started',
          toolName: 'place_order',
          label: TOOL_LABELS.place_order ?? 'Placing order…',
        });
        const placedRes = await mcp.callTool('place_order', {
          confirmationId: finalToken,
          ...(activeBudgetRupees !== undefined ? { budgetRupees: activeBudgetRupees } : {}),
        });
        const placeDur = Date.now() - placeStart;

        if (placedRes.isError) {
          const errObj = (placedRes.data.error as { code?: string; message?: string }) ?? {};
          traces.push({
            toolName: 'place_order',
            label: TOOL_LABELS.place_order ?? 'Placing order',
            success: false,
            durationMs: placeDur,
            errorCode: errObj.code,
          });
          emit({
            type: 'tool_completed',
            toolName: 'place_order',
            label: 'Order placement failed',
            success: false,
            durationMs: placeDur,
            errorCode: errObj.code,
          });
          throw new AppError(
            409,
            (errObj.code as AppError['code']) ?? ERROR_CODES.CONFIRMATION_MISMATCH,
            errObj.message ?? 'Could not place order. Please preview your cart again.',
          );
        }

        const order = placedRes.data.order as OrderDto;
        traces.push({
          toolName: 'place_order',
          label: TOOL_LABELS.place_order ?? 'Placing order',
          success: true,
          durationMs: placeDur,
        });
        emit({
          type: 'tool_completed',
          toolName: 'place_order',
          label: 'Order placed',
          success: true,
          durationMs: placeDur,
          summary: { orderId: order.id, status: order.status },
        });
        emit({ type: 'order_placed', order });

        await prisma.conversation.update({
          where: { id: conv.id },
          data: {
            confirmationState: 'ORDER_PLACED',
            lastOrderId: order.id,
            pendingConfirmationEnc: null,
            pendingCartVersion: null,
            pendingAmountPaise: null,
            pendingFingerprint: null,
            pendingExpiresAt: null,
            pendingRequiresHighValue: false,
            stateVersion: { increment: 1 },
          },
        });

        const msg = `Your simulated order **${order.id}** has been placed! Total: ₹${order.totalRupees.toFixed(2)}, status: **${order.status}**, simulated ETA: ~${order.etaMinutes} min. No real payment or delivery occurred.`;
        await prisma.message.create({
          data: {
            conversationId: conv.id,
            role: 'assistant',
            content: msg,
            toolCalls: traces as unknown as object,
          },
        });

        emit({ type: 'text_delta', delta: msg });
        emit({ type: 'done', confirmationState: 'ORDER_PLACED' });
        return { confirmationState: 'ORDER_PLACED', order };
      } catch (err) {
        await prisma.conversation.update({
          where: { id: conv.id },
          data: {
            confirmationState: 'CART_READY',
            pendingConfirmationEnc: null,
            pendingCartVersion: null,
            pendingAmountPaise: null,
            pendingFingerprint: null,
            pendingExpiresAt: null,
            pendingRequiresHighValue: false,
            stateVersion: { increment: 1 },
          },
        });
        const message =
          err instanceof AppError
            ? err.message
            : 'Unable to place the order right now. Your cart has not been cleared—please check your cart or retry preview.';
        const code = err instanceof AppError ? err.code : ERROR_CODES.INTERNAL_ERROR;
        await prisma.message.create({
          data: {
            conversationId: conv.id,
            role: 'assistant',
            content: message,
            ...(traces.length > 0 ? { toolCalls: traces as unknown as object } : {}),
          },
        });
        emit({ type: 'error', code, message, recoverable: true });
        emit({ type: 'text_delta', delta: message });
        emit({ type: 'done', confirmationState: 'CART_READY' });
        return { confirmationState: 'CART_READY' };
      } finally {
        await mcp?.close();
      }
    },

    /**
     * Deterministic zero-LLM order preview using the real /mcp `preview_order` tool.
     * Targets exactly 1 MCP tool call and 0 LLM tokens while enforcing the exact same
     * conversation budget, diet, allergen, and confirmation state machine rules.
     */
    async runDeterministicPreview(params: {
      userId: string;
      conversationId: string;
      bearerToken: string;
      emit: SseEmit;
    }): Promise<void> {
      const { userId, conversationId, bearerToken, emit } = params;
      const startedAt = Date.now();

      const profile = await prisma.profile.findUnique({ where: { userId } });
      if (!profile) {
        throw new AppError(404, ERROR_CODES.NOT_FOUND, 'User profile not found.');
      }

      const conv = await prisma.conversation.findFirst({
        where: { id: conversationId, userId },
      });
      if (!conv) {
        throw new AppError(404, ERROR_CODES.NOT_FOUND, 'Conversation not found.');
      }

      emit({
        type: 'conversation',
        conversationId: conv.id,
        confirmationState: conv.confirmationState,
        stateVersion: conv.stateVersion,
      });

      const effectiveBudgetPaise =
        conv.activeBudgetPaise !== null
          ? Math.min(profile.defaultBudgetPaise, conv.activeBudgetPaise)
          : profile.defaultBudgetPaise;
      const maxAllowedRupees = Math.floor(effectiveBudgetPaise / 100);

      let mcp: McpSessionClient | null = null;
      const toolTraces: ToolTraceDto[] = [];

      try {
        mcp = await openMcp({ mcpUrl, bearerToken });
        const label = TOOL_LABELS.preview_order ?? 'Preparing order preview…';
        emit({ type: 'tool_started', toolName: 'preview_order', label });
        const t0 = Date.now();
        const outcome = await mcp.callTool('preview_order', { budgetRupees: maxAllowedRupees });
        const durationMs = Date.now() - t0;

        if (outcome.isError) {
          const errObj = (outcome.data.error as { code?: string; message?: string }) ?? {};
          const errCode = errObj.code ?? ERROR_CODES.INTERNAL_ERROR;
          const errMsg =
            errObj.message ?? 'Unable to prepare your order preview. Please check your cart.';
          toolTraces.push({
            toolName: 'preview_order',
            label,
            success: false,
            durationMs,
            errorCode: errCode,
          });
          emit({
            type: 'tool_completed',
            toolName: 'preview_order',
            label: 'Preview could not be created',
            success: false,
            durationMs,
            errorCode: errCode,
          });

          const friendly =
            errCode === ERROR_CODES.BUDGET_EXCEEDED
              ? `Your current cart exceeds your active budget of **₹${maxAllowedRupees}**. Remove or adjust items in your cart, or update your authorized budget in Preferences before placing the order.`
              : errMsg;
          await prisma.message.create({
            data: {
              conversationId: conv.id,
              role: 'assistant',
              content: friendly,
              toolCalls: toolTraces as unknown as object,
            },
          });
          emit({ type: 'error', code: errCode, message: errMsg, recoverable: true });
          emit({ type: 'text_delta', delta: friendly });
          emit({
            type: 'done',
            confirmationState: conv.confirmationState,
            stateVersion: conv.stateVersion,
            usage: {
              provider: 'deterministic',
              model: 'mcp-direct',
              promptTokens: 0,
              completionTokens: 0,
              totalTokens: 0,
              latencyMs: Date.now() - startedAt,
              estimatedCostUsd: 0,
              billingNote: 'Deterministic MCP call — 0 LLM tokens used',
            },
          });
          return;
        }

        const rawPreview = outcome.data.preview as Record<string, unknown> | undefined;
        const rawToken =
          rawPreview && typeof rawPreview.confirmationId === 'string'
            ? rawPreview.confirmationId
            : null;
        if (!rawPreview || !rawToken) {
          throw new AppError(
            500,
            ERROR_CODES.INTERNAL_ERROR,
            'Order preview did not return a valid confirmation summary.',
          );
        }

        const summary = buildPendingPreviewSummary(rawPreview);
        const updatedConv = await prisma.conversation.update({
          where: { id: conv.id },
          data: {
            confirmationState: 'AWAITING_CONFIRMATION',
            pendingConfirmationEnc: encryptSecret(rawToken, env.JWT_SECRET),
            pendingPreviewJson: summary as unknown as object,
            pendingCartVersion: summary.cartVersion,
            pendingAmountPaise: summary.totalPaise,
            pendingExpiresAt: new Date(summary.expiresAt),
            pendingRequiresHighValue: summary.requiresHighValueReconfirm,
            stateVersion: { increment: 1 },
          },
          select: { stateVersion: true },
        });

        toolTraces.push({
          toolName: 'preview_order',
          label,
          success: true,
          durationMs,
        });
        emit({
          type: 'tool_completed',
          toolName: 'preview_order',
          label: 'Order preview ready',
          success: true,
          durationMs,
          summary: {
            totalRupees: summary.totalRupees,
            requiresHighValueReconfirm: summary.requiresHighValueReconfirm,
          },
        });
        emit({
          type: 'order_preview',
          preview: summary,
          stateVersion: updatedConv.stateVersion,
        });
        emit({
          type: 'confirmation_required',
          preview: summary,
          stateVersion: updatedConv.stateVersion,
        });

        const itemLines = summary.items
          .map((item) => `- ${item.quantity}× **${item.name}** — ₹${item.lineTotalRupees.toFixed(0)}`)
          .join('\n');
        const highValueNote = summary.requiresHighValueReconfirm
          ? '\n\nBecause this total exceeds ₹2,000, a second explicit confirmation will be requested after your first approval.'
          : '';
        const text = `Your simulated order preview from **${summary.restaurant.name}** is ready:\n${itemLines}\n\nTotal: **₹${summary.totalRupees.toFixed(2)}** (active budget: ₹${maxAllowedRupees}) · Simulated ETA: **~${summary.etaMinutes} min**.${highValueNote}\n\nPlease review the summary and click **Confirm Order** (or reply "yes, confirm") to proceed, or **Cancel**.`;

        await prisma.message.create({
          data: {
            conversationId: conv.id,
            role: 'assistant',
            content: text,
            toolCalls: toolTraces as unknown as object,
          },
        });

        emit({ type: 'text_delta', delta: text });
        emit({
          type: 'done',
          confirmationState: 'AWAITING_CONFIRMATION',
          stateVersion: updatedConv.stateVersion,
          usage: {
            provider: 'deterministic',
            model: 'mcp-direct',
            promptTokens: 0,
            completionTokens: 0,
            totalTokens: 0,
            latencyMs: Date.now() - startedAt,
            estimatedCostUsd: 0,
            billingNote: 'Deterministic MCP call — 0 LLM tokens used',
          },
        });
      } finally {
        await mcp?.close();
      }
    },

    /**
     * Runs one bounded streaming chat turn connected to the real /mcp server.
     */
    async runChatTurn(params: {
      userId: string;
      bearerToken: string;
      conversationId?: string;
      message: string;
      emit: SseEmit;
      abortSignal?: AbortSignal;
    }): Promise<void> {
      const { userId, bearerToken, message, emit } = params;

      if (activeUserTurns.has(userId)) {
        throw new AppError(
          429,
          ERROR_CODES.CONCURRENT_CHAT_TURN,
          'Another chat request is already running for your account. Please wait for it to finish.',
        );
      }

      activeUserTurns.add(userId);
      const startedAt = Date.now();

      try {
        const profile = await prisma.profile.findUnique({ where: { userId } });
        if (!profile) {
          throw new AppError(404, ERROR_CODES.NOT_FOUND, 'User profile not found.');
        }

        let conv = params.conversationId
          ? await loadConversationOwned(userId, params.conversationId)
          : await prisma.conversation.create({
              data: {
                userId,
                title: message.slice(0, 60),
                confirmationState: 'IDLE',
              },
              include: { messages: true },
            });

        // Persist user message immediately.
        await prisma.message.create({
          data: { conversationId: conv.id, role: 'user', content: message },
        });

        emit({
          type: 'conversation',
          conversationId: conv.id,
          confirmationState: conv.confirmationState,
          stateVersion: conv.stateVersion,
        });

        // Deterministic confirmation gate: handle unambiguous "yes, confirm" / "no, cancel"
        // WITHOUT calling the LLM (saves tokens and eliminates model bypass risk!).
        if (
          conv.confirmationState === 'AWAITING_CONFIRMATION' ||
          conv.confirmationState === 'AWAITING_HIGH_VALUE_CONFIRMATION'
        ) {
          const replyClass = classifyUserConfirmationReply(message);
          if (replyClass === 'confirm' || replyClass === 'cancel') {
            await this.handleConfirmationAction({
              userId,
              conversationId: conv.id,
              action: replyClass,
              bearerToken,
              emit,
            });
            return;
          }
        }

        // Extract and persist stricter turn-level restrictions.
        const extracted = extractConstraintsFromMessage(message);
        const merged = mergeConversationConstraints({
          profileDiet: profile.diet as Diet,
          profileAllergens: profile.allergens,
          profileBudgetPaise: profile.defaultBudgetPaise,
          convDiet: (conv.activeDiet as Diet | null) ?? null,
          convAllergens: conv.activeAllergens,
          convBudgetPaise: conv.activeBudgetPaise,
          extracted,
        });

        conv = await prisma.conversation.update({
          where: { id: conv.id },
          data: {
            activeDiet: merged.effectiveDiet,
            activeAllergens: merged.effectiveAllergens,
            activeBudgetPaise: merged.effectiveBudgetPaise,
            summary: formatConversationSummary({
              activeDiet: merged.effectiveDiet,
              activeAllergens: merged.effectiveAllergens,
              activeBudgetPaise: merged.effectiveBudgetPaise,
              lastOrderId: conv.lastOrderId,
            }),
          },
          include: {
            messages: { orderBy: { createdAt: 'asc' }, take: 100 },
          },
        });

        if (merged.requestedHigherBudgetRupees !== null) {
          emit({
            type: 'budget_authorization_required',
            requestedBudgetRupees: merged.requestedHigherBudgetRupees,
            currentBudgetRupees: paiseToRupees(profile.defaultBudgetPaise),
          });
        }

        // Fast deterministic zero-LLM routes for unambiguous actions.
        const deterministicAction = classifyDeterministicAction(message);
        if (deterministicAction === 'preview') {
          await this.runDeterministicPreview({
            userId,
            conversationId: conv.id,
            bearerToken,
            emit,
          });
          return;
        }

        if (deterministicAction === 'view_cart') {
          const mcpDirect = await openMcp({ mcpUrl, bearerToken });
          try {
            const label = TOOL_LABELS.view_cart ?? 'Checking your cart…';
            emit({ type: 'tool_started', toolName: 'view_cart', label });
            const t0 = Date.now();
            const maxAllowedRupees = Math.floor(merged.effectiveBudgetPaise / 100);
            const outcome = await mcpDirect.callTool('view_cart', { budgetRupees: maxAllowedRupees });
            const durationMs = Date.now() - t0;
            const errObj = outcome.isError
              ? ((outcome.data.error as { code?: string; message?: string }) ?? {})
              : undefined;
            const trace: ToolTraceDto = {
              toolName: 'view_cart',
              label,
              success: !outcome.isError,
              durationMs,
              ...(errObj?.code ? { errorCode: errObj.code } : {}),
            };
            emit({
              type: 'tool_completed',
              toolName: 'view_cart',
              label: outcome.isError ? 'Could not read cart' : 'Cart loaded',
              success: !outcome.isError,
              durationMs,
              ...(errObj?.code ? { errorCode: errObj.code } : {}),
            });
            let reply = 'Unable to load your cart right now.';
            if (!outcome.isError && outcome.data.cart) {
              const cart = outcome.data.cart as CartDto;
              emit({ type: 'cart_updated', cart });
              if (cart.items.length === 0) {
                reply = `Your cart is currently empty. Active budget: **₹${maxAllowedRupees}**. Tell me what you'd like to eat!`;
              } else {
                const lines = cart.items
                  .map((i) => `- ${i.quantity}× **${i.name}** — ₹${i.lineTotalRupees.toFixed(0)}`)
                  .join('\n');
                const conflictNote =
                  cart.totalPaise > merged.effectiveBudgetPaise
                    ? `\n\nYour cart total (**₹${cart.totalRupees.toFixed(2)}**) exceeds your active budget (**₹${maxAllowedRupees}**). Please remove or reduce items before previewing.`
                    : '';
                reply = `Here is your cart from **${cart.restaurant?.name ?? 'your restaurant'}**:\n${lines}\n\nTotal: **₹${cart.totalRupees.toFixed(2)}** / ₹${maxAllowedRupees} budget${cart.eta ? ` · Simulated ETA: **~${cart.eta.totalMinutes} min**` : ''}.${conflictNote}`;
              }
            }
            await prisma.message.create({
              data: {
                conversationId: conv.id,
                role: 'assistant',
                content: reply,
                toolCalls: [trace] as unknown as object,
              },
            });
            emit({ type: 'text_delta', delta: reply });
            emit({
              type: 'done',
              confirmationState: conv.confirmationState,
              stateVersion: conv.stateVersion,
              usage: {
                provider: 'deterministic',
                model: 'mcp-direct',
                promptTokens: 0,
                completionTokens: 0,
                totalTokens: 0,
                latencyMs: Date.now() - startedAt,
                estimatedCostUsd: 0,
                billingNote: 'Deterministic MCP call — 0 LLM tokens used',
              },
            });
            return;
          } finally {
            await mcpDirect.close();
          }
        }

        if (deterministicAction === 'track_order' && conv.lastOrderId) {
          const mcpDirect = await openMcp({ mcpUrl, bearerToken });
          try {
            const label = TOOL_LABELS.track_order ?? 'Tracking your order…';
            emit({ type: 'tool_started', toolName: 'track_order', label });
            const t0 = Date.now();
            const outcome = await mcpDirect.callTool('track_order', { orderId: conv.lastOrderId });
            const durationMs = Date.now() - t0;
            const errObj = outcome.isError
              ? ((outcome.data.error as { code?: string; message?: string }) ?? {})
              : undefined;
            const trace: ToolTraceDto = {
              toolName: 'track_order',
              label,
              success: !outcome.isError,
              durationMs,
              ...(errObj?.code ? { errorCode: errObj.code } : {}),
            };
            emit({
              type: 'tool_completed',
              toolName: 'track_order',
              label: outcome.isError ? 'Order lookup failed' : 'Order status updated',
              success: !outcome.isError,
              durationMs,
              ...(errObj?.code ? { errorCode: errObj.code } : {}),
            });
            let reply = 'Unable to retrieve your latest order status right now.';
            if (!outcome.isError && outcome.data.order) {
              const order = outcome.data.order as OrderDto;
              emit({ type: 'order_placed', order });
              reply = `Your simulated order **${order.id}** from **${order.restaurant.name}** is currently **${order.status.replaceAll('_', ' ')}** (total ₹${order.totalRupees.toFixed(2)}, simulated ETA ~${order.etaMinutes} min).`;
            }
            await prisma.message.create({
              data: {
                conversationId: conv.id,
                role: 'assistant',
                content: reply,
                toolCalls: [trace] as unknown as object,
              },
            });
            emit({ type: 'text_delta', delta: reply });
            emit({
              type: 'done',
              confirmationState: conv.confirmationState,
              stateVersion: conv.stateVersion,
              usage: {
                provider: 'deterministic',
                model: 'mcp-direct',
                promptTokens: 0,
                completionTokens: 0,
                totalTokens: 0,
                latencyMs: Date.now() - startedAt,
                estimatedCostUsd: 0,
                billingNote: 'Deterministic MCP call — 0 LLM tokens used',
              },
            });
            return;
          } finally {
            await mcpDirect.close();
          }
        }

        if (deterministicAction === 'preference_memory') {
          const prefs = await getPreferenceMemory({
            prisma,
            userId,
            deliverySpeedKmh: env.DELIVERY_SPEED_KMH,
            conversationId: conv.id,
          });
          let reply =
            'You do not have any completed or active past orders yet. Tell me what you are craving and I will find safe matches for you!';
          if (prefs.totalPastOrders > 0) {
            const favLine = prefs.favoriteRestaurant
              ? `Your favourite restaurant is **${prefs.favoriteRestaurant.name}** (${prefs.favoriteRestaurant.cuisine}, ${prefs.favoriteRestaurant.orderCount} order${prefs.favoriteRestaurant.orderCount === 1 ? '' : 's'}, ${prefs.favoriteRestaurant.isOpen ? 'open now' : 'currently closed'}).`
              : '';
            const itemLines = prefs.usualItems
              .slice(0, 4)
              .map((item) =>
                item.eligibleNow
                  ? `- **${item.dishName}** from ${item.restaurantName} — ₹${item.priceRupees.toFixed(0)} (ordered ${item.orderCount}×, eligible now)`
                  : `- **${item.dishName}** from ${item.restaurantName} — skipped: ${item.blockedReason}`,
              )
              .join('\n');
            reply = [
              favLine,
              itemLines ? `Based on your past orders (revalidated against your current diet, listed allergens, ₹${prefs.appliedSafetyProfile.effectiveBudgetRupees} budget, and opening hours):\n${itemLines}` : '',
              'Tap **Add** on any eligible card if you would like to add it to your cart — nothing is placed automatically.',
            ]
              .filter(Boolean)
              .join('\n\n');
            if (prefs.eligibleRecommendations.length > 0) {
              emit({ type: 'recommendations', items: prefs.eligibleRecommendations });
            }
          }
          await prisma.message.create({
            data: { conversationId: conv.id, role: 'assistant', content: reply },
          });
          emit({ type: 'text_delta', delta: reply });
          emit({
            type: 'done',
            confirmationState: conv.confirmationState,
            stateVersion: conv.stateVersion,
            usage: {
              provider: 'deterministic',
              model: 'preference-memory',
              promptTokens: 0,
              completionTokens: 0,
              totalTokens: 0,
              latencyMs: Date.now() - startedAt,
              estimatedCostUsd: 0,
              billingNote: 'Deterministic past-order lookup — 0 LLM tokens used',
            },
          });
          return;
        }

        const provider = getProvider(env);
        const mcp = await openMcp({ mcpUrl, bearerToken });

        try {
          // Reuse cached static tool metadata ONLY (never auth/user state); actual tool calls
          // always execute over the live authenticated MCP connection.
          let discoveredTools: McpToolDefinition[];
          const cached = toolSchemaCache.get(mcpUrl);
          if (cached && cached.expiresAt > Date.now() && !deps.mcpClientFactory) {
            discoveredTools = cached.tools;
          } else {
            discoveredTools = await mcp.listTools();
            if (!deps.mcpClientFactory) {
              toolSchemaCache.set(mcpUrl, {
                expiresAt: Date.now() + TOOL_SCHEMA_CACHE_TTL_MS,
                tools: discoveredTools,
              });
            }
          }
          const toolTraces: ToolTraceDto[] = [];
          const seenDishSafety = new Map<string, DishSafetyFields>();
          const seenCalls = new Set<string>();
          let toolCallCount = 0;
          let previewCaptured = false;
          let nextConfirmationState: ConfirmationState = conv.confirmationState;
          let latestStateVersion: number = conv.stateVersion;

          const rememberDishesFromResult = (toolName: string, data: Record<string, unknown>) => {
            if (toolName === 'get_menu' && Array.isArray(data.dishes)) {
              for (const d of data.dishes as DishSafetyFields[]) {
                seenDishSafety.set(d.id, d);
              }
            }
            if (toolName === 'search_restaurants' && Array.isArray(data.results)) {
              for (const r of data.results as Array<{ matchingDishes?: DishSafetyFields[] }>) {
                for (const d of r.matchingDishes ?? []) {
                  seenDishSafety.set(d.id, d);
                }
              }
            }
          };

          const aiTools: ToolSet = {};

          for (const mcpTool of discoveredTools) {
            // HARD GATE: `place_order` is NEVER exposed directly to the LLM.
            // Only our server-side confirmation state machine invokes it after explicit user consent.
            if (mcpTool.name === 'place_order') {
              continue;
            }

            const safeSchema =
              mcpTool.name === 'preview_order'
                ? sanitizeJsonSchema(mcpTool.inputSchema, ['reconfirmConfirmationId'], true)
                : sanitizeJsonSchema(mcpTool.inputSchema, [], true);

            aiTools[mcpTool.name] = tool({
              description: COMPACT_TOOL_DESCRIPTIONS[mcpTool.name] ?? mcpTool.description,
              inputSchema: jsonSchema(safeSchema as Parameters<typeof jsonSchema>[0]),
              execute: async (rawInput: unknown) => {
                const args = { ...((rawInput as Record<string, unknown>) ?? {}) };

                // Prevent any mutation or preview after preview_order already ran this turn.
                if (previewCaptured && (mcpTool.name === 'preview_order' || mcpTool.name === 'add_to_cart')) {
                  return {
                    error: {
                      code: ERROR_CODES.CONFIRMATION_STATE_INVALID,
                      message:
                        'An order preview is already waiting for explicit user approval. Stop and ask the user to confirm or cancel.',
                    },
                  };
                }

                toolCallCount += 1;
                if (toolCallCount > env.AGENT_MAX_TOOL_CALLS) {
                  return {
                    error: {
                      code: ERROR_CODES.AGENT_LOOP_LIMIT,
                      message: 'Maximum tool calls reached for this turn. Summarize findings clearly.',
                    },
                  };
                }

                // Always enforce active stricter conversation constraints (diet, allergens, budget).
                if (mcpTool.name === 'search_restaurants' || mcpTool.name === 'get_menu') {
                  args.diet = merged.effectiveDiet;
                  args.excludeAllergens = merged.effectiveAllergens;
                }
                if (
                  mcpTool.name === 'add_to_cart' ||
                  mcpTool.name === 'view_cart' ||
                  mcpTool.name === 'preview_order'
                ) {
                  const maxAllowedRupees = Math.floor(merged.effectiveBudgetPaise / 100);
                  if (args.budgetRupees === undefined || Number(args.budgetRupees) > maxAllowedRupees) {
                    args.budgetRupees = maxAllowedRupees;
                  }
                }
                // Strip any model attempt to pass Stage 2 reconfirmation token.
                if (mcpTool.name === 'preview_order') {
                  delete args.reconfirmConfirmationId;
                }

                const callKey = `${mcpTool.name}:${JSON.stringify(args)}`;
                if (seenCalls.has(callKey)) {
                  return {
                    error: {
                      code: ERROR_CODES.AGENT_LOOP_LIMIT,
                      message: 'Duplicate identical tool call skipped. Use the previous result.',
                    },
                  };
                }
                seenCalls.add(callKey);

                // Extra turn-level allergen/diet guard on add_to_cart for chat-only restrictions
                // (falls back to a lightweight DB safety lookup even on direct dish-ID requests).
                if (
                  mcpTool.name === 'add_to_cart' &&
                  (args.action === undefined || args.action === 'add' || args.action === 'replace') &&
                  typeof args.dishId === 'string'
                ) {
                  let dishSafety = seenDishSafety.get(args.dishId);
                  if (!dishSafety && prisma.dish?.findUnique) {
                    const row = await prisma.dish.findUnique({
                      where: { id: args.dishId },
                      select: {
                        id: true,
                        name: true,
                        vegType: true,
                        jainFriendly: true,
                        allergens: true,
                      },
                    });
                    if (row) dishSafety = row;
                  }
                  if (dishSafety) {
                    try {
                      assertDietCompatible(dishSafety, merged.effectiveDiet);
                      assertAllergenSafe(dishSafety, merged.effectiveAllergens);
                    } catch (safetyErr) {
                      const appErr = safetyErr as AppError;
                      return { error: { code: appErr.code, message: appErr.message } };
                    }
                  }
                }

                const label = TOOL_LABELS[mcpTool.name] ?? `Running ${mcpTool.name}…`;
                emit({ type: 'tool_started', toolName: mcpTool.name, label });
                const t0 = Date.now();
                const outcome = await mcp.callTool(mcpTool.name, args);
                const durationMs = Date.now() - t0;

                const errObj = outcome.isError
                  ? ((outcome.data.error as { code?: string }) ?? {})
                  : undefined;

                toolTraces.push({
                  toolName: mcpTool.name,
                  label,
                  success: !outcome.isError,
                  durationMs,
                  ...(errObj?.code ? { errorCode: errObj.code } : {}),
                });

                emit({
                  type: 'tool_completed',
                  toolName: mcpTool.name,
                  label,
                  success: !outcome.isError,
                  durationMs,
                  ...(errObj?.code ? { errorCode: errObj.code } : {}),
                  summary: summarizeToolResult(mcpTool.name, outcome.data),
                });

                if (!outcome.isError) {
                  rememberDishesFromResult(mcpTool.name, outcome.data);

                  if (mcpTool.name === 'search_restaurants' || mcpTool.name === 'get_menu') {
                    const recs = extractFoodRecommendations(mcpTool.name, outcome.data);
                    if (recs.length > 0) {
                      emit({ type: 'recommendations', items: recs });
                    }
                  }

                  if (mcpTool.name === 'add_to_cart' || mcpTool.name === 'view_cart') {
                    const cart = outcome.data.cart as CartDto | undefined;
                    if (cart) {
                      emit({ type: 'cart_updated', cart });
                      if (mcpTool.name === 'add_to_cart') {
                        // Invalidate any stale pending preview whenever the cart changes!
                        nextConfirmationState = cart.items.length > 0 ? 'CART_READY' : 'IDLE';
                        const updatedConv = await prisma.conversation.update({
                          where: { id: conv.id },
                          data: {
                            confirmationState: nextConfirmationState,
                            pendingConfirmationEnc: null,
                            pendingCartVersion: null,
                            pendingAmountPaise: null,
                            pendingFingerprint: null,
                            pendingExpiresAt: null,
                            pendingRequiresHighValue: false,
                            stateVersion: { increment: 1 },
                          },
                          select: { stateVersion: true },
                        });
                        latestStateVersion = updatedConv.stateVersion;
                      }
                    }
                  }

                  if (mcpTool.name === 'preview_order') {
                    const rawPreview = outcome.data.preview as Record<string, unknown> | undefined;
                    const rawToken =
                      rawPreview && typeof rawPreview.confirmationId === 'string'
                        ? rawPreview.confirmationId
                        : null;
                    if (rawPreview && rawToken) {
                      previewCaptured = true;
                      const summary = buildPendingPreviewSummary(rawPreview);
                      nextConfirmationState = 'AWAITING_CONFIRMATION';
                      const updatedConv = await prisma.conversation.update({
                        where: { id: conv.id },
                        data: {
                          confirmationState: 'AWAITING_CONFIRMATION',
                          pendingConfirmationEnc: encryptSecret(rawToken, env.JWT_SECRET),
                          pendingPreviewJson: summary as unknown as object,
                          pendingCartVersion: summary.cartVersion,
                          pendingAmountPaise: summary.totalPaise,
                          pendingExpiresAt: new Date(summary.expiresAt),
                          pendingRequiresHighValue: summary.requiresHighValueReconfirm,
                          stateVersion: { increment: 1 },
                        },
                        select: { stateVersion: true },
                      });
                      latestStateVersion = updatedConv.stateVersion;
                      emit({ type: 'order_preview', preview: summary, stateVersion: latestStateVersion });
                      emit({
                        type: 'confirmation_required',
                        preview: summary,
                        stateVersion: latestStateVersion,
                      });
                    }
                  }
                }

                return compactToolResultForModel(mcpTool.name, outcome.data);
              },
            });
          }

          // Bounded conversation history to minimize free-tier tokens.
          const recentHistory: ModelMessage[] = conv.messages
            .slice(-MAX_HISTORY_MESSAGES)
            .filter((m) => m.role === 'user' || m.role === 'assistant')
            .map((m) => ({
              role: m.role as 'user' | 'assistant',
              content: m.content,
            }));

          const systemPrompt = buildGenieSystemPrompt({
            city: profile.city,
            diet: merged.effectiveDiet,
            allergens: merged.effectiveAllergens,
            authorizedBudgetRupees: paiseToRupees(profile.defaultBudgetPaise),
            activeBudgetRupees: paiseToRupees(merged.effectiveBudgetPaise),
            confirmationState: nextConfirmationState,
            summary: conv.summary,
          });

          const controller = new AbortController();
          const timer = setTimeout(() => controller.abort(), env.AGENT_TIMEOUT_MS);
          const onExternalAbort = () => controller.abort();
          params.abortSignal?.addEventListener('abort', onExternalAbort, { once: true });

          let fullText = '';
          let usageSummary: {
            promptTokens: number;
            completionTokens: number;
            totalTokens: number;
          } | null = null;

          try {
            const result = streamText({
              model: provider.model,
              system: systemPrompt,
              messages: recentHistory,
              tools: aiTools,
              stopWhen: stepCountIs(env.AGENT_MAX_STEPS),
              abortSignal: controller.signal,
            });

            for await (const delta of result.textStream) {
              fullText += delta;
              emit({ type: 'text_delta', delta });
            }

            try {
              const u = await result.totalUsage;
              usageSummary = {
                promptTokens: u.inputTokens ?? 0,
                completionTokens: u.outputTokens ?? 0,
                totalTokens: u.totalTokens ?? (u.inputTokens ?? 0) + (u.outputTokens ?? 0),
              };
            } catch {
              usageSummary = null;
            }
          } finally {
            clearTimeout(timer);
            params.abortSignal?.removeEventListener('abort', onExternalAbort);
          }

          if (!fullText.trim()) {
            fullText = previewCaptured
              ? 'I prepared your order preview above. Please review and click Confirm (or reply "yes, confirm") to place this simulated order.'
              : 'I checked your request, please let me know how you would like to proceed.';
            emit({ type: 'text_delta', delta: fullText });
          }

          await prisma.message.create({
            data: {
              conversationId: conv.id,
              role: 'assistant',
              content: fullText,
              ...(toolTraces.length > 0 ? { toolCalls: toolTraces as unknown as object } : {}),
            },
          });

          emit({
            type: 'done',
            confirmationState: nextConfirmationState,
            stateVersion: latestStateVersion,
            usage: {
              provider: provider.providerName,
              model: provider.modelName,
              promptTokens: usageSummary?.promptTokens ?? 0,
              completionTokens: usageSummary?.completionTokens ?? 0,
              totalTokens: usageSummary?.totalTokens ?? 0,
              latencyMs: Date.now() - startedAt,
              estimatedCostUsd: null,
              billingNote: provider.billingNote,
            },
          });
        } catch (err) {
          const classified = classifyLlmError(err);
          logger.error('Agent turn error', {
            userId,
            conversationId: conv.id,
            code: classified.code,
          });
          emit({
            type: 'error',
            code: classified.code,
            message: classified.message,
            recoverable: true,
          });
          emit({ type: 'done', confirmationState: conv.confirmationState });
        } finally {
          await mcp.close();
        }
      } finally {
        activeUserTurns.delete(userId);
      }
    },
  };
}
