import { spawnSync } from 'node:child_process';
import { existsSync, readdirSync, readFileSync } from 'node:fs';
import { join, relative, sep } from 'node:path';
import { STRICTNESS } from '@codesage/ai';
import type { GithubPrFile } from '@codesage/github';
import { z } from 'zod';

const severity = z.enum(['critical', 'high', 'medium', 'low']);

const spot = z.object({
  file: z.string(),
  /** Code on the line(s) where the problem can be reported. Each must appear on exactly one line of the new file. */
  at: z.array(z.string()).min(1),
  /** What the comment must talk about (case-insensitive regex): the right line for the wrong reason doesn't count. */
  about: z.string(),
});

const expectedSchema = spot.extend({
  id: z.string(),
  what: z.string(),
  /**
   * bug: must be reported. gap: a real bug CodeSage can't see yet, counted apart.
   * old_minor: small problem in code that was reviewed before, must stay out of a repeated review.
   */
  kind: z.enum(['bug', 'gap', 'old_minor']).default('bug'),
  /** Severities we'd agree with. */
  severity: z.array(severity).min(1),
});

const caseSchema = z.object({
  title: z.string(),
  type: z.enum(['bugs', 'clean', 'repeated', 'partial']),
  /** Sets `strictness` in the repository's .codesage.yml; most have no such file. */
  strictness: z.enum(STRICTNESS).optional(),
  expected: z.array(expectedSchema).default([]),
  /** Comments we looked at and find fair, though not planted: neither a catch nor a false alarm. */
  acceptable: z.array(spot).default([]),
});

export type Expected = z.infer<typeof expectedSchema>;
export type Spot = z.infer<typeof spot>;
export interface EvalCase extends z.infer<typeof caseSchema> {
  id: string;
  files: GithubPrFile[];
  /** Repeated reviews: what changed since the last posted review. */
  changes: GithubPrFile[] | null;
  /** New version of each file, by path. */
  after: Map<string, string>;
}

const list = (dir: string): string[] =>
  existsSync(dir)
    ? readdirSync(dir, { recursive: true, withFileTypes: true })
        .filter((e) => e.isFile())
        .map((e) => relative(dir, join(e.parentPath, e.name)).split(sep).join('/'))
        .sort()
    : [];

/** The change between two folders, in the shape GitHub's API returns. */
export function diffFolders(from: string, to: string): GithubPrFile[] {
  const old = new Set(list(from));
  const now = new Set(list(to));
  return [...new Set([...old, ...now])].sort().flatMap((filename): GithubPrFile[] => {
    const a = old.has(filename) ? join(from, filename) : '/dev/null';
    const b = now.has(filename) ? join(to, filename) : '/dev/null';
    const r = spawnSync('git', ['diff', '--no-index', '--no-ext-diff', '--no-color', '-U3', '--', a, b], { encoding: 'utf8' });
    if (r.error) throw r.error;
    if (r.status === 0) return [];
    const start = r.stdout.indexOf('\n@@ ');
    if (r.status !== 1 || start < 0) throw new Error(`git diff failed for ${filename}: ${r.stderr}`);
    const patch = r.stdout.slice(start + 1).replace(/\n$/, '');
    const count = (mark: string) => patch.split('\n').filter((l) => l.startsWith(mark)).length;
    const [additions, deletions] = [count('+'), count('-')];
    const status = !old.has(filename) ? 'added' : !now.has(filename) ? 'removed' : 'modified';
    return [{ filename, status, additions, deletions, changes: additions + deletions, patch }];
  });
}

/** Line numbers of a spot in the new file. */
export function spotLines(c: Pick<EvalCase, 'id' | 'after'>, s: Spot): number[] {
  const lines = (c.after.get(s.file) ?? '').split(/\r?\n/);
  return s.at.map((text) => {
    const found = lines.flatMap((l, i) => (l.includes(text) ? [i + 1] : []));
    if (found.length !== 1) throw new Error(`${c.id}: "${text}" is on ${found.length} lines of ${s.file}, expected 1`);
    return found[0]!;
  });
}

/** A case is a folder: case.json, before/ (base branch), after/ (the pull request), and for repeated reviews reviewed/ (as last reviewed). */
export function loadCases(root: string): EvalCase[] {
  return readdirSync(root, { withFileTypes: true })
    .filter((e) => e.isDirectory())
    .map((e) => e.name)
    .sort()
    .map((id) => {
      const dir = join(root, id);
      const meta = caseSchema.parse(JSON.parse(readFileSync(join(dir, 'case.json'), 'utf8')));
      const after = join(dir, 'after');
      const reviewed = join(dir, 'reviewed');
      return {
        ...meta,
        id,
        files: diffFolders(join(dir, 'before'), after),
        changes: existsSync(reviewed) ? diffFolders(reviewed, after) : null,
        after: new Map(list(after).map((f) => [f, readFileSync(join(after, f), 'utf8')])),
      };
    });
}
