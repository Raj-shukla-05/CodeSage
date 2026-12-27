import { parse } from 'yaml';
import { z } from 'zod';
import { CUSTOM_INSTRUCTIONS_MAX, DEFAULT_PREFERENCES, STRICTNESS, type ReviewPreferences } from '@codesage/ai';

export const CONFIG_FILE = '.codesage.yml';
const MAX_FILE_CHARS = 20_000;
const MAX_PATTERNS = 100;

/** What a repository may set for itself in .codesage.yml. */
export interface RepoConfig {
  ignore: string[];
  strictness?: ReviewPreferences['strictness'];
  rules: string;
  /** True when the file asks for reviews to wait for approval. It can never ask for the opposite. */
  forcePreview: boolean;
  /** Things the author should know, shown in the review summary. */
  notes: string[];
}

export const EMPTY_CONFIG: RepoConfig = { ignore: [], rules: '', forcePreview: false, notes: [] };

const patternSchema = z
  .string()
  .trim()
  .min(1, 'patterns cannot be empty')
  .max(200, 'patterns must be under 200 characters')
  .refine((p) => !p.startsWith('!'), 'patterns starting with "!" are not supported');

const rulesSchema = z.union([z.string(), z.array(z.string()).transform((r) => r.map((x) => '- ' + x).join('\n'))]);

const schema = z.object({
  ignore: z.array(patternSchema).max(MAX_PATTERNS, 'at most ' + MAX_PATTERNS + ' patterns').nullish(),
  strictness: z.enum(STRICTNESS, { errorMap: () => ({ message: 'use relaxed, balanced or strict' }) }).nullish(),
  rules: rulesSchema
    .transform((s) => s.trim())
    .refine((s) => s.length <= CUSTOM_INSTRUCTIONS_MAX, 'keep rules under ' + CUSTOM_INSTRUCTIONS_MAX + ' characters')
    .nullish(),
  auto_post: z.boolean({ invalid_type_error: 'use true or false' }).nullish(),
});

/** Text from the file that ends up in a GitHub comment: one short line, no markup. */
const plain = (s: string) => s.replace(/[^\w .,:"'!()/-]/g, '').slice(0, 120);

/**
 * A file we can't read must not loosen anything: the workspace settings apply and
 * the review waits for approval, because the broken file may have asked for that.
 */
const broken = (why: string): RepoConfig => ({
  ...EMPTY_CONFIG,
  forcePreview: true,
  notes: ['`' + CONFIG_FILE + '` has a mistake (' + plain(why) + '). It was not used, and this review waited for approval'],
});

/** Reads .codesage.yml. Null = the repository has none. Never throws. */
export function parseRepoConfig(text: string | null): RepoConfig {
  if (text === null) return EMPTY_CONFIG;
  if (text.length > MAX_FILE_CHARS) return broken('the file is too large');
  let raw: unknown;
  try {
    raw = parse(text) ?? {};
  } catch {
    return broken('it is not valid YAML');
  }
  if (typeof raw !== 'object' || Array.isArray(raw)) return broken('expected settings like "strictness: strict"');
  const parsed = schema.safeParse(raw);
  if (!parsed.success) {
    const issue = parsed.error.issues[0]!;
    return broken((issue.path[0] ?? 'file') + ': ' + issue.message);
  }
  const { ignore, strictness, rules, auto_post } = parsed.data;
  const unknown = Object.keys(raw as object).filter((k) => !(k in schema.shape));
  const notes = [];
  if (unknown.length) notes.push('`' + CONFIG_FILE + '`: unknown settings were skipped (' + plain(unknown.slice(0, 5).join(', ')) + ')');
  if (auto_post === true) notes.push('`auto_post: true` has no effect: automatic posting is switched on in CodeSage by an owner or admin');
  return { ignore: ignore ?? [], strictness: strictness ?? undefined, rules: rules ?? '', forcePreview: auto_post === false, notes };
}

/** The file wins on strictness; its rules are added to the workspace's own. */
export function mergePreferences(workspace: ReviewPreferences | null, config: RepoConfig): ReviewPreferences | null {
  if (!config.strictness && !config.rules) return workspace;
  const base = workspace ?? DEFAULT_PREFERENCES;
  return {
    ...base,
    strictness: config.strictness ?? base.strictness,
    customInstructions: [base.customInstructions, config.rules].filter(Boolean).join('\n'),
  };
}

// ---- Ignore patterns ----
// Written by hand instead of compiled to a RegExp: anyone who can edit the file
// picks the pattern, and a hostile one must not be able to hang the worker.

/** "a.{ts,js}" -> "a.ts", "a.js". Stops growing at 50 so nested braces can't explode. */
function expandBraces(pattern: string): string[] {
  let out = [pattern];
  for (;;) {
    const next = out.flatMap((p) => {
      const m = /\{([^{}]*,[^{}]*)\}/.exec(p);
      return m ? m[1]!.split(',').map((part) => p.slice(0, m.index) + part + p.slice(m.index + m[0].length)) : [p];
    });
    if (next.length === out.length || next.length > 50) return out;
    out = next;
  }
}

/** One path segment against one pattern segment: * = any characters, ? = one. */
function segmentMatches(pattern: string, text: string): boolean {
  let p = 0;
  let t = 0;
  let star = -1;
  let mark = 0;
  while (t < text.length) {
    if (pattern[p] === '*') {
      star = p++;
      mark = t;
    } else if (p < pattern.length && (pattern[p] === '?' || pattern[p] === text[t])) {
      p++;
      t++;
    } else if (star >= 0) {
      p = star + 1;
      t = ++mark;
    } else return false;
  }
  while (pattern[p] === '*') p++;
  return p === pattern.length;
}

/** Whole path: ** = any number of folders. A pattern that matches a folder covers everything in it. */
function pathMatches(pattern: string[], path: string[]): boolean {
  // reach[i] = the pattern read so far can match the first i path segments
  let reach = path.map(() => false).concat(false);
  reach[0] = true;
  for (const seg of pattern) {
    const next = reach.map(() => false);
    if (seg === '**') {
      let open = false;
      reach.forEach((r, i) => (next[i] = open ||= r));
    } else {
      path.forEach((s, i) => {
        if (reach[i] && segmentMatches(seg, s)) next[i + 1] = true;
      });
    }
    reach = next;
  }
  return reach.some((r, i) => r && i > 0);
}

/** Works like .gitignore for the common cases: "docs/", "*.md", "src/**\/*.{test,spec}.ts". */
export function ignoreMatcher(patterns: string[]): (path: string) => boolean {
  const compiled = patterns.flatMap(expandBraces).flatMap((raw) => {
    const anchored = raw.replace(/^\.?\//, '');
    const segments = anchored.split('/').filter(Boolean);
    if (segments.length === 0) return [];
    // A plain name ("docs", "*.md") matches at any depth.
    return [segments.length === 1 && !raw.startsWith('/') ? ['**', ...segments] : segments];
  });
  return (path) => {
    const parts = path.split('/');
    return compiled.some((p) => pathMatches(p, parts));
  };
}
