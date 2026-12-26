import { describe, expect, it } from 'vitest';
import { isAlreadyReported, issueLinePrefix, issuesCheck, issuesHeadline, withoutReported, type ReviewDraft } from '../src';

const comment = (head: string, line: number, over: { path?: string; start_line?: number; fp?: string } = {}) => ({
  path: over.path ?? 'validator/history.py',
  line,
  side: 'RIGHT' as const,
  ...(over.start_line ? { start_line: over.start_line, start_side: 'RIGHT' as const } : {}),
  body: `**${head}**\n\nWhy.\n\n<!-- codesage:fp=${over.fp ?? '000000000000'} -->`,
});
// Real titles from email-validator#1: the same bug, worded differently on two runs.
const december23 = comment('Critical · Security: SQL Injection vulnerability in find_results', 7, { fp: 'b4f304d84f8e' });
const december26 = comment('Critical · Security: SQL injection in find_results', 7, { fp: '226d1bcd6854' });

describe('isAlreadyReported', () => {
  it('recognises the same problem in other words', () => {
    expect(isAlreadyReported(december26, [december23])).toBe(true);
    expect(isAlreadyReported(comment('High · Security: Unsafe query', 8, { start_line: 7, fp: 'aaaaaaaaaaaa' }), [december23])).toBe(true);
  });

  it('keeps other kinds of problems, other lines and other files', () => {
    expect(isAlreadyReported(comment('High · Bug: Wrong column', 7, { fp: 'aaaaaaaaaaaa' }), [december23])).toBe(false);
    expect(isAlreadyReported(comment('High · Security: Other', 12, { fp: 'aaaaaaaaaaaa' }), [december23])).toBe(false);
    expect(isAlreadyReported(comment('High · Security: Other', 7, { path: 'b.py', fp: 'aaaaaaaaaaaa' }), [december23])).toBe(false);
  });

  it('reports again when the commented code changed, unless it is word for word the same finding', () => {
    expect(isAlreadyReported(december26, [{ ...december23, line: null }])).toBe(false);
    expect(isAlreadyReported(december23, [{ ...december23, line: null }])).toBe(true);
  });
});

describe('withoutReported', () => {
  const fresh = comment('High · Bug: ZeroDivisionError in success_rate', 13, { path: 'export_results.py', fp: 'a6ad5a052cf3' });
  const headline = issuesHeadline(['critical', 'high'], 0);
  const list = `### Issues\n${issueLinePrefix('critical', 'validator/history.py', 7, 'SQL injection in find_results')} Why.\n${issueLinePrefix('high', 'export_results.py', 13, 'ZeroDivisionError in success_rate')} Why.`;
  const draft: ReviewDraft = {
    repositoryId: 1,
    headSha: 'abc',
    body: `Summary\n\n${headline}\n\nend`,
    fallbackBody: `Summary\n\n${headline}\n\n${list}\n\nend`,
    comments: [december26, fresh],
    check: { ...issuesCheck(['critical', 'high'], 0), summary: 's' },
  };

  it('drops the repeat and corrects every count', () => {
    const out = withoutReported(draft, [december23]);
    expect(out.comments).toEqual([fresh]);
    expect(out.body).toBe('Summary\n\n**1 new issue found** (1 high). 1 issue already reported on an earlier commit.\n\nend');
    expect(out.fallbackBody).not.toContain('SQL injection');
    expect(out.fallbackBody).toContain('ZeroDivisionError');
    expect(out.check).toEqual({ conclusion: 'neutral', title: '1 new issue found (1 high), 1 already reported', summary: 's' });
  });

  it('says so when nothing is new, and leaves the draft alone when nothing repeats', () => {
    const none = withoutReported(draft, [december23, fresh]);
    expect(none.body).toContain('**No new issues found.** 2 issues already reported');
    expect(none.fallbackBody).not.toContain('### Issues');
    expect(none.check).toMatchObject({ conclusion: 'neutral', title: 'No new issues, 2 already reported' });
    expect(withoutReported(draft, [])).toBe(draft);
  });
});
