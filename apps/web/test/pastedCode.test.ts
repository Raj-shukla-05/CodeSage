import { describe, expect, it } from 'vitest';
import { preparePastedCode } from '../src/lib/pastedCode';

describe('preparePastedCode', () => {
  // Put together here: written out in full it would look like a real leak to GitHub.
  const token = `ghp_${'aZ3kQ9mB7x'.repeat(4)}`;

  it('lets no secret into what is saved, and reports the worst first', () => {
    const r = preparePastedCode(`const password = "blue-Horse-77";\nconst a = 1;\nconst token = "${token}";`);
    expect(JSON.stringify(r)).not.toMatch(/aZ3kQ9mB7x|blue|Horse/);
    expect(r.originalCode).toBe('const password = "[secret hidden]";\nconst a = 1;\nconst token = "[secret hidden]";');
    expect(r.detectedIssues).toMatchObject([
      { type: 'security', severity: 'critical', line: 3, description: expect.stringContaining('This looks like a GitHub token.') },
      { severity: 'high', line: 1 },
    ]);
    expect(r.notes).toEqual([expect.stringMatching(/^2 passwords or keys were hidden before/)]);
  });

  it('says that something was hidden even when it is not reported', () => {
    const r = preparePastedCode('login({ password: "correcthorse" })');
    expect(r).toMatchObject({ detectedIssues: [], notes: [expect.stringMatching(/^1 password or key was hidden/)] });
  });

  it('changes nothing in code without secrets', () => {
    const code = 'const a = 1;\nexport default a;';
    expect(preparePastedCode(code)).toEqual({ originalCode: code, detectedIssues: [], notes: [] });
  });
});
