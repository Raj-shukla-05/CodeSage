import { posix } from 'node:path';

/**
 * Finds the file behind an import. Started from RepoSentinel's resolver; new are tsconfig
 * files in subfolders and their "extends", packages of a monorepo, and Python projects
 * that don't start at the top of the repository.
 */

/** Path -> text of every file we can use, with "/" between folders. */
export type RepoFiles = Map<string, string>;

const JS = ['.ts', '.tsx', '.mts', '.cts', '.js', '.jsx', '.mjs', '.cjs'];
/** TypeScript code imports "./a.js" and means "./a.ts". */
const WRITTEN_AS: Record<string, string[]> = { '.js': ['.ts', '.tsx', '.jsx'], '.jsx': ['.tsx'], '.mjs': ['.mts'], '.cjs': ['.cts'] };

/** JSON as tsconfig files write it: with comments and commas at the end. */
export function parseJson(text: string | undefined): Record<string, unknown> | null {
  if (text === undefined) return null;
  try {
    const clean = text.replace(/("(?:\\.|[^"\\])*")|\/\/[^\n]*|\/\*[\s\S]*?\*\//g, (_, s?: string) => s ?? '').replace(/,(\s*[}\]])/g, '$1');
    const value: unknown = JSON.parse(clean);
    return value && typeof value === 'object' ? (value as Record<string, unknown>) : null;
  } catch {
    return null;
  }
}

interface Aliases {
  baseUrl: string | null;
  /** Folder the targets of `paths` start from. */
  root: string;
  paths: [string, string[]][];
}

const inRepo = (path: string): string | null => {
  const p = posix.normalize(path).replace(/^\.\//, '').replace(/\/$/, '');
  return p.startsWith('../') || p === '..' || p.startsWith('/') ? null : p === '.' ? '' : p;
};
const parents = (path: string): string[] => {
  const out: string[] = [];
  for (let dir = posix.dirname(path); ; dir = posix.dirname(dir)) {
    out.push(dir === '.' ? '' : dir);
    if (dir === '.' || dir === '/') return out;
  }
};

export interface Resolver {
  /** The file behind an import, or null for a package from outside, or one we can't find. */
  js: (importer: string, specifier: string) => string | null;
  /** The file that defines `name`, and whether `name` is that whole file. */
  python: (importer: string, module: string, name: string) => { path: string; whole: boolean } | null;
  /** Texts that code importing this file must contain, one of them at least. */
  hints: (path: string) => string[];
}

export function createResolver(files: RepoFiles): Resolver {
  const file = (candidate: string | null): string | null => {
    if (candidate === null) return null;
    if (candidate && files.has(candidate) && JS.includes(posix.extname(candidate))) return candidate;
    const ext = posix.extname(candidate);
    for (const other of WRITTEN_AS[ext] ?? []) if (files.has(candidate.slice(0, -ext.length) + other)) return candidate.slice(0, -ext.length) + other;
    for (const e of JS) if (files.has(candidate + e)) return candidate + e;
    for (const e of JS) if (files.has(posix.join(candidate, `index${e}`))) return posix.join(candidate, `index${e}`);
    return null;
  };

  const packages = new Map<string, { dir: string; json: Record<string, unknown> }>();
  for (const [path, text] of files) {
    if (posix.basename(path) !== 'package.json') continue;
    const json = parseJson(text);
    if (typeof json?.name === 'string') packages.set(json.name, { dir: parents(path)[0]!, json });
  }
  const targetOf = (entry: unknown): string | null => {
    if (typeof entry === 'string') return entry;
    if (!entry || typeof entry !== 'object') return null;
    for (const value of Object.values(entry)) {
      const found = targetOf(value);
      if (found) return found;
    }
    return null;
  };
  const inPackage = (name: string, rest: string): string | null => {
    const { dir, json } = packages.get(name)!;
    const exported = json.exports as Record<string, unknown> | string | undefined;
    const listed = rest ? (typeof exported === 'object' ? exported[`./${rest}`] : undefined) : typeof exported === 'object' && '.' in exported ? exported['.'] : exported;
    const wanted = [targetOf(listed), ...(rest ? [rest, `src/${rest}`] : [json.types, json.main, 'src/index', 'index'])];
    for (const w of wanted) {
      if (typeof w !== 'string') continue;
      // What is published is built from src/, and only src/ is in the repository.
      const found = file(inRepo(posix.join(dir, w))) ?? file(inRepo(posix.join(dir, w.replace(/^(\.\/)?(dist|build|lib)\//, 'src/').replace(/(\.d)?\.[cm]?[jt]s$/, ''))));
      if (found) return found;
    }
    return null;
  };

  const readAliases = (path: string, depth = 0): Aliases | null => {
    const json = parseJson(files.get(path));
    if (!json) return null;
    const dir = parents(path)[0]!;
    const parent = typeof json.extends === 'string' && json.extends.startsWith('.') && depth < 4 ? inRepo(posix.join(dir, json.extends)) : null;
    const inherited = parent === null ? null : readAliases(files.has(parent) ? parent : `${parent}.json`, depth + 1);
    const options = (json.compilerOptions ?? {}) as { baseUrl?: unknown; paths?: unknown };
    const baseUrl = typeof options.baseUrl === 'string' ? inRepo(posix.join(dir, options.baseUrl)) : (inherited?.baseUrl ?? null);
    if (!options.paths || typeof options.paths !== 'object') return { baseUrl, root: inherited?.root ?? dir, paths: inherited?.paths ?? [] };
    const paths = Object.entries(options.paths).map(([k, v]): [string, string[]] => [k, Array.isArray(v) ? v.filter((t): t is string => typeof t === 'string') : []]);
    return { baseUrl, root: baseUrl ?? dir, paths };
  };
  const aliasCache = new Map<string, Aliases | null>();
  const aliasesFor = (importer: string): Aliases | null => {
    for (const dir of parents(importer)) {
      for (const name of ['tsconfig.json', 'jsconfig.json']) {
        const path = posix.join(dir, name);
        if (!files.has(path)) continue;
        if (!aliasCache.has(path)) aliasCache.set(path, readAliases(path));
        return aliasCache.get(path)!;
      }
    }
    return null;
  };

  const js = (importer: string, specifier: string): string | null => {
    if (/^\.\.?(\/|$)/.test(specifier)) return file(inRepo(posix.join(posix.dirname(importer), specifier)));
    const aliases = aliasesFor(importer);
    for (const [pattern, targets] of aliases?.paths ?? []) {
      const [before, after] = pattern.split('*') as [string, string | undefined];
      if (after === undefined ? specifier !== pattern : !specifier.startsWith(before) || !specifier.endsWith(after) || specifier.length < before.length + after.length) continue;
      const middle = after === undefined ? '' : specifier.slice(before.length, specifier.length - after.length);
      for (const t of targets) {
        const found = file(inRepo(posix.join(aliases!.root, t.replace('*', middle))));
        if (found) return found;
      }
    }
    const [, name, rest] = /^((?:@[^/]+\/)?[^/]+)(?:\/(.*))?$/.exec(specifier) ?? [];
    if (name && packages.has(name)) return inPackage(name, rest ?? '');
    return aliases?.baseUrl != null ? file(inRepo(posix.join(aliases.baseUrl, specifier))) : null;
  };

  const module = (dir: string, dotted: string): string | null => {
    const path = posix.join(dir, dotted.replaceAll('.', '/'));
    return [`${path}.py`, posix.join(path, '__init__.py'), `${path}.pyi`].map(inRepo).find((p) => p !== null && files.has(p)) ?? null;
  };
  const python: Resolver['python'] = (importer, specifier, name) => {
    const [, dots, rest] = /^(\.*)(.*)$/.exec(specifier)!;
    const above = parents(importer);
    // Without dots: from the top of the project, wherever that is in the repository.
    const roots = dots ? above.slice(dots.length - 1, dots.length) : [...new Set([...[...above].reverse(), ...above.map((d) => posix.join(d, 'src'))])];
    for (const root of roots) {
      if (name !== '*') {
        const inside = module(root, rest ? `${rest}.${name}` : name!);
        // A name defined in the package itself wins over a file with the same name only when there is no such file.
        if (inside) return { path: inside, whole: true };
      }
      const found = rest ? module(root, rest) : dots ? [posix.join(root, '__init__.py')].find((p) => files.has(p)) : null;
      if (found) return { path: found, whole: name === '*' };
    }
    return null;
  };

  const hints = (path: string): string[] => {
    const stem = posix.basename(path).replace(/(\.d)?\.[a-z]+$/, '');
    if (stem !== 'index' && stem !== '__init__') return [stem, ...packageHints(path)];
    const dir = posix.basename(posix.dirname(path));
    return [dir, ...(stem === 'index' ? [`'.'`, `"."`, `'./'`, `'..'`, `".."`, `../'`, `../"`, `/..'`, `/.."`, 'index'] : ['from .']), ...packageHints(path)].filter((h) => h && h !== '.');
  };
  const packageHints = (path: string) => [...packages].filter(([name]) => inPackage(name, '') === path).map(([name]) => name);

  return { js, python, hints };
}
