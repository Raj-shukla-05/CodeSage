import { createHash } from 'node:crypto';
import { hideSecrets } from '@codesage/github';
import { parseCode } from '../code/parser';
import type { RepoFiles } from '../code/resolve';
import { isGenerated } from '../pr/files';
import { inThread } from '../pr/thread';

/** What is stored, embedded and found: a function, a few small ones, or a part of a large one. */
export interface Piece {
  path: string;
  startLine: number;
  endLine: number;
  /** Functions and classes in it, for example "Cart.total". */
  name: string;
  text: string;
  hash: string;
}

/** Fits the embedding model's 2,048 tokens, also for dense code. */
const MAX_CHARS = 2_000;
/** Shorter ones share a piece with what follows. */
const SMALL = 400;

const MARKDOWN = /\.mdx?$/i;
const TEST = /(^|\/)(tests?|__tests__|specs?|e2e|fixtures?|mocks?|__mocks__)\/|[._-](test|spec)\.\w+$|(^|\/)test_[^/]*\.py$/i;
export const isMarkdown = (path: string) => MARKDOWN.test(path);
export const isIndexed = (path: string) => !isGenerated(path) && !/\.generated\.\w+$/i.test(path) && !TEST.test(path);

/** Lines above a function that belong to it. */
const BELONGS_TO_NEXT = /^\s*(\/\/|\/\*|\*|#|@)/;

export async function splitFile(path: string, raw: string): Promise<Piece[]> {
  // Before anything else, so that no later step can see a secret.
  const lines = hideSecrets(raw, path).replaceAll('\0', '').split(/\r?\n/);
  const starts = new Map<number, string>();
  if (isMarkdown(path)) {
    let inCode = false;
    lines.forEach((l, i) => {
      if (/^\s*(```|~~~)/.test(l)) inCode = !inCode;
      const title = inCode ? null : /^#{1,6}\s+(.*)/.exec(l);
      if (title) starts.set(i, title[1]!.slice(0, 100));
    });
  } else {
    const code = await parseCode(path, lines.join('\n'));
    for (const s of code?.symbols ?? []) {
      let at = s.start - 1;
      while (at > 0 && BELONGS_TO_NEXT.test(lines[at - 1]!)) at--;
      if (!starts.has(at)) starts.set(at, s.parent ? `${s.parent}.${s.name}` : s.name);
    }
  }

  const pieces: Piece[] = [];
  let from = 0;
  let size = 0;
  let names: string[] = [];
  const close = (to: number) => {
    // A slice can cut a character in two, which Postgres refuses: the round trip repairs it.
    const text = Buffer.from(lines.slice(from, to).map((l) => l.slice(0, MAX_CHARS)).join('\n')).toString();
    if (text.trim()) {
      const name = [...new Set(names)].join(', ').slice(0, 300);
      pieces.push({ path, startLine: from + 1, endLine: to, name, text, hash: createHash('sha256').update(`${path}\n${name}\n${text}`).digest('hex').slice(0, 32) });
    }
    from = to;
    size = 0;
  };
  lines.forEach((line, i) => {
    const starting = starts.get(i);
    const length = Math.min(line.length, MAX_CHARS) + 1;
    if (starting !== undefined && size >= SMALL) {
      close(i);
      names = [];
    } else if (size + length > MAX_CHARS && size > 0) {
      close(i);
      // The rest of a long function keeps its name.
      names = names.slice(-1);
    }
    if (starting !== undefined) names.push(starting);
    size += length;
  });
  close(lines.length);
  return pieces;
}

export async function splitRepository(files: RepoFiles): Promise<Piece[]> {
  const pieces: Piece[] = [];
  for (const [path, text] of files) if (!path.endsWith('.json')) pieces.push(...(await splitFile(path, text)));
  return pieces;
}

export interface SplitInput {
  archive: Uint8Array;
  /** Patterns from .codesage.yml. */
  ignore: string[];
}
export const splitArchive = (input: SplitInput): Promise<Piece[]> => inThread(new URL('./piecesThread.ts', import.meta.url), 'reading the repository', input, 60_000);

/** What the embedding model reads. */
export const embeddingText = (p: Pick<Piece, 'path' | 'name' | 'text'>) => `${p.path}\n${p.name}\n${p.text}`;
