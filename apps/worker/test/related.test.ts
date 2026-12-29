import { execFileSync } from 'node:child_process';
import { mkdirSync, mkdtempSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { dirname, join } from 'node:path';
import { gzipSync } from 'node:zlib';
import { describe, expect, it, vi } from 'vitest';
import { readArchive } from '../src/code/archive';
import { findRelatedCode } from '../src/code/related';
import { createResolver } from '../src/code/resolve';
import { analyseArchive, readRelated, type RelatedInput } from '../src/pr/related';

/** The whole new file as one part of a diff, with "+" on the lines that contain `mark`. */
const patchOf = (text: string, mark: string) => {
  const lines = text.split('\n');
  return [`@@ -1,${lines.length} +1,${lines.length} @@`, ...lines.map((l) => (l.includes(mark) ? `+${l}` : ` ${l}`))].join('\n');
};
const find = async (files: Record<string, string>, path: string, mark: string, more: { isNew?: boolean; maxChars?: number; alsoChanged?: string[] } = {}) =>
  findRelatedCode(new Map(Object.entries(files)), [{ path, patch: patchOf(files[path]!, mark), isNew: more.isNew ?? false }], { changedPaths: [path, ...(more.alsoChanged ?? [])], maxChars: more.maxChars });
const places = (r: Awaited<ReturnType<typeof find>>) => r.map((x) => `${x.path}:${x.start}-${x.end} ${x.why}`);

const duration = '/** In seconds. */\nexport function parse(text: string) {\n  return Number(text); // new\n}\nexport const other = 1;';

describe('who uses what changed', () => {
  it('shows the function around each use, not files that only have the same name', async () => {
    const r = await find(
      {
        'src/duration.ts': duration,
        'src/job.ts': "import { parse } from './duration';\n\nexport function start() {\n  setInterval(run, parse('5'));\n}\nexport function stop() {}",
        'src/csv.ts': "import { parse } from 'csv';\n// not ./duration\nparse('x');",
        'src/unused.ts': "import { other } from './duration';\nother;",
      },
      'src/duration.ts',
      'new',
    );
    expect(places(r)).toEqual(['src/job.ts:3-5 uses parse']);
    expect(r[0]!.code).toContain("4     setInterval(run, parse('5'));");
  });

  it('follows index files, new names, default exports, packages, tsconfig paths and require', async () => {
    const r = await find(
      {
        'packages/time/package.json': '{"name":"@acme/time","main":"dist/index.js"}',
        'packages/time/src/index.ts': "export * from './duration';\nexport { parse as read } from './duration.js';",
        'packages/time/src/duration.ts': duration,
        'apps/web/tsconfig.json': '{ // comment\n "extends": "../../tsconfig.base.json", "compilerOptions": { "paths": { "@/*": ["./src/*"], } } }',
        'apps/web/src/a.ts': "import { read } from '@acme/time';\nread('1');",
        'apps/web/src/lib/again.ts': "import { parse } from '@acme/time';\nexport { parse };",
        'apps/web/src/b.ts': "import { parse as p } from '@/lib/again';\np('1');",
        'scripts/c.js': "const { parse } = require('../packages/time/src/duration');\nparse('1');",
      },
      'packages/time/src/duration.ts',
      'new',
    );
    expect(r.map((x) => x.path).sort()).toEqual(['apps/web/src/a.ts', 'apps/web/src/b.ts', 'scripts/c.js']);
    const byDefault = await find({ 'a.ts': 'export default function () {\n  return 1; // new\n}', 'b.ts': "import thing from './a';\nthing();" }, 'a.ts', 'new');
    expect(places(byDefault)).toEqual(['b.ts:2-2 uses the default export of a.ts']);
  });

  it('works for Python: relative imports, whole modules, packages, methods and projects in a subfolder', async () => {
    const r = await find(
      {
        'backend/shop/__init__.py': 'from .stock import reserve',
        'backend/shop/stock.py': 'def reserve(items):\n    return items  # new\n',
        'backend/shop/a.py': 'from . import other, stock\n\ndef a():\n    stock.reserve([])\n',
        'backend/shop/other.py': '',
        'backend/b.py': 'from shop import reserve\nreserve([])\n',
        'backend/c.py': 'def reserve(x):\n    pass\nreserve(1)\n',
      },
      'backend/shop/stock.py',
      'new',
    );
    expect(places(r).sort()).toEqual(['backend/b.py:2-2 uses reserve', 'backend/shop/a.py:3-4 uses reserve']);
    const method = await find(
      { 'm.py': 'class Box:\n    def open(self):\n        return 1  # new\n    def shut(self):\n        pass\n', 'n.py': 'from m import Box\nb = Box()\nb.shut()\nb.open()\n', 'o.py': 'open("x")\nf.open()\n' },
      'm.py',
      'new',
    );
    expect(places(method)).toEqual(['n.py:4-4 uses Box.open']);
  });

  it('leaves out files of the pull request itself, new files, and puts tests last', async () => {
    const use = "import { parse } from './duration';\nparse('1');";
    const files = { 'src/duration.ts': duration, 'src/a.test.ts': use, 'src/b.ts': use, 'src/z.ts': use };
    expect((await find(files, 'src/duration.ts', 'new', { alsoChanged: ['src/b.ts'] })).map((x) => x.path)).toEqual(['src/z.ts', 'src/a.test.ts']);
    expect(await find(files, 'src/duration.ts', 'new', { isNew: true })).toEqual([]);
    const py = { 'm.py': 'def f():\n    return 1  # new\n', 'test_all.py': 'from m import f\nf()\n', 'z.py': 'from m import f\nf()\n' };
    expect((await find(py, 'm.py', 'new')).map((x) => x.path)).toEqual(['z.py', 'test_all.py']);
  });
});

describe('what the new lines use', () => {
  it('shows the definition with its comment, through files that pass it on', async () => {
    const r = await find({ 'src/lib/index.ts': "export * from './duration';", 'src/lib/duration.ts': duration, 'src/a.ts': "import { parse, other } from './lib';\nother;\nparse('1'); // new" }, 'src/a.ts', 'new');
    expect(places(r)).toEqual(['src/lib/duration.ts:1-4 defines parse, used in src/a.ts']);
    expect(r[0]!.code).toContain('In seconds');
  });

  it('shows of a long class only the start and the methods in use', async () => {
    const filler = Array.from({ length: 70 }, (_, i) => `    x${i} = ${i}`).join('\n');
    const r = await find({ 'm.py': `class Box:\n${filler}\n    def open(self):\n        return 1\n    def shut(self):\n        pass\n`, 'n.py': 'from m import Box\nb = Box().open()  # new\n' }, 'n.py', 'new');
    expect(places(r)).toEqual(['m.py:1-10 defines Box, used in n.py', 'm.py:72-73 defines Box.open, used in n.py']);
  });

  it('hides secrets and stays within the limit', async () => {
    const key = ['ghp', '_', 'a1B2c3D4e5F6g7H8i9J0k1L2m3N4o5P6q7R8'].join('');
    const files = { 'k.ts': `export const token = '${key}';`, 'l.ts': `export const long = '${'word '.repeat(50)}';`, 'a.ts': "import { token } from './k';\nimport { long } from './l';\nuse(token, long); // new" };
    const r = await find(files, 'a.ts', 'new');
    expect(r).toHaveLength(2);
    expect(JSON.stringify(r)).not.toContain(key);
    expect(r[0]!.code).toContain('[secret hidden]');
    expect((await find(files, 'a.ts', 'new', { maxChars: 100 })).map((x) => x.path)).toEqual(['k.ts']);
  });

  it('survives broken code and circles', async () => {
    const files = { 'a.ts': "export * from './b';\nimport { x } from './b';\nx(; // new\n}}}", 'b.ts': "export * from './a';" };
    await expect(find(files, 'a.ts', 'new')).resolves.toEqual([]);
  });
});

it('never leaves the repository when it follows an import', () => {
  const r = createResolver(new Map([['src/a.ts', ''], ['x.py', '']]));
  expect([r.js('src/a.ts', '../../etc/passwd'), r.js('src/a.ts', 'react'), r.python('x.py', '....y', 'z')]).toEqual([null, null, null]);
});

/** A real archive, made the way GitHub makes them. */
function archiveOf(files: Record<string, string>): Uint8Array {
  const dir = mkdtempSync(join(tmpdir(), 'codesage-archive-'));
  try {
    const git = (...args: string[]) => execFileSync('git', ['-C', dir, '-c', 'user.name=t', '-c', 'user.email=t@example.com', '-c', 'core.autocrlf=false', '-c', 'core.longpaths=true', ...args]);
    git('init', '-q');
    for (const [path, text] of Object.entries(files)) {
      mkdirSync(join(dir, dirname(path)), { recursive: true });
      writeFileSync(join(dir, path), text);
    }
    git('add', '-A');
    git('commit', '-qm', 'x');
    return new Uint8Array(git('archive', '--format=tar.gz', '--prefix=acme-app-abc/', 'HEAD'));
  } finally {
    rmSync(dir, { recursive: true, force: true });
  }
}

describe('the archive', () => {
  const long = `src/${'long-folder-name/'.repeat(7)}a.ts`;
  const files = { [long]: 'ü', 'src/duration.ts': duration, 'src/job.ts': "import { parse } from './duration';\nparse('5');", 'logo.svg': 'x', 'dist/a.js': 'x', 'package.json': '{}' };
  const archive = archiveOf(files);

  it('gives code and settings files, with long paths, and skips the rest', () => {
    const read = readArchive(archive, { skip: (p) => p.startsWith('dist/') });
    expect([...read.keys()].sort()).toEqual(['package.json', long, 'src/duration.ts', 'src/job.ts'].sort());
    expect(read.get(long)).toBe('ü');
  });

  it('is read in a thread of its own, without what the repository ignores', async () => {
    const input = { archive, changed: [{ path: 'src/duration.ts', patch: patchOf(duration, 'new'), isNew: false }], changedPaths: ['src/duration.ts'], ignore: [] as string[] };
    const [found, ignored] = await Promise.all([analyseArchive(input), analyseArchive({ ...input, ignore: ['src/job.ts'] })]);
    expect(places(found)).toEqual(['src/job.ts:2-2 uses parse']);
    expect(ignored).toEqual([]);
  }, 40_000);

  it('refuses a damaged one', () => {
    expect(() => readArchive(new Uint8Array([1, 2, 3]), { skip: () => false })).toThrow();
    const bad = Buffer.alloc(1024);
    bad.write('a.ts');
    bad.write('-7', 124);
    expect(() => readArchive(gzipSync(bad), { skip: () => false })).toThrow('damaged');
  });
});

describe('without related code the review goes on', () => {
  const run = (over: Partial<RelatedInput> = {}, filename = 'a.ts') => {
    const onError = vi.fn();
    const input: RelatedInput = { files: [{ filename, status: 'modified', additions: 1, deletions: 0, changes: 1, patch: '@@ -1 +1 @@\n+x' }], changedPaths: [filename], ignore: [], isPrivate: async () => false, download: async () => new Uint8Array(), analyse: async () => [], onError, ...over };
    return readRelated(input).then((r) => ({ ...r, onError }));
  };
  it('and the notes say why', async () => {
    const failed = await run({ download: async () => Promise.reject(new Error('GitHub is down')) });
    expect(failed.notes).toEqual(['Files outside this pull request were not read: it did not work this time']);
    expect(failed.onError).toHaveBeenCalled();
    expect((await run({ download: async () => null })).notes).toEqual(['Files outside this pull request were not read: the repository is too large']);
  });
  it('and nothing is downloaded for languages it cannot read', async () => {
    const download = vi.fn(async () => new Uint8Array());
    expect(await run({ download }, 'README.md')).toMatchObject({ related: [], notes: [] });
    expect(download).not.toHaveBeenCalled();
  });
});
