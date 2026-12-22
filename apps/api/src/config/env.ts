import {
  DEFAULT_CONFIRMATION_TTL_SECONDS,
  DEFAULT_DELIVERY_SPEED_KMH,
  DEFAULT_GEMINI_MODEL,
} from '@twiggy/shared';
import { z } from 'zod';

const envSchema = z.object({
  NODE_ENV: z.enum(['development', 'test', 'production']).default('development'),
  PORT: z.coerce.number().int().min(1).max(65535).default(4000),
  DATABASE_URL: z.string().min(1, 'DATABASE_URL is required'),
  JWT_SECRET: z
    .string()
    .min(32, 'JWT_SECRET must be at least 32 characters (use a cryptographically random secret)'),
  JWT_EXPIRES_IN: z.string().min(1).default('24h'),
  BCRYPT_ROUNDS: z.coerce.number().int().min(4).max(15).default(10),
  CORS_ORIGINS: z.string().default('http://localhost:3000'),
  RATE_LIMIT_WINDOW_MS: z.coerce.number().int().min(1000).default(60_000),
  RATE_LIMIT_AUTH_MAX: z.coerce.number().int().min(1).default(60),
  RATE_LIMIT_EVAL_TOKEN_MAX: z.coerce.number().int().min(1).default(120),

  // Phase 2 — Commerce, ETA & Order Simulator defaults
  CONFIRMATION_TTL_SECONDS: z.coerce
    .number()
    .int()
    .min(30)
    .max(3600)
    .default(DEFAULT_CONFIRMATION_TTL_SECONDS),
  DELIVERY_SPEED_KMH: z.coerce.number().min(5).max(80).default(DEFAULT_DELIVERY_SPEED_KMH),
  SIM_ACCEPTED_AFTER_SECONDS: z.coerce.number().int().min(1).max(3600).default(15),
  SIM_PREPARING_AFTER_SECONDS: z.coerce.number().int().min(2).max(7200).default(45),
  SIM_OUT_FOR_DELIVERY_AFTER_SECONDS: z.coerce.number().int().min(3).max(10800).default(120),
  SIM_DELIVERED_AFTER_SECONDS: z.coerce.number().int().min(4).max(14400).default(240),

  // Phase 4 — Free-tier LLM & Genie Agent configuration (server-side only)
  LLM_PROVIDER: z.enum(['gemini', 'groq']).default('gemini'),
  GEMINI_API_KEY: z.string().min(1).optional(),
  GEMINI_MODEL: z.string().min(1).default(DEFAULT_GEMINI_MODEL),
  GROQ_API_KEY: z.string().min(1).optional(),
  GROQ_MODEL: z.string().min(1).optional(),
  MCP_SERVER_URL: z.string().url().optional(),
  AGENT_MAX_STEPS: z.coerce.number().int().min(1).max(12).default(6),
  AGENT_MAX_TOOL_CALLS: z.coerce.number().int().min(1).max(20).default(10),
  AGENT_TIMEOUT_MS: z.coerce.number().int().min(5000).max(120_000).default(45_000),
});

export type AppEnv = Omit<z.infer<typeof envSchema>, 'CORS_ORIGINS'> & {
  corsOrigins: string[];
};

export function parseEnv(source: NodeJS.ProcessEnv): AppEnv {
  const result = envSchema.safeParse(source);
  if (!result.success) {
    const issues = result.error.issues
      .map((issue) => `  - ${issue.path.join('.') || 'env'}: ${issue.message}`)
      .join('\n');
    throw new Error(`Invalid environment configuration:\n${issues}`);
  }

  const corsOrigins = result.data.CORS_ORIGINS.split(',')
    .map((origin) => origin.trim())
    .filter((origin) => origin.length > 0);

  if (result.data.NODE_ENV === 'production' && corsOrigins.includes('*')) {
    throw new Error('CORS_ORIGINS must not contain wildcard "*" in production');
  }

  const { CORS_ORIGINS: _raw, ...rest } = result.data;
  return {
    ...rest,
    corsOrigins,
  };
}

let cachedEnv: AppEnv | null = null;

export function getEnv(): AppEnv {
  if (!cachedEnv) {
    cachedEnv = parseEnv(process.env);
  }
  return cachedEnv;
}
