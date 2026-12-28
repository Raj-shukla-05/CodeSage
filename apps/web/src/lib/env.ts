import { z } from 'zod';

const schema = z
  .object({
    NODE_ENV: z.enum(['development', 'test', 'production']).default('development'),
    DATABASE_URL: z.string().url('DATABASE_URL must be a postgres connection URL'),
    BETTER_AUTH_SECRET: z.string().min(32, 'BETTER_AUTH_SECRET must be at least 32 characters'),
    BETTER_AUTH_URL: z.string().url(),
    AI_PROVIDER: z.enum(['gemini', 'anthropic', 'openai', 'groq', 'openrouter', 'ollama']).default('gemini'),
    /** Provider order, e.g. "ollama,gemini". AI_ORDER_PR overrides it for pull request reviews. */
    AI_ORDER: z.string().optional(),
    AI_ORDER_PR: z.string().optional(),
    /** "provider:model", asked once when an answer is poor. Used by the worker. */
    AI_ESCALATION_MODEL: z.string().optional(),
    /** "provider:model" or "none": reviews public pull requests too, where switched on. Used by the worker. */
    AI_SECOND_REVIEWER: z.string().optional(),
    GEMINI_API_KEY: z.string().optional(),
    GEMINI_MODEL: z.string().optional(),
    GEMINI_FALLBACK_MODEL: z.string().optional(),
    ANTHROPIC_API_KEY: z.string().optional(),
    ANTHROPIC_MODEL: z.string().optional(),
    OPENAI_API_KEY: z.string().optional(),
    OPENAI_MODEL: z.string().optional(),
    GROQ_API_KEY: z.string().optional(),
    GROQ_MODEL: z.string().optional(),
    GROQ_PLAN: z.enum(['free', 'paid']).optional(),
    OPENROUTER_API_KEY: z.string().optional(),
    OPENROUTER_MODEL: z.string().optional(),
    OLLAMA_MODEL: z.string().optional(),
    OLLAMA_BASE_URL: z.string().url().optional(),
    GITHUB_CLIENT_ID: z.string().optional(),
    GITHUB_CLIENT_SECRET: z.string().optional(),
    GITHUB_APP_ID: z.string().regex(/^\d+$/, 'GITHUB_APP_ID must be numeric').optional(),
    GITHUB_APP_SLUG: z.string().optional(),
    GITHUB_APP_CLIENT_ID: z.string().optional(),
    GITHUB_APP_CLIENT_SECRET: z.string().optional(),
    GITHUB_APP_PRIVATE_KEY_PATH: z.string().optional(),
    GITHUB_APP_WEBHOOK_SECRET: z.string().min(20, 'GITHUB_APP_WEBHOOK_SECRET should be at least 20 characters').optional(),
    REDIS_URL: z.string().url().default('redis://localhost:6379'),
    RESEND_API_KEY: z.string().startsWith('re_', 'RESEND_API_KEY should start with re_').optional(),
    EMAIL_FROM: z.string().optional(),
  })
  .refine((e) => !e.GITHUB_CLIENT_ID === !e.GITHUB_CLIENT_SECRET, {
    message: 'Set both GITHUB_CLIENT_ID and GITHUB_CLIENT_SECRET, or neither',
  })
  .refine(
    (e) => {
      const app = [e.GITHUB_APP_ID, e.GITHUB_APP_SLUG, e.GITHUB_APP_CLIENT_ID, e.GITHUB_APP_CLIENT_SECRET, e.GITHUB_APP_PRIVATE_KEY_PATH];
      return app.every(Boolean) || !app.some(Boolean);
    },
    { message: 'Set all GITHUB_APP_* variables (ID, SLUG, CLIENT_ID, CLIENT_SECRET, PRIVATE_KEY_PATH), or none' },
  )
  .refine((e) => e.GEMINI_API_KEY || e.ANTHROPIC_API_KEY || e.OPENAI_API_KEY || e.GROQ_API_KEY || e.OPENROUTER_API_KEY || e.OLLAMA_MODEL, {
    message: 'Set at least one AI provider: GEMINI_API_KEY, ANTHROPIC_API_KEY, OPENAI_API_KEY, GROQ_API_KEY, OPENROUTER_API_KEY or OLLAMA_MODEL',
  });

export type Env = z.infer<typeof schema>;

/** Validates server environment variables; throws with a readable list of problems. */
export function validateEnv(source: NodeJS.ProcessEnv = process.env): Env {
  // Treat empty strings in .env files as unset.
  const cleaned = Object.fromEntries(Object.entries(source).filter(([, v]) => v !== ''));
  const result = schema.safeParse(cleaned);
  if (!result.success) {
    const problems = result.error.issues.map((i) => `  - ${i.path.join('.') || 'env'}: ${i.message}`).join('\n');
    throw new Error(`Invalid environment configuration:\n${problems}`);
  }
  return result.data;
}
