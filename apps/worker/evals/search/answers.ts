import { createHash } from 'node:crypto';
import { existsSync, mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { parseArgs } from 'node:util';
import { askAboutRepository, REPO_CHAT_SYSTEM_PROMPT, resolveModels } from '@codesage/ai';
import { PrismaClient } from '@codesage/db';
import { answerFromCode } from '../../src/search/answer';
import { createEmbedder } from '../../src/search/embed';
import { createIndexStore } from '../../src/search/store';
import { meterModel, type SavedAnswer } from '../model';

/**
 * Are the answers right? Real Gemini requests about public code, saved so that a repeat is free.
 * Needs the index that `pnpm eval:search` fills, and Ollama. A person reads the answers.
 *
 *   pnpm eval:answers [--final] [--only um-dnt] [--max 15]
 */
const here = dirname(fileURLToPath(import.meta.url));
const saved = join(here, '..', '.search', 'answers');
mkdirSync(saved, { recursive: true });
const { values: args } = parseArgs({ options: { final: { type: 'boolean' }, only: { type: 'string' }, max: { type: 'string', default: '15' } } });

interface Question { id: string; in: string; ask: string; files?: string[] }
const data = JSON.parse(readFileSync(join(here, 'questions.json'), 'utf8')) as { repositories: object; questions: Question[]; noAnswer: Question[]; answers: { practice: string[]; final: string[] } };
const ids = data.answers[args.final ? 'final' : 'practice'].filter((id) => !args.only || id === args.only);
const questions = ids.map((id) => [...data.questions, ...data.noAnswer].find((q) => q.id === id)!);

const main = resolveModels(process.env, 'pr').find((m) => m.provider === 'gemini');
if (!main) throw new Error('GEMINI_API_KEY is not set');
const file = (key: string) => join(saved, `${key}.json`);
const meter = meterModel(main, {
  read: (key) => (existsSync(file(key)) ? (JSON.parse(readFileSync(file(key), 'utf8')) as SavedAnswer) : null),
  write: (key, answer) => writeFileSync(file(key), JSON.stringify(answer)),
  now: Date.now,
  sleep: (ms) => new Promise((r) => setTimeout(r, ms)),
  gapMs: 4_300, // the free plan allows 15 a minute
  maxRequests: Number(args.max),
});

const url = new URL(process.env.DATABASE_URL!);
url.pathname = '/codesage_eval';
const db = new PrismaClient({ datasourceUrl: url.href });
const embedder = createEmbedder();
const store = createIndexStore(db);
let right = 0;
let tokens = 0;
console.log(`${main.modelId}, prompt ${createHash('sha256').update(REPO_CHAT_SYSTEM_PROMPT).digest('hex').slice(0, 8)}\n`);
for (const q of questions) {
  const repositoryId = Object.keys(data.repositories).indexOf(q.in) + 1;
  const { found, asked, looked } = await answerFromCode(repositoryId, q.ask, {
    store,
    embedder,
    onError: (err) => { throw err; },
    ask: (question, opts) => askAboutRepository(question, { ...opts, models: [meter.model] }),
    onCall: (c) => (tokens += (c.inputTokens ?? 0) + (c.outputTokens ?? 0)),
  });
  // Only a hint for the reader: the right file can still come with a wrong sentence.
  const ok = q.files ? !!found?.sources.some((s) => q.files!.includes(s.path)) : !found;
  if (ok) right++;
  console.log(`--- ${q.id}  ${ok ? 'ok' : 'CHECK'}  (${asked} requests${looked.length ? `, looked for: ${looked.join('; ')}` : ''})\n${q.ask}\n> ${found ? found.answer.replaceAll('\n', '\n> ') : 'NOT FOUND'}`);
  for (const s of found?.sources ?? []) console.log(`  ${s.path}:${s.startLine}-${s.endLine}`);
}
console.log(`\n${right} of ${questions.length} with the expected file or "not found"; ${meter.requests()} new requests, ${tokens} tokens`);
await db.$disconnect();
