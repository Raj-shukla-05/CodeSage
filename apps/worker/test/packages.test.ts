import { describe, expect, it, vi } from 'vitest';
import type { GithubPrFile } from '@codesage/github';
import { createOsv, type Advisory } from '../src/pr/osv';
import { checkPackages, compareVersions, readLock, type CheckPackagesInput } from '../src/pr/packages';

const names = (path: string, text: string) => readLock(path, text).map((p) => `${p.name}@${p.version}`);
const lock = (packages: Record<string, object>) => JSON.stringify({ lockfileVersion: 3, packages: { '': { name: 'app', version: '1.0.0' }, ...packages } });
const npm = (version: string, over: object = {}) => ({ version, resolved: `https://registry.npmjs.org/x/-/x-${version}.tgz`, ...over });

describe('readLock', () => {
  it('reads package-lock.json: nested, scoped and renamed packages, only from the public registry', () => {
    const text = lock({
      'node_modules/lodash': npm('4.17.20'),
      'node_modules/a/node_modules/@scope/b': npm('1.0.0-beta.1'),
      'node_modules/alias': npm('2.0.0', { name: 'real' }),
      'node_modules/local': { resolved: 'packages/local', link: true },
      'packages/local': { version: '1.0.0' },
      'node_modules/@acme/private': npm('1.0.0', { resolved: 'https://npm.acme.io/x.tgz' }),
      'node_modules/bad name!': npm('1.0.0'),
    });
    expect(names('web/package-lock.json', text)).toEqual(['lodash@4.17.20', '@scope/b@1.0.0-beta.1', 'real@2.0.0']);
    expect(names('package-lock.json', JSON.stringify({ lockfileVersion: 1, dependencies: { a: { version: '1.0.0', dependencies: { b: { version: '2.0.0' } } } } }))).toEqual(['a@1.0.0', 'b@2.0.0']);
  });

  it('reads pnpm-lock.yaml of any age, and only its packages', () => {
    const now = "lockfileVersion: '9.0'\n\nimporters:\n\n  .:\n    dependencies:\n      x:\n        version: 9.9.9\n\npackages:\n\n  '@babel/core@7.1.0':\n    resolution: {integrity: sha512-x}\n\n  lodash@4.17.20:\n    resolution: {}\n\n  local@file:../local:\n    resolution: {}\n\nsnapshots:\n\n  other@1.0.0:\n    dependencies: {}\n";
    expect(names('pnpm-lock.yaml', now)).toEqual(['@babel/core@7.1.0', 'lodash@4.17.20']);
    expect(names('pnpm-lock.yaml', 'packages:\n\n  /@babel/core@7.1.0(react@19.0.0):\n    x: 1\n\n  /lodash/4.17.20:\n    x: 1\n')).toEqual(['@babel/core@7.1.0', 'lodash@4.17.20']);
  });

  it('reads pinned requirements', () => {
    expect(names('requirements-dev.txt', 'Django==3.2.0 ; python_version > "3"\nrequests[socks] == 2.19.1 # why\nflask>=2\n-r base.txt\nx==1.*\n')).toEqual(['Django@3.2.0', 'requests@2.19.1']);
  });
});

it('puts versions in order', () => {
  const sorted = ['1.10.0', '1.9.0', '1.10.0-beta.1', '2.0', '1.9.0.1', '1.9.0+build'].sort(compareVersions);
  expect(sorted).toEqual(['1.9.0', '1.9.0+build', '1.9.0.1', '1.10.0-beta.1', '1.10.0', '2.0']);
});

const file = (filename: string, patch?: string, over: Partial<GithubPrFile> = {}): GithubPrFile => ({ filename, status: 'modified', additions: 1, deletions: 0, changes: 1, patch, ...over });
const hole = (id: string, over: Partial<Advisory> = {}, name = 'lodash', fixed?: string): Advisory => ({ id, aliases: [], summary: 'Command Injection in lodash', severity: 'high', affected: [{ name, events: [{ introduced: '0' }, ...(fixed ? [{ fixed }] : [])] }], ...over });
const manifest = file('package.json', '@@ -5,2 +5,3 @@\n   "dependencies": {\n+    "lodash": "4.17.20",\n   }');

function setup(over: Partial<CheckPackagesInput> = {}, holes: Record<string, Advisory[]> = {}) {
  const findAdvisories = vi.fn<CheckPackagesInput['findAdvisories']>(async (p) => p.map((x) => holes[x.name] ?? []));
  const onError = vi.fn();
  const input: CheckPackagesInput = {
    files: [manifest, file('package-lock.json')],
    isIgnored: () => false,
    isPrivate: async () => false,
    read: async () => ({ before: lock({ 'node_modules/old': npm('1.0.0') }), after: lock({ 'node_modules/old': npm('1.0.0'), 'node_modules/lodash': npm('4.17.20') }) }),
    findAdvisories,
    onError,
    ...over,
  };
  return { run: () => checkPackages(input), findAdvisories, onError };
}

describe('checkPackages', () => {
  it('asks only about new packages and comments on the line that brings one in', async () => {
    const t = setup({}, { lodash: [hole('GHSA-1', {}, 'lodash', '4.17.21'), hole('GHSA-2', { severity: 'medium' }, 'lodash', '4.17.23'), hole('PYSEC-1', { aliases: ['GHSA-1'], severity: null })] });
    const r = await t.run();
    expect(t.findAdvisories).toHaveBeenCalledWith([{ ecosystem: 'npm', name: 'lodash', version: '4.17.20' }]);
    expect(r).toMatchObject({ listed: [], notes: [] });
    expect(r.findings).toMatchObject([{ scanner: 'package', path: 'package.json', line: 6, severity: 'high', title: '`lodash` 4.17.20 has 2 known security holes' }]);
    expect(r.findings[0]!.explanation).toBe('The worst one: Command Injection in lodash (rated high). Version 4.17.23 fixes all of them. Details: https://osv.dev/vulnerability/GHSA-1');
  });

  it('lists a package nobody asked for directly, worst first', async () => {
    const t = setup({ files: [file('package-lock.json')], read: async () => ({ before: null, after: lock({ 'node_modules/lodash': npm('4.17.20'), 'node_modules/evil': npm('1.0.0') }) }) }, { lodash: [hole('GHSA-1')], evil: [hole('MAL-2026-1', { severity: null })] });
    const r = await t.run();
    expect(r.findings).toEqual([]);
    expect(r.listed).toMatchObject([
      { path: 'package-lock.json', severity: 'critical', title: '`evil` 1.0.0 is reported as malware' },
      { severity: 'high', explanation: expect.stringContaining('There is no fixed version yet.') },
    ]);
  });

  it('comments on the line in requirements.txt, whatever way the name is written', async () => {
    const t = setup({ files: [file('requirements.txt', '@@ -0,0 +1,2 @@\n+flask>=2\n+My_Pkg==1.0')], read: async () => ({ before: null, after: 'flask>=2\nMy_Pkg==1.0' }) }, { My_Pkg: [hole('PYSEC-9', {}, 'my-pkg', '1.1')] });
    expect((await t.run()).findings).toMatchObject([{ path: 'requirements.txt', line: 2, explanation: expect.stringContaining('Version 1.1 fixes it.') }]);
  });

  it('sends nothing for a private repository, and says so', async () => {
    const read = vi.fn();
    const t = setup({ isPrivate: async () => true, read });
    expect(await t.run()).toEqual({ findings: [], listed: [], notes: ['Packages not checked for known security holes: this repository is private, and package names are only looked up for public ones'] });
    expect(t.findAdvisories).not.toHaveBeenCalled();
    expect(read).not.toHaveBeenCalled();
  });

  it('goes on without an answer, and says what was not checked', async () => {
    const down = setup({ findAdvisories: async () => Promise.reject(new Error('down')) });
    expect((await down.run()).notes).toEqual(['Packages not checked for known security holes: the lookup did not work this time']);
    expect(down.onError).toHaveBeenCalledOnce();
    const broken = setup({ files: [file('package-lock.json'), file('yarn.lock')], read: async () => ({ before: null, after: '<<<<<<< HEAD' }) });
    expect((await broken.run()).notes).toEqual([expect.stringContaining("isn't supported yet: `yarn.lock`"), expect.stringContaining('unreadable files: `package-lock.json`')]);
  });

  it('asks nothing when no lock file changed, was removed or is ignored', async () => {
    const isPrivate = vi.fn(async () => false);
    for (const over of [{ files: [manifest] }, { files: [file('package-lock.json', undefined, { status: 'removed' })] }, { isIgnored: () => true }]) expect(await setup({ ...over, isPrivate }).run()).toEqual({ findings: [], listed: [], notes: [] });
    expect(isPrivate).not.toHaveBeenCalled();
  });

  it('keeps markup, links and pings from the public database out of the comment', async () => {
    const t = setup({}, { lodash: [hole('GHSA-1', { summary: '![x](https://evil.example/a) <b>@everyone</b>\n# hi' })] });
    expect((await t.run()).findings[0]!.explanation).toMatch(/^!x\( beveryone\/b hi \(rated high\)\./);
  });
});

describe('createOsv', () => {
  const pkg = (name: string) => ({ ecosystem: 'npm' as const, name, version: '1.0.0' });
  const answer = (body: unknown, status = 200) => new Response(JSON.stringify(body), { status });

  it('sends names and versions only, follows pages and reads the details once', async () => {
    const sent: { url: string; body?: { queries: object[] } }[] = [];
    const osv = createOsv((async (url: string, init?: RequestInit) => {
      const body = init?.body ? (JSON.parse(init.body as string) as { queries: { page_token?: string }[] }) : undefined;
      sent.push({ url, body });
      if (url.endsWith('/vulns/GHSA-old')) return answer({ id: 'GHSA-old', withdrawn: '2026-01-01' });
      if (url.includes('/vulns/')) return answer({ id: 'GHSA-1', summary: 'Bad', database_specific: { severity: 'MODERATE' }, affected: [{ package: { name: 'a', ecosystem: 'npm' }, ranges: [{ type: 'GIT', events: [{ fixed: 'abc' }] }, { type: 'SEMVER', events: [{ introduced: '0' }, { fixed: '1.2.0' }] }] }] });
      if (body!.queries[0]!.page_token) return answer({ results: [{ vulns: [{ id: 'GHSA-old' }] }] });
      return answer({ results: [{ vulns: [{ id: 'GHSA-1' }], next_page_token: 'p2' }, {}, { vulns: [{ id: 'GHSA-1' }] }] });
    }) as typeof fetch);
    const r = await osv([pkg('a'), pkg('b'), pkg('c')]);
    const one = { id: 'GHSA-1', aliases: [], summary: 'Bad', severity: 'medium', affected: [{ name: 'a', events: [{ introduced: '0' }, { fixed: '1.2.0' }] }] };
    expect(r).toEqual([[one], [], [one]]);
    expect(sent).toHaveLength(4);
    expect(sent[0]).toEqual({ url: 'https://api.osv.dev/v1/querybatch', body: { queries: ['a', 'b', 'c'].map((name) => ({ package: { name, ecosystem: 'npm' }, version: '1.0.0' })) } });
  });

  it('tries twice, then fails; a hole without details still counts', async () => {
    const down = vi.fn(async () => answer({}, 503));
    await expect(createOsv(down as unknown as typeof fetch, { retryDelayMs: 0 })([pkg('a')])).rejects.toThrow('503');
    expect(down).toHaveBeenCalledTimes(2);
    const half = createOsv((async (url: string) => (url.includes('/vulns/') ? answer({}, 500) : answer({ results: [{ vulns: [{ id: 'GHSA-1' }] }] }))) as typeof fetch, { retryDelayMs: 0 });
    expect(await half([pkg('a')])).toMatchObject([[{ id: 'GHSA-1', severity: null }]]);
  });
});
