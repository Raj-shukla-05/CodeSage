import { createRequire } from 'node:module';
import { tmpdir } from 'node:os';
import { pathToFileURL } from 'node:url';
import { Worker } from 'node:worker_threads';
import { hideSecrets, isTestOrDocs, parsePatch, type GithubPrFile } from '@codesage/github';
import { fingerprint } from './gate';
import { canLint, LINT_RULES, type LintHit } from './lintRules';
import type { ScanFinding } from './scan';

/** Checks files with the linters; null for a file that can't be read as code. */
export type LintFiles = (files: { path: string; text: string }[]) => Promise<(LintHit[] | null)[]>;

const TIMEOUT_MS = 30_000;

/** In a thread without our keys (env), so that a file made to keep a linter busy can be stopped and never holds up other reviews. */
export const lintFiles = (files: Parameters<LintFiles>[0], timeoutMs = TIMEOUT_MS): ReturnType<LintFiles> =>
  new Promise((resolve, reject) => {
    const tsx = pathToFileURL(createRequire(import.meta.url).resolve('tsx')).href;
    const thread = new Worker(new URL('./lintThread.ts', import.meta.url), { workerData: files, execArgv: ['--import', tsx], env: { TEMP: tmpdir(), TMP: tmpdir(), TMPDIR: tmpdir() }, resourceLimits: { maxOldGenerationSizeMb: 512 } });
    const timer = setTimeout(() => {
      reject(new Error('linters took too long'));
      void thread.terminate();
    }, timeoutMs);
    thread.once('message', resolve);
    thread.once('error', reject);
    thread.once('exit', (code) => {
      clearTimeout(timer);
      reject(new Error(`linter thread stopped (${code})`)); // no effect once there is an answer
    });
  });

export interface CheckCodeInput {
  /** The files that get a review, their secrets already hidden. */
  files: GithubPrFile[];
  /** The whole file as the pull request leaves it. */
  read: (path: string) => Promise<string | null>;
  lint: LintFiles;
  onError: (err: unknown) => void;
}

const MAX_CHARS = 500_000;
const AT_ONCE = 6;
const list = (paths: string[]) => `${paths.slice(0, 5).map((p) => `\`${p}\``).join(', ')}${paths.length > 5 ? ` and ${paths.length - 5} more` : ''}`;
const lineOf = (s: string | undefined) => s?.replace(/\r$/, '');

/**
 * Checks changed files as a whole with a few linter rules, and reports what is on
 * the lines this pull request adds. Never throws: if it fails, the review goes ahead and says so.
 */
export async function checkCode({ files, read, lint, onError }: CheckCodeInput): Promise<{ findings: ScanFinding[]; notes: string[] }> {
  const wanted = files.filter((f) => f.patch && canLint(f.filename));
  if (!wanted.length) return { findings: [], notes: [] };
  try {
    const whole: { file: GithubPrFile; path: string; text: string }[] = [];
    const unread: string[] = [];
    for (let i = 0; i < wanted.length; i += AT_ONCE) {
      const part = wanted.slice(i, i + AT_ONCE);
      const texts = await Promise.all(part.map((f) => read(f.filename)));
      part.forEach((file, n) => {
        const text = texts[n];
        if (text == null || text.length > MAX_CHARS) unread.push(file.filename);
        else whole.push({ file, path: file.filename, text: hideSecrets(text, file.filename) });
      });
    }
    const results = whole.length ? await lint(whole.map(({ path, text }) => ({ path, text }))) : [];
    const findings = whole.flatMap(({ file, path, text }, i) => {
      const hits = results[i];
      if (hits) return describe(file, text, hits);
      unread.push(path);
      return [];
    });
    return { findings, notes: unread.length ? [`Not checked with linters, too large or not readable as code: ${list(unread)}`] : [] };
  } catch (err) {
    onError(err);
    return { findings: [], notes: ['Not checked with linters: they did not work this time'] };
  }
}

function describe(file: GithubPrFile, text: string, hits: LintHit[]): ScanFinding[] {
  const path = file.filename;
  const { lines } = parsePatch(file.patch);
  const now = text.split('\n');
  const seen = new Map<string, number>();
  return [...hits]
    .sort((a, b) => a.line - b.line)
    .flatMap((hit): ScanFinding[] => {
      const rule = LINT_RULES[hit.rule];
      const at = lines.get(hit.line);
      // Also makes sure that the file and the diff are the same version.
      if (!rule || !at?.added || lineOf(at.text) !== lineOf(now[hit.line - 1])) return [];
      if (rule.category === 'security' && isTestOrDocs(path)) return [];
      const title = rule.title(hit.name ?? '');
      const key = rule.once ? title : `${title}|${at.text}`;
      const n = (seen.get(key) ?? 0) + 1;
      seen.set(key, n);
      if (rule.once && n > 1) return [];
      // GitHub takes a comment on several lines only when all of them are in one part of the diff.
      let endLine = hit.line;
      while (endLine < hit.endLine && lines.get(endLine + 1)?.hunk === at.hunk) endLine++;
      const { severity, category, explanation, says } = rule;
      return [{ scanner: 'lint', path, line: hit.line, endLine, severity, category, title, explanation, evidence: at.text, says, fingerprint: fingerprint({ path, title, evidence: rule.once ? '' : `${at.text} #${n}` }) }];
    });
}
