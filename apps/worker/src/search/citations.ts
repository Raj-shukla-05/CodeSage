import type { RepoReply } from '@codesage/ai';
import type { Hit } from './store';

export interface Source {
  path: string;
  startLine: number;
  endLine: number;
}

export interface CheckedAnswer {
  /** With [1], [2] … pointing into `sources`. */
  answer: string;
  sources: Source[];
}

/** Code blocks and `inline code`, where [2] is not a reference. */
const CODE = /(```[\s\S]*?(?:```|$)|`[^`\n]*`)/;
const REFERENCE = /[ \t]*\[(\d{1,3}(?:\s*,\s*\d{1,3})*)\]/g;

/**
 * Keeps only references to lines the AI was really shown, and numbers them in the order
 * of the text. Null when nothing is left: an answer without a source is not shown to anyone.
 */
export function checkAnswer(reply: Pick<RepoReply, 'answer' | 'sources'>, pieces: Hit[]): CheckedAnswer | null {
  const known = new Map<number, Source>();
  for (const { piece, from, to } of reply.sources) {
    const shown = pieces[piece - 1];
    if (!shown || known.has(piece) || from > to || from < shown.startLine || from > shown.endLine) continue;
    known.set(piece, { path: shown.path, startLine: from, endLine: Math.min(to, shown.endLine) });
  }

  const order: number[] = [];
  const text = reply.answer
    .trim()
    .split(CODE)
    .map((part, i) =>
      i % 2
        ? part
        : part.replace(REFERENCE, (_all, list: string) => {
            const numbers = [...new Set(list.split(',').map(Number))].filter((n) => known.has(n));
            for (const n of numbers) if (!order.includes(n)) order.push(n);
            return numbers.map((n) => ` [${order.indexOf(n) + 1}]`).join('');
          }),
    )
    .join('')
    .trim();
  if (!text || !order.length) return null;
  return { answer: text, sources: order.map((n) => known.get(n)!) };
}
