import type { PrismaClient } from '@prisma/client';
import {
  evalTokenRequestSchema,
  loginSchema,
  signupSchema,
  updateProfileSchema,
} from '@twiggy/shared';
import { Router } from 'express';
import type { AppEnv } from '../config/env.js';
import { createRequireAuth } from '../middleware/auth.js';
import { createRateLimiter } from '../middleware/security.js';
import { createAuthService } from './service.js';

export function createAuthRouter(env: AppEnv, prisma: PrismaClient): Router {
  const router = Router();
  const authService = createAuthService(env, prisma);
  const requireAuth = createRequireAuth(env, prisma);

  const authRateLimiter = createRateLimiter(env.RATE_LIMIT_WINDOW_MS, env.RATE_LIMIT_AUTH_MAX);
  const evalTokenRateLimiter = createRateLimiter(
    env.RATE_LIMIT_WINDOW_MS,
    env.RATE_LIMIT_EVAL_TOKEN_MAX,
  );

  router.post('/auth/signup', authRateLimiter, async (req, res) => {
    const input = signupSchema.parse(req.body);
    const result = await authService.signup(input);
    res.status(201).json(result);
  });

  router.post('/auth/login', authRateLimiter, async (req, res) => {
    const input = loginSchema.parse(req.body);
    const result = await authService.login(input);
    res.status(200).json(result);
  });

  router.get('/auth/me', requireAuth, async (req, res) => {
    const user = await authService.getMe(req.auth!.userId);
    res.status(200).json({ user });
  });

  router.get('/profile', requireAuth, async (req, res) => {
    const profile = await authService.getProfile(req.auth!.userId);
    res.status(200).json({ profile });
  });

  router.patch('/profile', requireAuth, async (req, res) => {
    const input = updateProfileSchema.parse(req.body);
    const profile = await authService.updateProfile(req.auth!.userId, input);
    res.status(200).json({ profile });
  });

  router.post('/eval/token', evalTokenRateLimiter, async (req, res) => {
    const input = evalTokenRequestSchema.parse(req.body);
    const result = await authService.createEvalToken(input);
    // Exact contract: { "token": "..." }
    res.status(201).json(result);
  });

  return router;
}
