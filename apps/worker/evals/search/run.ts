import { execFileSync } from 'node:child_process';
import { existsSync, mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import { createRequire } from 'node:module';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { parseArgs } from 'node:util';
import { PrismaClient } from '@codesage/db';
import { createEmbedder, EMBEDDING_MODEL } from '../../src/search/embed';
import { embeddingText, splitArchive, type Piece } from '../../src/search/pieces';
import { mergeRanked } from '../../src/search/search';
import { createIndexStore, type Hit } from '../../src/search/store';

/**
 * Does the search find the right file? Uses a database of its own (codesage_eval), the real
 * splitting and SQL, and no AI requests besides the local embedding model.
 *
 *   pnpm eval:search [--holdout] [--only umami] [--show]
 *   pnpm eval:search --export <file>   what still has to be embedded, for the Colab notebook
 *   pnpm eval:search --import <file>   the embeddings that came back
 */
const here = dirname(fileURLToPath(import.meta.url));
const cache = join(here, '..', '.search');
const { values: args } = parseArgs({ options: { holdout: { type: 'boolean' }, only: { type: 'string' }, show: { type: 'boolean' }, export: { type: 'string' }, import: { type: 'string' } } });
const TOP = 8;

interface Question { id: string; in: string; ask: string; files: string[]; holdout?: boolean }
const data = JSON.parse(readFileSync(join(here, 'questions.json'), 'utf8')) as { repositories: Record<string, { repo: string; commit: string }>; questions: Question[] };
const names = Object.keys(data.repositories).filter((n) => !args.only || n === args.only);

// ---- Embeddings are kept in a file, by the hash of the piece: made once, used in every run ----
mkdirSync(cache, { recursive: true });
const vectorFile = join(cache, `${EMBEDDING_MODEL}.json`);
const vectors: Record<string, string> = existsSync(vectorFile) ? JSON.parse(readFileSync(vectorFile, 'utf8')) : {};
const saveVectors = () => writeFileSync(vectorFile, JSON.stringify(vectors));
const pack = (v: number[]) => Buffer.from(Float32Array.from(v).buffer).toString('base64');
const unpack = (s: string) => {
  const b = Buffer.from(s, 'base64');
  return [...new Float32Array(b.buffer.slice(b.byteOffset, b.byteOffset + b.byteLength))];
};
const cosine = (a: number[], b: number[]) => {
  const dot = (x: number[], y: number[]) => x.reduce((s, v, i) => s + v * y[i]!, 0);
  return dot(a, b) / Math.sqrt(dot(a, a) * dot(b, b));
};

if (args.import) {
  const { model, embeddings } = JSON.parse(readFileSync(args.import, 'utf8')) as { model: string; embeddings: Record<string, string> };
  if (model !== EMBEDDING_MODEL) throw new Error(`these embeddings are from ${model}`);
  const entries = Object.entries(embeddings);
  if (entries.some(([hash, v]) => !/^[0-9a-f]{32}$/.test(hash) || unpack(v).length !== 768 || !unpack(v).every(Number.isFinite))) throw new Error('the file is damaged');
  // The export also holds pieces that were embedded here: both machines must agree.
  const shared = entries.filter(([hash]) => vectors[hash]).map(([hash, v]) => cosine(unpack(v), unpack(vectors[hash]!)));
  if (!shared.length || Math.min(...shared) < 0.99) throw new Error(`the numbers differ from this machine's (${shared.length} compared, lowest ${Math.min(...shared)})`);
  for (const [hash, v] of entries) vectors[hash] ??= v;
  saveVectors();
  console.log(`Imported ${entries.length}, ${shared.length} compared with this machine: lowest similarity ${Math.min(...shared).toFixed(4)}`);
}

// ---- The code, at the commit the questions were written for ----
const pieces: Record<string, Piece[]> = {};
for (const name of names) {
  const { repo, commit } = data.repositories[name]!;
  const file = join(cache, `${name}-${commit.slice(0, 10)}.tgz`);
  if (!existsSync(file)) {
    const res = await fetch(`https://codeload.github.com/${repo}/tar.gz/${commit}`);
    if (!res.ok) throw new Error(`downloading ${repo}: ${res.status}`);
    writeFileSync(file, Buffer.from(await res.arrayBuffer()));
  }
  pieces[name] = await splitArchive({ archive: new Uint8Array(readFileSync(file)), ignore: [] });
  const known = pieces[name].filter((p) => vectors[p.hash]).length;
  console.log(`${name}: ${pieces[name].length} pieces, ${known} embedded`);
}

if (args.export) {
  const all = Object.values(pieces).flat();
  const todo = new Map([...all.filter((p) => vectors[p.hash]).slice(0, 20), ...all.filter((p) => !vectors[p.hash])].map((p) => [p.hash, `search_document: ${embeddingText(p)}`]));
  writeFileSync(args.export, JSON.stringify({ model: EMBEDDING_MODEL, texts: Object.fromEntries(todo) }));
  console.log(`Wrote ${todo.size} texts to ${args.export}`);
  process.exit(0);
}

// ---- A database of its own, so that made-up repositories never get into the real one ----
const url = new URL(process.env.DATABASE_URL!);
if (!['localhost', '127.0.0.1'].includes(url.hostname)) throw new Error('only for the local database');
const main = new PrismaClient({ datasourceUrl: url.href });
if (!(await main.$queryRaw<unknown[]>`SELECT 1 FROM pg_database WHERE datname = 'codesage_eval'`).length) await main.$executeRawUnsafe('CREATE DATABASE codesage_eval');
await main.$disconnect();
url.pathname = '/codesage_eval';
const dbPackage = join(here, '..', '..', '..', '..', 'packages', 'db');
execFileSync(process.execPath, [createRequire(join(dbPackage, 'package.json')).resolve('prisma/build/index.js'), 'migrate', 'deploy'], { cwd: dbPackage, env: { ...process.env, DATABASE_URL: url.href }, stdio: 'pipe' });

const db = new PrismaClient({ datasourceUrl: url.href });
const store = createIndexStore(db);
const embedder = createEmbedder();
await db.organization.upsert({ where: { id: 'eval' }, create: { id: 'eval', name: 'eval', slug: 'eval', createdAt: new Date() }, update: {} });
await db.githubInstallation.upsert({ where: { id: 1 }, create: { id: 1, organizationId: 'eval', accountLogin: 'eval', accountId: 1, accountType: 'User', repositorySelection: 'all' }, update: {} });

const questions = data.questions.filter((q) => pieces[q.in] && (args.holdout ? q.holdout : !q.holdout));
const found = { words: 0, meaning: 0, both: 0 };
const times: number[] = [];
for (const name of names) {
  const id = Object.keys(data.repositories).indexOf(name) + 1;
  await db.githubRepository.upsert({ where: { id }, create: { id, installationId: 1, fullName: `eval/${name}`, private: false, defaultBranch: 'main', htmlUrl: '' }, update: {} });
  await store.start(id);
  await store.replace(id, data.repositories[name]!.commit, EMBEDDING_MODEL, pieces[name]!);
  // Small repositories are embedded here; for large ones there is the notebook.
  const missing = pieces[name]!.filter((p) => !vectors[p.hash]);
  if (missing.length && missing.length <= 200) {
    for (let at = 0; at < missing.length; at += 16) {
      const batch = missing.slice(at, at + 16);
      (await embedder.documents(batch.map(embeddingText))).forEach((v, k) => (vectors[batch[k]!.hash] = pack(v)));
      saveVectors();
    }
  }
  const have = [...new Set(pieces[name]!.map((p) => p.hash))].filter((h) => vectors[h]);
  for (let at = 0; at < have.length; at += 200) await store.saveEmbeddings(id, have.slice(at, at + 200).map((hash) => ({ hash, embedding: unpack(vectors[hash]!) })));
  if (have.length < new Set(pieces[name]!.map((p) => p.hash)).size) console.log(`${name}: not everything is embedded, "meaning" and "both" don't count yet`);

  for (const q of questions.filter((x) => x.in === name)) {
    const words = await store.byWords(id, q.ask, 40);
    const meaning = have.length ? await store.byMeaning(id, await embedder.question(q.ask), 40) : [];
    const t = performance.now();
    await Promise.all([store.byWords(id, q.ask, 40), have.length ? store.byMeaning(id, unpack(vectors[have[0]!]!), 40) : null]);
    times.push(performance.now() - t);
    const place = (list: Hit[]) => {
      const at = list.findIndex((h) => q.files.includes(h.path));
      return at < 0 ? Infinity : at + 1;
    };
    const both = mergeRanked([words, meaning], 40);
    const places = { words: place(words), meaning: place(meaning), both: place(both) };
    for (const k of ['words', 'meaning', 'both'] as const) if (places[k] <= TOP) found[k]++;
    const show = (n: number) => (n === Infinity ? '-' : String(n)).padStart(4);
    console.log(`${q.id.padEnd(22)} words ${show(places.words)}  meaning ${show(places.meaning)}  both ${show(places.both)}${places.both > TOP ? '   MISSED' : ''}`);
    if (args.show && places.both > TOP) for (const h of both.slice(0, TOP)) console.log(`      ${h.path}:${h.startLine} ${h.name}`);
  }
}
times.sort((a, b) => a - b);
console.log(`\n${args.holdout ? 'Holdout: ' : ''}right file in the first ${TOP} of ${questions.length} questions: words ${found.words}, meaning ${found.meaning}, both ${found.both}. Search time: median ${times[times.length >> 1]?.toFixed(0)} ms, slowest ${times.at(-1)?.toFixed(0)} ms`);
await db.$disconnect();
