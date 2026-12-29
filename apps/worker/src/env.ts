import { z } from 'zod';

const schema = z
  .object({
    DATABASE_URL: z.string().url('DATABASE_URL must be a postgres connection URL'),
    REDIS_URL: z.string().url().default('redis://localhost:6379'),
    WORKER_CONCURRENCY: z.coerce.number().int().min(1).max(50).default(5),
    GEMINI_API_KEY: z.string().optional(),
    ANTHROPIC_API_KEY: z.string().optional(),
    OPENAI_API_KEY: z.string().optional(),
    GROQ_API_KEY: z.string().optional(),
    OPENROUTER_API_KEY: z.string().optional(),
    OLLAMA_MODEL: z.string().optional(),
    /** Public URL of the web app, used for links in GitHub comments. */
    BETTER_AUTH_URL: z.string().url().optional(),
    /** Larger repositories get no code index. On a laptop without a graphics card 5,000 pieces take about an hour. */
    CODE_INDEX_MAX_PIECES: z.coerce.number().int().min(1).max(100_000).default(5_000),
    PR_MAX_COMMENTS: z.coerce.number().int().min(1).max(50).default(10),
  })
  .refine((e) => e.GEMINI_API_KEY || e.ANTHROPIC_API_KEY || e.OPENAI_API_KEY || e.GROQ_API_KEY || e.OPENROUTER_API_KEY || e.OLLAMA_MODEL, {
    message: 'Set at least one AI provider: GEMINI_API_KEY, ANTHROPIC_API_KEY, OPENAI_API_KEY, GROQ_API_KEY, OPENROUTER_API_KEY or OLLAMA_MODEL',
  });

export function loadEnv() {
  const cleaned = Object.fromEntries(Object.entries(process.env).filter(([, v]) => v !== ''));
  const result = schema.safeParse(cleaned);
  if (!result.success) {
    const problems = result.error.issues.map((i) => `  - ${i.path.join('.') || 'env'}: ${i.message}`).join('\n');
    throw new Error(`Invalid worker environment:\n${problems}`);
  }
  return result.data;
}
