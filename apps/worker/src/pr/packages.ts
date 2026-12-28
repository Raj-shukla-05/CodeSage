import { parsePatch, type GithubPrFile } from '@codesage/github';
import { fingerprint } from './gate';
import type { Advisory, FindAdvisories } from './osv';
import type { ScanFinding } from './scan';

export interface Package {
  ecosystem: 'npm' | 'PyPI';
  name: string;
  version: string;
}

/** A vulnerable package without a changed line to comment on: listed in the summary. */
export type ListedPackage = Pick<ScanFinding, 'path' | 'severity' | 'title' | 'explanation'>;

export interface PackageScan {
  /** On the line of package.json or requirements.txt that brings the package in. */
  findings: ScanFinding[];
  listed: ListedPackage[];
  notes: string[];
}

// ---- Reading lock files ----

const NAME = /^(?:@[\w.~-]{1,100}\/)?[\w.~-]{1,200}$/;
const VERSION = /^\d[\w.+!-]{0,80}$/;
const key = (p: Package) => `${p.name}@${p.version}`;

interface LockEntry {
  version?: unknown;
  resolved?: unknown;
  name?: unknown;
  link?: unknown;
  dependencies?: Record<string, LockEntry>;
}

function packageLock(text: string): Package[] {
  const lock = JSON.parse(text) as { packages?: Record<string, LockEntry>; dependencies?: Record<string, LockEntry> };
  const out: Package[] = [];
  const add = (name: string, e: LockEntry) => {
    // Packages from git, a folder or a private registry are not the public ones OSV knows.
    const elsewhere = typeof e.resolved === 'string' && !e.resolved.startsWith('https://registry.npmjs.org/');
    if (!e.link && !elsewhere && typeof e.version === 'string') out.push({ ecosystem: 'npm', name: typeof e.name === 'string' ? e.name : name, version: e.version });
  };
  if (lock.packages) {
    for (const [path, e] of Object.entries(lock.packages)) {
      const at = path.lastIndexOf('node_modules/');
      if (at >= 0) add(path.slice(at + 'node_modules/'.length), e);
    }
  } else {
    const walk = (deps: Record<string, LockEntry> | undefined, depth: number) => {
      for (const [name, e] of Object.entries(deps ?? {})) {
        add(name, e);
        if (depth < 50) walk(e.dependencies, depth + 1);
      }
    };
    walk(lock.dependencies, 0);
  }
  return out;
}

/** Only the keys under "packages:" matter, so no YAML parser: those need seconds for a large lock file. */
function pnpmLock(text: string): Package[] {
  const out: Package[] = [];
  let inside = false;
  for (const line of text.split('\n')) {
    if (/^\S/.test(line)) inside = line.startsWith('packages:');
    const m = inside ? /^ {2}(['"]?)\/?([^\s'"]+)\1:/.exec(line) : null;
    if (!m) continue;
    // "@scope/name@1.2.3", with "(react@19.0.0)" behind it in older files, or "name/1.2.3" in very old ones
    const id = m[2]!.replace(/\(.*$/, '');
    const at = id.lastIndexOf('@') > 0 ? id.lastIndexOf('@') : id.lastIndexOf('/');
    if (at > 0) out.push({ ecosystem: 'npm', name: id.slice(0, at), version: id.slice(at + 1) });
  }
  return out;
}

function requirements(text: string): Package[] {
  return text.split('\n').flatMap((line) => {
    const m = /^\s*([A-Za-z0-9][\w.-]{0,200})(?:\[[^\]]{0,200}\])?\s{0,5}={2,3}\s{0,5}([^\s;#,\\]{1,80})/.exec(line);
    return m ? [{ ecosystem: 'PyPI' as const, name: m[1]!, version: m[2]! }] : [];
  });
}

const READERS: [RegExp, (text: string) => Package[]][] = [
  [/(^|\/)(package-lock|npm-shrinkwrap)\.json$/, packageLock],
  [/(^|\/)pnpm-lock\.yaml$/, pnpmLock],
  [/(^|\/)requirements[^/]*\.txt$/i, requirements],
];
const NOT_YET = /(^|\/)(yarn\.lock|bun\.lockb?|Cargo\.lock|poetry\.lock|Pipfile\.lock|uv\.lock|Gemfile\.lock|composer\.lock|go\.sum|mix\.lock|pubspec\.lock)$/;
const reader = (path: string) => (/(^|\/)node_modules\//.test(path) ? undefined : READERS.find(([name]) => name.test(path))?.[1]);

/** The packages a lock file pins. Throws when it can't be read. */
export function readLock(path: string, text: string): Package[] {
  const unique = new Map(reader(path)!(text).filter((p) => NAME.test(p.name) && VERSION.test(p.version)).map((p) => [key(p), p]));
  return [...unique.values()];
}

// ---- Versions ----

/** Good enough to put fixed versions in order: numbers first, and 1.0.0-beta comes before 1.0.0. */
export function compareVersions(a: string, b: string): number {
  const read = (v: string) => {
    const m = /^v?(\d+(?:\.\d+)*)(.*)$/.exec(v);
    return { numbers: (m?.[1] ?? '0').split('.').map(Number), rest: (m?.[2] ?? '').replace(/^\+.*|^\.?post.*/, '') };
  };
  const [x, y] = [read(a), read(b)];
  for (let i = 0; i < Math.max(x.numbers.length, y.numbers.length); i++) {
    const d = (x.numbers[i] ?? 0) - (y.numbers[i] ?? 0);
    if (d) return d;
  }
  if (x.rest === y.rest) return 0;
  if (!x.rest || !y.rest) return x.rest ? -1 : 1;
  return x.rest < y.rest ? -1 : 1;
}

const sameName = (a: string, b: string) => a.toLowerCase().replace(/[-_.]+/g, '-') === b.toLowerCase().replace(/[-_.]+/g, '-');

/** The first version after ours without this hole, or null when there is none. */
function fixedIn(a: Advisory, p: Package): string | null {
  const fixes = a.affected.filter((x) => sameName(x.name, p.name)).flatMap((x) => x.events.flatMap((e) => (e.fixed && VERSION.test(e.fixed) && compareVersions(e.fixed, p.version) > 0 ? [e.fixed] : [])));
  return fixes.sort(compareVersions)[0] ?? null;
}

// ---- Findings ----

const RANK = { critical: 0, high: 1, medium: 2, low: 3 } as const;
const severityOf = (a: Advisory) => (a.id.startsWith('MAL-') ? 'critical' : (a.severity ?? 'medium'));
/** Text from a public database that ends up in a GitHub comment: one short line, no markup, links or pings. */
const plain = (s: string) => s.replace(/https?:\/\/\S+/g, '').replace(/[`<>[\]@#*~|\\]/g, '').replace(/\s+/g, ' ').trim().slice(0, 150).replace(/\.$/, '');

/** The same hole is often listed twice, under a GitHub and a Python id. */
function distinct(advisories: Advisory[]): Advisory[] {
  const seen = new Set<string>();
  return [...advisories]
    .filter((a) => /^[\w-]+$/.test(a.id))
    .sort((a, b) => Number(!a.severity) - Number(!b.severity) || RANK[severityOf(a)] - RANK[severityOf(b)] || a.id.localeCompare(b.id))
    .filter((a) => {
      const known = [a.id, ...a.aliases].some((id) => seen.has(id));
      [a.id, ...a.aliases].forEach((id) => seen.add(id));
      return !known;
    });
}

function describe(p: Package, advisories: Advisory[]): Pick<ScanFinding, 'severity' | 'title' | 'explanation'> {
  const worst = [...advisories].sort((a, b) => RANK[severityOf(a)] - RANK[severityOf(b)])[0]!;
  const details = `Details: https://osv.dev/vulnerability/${worst.id}`;
  if (worst.id.startsWith('MAL-')) {
    return { severity: 'critical', title: `\`${p.name}\` ${p.version} is reported as malware`, explanation: `Remove it, and replace every password and key on the machines where it was installed. ${details}` };
  }
  const fixes = advisories.map((a) => fixedIn(a, p));
  const best = fixes.filter((f) => f !== null).sort(compareVersions).at(-1);
  const fix = !best ? 'There is no fixed version yet.' : fixes.includes(null) ? `Version ${best} fixes some of it; for the rest there is no fixed version yet.` : `Version ${best} fixes ${advisories.length === 1 ? 'it' : 'all of them'}.`;
  const what = plain(worst.summary);
  return {
    severity: severityOf(worst),
    title: `\`${p.name}\` ${p.version} has ${advisories.length === 1 ? 'a known security hole' : `${advisories.length} known security holes`}`,
    explanation: `${advisories.length > 1 ? 'The worst one: ' : ''}${what || worst.id}${worst.severity ? ` (rated ${worst.severity})` : ''}. ${fix} ${details}`,
  };
}

export interface CheckPackagesInput {
  files: GithubPrFile[];
  isIgnored: (path: string) => boolean;
  /** Asked only when there is something to check. Package names of private repositories stay here. */
  isPrivate: () => Promise<boolean>;
  /** A changed file before and after the pull request; null when it doesn't exist there. */
  read: (path: string) => Promise<{ before: string | null; after: string | null }>;
  findAdvisories: FindAdvisories;
  onError: (err: unknown) => void;
}

const MAX_LOCK_FILES = 10;
const MAX_LOCK_CHARS = 15_000_000;
const MAX_PACKAGES = 5000;

/** Looks up the packages a pull request adds or changes. Never throws: without an answer the review goes ahead and says so. */
export async function checkPackages(input: CheckPackagesInput): Promise<PackageScan> {
  const changed = input.files.filter((f) => f.status !== 'removed' && !input.isIgnored(f.filename));
  const locks = changed.filter((f) => reader(f.filename));
  const notes: string[] = [];
  const list = (paths: string[]) => paths.slice(0, 5).map((p) => `\`${p}\``).join(', ');
  const notYet = changed.filter((f) => NOT_YET.test(f.filename)).map((f) => f.filename);
  if (notYet.length) notes.push(`Packages not checked for known security holes, this kind of file isn't supported yet: ${list(notYet)}`);
  if (locks.length === 0) return { findings: [], listed: [], notes };
  const skip = (why: string): PackageScan => ({ findings: [], listed: [], notes: [...notes, `Packages not checked for known security holes: ${why}`] });

  try {
    if (await input.isPrivate()) return skip('this repository is private, and package names are only looked up for public ones');
    const fresh: { lock: string; pkg: Package }[] = [];
    const unreadable: string[] = [];
    for (const { filename } of locks.slice(0, MAX_LOCK_FILES)) {
      const { before, after } = await input.read(filename);
      if (after === null) continue;
      try {
        if (after.length > MAX_LOCK_CHARS) throw new Error('too large');
        const old = new Set(before === null ? [] : readLock(filename, before).map(key));
        for (const pkg of readLock(filename, after)) if (!old.has(key(pkg))) fresh.push({ lock: filename, pkg });
      } catch {
        unreadable.push(filename);
      }
    }
    if (locks.length > MAX_LOCK_FILES) unreadable.push(...locks.slice(MAX_LOCK_FILES).map((f) => f.filename));
    if (unreadable.length) notes.push(`Packages not checked for known security holes, too many or unreadable files: ${list(unreadable)}`);
    if (fresh.length > MAX_PACKAGES) notes.push(`Only the first ${MAX_PACKAGES} of ${fresh.length} new packages were checked for known security holes`);

    const asked = fresh.slice(0, MAX_PACKAGES);
    const answers = asked.length ? await input.findAdvisories(asked.map((f) => f.pkg)) : [];
    const findings: ScanFinding[] = [];
    const listed: ListedPackage[] = [];
    const done = new Set<string>();
    asked.forEach(({ lock, pkg }, i) => {
      const advisories = distinct(answers[i] ?? []);
      if (!advisories.length) return;
      const text = describe(pkg, advisories);
      const place = placeOf(pkg, lock, changed);
      // The same package in several lock files is one problem.
      const id = `${pkg.ecosystem} ${key(pkg)} ${place ? `${place.path}:${place.line}` : ''}`;
      if (done.has(id)) return;
      done.add(id);
      if (!place) listed.push({ path: lock, ...text });
      else {
        findings.push({
          scanner: 'package',
          category: 'security',
          ...place,
          endLine: place.line,
          ...text,
          // New holes are found all the time: the number of them must not make this a new problem.
          fingerprint: fingerprint({ path: place.path, title: `package ${key(pkg)}`, evidence: '' }),
        });
      }
    });
    listed.sort((a, b) => RANK[a.severity] - RANK[b.severity] || a.title.localeCompare(b.title));
    return { findings, listed, notes };
  } catch (err) {
    input.onError(err);
    return skip('the lookup did not work this time');
  }
}

/** The added line that asks for this package: in requirements.txt itself, or in a package.json of this pull request. */
function placeOf(pkg: Package, lock: string, files: GithubPrFile[]): { path: string; line: number; evidence: string } | null {
  const npm = pkg.ecosystem === 'npm';
  const isLine = (text: string) => (npm ? text.trim().replace(/\s*:/, ':').startsWith(`"${pkg.name}":`) : requirements(text).some((r) => key(r) === key(pkg)));
  for (const f of files.filter((x) => (npm ? /(^|\/)package\.json$/.test(x.filename) : x.filename === lock))) {
    for (const l of parsePatch(f.patch).lines.values()) if (l.added && isLine(l.text)) return { path: f.filename, line: l.line, evidence: l.text };
  }
  return null;
}
