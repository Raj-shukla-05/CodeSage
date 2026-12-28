import { describe, expect, it } from 'vitest';
import { numberPatch } from '@codesage/github';
import { issueText, issuesByFile, matchesReview, parseSavedDiff, reviewLabel, severityCounts, textParts } from '../src/lib/prReview';
import type { Issue } from '../src/types';

const issue = (over: Partial<Issue>): Issue => ({ type: 'bug', severity: 'low', line: 1, path: 'a.ts', description: 'x', recommendation: '', ...over });

describe('reviewLabel', () => {
  it('names pull requests by repo and number, pasted code by language', () => {
    const pr = { language: 'diff', repoFullName: 'acme/api', prNumber: 12 };
    expect(reviewLabel(pr)).toBe('acme/api #12');
    expect(reviewLabel({ language: 'cpp', repoFullName: null, prNumber: null })).toBe('C++');
    expect(matchesReview(pr, ' API ')).toBe(true);
    expect(matchesReview(pr, 'python')).toBe(false);
  });
});

describe('issues', () => {
  it('drops the repeated "path:line" prefix only when it is there', () => {
    expect(issueText({ path: 'a.py', line: 7, description: 'a.py:7 SQL injection. Bad.' })).toBe('SQL injection. Bad.');
    expect(issueText({ path: undefined, line: 7, description: 'Plain text' })).toBe('Plain text');
  });
  it('groups by file, worst file first, in line order', () => {
    const files = issuesByFile([issue({ line: 9 }), issue({ path: 'z.ts', severity: 'critical' }), issue({ line: 2 })]);
    expect(files.map((f) => [f.path, f.issues.map((i) => i.line)])).toEqual([['z.ts', [1]], ['a.ts', [2, 9]]]);
  });
  it('keeps the saved order for equally bad files, so leaked passwords stay first', () => {
    const files = issuesByFile([issue({ path: 'settings.py', severity: 'high' }), issue({ path: 'requirements.txt', severity: 'high' }), issue({ path: 'a.ts' })]);
    expect(files.map((f) => f.path)).toEqual(['settings.py', 'requirements.txt', 'a.ts']);
  });
  it('makes links only of the public security database', () => {
    const osv = 'https://osv.dev/vulnerability/GHSA-x84v-xcm2-53pg';
    expect(textParts(`\`requests\` is old. Details: ${osv}`)).toEqual([{ kind: 'code', text: 'requests' }, { kind: 'text', text: ' is old. Details: ' }, { kind: 'link', text: osv }]);
    for (const text of ['https://evil.example/x', 'https://osv.dev.evil.example/vulnerability/x', 'http://osv.dev/vulnerability/x', 'javascript:alert(1)', 'a ` b']) expect(textParts(text)).toEqual([{ kind: 'text', text }]);
  });
  it('counts severities worst first', () => {
    expect(severityCounts([issue({}), issue({ severity: 'critical' }), issue({})])).toEqual([{ severity: 'critical', count: 1 }, { severity: 'low', count: 2 }]);
  });
});

describe('parseSavedDiff', () => {
  it('reads back what the worker saves', () => {
    const patch = '@@ -1,3 +1,3 @@\n const a = 1;\n---- old\n+++ new\n+\n }';
    const files = parseSavedDiff(`--- a.ts\n${numberPatch(patch)}\n\n--- b.ts\n${numberPatch('@@ -0,0 +1 @@\n+hi')}`);
    expect(files.map((f) => f.path)).toEqual(['a.ts', 'b.ts']);
    expect(files[0].rows).toEqual([
      { kind: 'hunk', line: null, text: '@@ -1,3 +1,3 @@' },
      { kind: 'ctx', line: 1, text: 'const a = 1;' },
      { kind: 'del', line: null, text: '--- old' },
      { kind: 'add', line: 2, text: '++ new' },
      { kind: 'add', line: 3, text: '' },
      { kind: 'ctx', line: 4, text: '}' },
    ]);
  });
  it('handles an empty diff', () => expect(parseSavedDiff('')).toEqual([]));
});
