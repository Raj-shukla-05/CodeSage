import { parsePatch } from '@codesage/github';
import type { RepoFiles } from './resolve';

/**
 * Finds where the rest of a repository still writes a name or text that a pull request takes away:
 * an event, a setting, a status, a database column, a renamed function. Such places are joined by
 * nothing but their spelling, so following imports can't reach them.
 */

export interface Mention {
  path: string;
  line: number;
  why: string;
}

/** A word that is everywhere says nothing. */
const MAX_FILES_PER_TERM = 4;
const MAX_TERMS = 200;
const MAX_MENTIONS = 8;

/** Files that are not code but often repeat its names. */
export const isSettings = (path: string) => /\.(ya?ml|toml|ini|conf|cfg|properties|json|sql|sh|html|vue|svelte|graphql|prisma|tf|go|rb|php|java|kt|cs|rs)$|(^|\/)(Dockerfile|Procfile|Makefile|\.env\.(example|sample|template))$/i.test(path);

const STRING = /'((?:\\.|[^'\\])*)'|"((?:\\.|[^"\\])*)"|`((?:\\.|[^`\\])*)`/g;
const NAME = /[A-Za-z_$][\w$]*/g;
/** snake_case, camelCase or CAPITALS_WITH_PARTS: a plain word like "total" is too common to search for. */
const isDistinctive = (name: string) => name.length >= 5 && (/[A-Za-z0-9]_[A-Za-z0-9]/.test(name) || /[a-z0-9][A-Z]/.test(name));

/** Imports and calls only use a name: when that ends, nothing changes for anybody else. */
const IMPORT = /^\s*(import\b|from\s+\S+\s+import\b|export\b.*\bfrom\s*['"]|.*\brequire\()/;
const DEFINES = /\b(def|function|class|const|let|var|type|interface|enum)\s+$/;

/** Names and keys a line defines or writes: texts without spaces, like 'order.paid', and names made of several words. */
export function termsIn(line: string): Set<string> {
  const terms = new Set<string>();
  if (IMPORT.test(line)) return terms;
  for (const m of line.matchAll(STRING)) {
    // The fixed parts of `user:${id}` and f"user:{id}".
    for (const part of (m[1] ?? m[2] ?? m[3] ?? '').split(/\$?\{[^}]*\}/)) if (part.length >= 4 && part.length <= 80 && /^[\w$.:/@-]+$/.test(part) && /[A-Za-z]{3}/.test(part)) terms.add(part);
  }
  for (const m of line.matchAll(NAME)) {
    const isUse = /^\s*[(<]/.test(line.slice(m.index + m[0].length)) && !DEFINES.test(line.slice(0, m.index));
    if (isDistinctive(m[0]) && !isUse) terms.add(m[0]);
  }
  return terms;
}

const escape = (s: string) => s.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
/** The term on its own, not as a part of a longer name. */
const whole = (term: string) => new RegExp(`${/^[\w$]/.test(term) ? '(?<![\\w$])' : ''}${escape(term)}${/[\w$]$/.test(term) ? '(?![\\w$])' : ''}`);

/** What each changed file no longer contains. */
export function goneFrom(files: RepoFiles, changed: { path: string; patch: string }[]): { term: string; path: string }[] {
  const out: { term: string; path: string }[] = [];
  for (const { path, patch } of changed) {
    const removed = patch.split('\n').filter((l) => l.startsWith('-')).map((l) => l.slice(1));
    // The part of the file the patch shows is enough when the file itself is missing.
    const now = files.get(path) ?? [...parsePatch(patch).lines.values()].map((l) => l.text).join('\n');
    const kept = new Set(now.split('\n').flatMap((l) => [...termsIn(l)]));
    // A name may still be used here; a key like "user:" is gone when only "user:v2:" is left.
    const isKept = (term: string) => kept.has(term) || (/^[\w$]+$/.test(term) && whole(term).test(now));
    for (const term of new Set(removed.flatMap((l) => [...termsIn(l)]))) if (!isKept(term)) out.push({ term, path });
  }
  return out.slice(0, MAX_TERMS);
}

/** Lines elsewhere that a pattern finds, or nothing when it is in too many files. */
export function linesWith(files: RepoFiles, term: string, pattern: RegExp, inPullRequest: Set<string>): { path: string; line: number }[] {
  const found: { path: string; line: number }[] = [];
  for (const [path, text] of files) {
    if (inPullRequest.has(path) || !text.includes(term)) continue;
    const line = text.split('\n').findIndex((l) => pattern.test(l));
    if (line < 0) continue;
    found.push({ path, line: line + 1 });
    if (found.length > MAX_FILES_PER_TERM) return [];
  }
  return found;
}

export function findMentions(files: RepoFiles, changed: { path: string; patch: string }[], inPullRequest: Set<string>): Mention[] {
  const perTerm = goneFrom(files, changed)
    .map(({ term, path: from }) => linesWith(files, term, whole(term), inPullRequest).map((p) => ({ ...p, why: `still contains ${term}, which this pull request removes from ${from}` })))
    .filter((places) => places.length > 0)
    // The rarer a term, the more it says.
    .sort((a, b) => a.length - b.length);
  return perTerm.flat().slice(0, MAX_MENTIONS);
}
