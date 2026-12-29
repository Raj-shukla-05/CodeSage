/** Pure helpers for the page /app/ask, unit-tested in test/askCode.test.ts. */
import { z } from 'zod';

export const MAX_QUESTION = 500;

export const askSchema = z
  .object({
    repositoryId: z.number().int().positive(),
    question: z.string().trim().min(5, 'Please write a full question.').max(MAX_QUESTION, `Please keep the question under ${MAX_QUESTION} characters.`),
  })
  .strict();

export interface AnswerSource {
  path: string;
  startLine: number;
  endLine: number;
}

export interface RepoQuestionItem {
  id: string;
  question: string;
  status: 'queued' | 'running' | 'done' | 'failed';
  step: string | null;
  /** Null when done = not found in the code. */
  answer: string | null;
  sources: AnswerSource[];
  commit: string | null;
  error: string | null;
  createdAt: string;
}

export interface IndexInfo {
  status: 'building' | 'ready' | 'failed';
  /** Null until the first build is done; an older version stays usable during an update. */
  commit: string | null;
  note: string | null;
  builtAt: string | null;
  pieces: number;
  /** Pieces that can be found by meaning as well. */
  embedded: number;
}

const STEPS: Record<string, string> = {
  searching: 'Searching the code',
  reading: 'Reading what it found',
  looking: 'Looking for more code',
  checking: 'Checking the sources',
};

export const isOpen = (q: Pick<RepoQuestionItem, 'status'>) => q.status === 'queued' || q.status === 'running';
export const stepLabel = (q: Pick<RepoQuestionItem, 'status' | 'step'>) => (q.status === 'queued' ? 'Waiting for its turn' : (STEPS[q.step ?? ''] ?? 'Working on it'));

export interface AnswerPart {
  kind: 'text' | 'strong' | 'code' | 'block' | 'ref';
  text: string;
  /** Only for "ref": which source, from 0. */
  source?: number;
}

/**
 * Splits an answer into plain text, bold, `code`, code blocks and [1] references. Nothing else
 * of Markdown counts: a link or picture in it would come from the AI or the repository, so it
 * stays text. The only links are the ones we make from checked sources.
 */
export function answerParts(answer: string, sourceCount: number): AnswerPart[] {
  return answer
    .split(/(```[\s\S]*?(?:```|$)|`[^`\n]+`|\*\*[^*`[\n]+\*\*|\[\d{1,3}\])/)
    .filter(Boolean)
    .map((part): AnswerPart => {
      if (part.startsWith('```')) return { kind: 'block', text: part.replace(/^```[^\n`]*\n?/, '').replace(/\n?[ \t]*```$/, '') };
      if (/^`[^`]+`$/.test(part)) return { kind: 'code', text: part.slice(1, -1) };
      if (/^\*\*[^*]+\*\*$/.test(part)) return { kind: 'strong', text: part.slice(2, -2) };
      const n = /^\[(\d+)\]$/.exec(part);
      if (n && Number(n[1]) >= 1 && Number(n[1]) <= sourceCount) return { kind: 'ref', text: n[1]!, source: Number(n[1]) - 1 };
      return { kind: 'text', text: part };
    });
}

/** The exact lines on GitHub, in the version the answer is about. */
export function sourceUrl(repoUrl: string, commit: string, s: AnswerSource): string {
  const path = s.path.split('/').map(encodeURIComponent).join('/');
  // GitHub shows Markdown as a page without line numbers, unless asked for the text.
  const plain = /\.(md|mdx|markdown)$/i.test(s.path) ? '?plain=1' : '';
  return `${repoUrl}/blob/${commit}/${path}${plain}#L${s.startLine}${s.endLine > s.startLine ? `-L${s.endLine}` : ''}`;
}

export const sourceLabel = (s: AnswerSource) => `${s.path}:${s.startLine}${s.endLine > s.startLine ? `-${s.endLine}` : ''}`;
