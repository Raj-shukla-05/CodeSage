import { describe, expect, it, vi } from 'vitest';
import type { GithubPrFile } from '@codesage/github';
import { checkCode, lintFiles, type CheckCodeInput } from '../src/pr/lint';
import { lintText } from '../src/pr/linters';
import { repeatsScan } from '../src/pr/scan';

const rules = (path: string, text: string) => lintText(path, text).map((h) => `${h.rule}:${h.line}`);

describe('Python rules', () => {
  it.each([
    ['a name nobody imported', 'def f(x):\n    return re.sub("a", "b", x)', ['F821:2']],
    ['a command from variables', 'import os, subprocess\ndef f(x):\n    os.system("rm " + x)\n    subprocess.run(f"ls {x}", shell=True)', ['S605:3', 'S602:4']],
    ['text run as code', 'def f(x):\n    exec(x)\n    return eval(x)', ['S102:2', 'S307:3']],
    ['data that can run code', 'import yaml\ndef f(x):\n    return yaml.load(x)', ['S506:3']],
    ['no certificate check', 'import requests\nrequests.get("https://a.example", verify=False)', ['S501:2']],
  ])('finds %s', (_what, text, expected) => {
    expect(rules('a.py', text).sort()).toEqual(expected.sort());
  });

  it.each([
    ['imports and built-in names, new ones too', 'import re\ndef f(x):\n    raise ExceptionGroup(re.sub("a", "b", x), [PythonFinalizationError()])'],
    ['names that come from a star import', 'from tools import *\nrun()'],
    ['names a tool puts there', 'print(_("Hello"))'],
    ['names made while running', 'globals().update({"a": 1})\nprint(a)'],
    ['names in a quoted type', 'def f(x: "models.User"):\n    return x'],
    ['names deleted after use', 'def f():\n    a = 1\n    def g():\n        return a\n    g()\n    del a'],
    ['a fixed text run as code', 'x = eval("1 + 1")'],
    ['fixed commands', 'import os, subprocess\nos.system("clear")\nsubprocess.run("ls | wc -l", shell=True)\nsubprocess.run(["ls", x := "a"])'],
    ['safe loading', 'import yaml\ndef f(x):\n    return yaml.safe_load(x)'],
    ['style', 'import os\nl=1;\nif l == None: pass'],
    ['lines marked as fine', 'x = eval(input())  # noqa: S307'],
  ])('says nothing about %s', (_what, text) => {
    expect(rules('a.py', text)).toEqual([]);
  });

  it('gives up on a file with a syntax error', () => {
    expect(() => lintText('a.py', '{% if x %}\nfoo(bar\n')).toThrow();
  });
});

describe('JavaScript and TypeScript rules', () => {
  const component = (body: string) => `import { useMemo, useState } from 'react';\nexport function A({ a, b }: { a: number; b: number }) {\n${body}\n}`;
  it.each([
    ['a command from variables', 'a.ts', 'import { exec, execSync } from "node:child_process";\nexec(`rm ${x}`);\nexecSync("ls " + x);', ['js-command:2', 'js-command:3']],
    ['a command through the module', 'a.js', 'const cp = require("child_process");\ncp.exec(`rm ${x}`, done);', ['js-command:2']],
    ['text run as code', 'a.mjs', 'eval(x);\nnew Function("a", x);', ['js-eval:1', 'js-eval:2']],
    ['no certificate check', 'a.ts', 'const o = { rejectUnauthorized: false };\nprocess.env.NODE_TLS_REJECT_UNAUTHORIZED = "0";', ['js-certificate:1', 'js-certificate:2']],
    ['a forgotten dependency', 'a.tsx', component('  return <p>{useMemo(() => a * b, [a])}</p>;'), ['js-old-value:3']],
    ['a forgotten dependency of an effect', 'a.tsx', component('  useEffect(() => log(b), [a]);\n  return null;'), ['react-hooks/exhaustive-deps:3']],
    ['a hook that is not always called', 'a.tsx', component('  if (a) return null;\n  const [c] = useState(b);\n  return <p>{c}</p>;'), ['react-hooks/rules-of-hooks:4']],
  ])('finds %s', (_what, path, text, expected) => {
    expect(rules(path, text)).toEqual(expected);
  });

  it.each([
    ['fixed commands and other functions named exec', 'a.ts', 'import { exec, execFile } from "node:child_process";\nexec("ls");\nexecFile("ls", [x]);\n/a/.exec(`${x}`);\ndb.exec(`select ${x}`);'],
    ['exec of something else', 'a.ts', 'exec(`select ${x}`);'],
    ['a certificate check that depends', 'a.ts', 'const o = { rejectUnauthorized: isProduction };'],
    ['a dependency left out on purpose', 'a.tsx', component('  // eslint-disable-next-line react-hooks/exhaustive-deps\n  return <p>{useMemo(() => a * b, [a])}</p>;')],
    ['style and types', 'a.ts', 'var a: any = <any>1\nlet b = a == null'],
  ])('says nothing about %s', (_what, path, text) => {
    expect(rules(path, text)).toEqual([]);
  });

  it('gives up on a file with a syntax error', () => {
    expect(() => lintText('a.ts', 'const = 1')).toThrow();
  });
});

describe('checkCode', () => {
  const whole = 'import json\n\ndef old():\n    return missing()\n\ndef clean(x):\n    return re.sub("a", "", x)\n\ndef both(x):\n    return re.sub("b", "", x)\n';
  const patch = '@@ -4,2 +4,7 @@\n     return missing()\n \n+def clean(x):\n+    return re.sub("a", "", x)\n+\n+def both(x):\n+    return re.sub("b", "", x)';
  const file = (filename: string, p = patch): GithubPrFile => ({ filename, status: 'modified', additions: 5, deletions: 0, changes: 5, patch: p });
  const run = (over: Partial<CheckCodeInput> = {}) => checkCode({ files: [file('a.py')], read: async () => whole, lint: async (f) => f.map((x) => lintText(x.path, x.text)), onError: () => {}, ...over });

  it('checks the whole file and reports each missing name once, on a line of this pull request', async () => {
    const r = await run();
    expect(r).toMatchObject({ notes: [], findings: [{ scanner: 'lint', path: 'a.py', line: 7, endLine: 7, severity: 'high', category: 'bug', title: '`re` is used but never imported or defined' }] });
    const ai = { path: 'a.py', line: 7, endLine: 7, explanation: '' };
    expect(repeatsScan({ ...ai, title: 'The re module is not imported' }, r.findings)).toBe(true);
    expect(repeatsScan({ ...ai, title: 'Removes too many letters' }, r.findings)).toBe(false);
  });

  it('says nothing when the file is not the version in the diff', async () => {
    expect((await run({ read: async () => `# moved\n${whole}` })).findings).toEqual([]);
  });

  it('hides secrets before a linter sees the file', async () => {
    const lint = vi.fn<CheckCodeInput['lint']>(async (f) => f.map(() => []));
    await run({ lint, read: async () => 'password = "blue-Horse-77"\n' });
    expect(lint).toHaveBeenCalledWith([{ path: 'a.py', text: 'password = "[secret hidden]"\n' }]);
  });

  it('leaves risky code in tests alone, but not missing names', async () => {
    const text = 'eval(x)';
    const r = await run({ files: [file('tests/a.py', `@@ -0,0 +1 @@\n+${text}`)], read: async () => text });
    expect(r.findings.map((f) => f.title)).toEqual(['`x` is used but never imported or defined']);
  });

  it('never stops the review: says what was not checked', async () => {
    expect((await run({ read: async () => 'def (' , lint: async () => [null] })).notes).toEqual(['Not checked with linters, too large or not readable as code: `a.py`']);
    const onError = vi.fn();
    expect(await run({ read: async () => Promise.reject(new Error('502')), onError })).toEqual({ findings: [], notes: ['Not checked with linters: they did not work this time'] });
    expect(onError).toHaveBeenCalledOnce();
  });

  it('asks GitHub for nothing when no file can be checked', async () => {
    const read = vi.fn();
    expect(await run({ files: [file('a.go'), file('b.md')], read })).toEqual({ findings: [], notes: [] });
    expect(read).not.toHaveBeenCalled();
  });
});

it('runs in a thread of its own', async () => {
  expect(await lintFiles([{ path: 'a.py', text: 'eval(input())' }, { path: 'b.py', text: 'def (' }, { path: 'c.ts', text: 'eval(x)' }])).toEqual([[{ rule: 'S307', line: 1, endLine: 1 }], null, [{ rule: 'js-eval', line: 1, endLine: 1 }]]);
}, 40_000);

it('stops linters that take too long', async () => {
  await expect(lintFiles([{ path: 'a.ts', text: 'x' }], 1)).rejects.toThrow('took too long');
});
