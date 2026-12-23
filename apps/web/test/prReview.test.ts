import { describe, expect, it } from 'vitest';
import { numberPatch } from '@codesage/github';
import { issueText, issuesByFile, matchesReview, parseSavedDiff, reviewLabel, severityCounts } from '../src/lib/prReview';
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
