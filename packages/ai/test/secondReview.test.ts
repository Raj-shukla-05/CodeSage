import { describe, expect, it } from 'vitest';
import { applyVerdicts, buildCheckPrompt, onlyIn, type Report } from '../src/secondReview';

const report = (over: Partial<Report> = {}): Report => ({ path: 'a.ts', line: 3, endLine: 3, severity: 'critical', category: 'bug', title: 'Loop skips the last item', explanation: 'E', ...over });

describe('second reviewer', () => {
  it('only sends on what the first reviewer did not say at the same place', () => {
    const first = [report({ line: 3, endLine: 5 })];
    const far = report({ line: 9, endLine: 9 });
    const otherKind = report({ category: 'security' });
    expect(onlyIn([report({ line: 6, endLine: 6 }), far, otherKind], first)).toEqual([far, otherKind]);
  });

  it('sends on a different problem on the same line', () => {
    const first = [report({ title: 'Redis expiration resets on every failed login attempt', explanation: 'An attacker can keep an account locked.' })];
    const units = report({ title: 'Expiration time uses minutes but Redis expects seconds', explanation: 'The lock ends far too early.' });
    const repeat = report({ title: 'Expiration resets with each failed login', explanation: 'The account stays locked for good.' });
    expect(onlyIn([units, repeat], first)).toEqual([units]);
  });

  it('keeps only a clear yes, with the severity of the checker', () => {
    const reports = ['A', 'B', 'C', 'D', 'E'].map((title) => report({ title }));
    const verdict = { reasoning: 'r', trigger: 'normal_use', promise: 'p', verdict: 'real', severity: 'medium' } as const;
    const { approved, judged } = applyVerdicts(reports, [
      { ...verdict, id: 0 },
      { ...verdict, id: 1, verdict: 'not_real' },
      { ...verdict, id: 4, promise: 'None.' },
      { ...verdict, id: 3, trigger: 'own_code_misuse' },
      { ...verdict, id: 9 },
    ]);
    expect(approved).toEqual([report({ title: 'A', severity: 'medium' })]);
    expect(judged.map((j) => j.verdict)).toEqual(['real', 'not_real', 'no_answer', 'own_code_misuse', 'no_promise']);
  });

  it('shows the checker the code, the comments already made and the numbered reports', () => {
    const prompt = buildCheckPrompt({ title: 't', files: [{ path: 'a.ts', numberedPatch: '3 + x' }] }, [], [report({ endLine: 4 })]);
    expect(prompt).toContain('3 + x');
    expect(prompt).toContain('Comments already made:\nnone');
    expect(prompt).toMatch(/"id": 0,\s+"path": "a.ts",\s+"lines": "3-4",\s+"report": "Loop skips the last item. E"/);
  });
});
