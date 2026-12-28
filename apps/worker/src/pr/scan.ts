import { cleanPatch, HIDDEN, parsePatch, SAYS_SECRET, secretTitle, type GithubPrFile, type PatchSecret } from '@codesage/github';
import { fingerprint, type GatedFinding } from './gate';

/** A problem found by a scanner, not by an AI. */
export interface ScanFinding extends GatedFinding {
  scanner: 'secret' | 'package' | 'lint';
  /** What an AI says when it means the same; by default decided by the kind of scanner. */
  says?: RegExp;
}

export interface SecretScan {
  /** The same files without their secrets. Only these may be used from here on. */
  files: GithubPrFile[];
  findings: ScanFinding[];
  notes: string[];
}

const NO_TEXT = /\.(png|jpe?g|gif|webp|ico|pdf|zip|gz|tar|woff2?|ttf|eot|mp4|mp3|wav|exe|dll|so|bin|jar)$/i;
const plural = (n: number, word: string) => `${n} ${word}${n === 1 ? '' : 's'}`;
const list = (paths: string[]) => `${paths.slice(0, 5).map((p) => `\`${p}\``).join(', ')}${paths.length > 5 ? ` and ${paths.length - 5} more` : ''}`;

/** Hides every secret in a pull request and reports those on the lines it adds. */
export function scanSecrets(files: GithubPrFile[], isIgnored: (path: string) => boolean): SecretScan {
  const findings: ScanFinding[] = [];
  const older: string[] = [];
  const unchecked: string[] = [];
  const cleaned = files.map((f) => {
    if (!f.patch) {
      if (f.status !== 'removed' && f.changes > 0 && !NO_TEXT.test(f.filename)) unchecked.push(f.filename);
      return f;
    }
    const { patch, added, older: before } = cleanPatch(f.patch, f.filename);
    // Ignored files are not reported, but nothing leaves them either.
    if (!isIgnored(f.filename)) {
      if (before) older.push(f.filename);
      findings.push(...describe(f.filename, patch, added));
    }
    return { ...f, patch };
  });
  const notes: string[] = [];
  if (older.length) notes.push(`A password or key is also on lines this pull request removes or doesn't change, in ${list(older)}. Replace it if it is still in use: it stays in the git history`);
  if (unchecked.length) notes.push(`Not checked for passwords and keys, GitHub sent no diff: ${list(unchecked)}`);
  return { files: cleaned, findings, notes };
}

function describe(path: string, patch: string, secrets: PatchSecret[]): ScanFinding[] {
  const { lines } = parsePatch(patch);
  const seen = new Map<string, number>();
  return secrets.map((secret) => {
    const { known, line, endLine } = secret;
    const evidence = lines.get(line)?.text ?? HIDDEN;
    const title = secretTitle(secret);
    // The secret itself must not play a part here: the fingerprint is posted on GitHub.
    // Two lines that look the same without their secrets are told apart by counting.
    const key = `${title}|${evidence}`;
    const n = (seen.get(key) ?? 0) + 1;
    seen.set(key, n);
    return {
      scanner: 'secret' as const,
      path,
      line,
      endLine,
      category: 'security' as const,
      severity: known ? ('critical' as const) : ('high' as const),
      title,
      explanation: `Anyone who can read this repository can use it. If it is real, replace it where it was issued: deleting the line is not enough, because it stays in the git history. Then read it from an environment variable or a secret store.`,
      evidence,
      fingerprint: fingerprint({ path, title, evidence: `${evidence} #${n}` }),
    };
  });
}

/** What an AI says when it means the same as a scanner. */
const SAYS: Record<Exclude<ScanFinding['scanner'], 'lint'>, RegExp> = {
  secret: SAYS_SECRET,
  package: /vulnerab|CVE-|GHSA-|outdated|security (?:hole|issue|flaw)|known (?:issue|hole)/i,
};

const saysSame = (s: ScanFinding) => s.says ?? (s.scanner === 'lint' ? /(?!)/ : SAYS[s.scanner]);

/** Whether an AI finding only repeats what a scanner reported on the same lines. */
export const repeatsScan = (f: Pick<GatedFinding, 'line' | 'endLine' | 'path' | 'title' | 'explanation'>, found: ScanFinding[]) =>
  found.some((s) => s.path === f.path && s.line <= f.endLine && s.endLine >= f.line && saysSame(s).test(`${f.title} ${f.explanation}`));

const MAX_SCAN_COMMENTS = 30;

/** Scanner comments don't count towards the AI's limit, but a pull request full of them would bury everything else. */
export function limitScan(findings: ScanFinding[]): { shown: ScanFinding[]; note: string | null } {
  const rank = (f: ScanFinding) => ['critical', 'high', 'medium', 'low'].indexOf(f.severity) + (f.scanner === 'secret' ? 0 : 10);
  const sorted = [...findings].sort((a, b) => rank(a) - rank(b));
  const rest = sorted.slice(MAX_SCAN_COMMENTS);
  return {
    shown: sorted.slice(0, MAX_SCAN_COMMENTS),
    note: rest.length ? `${plural(rest.length, 'more scanner finding')} without a comment, in ${list([...new Set(rest.map((f) => f.path))])}` : null,
  };
}
