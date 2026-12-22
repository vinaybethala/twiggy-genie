import type { PrismaClient } from '@prisma/client';
import {
  agentChatRequestSchema,
  agentConfirmationActionSchema,
  conversationIdParamSchema,
  type AgentSseEvent,
} from '@twiggy/shared';
import { Router, type Response } from 'express';
import type { AppEnv } from '../config/env.js';
import { createRequireAuth, extractBearerToken } from '../middleware/auth.js';
import { createRateLimiter } from '../middleware/security.js';
import { createAgentService, type AgentServiceDeps } from './service.js';

function initSse(res: Response): void {
  res.setHeader('Content-Type', 'text/event-stream; charset=utf-8');
  res.setHeader('Cache-Control', 'no-cache, no-transform');
  res.setHeader('Connection', 'keep-alive');
  res.setHeader('X-Accel-Buffering', 'no');
  res.flushHeaders?.();
}

function sendSseEvent(res: Response, event: AgentSseEvent): void {
  if (res.writableEnded || res.destroyed) return;
  res.write(`data: ${JSON.stringify(event)}\n\n`);
}

export interface AgentRouterOptions {
  clock?: () => Date;
  providerFactory?: AgentServiceDeps['providerFactory'];
  mcpClientFactory?: AgentServiceDeps['mcpClientFactory'];
}

export function createAgentRouter(
  env: AppEnv,
  prisma: PrismaClient,
  options: AgentRouterOptions = {},
): Router {
  const router = Router();
  const requireAuth = createRequireAuth(env, prisma);
  const chatRateLimiter = createRateLimiter(env.RATE_LIMIT_WINDOW_MS, 30);

  const agentService = createAgentService({
    env,
    prisma,
    clock: options.clock,
    providerFactory: options.providerFactory,
    mcpClientFactory: options.mcpClientFactory,
  });

  router.get('/agent/conversations', requireAuth, async (req, res) => {
    const conversations = await agentService.listConversations(req.auth!.userId);
    res.status(200).json({ conversations });
  });

  router.post('/agent/conversations', requireAuth, async (req, res) => {
    const conversation = await agentService.createConversation(req.auth!.userId);
    res.status(201).json({ conversation });
  });

  router.get('/agent/conversations/:conversationId', requireAuth, async (req, res) => {
    const conversationId = conversationIdParamSchema.parse(req.params.conversationId);
    const conversation = await agentService.getConversation(req.auth!.userId, conversationId);
    res.status(200).json({ conversation });
  });

  router.post('/agent/chat', requireAuth, chatRateLimiter, async (req, res) => {
    const input = agentChatRequestSchema.parse(req.body);
    const bearerToken = extractBearerToken(req.headers.authorization);

    const abortController = new AbortController();
    res.on('close', () => {
      if (!res.writableEnded) {
        abortController.abort();
      }
    });

    initSse(res);

    try {
      await agentService.runChatTurn({
        userId: req.auth!.userId,
        bearerToken,
        conversationId: input.conversationId,
        message: input.message,
        abortSignal: abortController.signal,
        emit: (event) => sendSseEvent(res, event),
      });
    } catch (err) {
      const message =
        err instanceof Error ? err.message : 'Unable to process chat request right now.';
      const code =
        typeof err === 'object' && err !== null && 'code' in err
          ? String((err as { code?: unknown }).code)
          : 'AGENT_ERROR';
      sendSseEvent(res, { type: 'error', code, message, recoverable: true });
      sendSseEvent(res, { type: 'done', confirmationState: 'IDLE' });
    } finally {
      if (!res.writableEnded) {
        res.end();
      }
    }
  });

  router.post(
    '/agent/conversations/:conversationId/preview',
    requireAuth,
    chatRateLimiter,
    async (req, res) => {
      const conversationId = conversationIdParamSchema.parse(req.params.conversationId);
      const bearerToken = extractBearerToken(req.headers.authorization);

      initSse(res);

      try {
        await agentService.runDeterministicPreview({
          userId: req.auth!.userId,
          conversationId,
          bearerToken,
          emit: (event) => sendSseEvent(res, event),
        });
      } catch (err) {
        const message =
          err instanceof Error ? err.message : 'Unable to preview your order right now.';
        const code =
          typeof err === 'object' && err !== null && 'code' in err
            ? String((err as { code?: unknown }).code)
            : 'PREVIEW_ERROR';
        sendSseEvent(res, { type: 'error', code, message, recoverable: true });
        sendSseEvent(res, { type: 'done', confirmationState: 'CART_READY' });
      } finally {
        if (!res.writableEnded) {
          res.end();
        }
      }
    },
  );

  router.post(
    '/agent/conversations/:conversationId/confirm',
    requireAuth,
    chatRateLimiter,
    async (req, res) => {
      const conversationId = conversationIdParamSchema.parse(req.params.conversationId);
      const input = agentConfirmationActionSchema.parse(req.body);
      const bearerToken = extractBearerToken(req.headers.authorization);

      initSse(res);

      try {
        await agentService.handleConfirmationAction({
          userId: req.auth!.userId,
          conversationId,
          action: input.action,
          expectedStateVersion: input.expectedStateVersion,
          expectedCartVersion: input.expectedCartVersion,
          bearerToken,
          emit: (event) => sendSseEvent(res, event),
        });
      } catch (err) {
        const message =
          err instanceof Error ? err.message : 'Unable to process confirmation action.';
        const code =
          typeof err === 'object' && err !== null && 'code' in err
            ? String((err as { code?: unknown }).code)
            : 'CONFIRMATION_ERROR';
        sendSseEvent(res, { type: 'error', code, message, recoverable: true });
        sendSseEvent(res, { type: 'done', confirmationState: 'CART_READY' });
      } finally {
        if (!res.writableEnded) {
          res.end();
        }
      }
    },
  );

  return router;
}
