import { createGoogleGenerativeAI } from '@ai-sdk/google';
import { ERROR_CODES } from '@twiggy/shared';
import type { LanguageModel } from 'ai';
import type { AppEnv } from '../config/env.js';
import { AppError } from '../middleware/error.js';

export interface ResolvedLlmProvider {
  providerName: 'gemini' | 'groq';
  modelName: string;
  model: LanguageModel;
  billingNote: string;
}

/**
 * Lightweight provider abstraction supporting free-tier Google Gemini today
 * and an optional future Groq fallback without enabling any paid provider.
 */
export function resolveLlmProvider(env: AppEnv): ResolvedLlmProvider {
  if (env.LLM_PROVIDER === 'groq') {
    throw new AppError(
      503,
      ERROR_CODES.LLM_UNAVAILABLE,
      'Groq provider adapter is reserved for future fallback and not enabled in this phase.',
    );
  }

  const apiKey = env.GEMINI_API_KEY;
  if (!apiKey || apiKey.trim().length === 0) {
    throw new AppError(
      503,
      ERROR_CODES.LLM_UNAVAILABLE,
      'Genie AI is currently unavailable because GEMINI_API_KEY is not configured. REST and MCP endpoints remain available.',
    );
  }

  const google = createGoogleGenerativeAI({ apiKey });
  return {
    providerName: 'gemini',
    modelName: env.GEMINI_MODEL,
    model: google(env.GEMINI_MODEL),
    billingNote: 'Free-tier Gemini API configuration (verify billed cost in Google AI Studio).',
  };
}

export function classifyLlmError(err: unknown): {
  code: string;
  message: string;
  transient: boolean;
} {
  if (err instanceof AppError) {
    return {
      code: err.code,
      message: err.message,
      transient: false,
    };
  }

  const raw = err instanceof Error ? err.message : String(err);
  if (/429|rate.?limit|quota|resource.?exhausted/i.test(raw)) {
    return {
      code: ERROR_CODES.LLM_RATE_LIMITED,
      message: 'The free-tier AI quota is temporarily rate-limited. Please wait a moment and try again.',
      transient: true,
    };
  }
  if (/503|high demand|overloaded|unavailable|timeout|timed out|abort/i.test(raw)) {
    return {
      code: ERROR_CODES.LLM_UNAVAILABLE,
      message: 'The AI model is temporarily busy or timed out. Please retry shortly.',
      transient: true,
    };
  }
  return {
    code: ERROR_CODES.LLM_UNAVAILABLE,
    message: 'Unable to complete the AI request right now. Please try again.',
    transient: false,
  };
}
