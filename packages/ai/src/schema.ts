import { z } from 'zod';

export const LANGUAGES = [
  'javascript', 'typescript', 'python', 'java', 'cpp', 'csharp', 'go',
  'rust', 'php', 'ruby', 'html', 'css', 'sql',
] as const;
export type Language = (typeof LANGUAGES)[number];

export const MAX_CODE_LENGTH = 50_000;

export const issueSchema = z.object({
  type: z.enum(['bug', 'security', 'performance', 'style', 'readability']),
  severity: z.enum(['critical', 'high', 'medium', 'low']),
  line: z.number().int().nullable().describe('1-based line number in the submitted code, or null if not line-specific'),
  description: z.string().describe('What is wrong at or around this line'),
  recommendation: z.string().describe('How to fix it'),
});

export const reviewSchema = z.object({
  improvedCode: z
    .string()
    .describe('The complete improved version of the code. No placeholders, no skipped sections. Keep the original behavior, fix the issues found, follow the language conventions.'),
  explanation: z.string().describe('A short summary (2-4 sentences) of the main problems and what changed.'),
  detectedIssues: z.array(issueSchema),
  suggestions: z.array(z.string()).describe('General best-practice tips relevant to this code'),
});

export type Issue = z.infer<typeof issueSchema>;
export type ReviewOutput = z.infer<typeof reviewSchema>;

export const reviewRequestSchema = z.object({
  code: z.string().trim().min(1, 'Code is required.').max(MAX_CODE_LENGTH, `Code must be at most ${MAX_CODE_LENGTH.toLocaleString()} characters.`),
  language: z
    .string()
    .trim()
    .toLowerCase()
    .refine((l): l is Language => (LANGUAGES as readonly string[]).includes(l), {
      message: `Unsupported language. Supported: ${LANGUAGES.join(', ')}`,
    }),
});
