import type { RelatedCode } from '@codesage/ai';
import { hideSecrets, isTestOrDocs, parsePatch, touchedLines } from '@codesage/github';
import { findMentions, linesWith } from './mentions';
import { languageOf, parseCode, type CodeFile, type CodeSymbol } from './parser';
import { createResolver, type RepoFiles } from './resolve';

/**
 * Finds the code outside a pull request that its changes depend on, by following imports:
 * - who uses the functions, classes and values it changes
 * - what the functions and values its new lines use look like
 * And by exact search, where imports don't lead (mentions.ts):
 * - who still writes a name or text that it takes away
 * - who calls a method it changes, on an object of unknown class
 * Only files the pull request leaves alone: the AI sees the others anyway.
 */

export interface ChangedFile {
  path: string;
  patch: string;
  /** Nobody outside the pull request can use a new file yet. */
  isNew: boolean;
}

export interface RelatedOptions {
  /** Every path the pull request changes, also those that get no review. */
  changedPaths: string[];
  /** All of it together, about 3,000 tokens. */
  maxChars?: number;
}

const MAX_CHARS = 12_000;
/** On top of that, for what the exact search found. */
const MAX_MENTION_CHARS = 5_000;
const MAX_PARSED = 400;
const MAX_LINES = 60;
const MAX_CALLER_LINES = 40;
const MAX_LINE_CHARS = 300;
const USES_PER_NAME = 4;
const USES_PER_FILE = 2;
const MAX_HOPS = 4;

const isTest = (path: string) => isTestOrDocs(path) || /(^|\/)test_[^/]*\.py$/.test(path);

interface Place {
  path: string;
  start: number;
  end: number;
  why: string;
}

export async function findRelatedCode(files: RepoFiles, changed: ChangedFile[], { changedPaths, maxChars = MAX_CHARS }: RelatedOptions): Promise<RelatedCode[]> {
  const inPullRequest = new Set(changedPaths);
  const resolver = createResolver(files);
  const parsed = new Map<string, CodeFile | null>();
  const parse = async (path: string): Promise<CodeFile | null> => {
    if (!parsed.has(path)) {
      const text = files.get(path);
      parsed.set(path, text === undefined || parsed.size >= MAX_PARSED ? null : await parseCode(path, text));
    }
    return parsed.get(path)!;
  };
  /** Where an import leads: a file, and the name in it ("*" for all of it). */
  const follow = (importer: string, file: CodeFile, from: string, imported: string): { path: string; name: string } | null => {
    if (file.language !== 'python') {
      const path = resolver.js(importer, from);
      return path === null ? null : { path, name: imported };
    }
    const found = resolver.python(importer, from, imported);
    return found && { path: found.path, name: found.whole ? '*' : imported };
  };

  /** The definition behind an exported name, through files that only pass it on. */
  const definition = async (path: string, name: string, hops = 0): Promise<{ path: string; file: CodeFile; symbol: CodeSymbol } | null> => {
    const file = hops < MAX_HOPS ? await parse(path) : null;
    if (!file) return null;
    const local = file.exports.get(name) ?? name;
    const symbol = file.symbols.find((s) => s.name === local && !s.parent);
    if (symbol) return { path, file, symbol };
    const passedOn = [
      ...file.imports.filter((i) => i.local === local && i.imported !== '*').map((i) => ({ from: i.from, name: i.imported })),
      ...file.reExports.filter((r) => r.exported === name).map((r) => ({ from: r.from, name: r.imported })),
      ...(name === 'default' ? [] : file.reExports.filter((r) => r.exported === '*').map((r) => ({ from: r.from, name }))),
    ];
    for (const next of passedOn) {
      const target = follow(path, file, next.from, next.name === name && file.language === 'python' ? '*' : next.name);
      const found = target && (await definition(target.path, target.name === '*' ? next.name : target.name, hops + 1));
      if (found) return found;
    }
    return null;
  };

  const definitions: Place[] = [];
  /** Types say least about what goes wrong, so they come last. */
  const types: Place[] = [];
  const callers: Place[] = [];
  const mentions: Place[] = [];

  for (const { path, patch, isNew } of changed) {
    const file = languageOf(path) && (await parse(path));
    if (!file) continue;

    // What the new lines use.
    const { lines } = parsePatch(patch);
    const isAdded = (line: number) => lines.get(line)?.added === true;
    const members = new Set(file.members.filter((m) => isAdded(m.line)).map((m) => m.member));
    const seen = new Set<string>();
    for (const use of file.uses) {
      if (!isAdded(use.line)) continue;
      const from = file.imports.find((i) => i.local === use.name);
      const target = from && follow(path, file, from.from, from.imported);
      const name = target?.name === '*' ? use.member : target?.name;
      if (!target || !name || seen.has(`${target.path} ${name}`)) continue;
      seen.add(`${target.path} ${name}`);
      const found = await definition(target.path, name);
      if (found && !inPullRequest.has(found.path)) (found.symbol.kind === 'type' ? types : definitions).push(...showDefinition(found.path, files.get(found.path)!, found.file, found.symbol, members, path));
    }

    // Who uses what changed.
    if (isNew) continue;
    const touched = [...touchedLines(patch)];
    const hit = (s: CodeSymbol) => touched.some((l) => l >= s.start && l <= s.end);
    const methods = file.symbols.filter((s) => s.parent && hit(s));
    const top = file.symbols.filter((s) => !s.parent && hit(s) && !methods.some((m) => m.parent === s.name));
    for (const symbol of [...top, ...methods]) {
      const users = await usersOf(path, file, symbol);
      callers.push(...users);
      // The object can come from anywhere, so all there is to go by is a rare name.
      if (!users.length && symbol.parent && /^[A-Za-z]\w{4,}$/.test(symbol.name)) {
        for (const m of linesWith(files, symbol.name, new RegExp(`\\.${symbol.name}\\(`), inPullRequest)) mentions.push(await showLine(m.path, m.line, `calls .${symbol.name}(), perhaps the ${symbol.parent}.${symbol.name} that this pull request changes`));
      }
    }
  }

  for (const m of findMentions(files, changed, inPullRequest)) mentions.push(await showLine(m.path, m.line, m.why));

  async function showLine(path: string, line: number, why: string): Promise<Place> {
    const file = languageOf(path) && (await parse(path));
    const end = files.get(path)!.split('\n').length;
    return { path, ...(file ? around(line, file) : { start: Math.max(1, line - 8), end: Math.min(end, line + 8) }), why };
  }

  async function usersOf(origin: string, file: CodeFile, symbol: CodeSymbol): Promise<Place[]> {
    const local = symbol.parent ?? symbol.name;
    const exportedAs = file.language === 'python' ? [local] : [...file.exports].filter(([, l]) => l === local).map(([e]) => e);
    // CommonJS exports are plain assignments, so there the name itself has to do.
    const names = exportedAs.length ? exportedAs : file.exports.size === 0 ? [local] : [];
    if (!names.length) return [];
    const isMethod = symbol.parent !== undefined;
    const isConstructor = isMethod && /^(constructor|__init__)$/.test(symbol.name);
    const label = isMethod && !isConstructor ? `${symbol.parent}.${symbol.name}` : local === 'default' ? `the default export of ${origin}` : local;

    // Files that offer it: the one that defines it, and those that pass it on.
    const offers = new Map([[origin, new Set(names)]]);
    const queue = [origin];
    const users = new Map<string, number[]>();
    for (let n = 0; n < queue.length && n < 20; n++) {
      const source = queue[n]!;
      const offered = offers.get(source)!;
      const hints = resolver.hints(source);
      for (const [path, text] of files) {
        if (path === source || (languageOf(path) === 'python') !== (file.language === 'python') || !languageOf(path)) continue;
        if (!hints.some((h) => text.includes(h))) continue;
        const other = await parse(path);
        if (!other) continue;
        const passes = other.reExports.flatMap((r) => {
          const target = follow(path, other, r.from, r.imported);
          if (target?.path !== source) return [];
          return r.exported === '*' ? [...offered].filter((o) => o !== 'default') : offered.has(r.imported) ? [r.exported] : [];
        });
        const imports = other.imports.flatMap((i) => {
          const target = follow(path, other, i.from, i.imported);
          return target?.path === source && (target.name === '*' || offered.has(target.name)) ? [{ local: i.local, whole: target.name === '*' }] : [];
        });
        // Imported and exported again: `export { a }` after an import, or any import in an __init__.py.
        for (const i of imports) {
          if (i.whole) continue;
          if (path.endsWith('__init__.py')) passes.push(i.local);
          else for (const [e, l] of other.exports) if (l === i.local && !other.symbols.some((s) => s.name === l)) passes.push(e);
        }
        if (passes.length) {
          const already = offers.get(path);
          if (!already) queue.push(path);
          offers.set(path, new Set([...(already ?? []), ...passes]));
        }
        const at = other.uses.filter((u) => imports.some((i) => u.name === i.local && (!i.whole || (u.member !== undefined && offered.has(u.member))))).map((u) => u.line);
        // A method is called on an object of the class; the file at least has to know the class.
        const found = !isMethod || isConstructor ? at : imports.length ? other.members.filter((m) => m.member === symbol.name).map((m) => m.line) : [];
        if (found.length && !inPullRequest.has(path)) users.set(path, [...new Set([...(users.get(path) ?? []), ...found])].sort((a, b) => a - b));
      }
    }

    const ordered = [...users].sort(([a], [b]) => Number(isTest(a)) - Number(isTest(b)) || a.localeCompare(b));
    const out: Place[] = [];
    for (const [path, at] of ordered) {
      const blocks: Place[] = [];
      for (const line of at) {
        if (blocks.length >= USES_PER_FILE) break;
        if (blocks.some((b) => line >= b.start && line <= b.end)) continue;
        blocks.push({ path, ...around(line, parsed.get(path)!), why: `uses ${label}` });
      }
      out.push(...blocks);
      if (out.length >= USES_PER_NAME) break;
    }
    return out.slice(0, USES_PER_NAME);
  }

  // Both kinds in turn, so that neither pushes the other out.
  const places: Place[] = [];
  for (let i = 0; i < Math.max(callers.length, definitions.length); i++) places.push(...callers.slice(i, i + 1), ...definitions.slice(i, i + 1));
  places.push(...types);

  const clean = new Map<string, string[]>();
  const shown: RelatedCode[] = [];
  let chars = 0;
  const show = (p: Place, limit: number, mention?: true) => {
    const same = shown.find((s) => s.path === p.path && s.start <= p.start && s.end >= p.end);
    if (same) {
      if (!same.why.split('; ').includes(p.why)) same.why += `; ${p.why}`;
      return;
    }
    // Hidden in the file as a whole: a secret can run over several lines.
    if (!clean.has(p.path)) clean.set(p.path, hideSecrets(files.get(p.path)!, p.path).split(/\r?\n/));
    const code = clean.get(p.path)!.slice(p.start - 1, p.end).map((l, i) => `${p.start + i}   ${l.slice(0, MAX_LINE_CHARS)}`).join('\n');
    if (chars + code.length > limit) return;
    chars += code.length;
    shown.push({ ...p, code, ...(mention && { mention }) });
  };
  for (const p of places) show(p, maxChars);
  // Tests that still use an old name fail by themselves.
  const limit = chars + MAX_MENTION_CHARS;
  for (const p of mentions) if (!isTest(p.path)) show(p, limit, true);
  return shown;
}

/** The function a line is in, or what surrounds the line when that is long or there is none. */
function around(line: number, file: CodeFile): { start: number; end: number } {
  const inside = (b: { start: number; end: number }) => line >= b.start && line <= b.end;
  const block = [...file.symbols.filter((s) => s.kind !== 'class'), ...file.symbols, ...file.statements].find(inside) ?? { start: line, end: line };
  if (block.end - block.start < MAX_CALLER_LINES) return { start: block.start, end: block.end };
  return { start: Math.max(block.start, line - 15), end: Math.min(block.end, line + 15) };
}

/** With the comment above it, which is where units and promises are written down. */
function withComment(start: number, lines: string[]): number {
  let from = start;
  while (from > 1 && start - from < 12 && /^\s*(\/\/|\/\*|\*|#|@)/.test(lines[from - 2]!)) from--;
  return from;
}

function showDefinition(path: string, text: string, file: CodeFile, symbol: CodeSymbol, members: Set<string>, usedIn: string): Place[] {
  const lines = text.split(/\r?\n/);
  const why = `defines ${symbol.name === 'default' ? 'the default export' : symbol.name}, used in ${usedIn}`;
  const start = withComment(symbol.start, lines);
  if (symbol.kind !== 'class' || symbol.end - symbol.start < MAX_LINES) return [{ path, start, end: Math.min(symbol.end, symbol.start + MAX_LINES - 1), why }];
  // A long class: how it starts, and the methods the new code calls.
  const methods = file.symbols.filter((s) => s.parent === symbol.name && members.has(s.name)).slice(0, 4);
  return [{ path, start, end: symbol.start + 9, why }, ...methods.map((m) => ({ path, start: withComment(m.start, lines), end: Math.min(m.end, m.start + MAX_LINES - 1), why: `defines ${symbol.name}.${m.name}, used in ${usedIn}` }))];
}
