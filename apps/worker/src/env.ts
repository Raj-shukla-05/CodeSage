import { z } from 'zod';

const schema = z
  .object({
    DATABASE_URL: z.string().url('DATABASE_URL must be a postgres connection URL'),
    REDIS_URL: z.string().url().default('redis://localhost:6379'),
    WORKER_CONCURRENCY: z.coerce.number().int().min(1).max(50).default(5),
    GEMINI_API_KEY: z.string().optional(),
    ANTHROPIC_API_KEY: z.string().optional(),
    OPENAI_API_KEY: z.string().optional(),
  })
  .refine((e) => e.GEMINI_API_KEY || e.ANTHROPIC_API_KEY || e.OPENAI_API_KEY, {
    message: 'Set at least one AI key: GEMINI_API_KEY, ANTHROPIC_API_KEY or OPENAI_API_KEY',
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
