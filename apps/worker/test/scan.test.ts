import { describe, expect, it } from 'vitest';
import { isAlreadyReported, type GithubPrFile } from '@codesage/github';
import { toReviewComment } from '../src/pr/format';
import { limitScan, repeatsScan, scanSecrets, type ScanFinding } from '../src/pr/scan';

const file = (filename: string, patch: string | undefined, over: Partial<GithubPrFile> = {}): GithubPrFile => ({ filename, status: 'modified', additions: 1, deletions: 0, changes: 1, patch, ...over });
const added = (...lines: string[]) => `@@ -0,0 +1,${lines.length} @@\n${lines.map((l) => `+${l}`).join('\n')}`;
const never = () => false;
const token = (c: string) => `ghp_${`aZ3kQ9mB7${c}`.repeat(4)}`;

describe('scanSecrets', () => {
  it('reports what this pull request adds, and says what was there before', () => {
    const r = scanSecrets([file('a.ts', `@@ -1,2 +1,2 @@\n const old = "${token('x')}";\n+const mine = "${token('y')}";`), file('b.env', added('DB_PASSWORD=blue-Horse-77'))], never);
    expect(r.findings).toMatchObject([
      { path: 'a.ts', line: 2, severity: 'critical', title: 'This looks like a GitHub token', evidence: 'const mine = "[secret hidden]";' },
      { path: 'b.env', line: 1, severity: 'high' },
    ]);
    expect(r.notes).toEqual([expect.stringContaining("doesn't change, in `a.ts`")]);
  });

  it('hides secrets in ignored files too, without reporting them', () => {
    const r = scanSecrets([file('a.ts', added(`x("${token('x')}")`))], () => true);
    expect(r).toMatchObject({ findings: [], notes: [], files: [{ patch: added('x("[secret hidden]")') }] });
  });

  it('says which files it could not check', () => {
    const r = scanSecrets([file('big.sql', undefined), file('logo.png', undefined), file('old.ts', undefined, { status: 'removed' }), file('moved.ts', undefined, { status: 'renamed', changes: 0 })], never);
    expect(r.notes).toEqual(['Not checked for passwords and keys, GitHub sent no diff: `big.sql`']);
  });

  it('tells two leaks on lines that look the same apart, without using the secret', () => {
    const prints = (...t: string[]) => scanSecrets([file('a.ts', added(...t.map((x) => `add("${x}")`)))], never).findings.map((f) => f.fingerprint);
    const both = prints(token('x'), token('y'));
    expect(new Set(both).size).toBe(2);
    expect(prints(token('p'), token('q'))).toEqual(both);
  });
});

describe('next to other comments', () => {
  const [secret] = scanSecrets([file('a.ts', added(`login("${token('x')}")`))], never).findings as [ScanFinding];
  const ai = (title: string, line = 1) => ({ path: 'a.ts', line, endLine: line, title, explanation: '' });

  it('drops what an AI says about the same secret, not its other findings', () => {
    expect(repeatsScan(ai('Hardcoded credential'), [secret])).toBe(true);
    expect(repeatsScan(ai('Token is exposed in source code'), [secret])).toBe(true);
    expect(repeatsScan(ai('The result of login is never awaited'), [secret])).toBe(false);
    expect(repeatsScan(ai('Hardcoded credential', 2), [secret])).toBe(false);
  });

  it('is recognised by its fingerprint only, never by its place', () => {
    const mine = toReviewComment(secret);
    const other = { ...mine, body: '**High · Security: SQL injection**\n\n<!-- codesage:fp=aaaaaaaaaaaa -->' };
    expect(isAlreadyReported(mine, [other])).toBe(false);
    expect(isAlreadyReported(other, [mine])).toBe(false);
    expect(isAlreadyReported(mine, [{ ...mine, line: null }])).toBe(true);
  });

  it('puts the worst first and says how many got no comment', () => {
    const many = Array.from({ length: 32 }, (_, i): ScanFinding => ({ ...secret, line: i, severity: i === 31 ? 'critical' : 'high' }));
    const { shown, note } = limitScan(many);
    expect(shown).toHaveLength(30);
    expect(shown[0]!.line).toBe(31);
    expect(note).toBe('2 more security findings without a comment, in `a.ts`');
    expect(limitScan([secret]).note).toBeNull();
  });
});
