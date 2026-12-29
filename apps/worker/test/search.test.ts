import { readFileSync } from 'node:fs';
import { gzipSync } from 'node:zlib';
import { describe, expect, it, vi } from 'vitest';
import { buildIndex, type BuildDeps } from '../src/search/buildIndex';
import { createEmbedder, EMBEDDING_MODEL } from '../src/search/embed';
import { isIndexed, splitArchive, splitFile, type Piece } from '../src/search/pieces';
import { mergeRanked, searchCode } from '../src/search/search';
import type { Hit, IndexStore } from '../src/search/store';
import { splitWords } from '../src/search/words';

const log = { info: vi.fn(), warn: vi.fn(), error: vi.fn(), debug: vi.fn() } as never;
const hit = (id: string): Hit => ({ id, path: `${id}.ts`, startLine: 1, endLine: 2, name: '', text: '' });

describe('splitWords', () => {
  it('splits names the way people say them', () => {
    expect(splitWords('getUserById(APP_SECRET)')).toBe('getuserbyid get user by id appsecret app secret');
    expect(splitWords('parseHTMLText snake_case plain')).toBe('parsehtmltext parse html text snakecase snake case plain');
  });
});

describe('splitFile', () => {
  const body = (n: number) => Array.from({ length: n }, (_, i) => `  step(${i}, 'some text to fill the line');`).join('\n');

  it('makes one piece per function, with the comment above it', async () => {
    const text = `import x from 'x';\n\nexport function first() {\n${body(12)}\n}\n\n/** Why it exists. */\nexport function second() {\n${body(12)}\n}\n`;
    const pieces = await splitFile('src/a.ts', text);
    expect(pieces.map((p) => p.name)).toEqual(['first', 'second']);
    expect(pieces[1]!.text.startsWith('/** Why it exists. */')).toBe(true);
    expect(text.split('\n')[pieces[1]!.startLine - 1]).toBe('/** Why it exists. */');
  });

  it('covers every line once and keeps the name in every part of a long function', async () => {
    const text = `def big():\n${Array.from({ length: 200 }, (_, i) => `    run(${i})  # line`).join('\n')}`;
    const pieces = await splitFile('a.py', text);
    expect(pieces.length).toBeGreaterThan(1);
    expect(pieces.every((p) => p.name === 'big' && p.text.length <= 2_000)).toBe(true);
    expect(pieces.map((p) => p.text).join('\n')).toBe(text);
    expect(pieces.slice(1).every((p, i) => p.startLine === pieces[i]!.endLine + 1)).toBe(true);
  });

  it('names methods after their class, and lets small ones share a piece', async () => {
    const [piece, ...rest] = await splitFile('a.ts', 'class Cart {\n  total() { return 1; }\n  clear() {}\n}\n');
    expect(rest).toEqual([]);
    expect(piece!.name).toBe('Cart, Cart.total, Cart.clear');
  });

  it('splits Markdown at headings, not at comments in code blocks', async () => {
    const pieces = await splitFile('README.md', `# Setup\n${'word '.repeat(100)}\n\`\`\`\n# not a heading\n\`\`\`\n## Deploy\n${'word '.repeat(100)}`);
    expect(pieces.map((p) => p.name)).toEqual(['Setup', 'Deploy']);
  });

  it('hides secrets, and what Postgres can not store', async () => {
    const password = ['hunter', '2xK9', 'qLm'].join('');
    const [piece] = await splitFile('config.py', `DB_PASSWORD = "${password}"\0\nname = "${'😀'.repeat(1_500)}"\n`);
    expect(piece!.text).toContain('[secret hidden]');
    expect(JSON.stringify(piece)).not.toContain(password);
    expect(piece!.text).not.toContain('\0');
    expect(Buffer.from(piece!.text).toString()).toBe(piece!.text);
  });

  it('gives the same hash to the same code only', async () => {
    const [[a], [b], [c]] = await Promise.all([splitFile('a.ts', 'const a = 1;'), splitFile('a.ts', 'const a = 1;'), splitFile('a.ts', 'const a = 2;')]);
    expect(a!.hash).toBe(b!.hash);
    expect(a!.hash).not.toBe(c!.hash);
  });

  it('leaves out tests and generated files', () => {
    expect(['src/a.ts', 'README.md', 'src/latest.ts', 'app/contest/page.tsx'].every(isIndexed)).toBe(true);
    expect(['src/a.test.ts', 'tests/a.py', 'test_a.py', 'dist/a.js', 'src/contract.generated.ts'].some(isIndexed)).toBe(false);
  });
});

describe('splitArchive', () => {
  it('reads code and Markdown in a thread and respects .codesage.yml', async () => {
    const file = (name: string, text: string) => {
      const head = Buffer.alloc(512);
      head.write(`repo/${name}`);
      head.write(text.length.toString(8).padStart(11, '0'), 124);
      head.write('0', 156);
      return Buffer.concat([head, Buffer.from(text), Buffer.alloc((512 - (text.length % 512)) % 512)]);
    };
    const archive = gzipSync(Buffer.concat([file('a.ts', 'export const a = 1;'), file('README.md', '# Hi'), file('old/b.ts', 'export const b = 1;'), file('package.json', '{}'), file('a.test.ts', 'x();'), Buffer.alloc(1024)]));
    expect((await splitArchive({ archive, ignore: ['old/**'] })).map((p) => p.path)).toEqual(['a.ts', 'README.md']);
  }, 40_000);
});

describe('searching', () => {
  it('puts what both lists agree on first', () => {
    expect(mergeRanked([[hit('1'), hit('2'), hit('3')], [hit('3'), hit('4')]], 3).map((h) => h.id)).toEqual(['3', '1', '2']);
  });

  it('still searches by words when the embedding model is off', async () => {
    const onError = vi.fn();
    const store = { byWords: vi.fn(async () => [hit('1')]), byMeaning: vi.fn() };
    const embedder = { question: async () => Promise.reject(new Error('off')) };
    expect((await searchCode(7, 'where?', 8, { store, embedder, onError })).map((h) => h.id)).toEqual(['1']);
    expect(store.byWords).toHaveBeenCalledWith(7, 'where?', 40);
    expect(onError).toHaveBeenCalledOnce();
  });
});

describe('createEmbedder', () => {
  const answering = (embeddings: unknown, status = 200) => vi.fn(async () => new Response(JSON.stringify({ embeddings }), { status }));
  const vector = Array(768).fill(0.1);

  it('marks documents and questions for the model', async () => {
    const doFetch = answering([vector]);
    const embedder = createEmbedder({ baseUrl: 'http://x/', doFetch });
    await embedder.documents(['code']);
    await embedder.question('why?');
    const sent = doFetch.mock.calls.map((c) => [(c as unknown[])[0], JSON.parse(((c as unknown[])[1] as RequestInit).body as string).input]);
    expect(sent).toEqual([['http://x/api/embed', ['search_document: code']], ['http://x/api/embed', ['search_query: why?']]]);
  });

  it('refuses answers that do not fit', async () => {
    await expect(createEmbedder({ doFetch: answering([[1, 2]]) }).documents(['a'])).rejects.toThrow();
    await expect(createEmbedder({ doFetch: answering([vector]) }).documents(['a', 'b'])).rejects.toThrow('left out');
    await expect(createEmbedder({ doFetch: answering([], 404) }).documents(['a'])).rejects.toThrow('404');
  });
});

describe('buildIndex', () => {
  const piece = (hash: string): Piece => ({ path: 'a.ts', startLine: 1, endLine: 1, name: 'a', text: 'a', hash });

  function setup(over: { deps?: Partial<BuildDeps>; github?: Partial<BuildDeps['github']>; store?: Partial<IndexStore> } = {}) {
    let waiting = [piece('1'), piece('2')];
    const store = {
      start: vi.fn(async () => {}),
      current: vi.fn(async () => null),
      replace: vi.fn(async () => true),
      fail: vi.fn(async () => {}),
      ready: vi.fn(async () => {}),
      remove: vi.fn(async () => {}),
      withoutEmbedding: vi.fn(async () => waiting),
      saveEmbeddings: vi.fn(async () => void (waiting = [])),
      byWords: vi.fn(),
      byMeaning: vi.fn(),
      ...over.store,
    } as unknown as IndexStore;
    const deps: BuildDeps = {
      loadRepository: async () => ({ installationId: 1, fullName: 'a/b', defaultBranch: 'main', suspended: false }),
      github: { isPrivate: async () => false, branchHead: async () => 'new', repoFile: async () => 'ignore: ["old/**"]', repoArchive: vi.fn(async () => new Uint8Array(1)), ...over.github },
      split: vi.fn(async () => [piece('1'), piece('2')]),
      store,
      embedder: { documents: vi.fn(async (t: string[]) => t.map(() => [1])) },
      maxPieces: 5,
      log,
      ...over.deps,
    };
    return { store, deps, run: (number = 1) => buildIndex(7, { number, max: 3 }, deps) };
  }

  it('saves the pieces first and embeds them afterwards', async () => {
    const t = setup();
    expect(await t.run()).toBe('done');
    expect(t.deps.split).toHaveBeenCalledWith({ archive: new Uint8Array(1), ignore: ['old/**'] });
    expect(t.store.replace).toHaveBeenCalledWith(7, 'new', EMBEDDING_MODEL, [piece('1'), piece('2')]);
    expect(t.store.saveEmbeddings).toHaveBeenCalledWith(7, [{ hash: '1', embedding: [1] }, { hash: '2', embedding: [1] }]);
    // Clicking "update" during the embedding shows "building" and starts no second job: this one has to clear it.
    expect(vi.mocked(t.store.ready).mock.invocationCallOrder[0]).toBeGreaterThan(vi.mocked(t.store.saveEmbeddings).mock.invocationCallOrder[0]!);
  });

  it('only finishes the embeddings when the commit is the same', async () => {
    const t = setup({ store: { current: async () => ({ commit: 'new', model: EMBEDDING_MODEL }) } });
    expect(await t.run()).toBe('done');
    expect(t.deps.github.repoArchive).not.toHaveBeenCalled();
    expect(t.store.ready).toHaveBeenCalled();
    expect(t.store.saveEmbeddings).toHaveBeenCalled();
  });

  it('deletes the index of a repository that turned private, and reads nothing', async () => {
    const t = setup({ github: { isPrivate: async () => true } });
    expect(await t.run()).toBe('skipped');
    expect(t.store.remove).toHaveBeenCalledWith(7);
    expect(t.deps.github.repoArchive).not.toHaveBeenCalled();
  });

  it('skips disconnected and suspended repositories', async () => {
    expect(await setup({ deps: { loadRepository: async () => null } }).run()).toBe('skipped');
    expect(await setup({ deps: { loadRepository: async () => ({ installationId: 1, fullName: 'a/b', defaultBranch: 'main', suspended: true }) } }).run()).toBe('skipped');
    const gone = setup({ store: { replace: async () => false } });
    expect(await gone.run()).toBe('skipped');
    expect(gone.deps.embedder.documents).not.toHaveBeenCalled();
  });

  it('says when a repository is too large', async () => {
    const t = setup({ deps: { maxPieces: 1 } });
    expect(await t.run()).toBe('failed');
    expect(t.store.fail).toHaveBeenCalledWith(7, expect.stringContaining('the limit is 1'));
    expect(t.store.replace).not.toHaveBeenCalled();
    expect(await setup({ github: { repoArchive: async () => null } }).run()).toBe('failed');
  });

  it('marks the index as failed on the last attempt, but not when only the embeddings are missing', async () => {
    const broken = () => setup({ github: { branchHead: async () => Promise.reject(new Error('GitHub is down')) } });
    const early = broken();
    await expect(early.run(1)).rejects.toThrow('GitHub is down');
    expect(early.store.fail).not.toHaveBeenCalled();
    const last = broken();
    await expect(last.run(3)).rejects.toThrow();
    expect(last.store.fail).toHaveBeenCalled();
    const noModel = setup({ deps: { embedder: { documents: async () => Promise.reject(new Error('off')) } } });
    await expect(noModel.run(3)).rejects.toThrow('off');
    expect(noModel.store.fail).not.toHaveBeenCalled();
    expect(noModel.store.ready).toHaveBeenCalled();
  });
});

describe('questions for the search', () => {
  it('have an id of their own and a repository', () => {
    const { questions, repositories } = JSON.parse(readFileSync(new URL('../evals/search/questions.json', import.meta.url), 'utf8')) as { questions: { id: string; in: string; files: string[] }[]; repositories: object };
    expect(new Set(questions.map((q) => q.id)).size).toBe(questions.length);
    expect(questions.every((q) => q.in in repositories && q.files.length > 0)).toBe(true);
  });
});
