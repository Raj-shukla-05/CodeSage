import type { AiCall, GenerateResult, RepoQuestion, RepoReply } from '@codesage/ai';
import { hideSecrets } from '@codesage/github';
import { Annotation, END, START, StateGraph } from '@langchain/langgraph';
import { checkAnswer, type CheckedAnswer } from './citations';
import { searchCode, type SearchDeps } from './search';
import type { Hit, IndexStore } from './store';
import { splitWords } from './words';

// LangGraph can send every step, code included, to LangSmith. Never, whatever the environment says.
for (const name of ['LANGSMITH_TRACING', 'LANGSMITH_TRACING_V2', 'LANGCHAIN_TRACING', 'LANGCHAIN_TRACING_V2']) process.env[name] = 'false';

const FIRST = 8;
/** The AI may ask for more code this often. */
const MAX_LOOKS = 2;
const PER_REQUEST = 5;
const PER_LOOK = 12;

export type AnswerStep = 'searching' | 'reading' | 'looking' | 'checking';

export interface AnswerDeps extends SearchDeps {
  store: Pick<IndexStore, 'byWords' | 'byMeaning' | 'byName' | 'ofFile'>;
  ask: (q: RepoQuestion, opts: { onCall?: (call: AiCall) => unknown }) => Promise<GenerateResult<RepoReply>>;
  onCall?: (call: AiCall) => unknown;
  /** Told before every step, for the page. */
  onStep?: (step: AnswerStep) => unknown;
}

export interface RepoAnswer {
  /** Null = the code doesn't say, or no source could be shown for it. */
  found: CheckedAnswer | null;
  /** AI requests it took. */
  asked: number;
  /** Everything it looked for besides the question. */
  looked: string[];
}

const State = Annotation.Root({
  pieces: Annotation<Hit[]>({ reducer: (old, more) => [...old, ...more.filter((h) => !old.some((o) => o.id === h.id))], default: () => [] }),
  looked: Annotation<string[]>({ reducer: (old, more) => [...old, ...more], default: () => [] }),
  /** Did the last look bring anything new? */
  fresh: Annotation<boolean>({ reducer: (_old, next) => next, default: () => false }),
  looks: Annotation<number>({ reducer: (old, more) => old + more, default: () => 0 }),
  asked: Annotation<number>({ reducer: (old, more) => old + more, default: () => 0 }),
  reply: Annotation<RepoReply | null>({ reducer: (_old, next) => next, default: () => null }),
  problem: Annotation<string | undefined>({ reducer: (_old, next) => next, default: () => undefined }),
  found: Annotation<CheckedAnswer | null>({ reducer: (_old, next) => next, default: () => null }),
});
type Values = typeof State.State;

const clean = (list: string[], max: number) => [...new Set(list.map((s) => s.trim().slice(0, 200)).filter(Boolean))].slice(0, max);

/** The parts of a long file that share the most words with what we are looking for. */
export function bestParts(parts: Hit[], about: string, limit: number): Hit[] {
  if (parts.length <= limit) return parts;
  const wanted = new Set(splitWords(about).split(' ').filter((w) => w.length > 2));
  const score = (h: Hit) => new Set(splitWords(`${h.name} ${h.text}`).split(' ').filter((w) => wanted.has(w))).size;
  const best = parts.map((h) => ({ h, s: score(h) })).sort((a, b) => b.s - a.s || a.h.startLine - b.h.startLine).slice(0, limit);
  return best.map((b) => b.h).sort((a, b) => a.startLine - b.startLine);
}

/**
 * Answers a question about one repository: search, let the AI answer or ask for other code
 * (at most twice), then check that every source is a place it was really shown (one more try if
 * none is). At most 4 AI requests. The AI can only name what to look for in this repository's
 * index; it has no other tools.
 */
export async function answerFromCode(repositoryId: number, rawQuestion: string, deps: AnswerDeps): Promise<RepoAnswer> {
  const question = hideSecrets(rawQuestion);
  const { store } = deps;
  // Also after a "not found": what the AI says it needs is often a better search than the question was.
  const wantsMore = (s: Values) => s.reply !== null && s.reply.action !== 'answer' && s.looks < MAX_LOOKS && !s.problem;

  const graph = new StateGraph(State)
    .addNode('search', async () => {
      await deps.onStep?.('searching');
      return { pieces: await searchCode(repositoryId, question, FIRST, deps) };
    })
    .addNode('ask', async (s: Values) => {
      await deps.onStep?.('reading');
      const { object } = await deps.ask({ question, pieces: s.pieces, looked: s.looked, mayLook: s.looks < MAX_LOOKS && !s.problem, problem: s.problem }, { onCall: deps.onCall });
      return { reply: object, asked: 1 };
    })
    .addNode('look', async (s: Values) => {
      await deps.onStep?.('looking');
      const { needed, searches, names, files } = s.reply!;
      const wanted = { searches: clean([needed, ...searches], 4), names: clean(names, 3), files: clean(files, 2) };
      const about = [question, ...wanted.searches, ...wanted.names].join(' ');
      const lists = await Promise.all([
        ...wanted.files.map(async (f) => bestParts(await store.ofFile(repositoryId, f), about, PER_REQUEST)),
        ...wanted.names.map((n) => store.byName(repositoryId, n, PER_REQUEST)),
        ...wanted.searches.map((q) => searchCode(repositoryId, q, PER_REQUEST, deps)),
      ]);
      // The best of every list first, so that one long list can't push out the others.
      const mixed = Array.from({ length: PER_REQUEST }, (_, i) => lists.flatMap((l) => l[i] ?? [])).flat();
      const fresh = mixed.filter((h, i) => mixed.findIndex((o) => o.id === h.id) === i && !s.pieces.some((p) => p.id === h.id));
      return { pieces: fresh.slice(0, PER_LOOK), fresh: fresh.length > 0, looked: [...wanted.files, ...wanted.names, ...wanted.searches], looks: 1 };
    })
    .addNode('check', async (s: Values) => {
      await deps.onStep?.('checking');
      const found = checkAnswer(s.reply!, s.pieces);
      // Set only once: a second answer without sources is the end of it.
      return { found, problem: found || s.problem ? undefined : 'it has no source that exists. Use the numbers and lines of the pieces above.' };
    })
    .addEdge(START, 'search')
    .addEdge('search', 'ask')
    .addConditionalEdges('ask', (s: Values) => (wantsMore(s) ? 'look' : s.reply?.action === 'answer' ? 'check' : END), ['look', 'check', END])
    // Nothing new to show: asking again would bring the same answer.
    .addConditionalEdges('look', (s: Values) => (s.fresh || s.reply?.action === 'look' ? 'ask' : END), ['ask', END])
    .addConditionalEdges('check', (s: Values) => (s.problem ? 'ask' : END), ['ask', END])
    .compile();

  const end = await graph.invoke({}, { recursionLimit: 15 });
  return { found: end.found, asked: end.asked, looked: end.looked };
}
