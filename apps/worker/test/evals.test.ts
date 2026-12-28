import { join } from 'node:path';
import pino from 'pino';
import { describe, expect, it, vi } from 'vitest';
import type { PrFinding, ResolvedModel } from '@codesage/ai';
import { parsePatch } from '@codesage/github';
import { loadCases, spotLines, type EvalCase } from '../evals/cases';
import { meterModel, RequestCapError, type SavedAnswer } from '../evals/model';
import { applyVerdicts, onlyIn } from '../evals/checker';
import { runPair } from '../evals/pair';
import { report } from '../evals/report';
import { runCase } from '../evals/runCase';
import { scoreCase, totals, type Comment } from '../evals/score';

const cases = loadCases(join(__dirname, '../evals/cases'));

const example = (over: Partial<EvalCase> = {}): EvalCase => ({
  id: 'x',
  title: 'x',
  type: 'bugs',
  files: [],
  changes: null,
  after: new Map([['a.ts', ['one', 'two', 'three', 'four', 'five', 'six', 'seven'].join('\n')]]),
  expected: [{ id: 'b', what: 'b', kind: 'bug', file: 'a.ts', at: ['three'], about: 'off.by.one', severity: ['high'] }],
  acceptable: [],
  ...over,
});
const comment = (over: Partial<Comment> = {}): Comment => ({ path: 'a.ts', line: 3, endLine: 3, severity: 'high', category: 'bug', title: 't', text: 'Off by one', ...over });

describe('eval scoring', () => {
  it('needs the right place and the right subject', () => {
    const status = (c: Comment) => scoreCase(example(), [c], [c]).expected[0]!.status;
    expect(status(comment())).toBe('posted');
    expect(status(comment({ line: 5, endLine: 5 }))).toBe('posted');
    expect(status(comment({ line: 6, endLine: 7 }))).toBe('missed');
    expect(status(comment({ text: 'Unclear name' }))).toBe('missed');
    expect(status(comment({ path: 'b.ts' }))).toBe('missed');
  });

  it('tells a bug our filter dropped from one the AI missed', () => {
    expect(scoreCase(example(), [comment()], []).expected[0]!.status).toBe('filtered');
    expect(scoreCase(example(), [], []).expected[0]).toMatchObject({ status: 'missed', severity: null, rated: null });
  });

  it('counts other comments as unexpected unless they were accepted', () => {
    const other = comment({ line: 7, endLine: 7, text: 'Leaks a handle' });
    expect(scoreCase(example(), [], [other]).unexpected).toEqual([other]);
    expect(scoreCase(example({ acceptable: [{ file: 'a.ts', at: ['seven'], about: 'leak' }] }), [], [other]).unexpected).toEqual([]);
  });

  it('rates severity against the ones we agree with', () => {
    const rated = (severity: Comment['severity']) => scoreCase(example(), [], [comment({ severity })]).expected[0]!.rated;
    expect([rated('critical'), rated('high'), rated('low')]).toEqual(['too_high', 'ok', 'too_low']);
  });

  it('keeps known gaps and old minor problems out of the catch rate', () => {
    const base = example().expected[0]!;
    const c = example({ expected: [base, { ...base, id: 'g', kind: 'gap', at: ['six'] }, { ...base, id: 'o', kind: 'old_minor', at: ['seven'], severity: ['low'] }] });
    const posted = [comment(), comment({ line: 7, endLine: 7 })];
    // Line 7 is near both "six" and "seven".
    expect(totals([scoreCase(c, posted, posted)])).toMatchObject({ bugs: 1, caught: 1, gaps: 1, gapsCaught: 1, oldMinor: 1, oldMinorPosted: 1, tooHigh: 1, unexpected: 0 });
  });

  it('never counts an unmeasured pull request as missed', () => {
    const text = report({ date: 'd', model: 'm', cases: [], notMeasured: [{ id: 'x', reason: 'HTTP 429' }] });
    expect(text).toContain('0 of 1 pull requests measured');
    expect(text).toContain('Bugs caught:           0 of 0;');
  });
});

describe('eval model wrapper', () => {
  const setup = (maxRequests = 5) => {
    let now = 0;
    const store = new Map<string, SavedAnswer>();
    const doGenerate = vi.fn(async (_options: unknown) => ({ text: '{}' }));
    const sleep = vi.fn(async (ms: number) => void (now += ms));
    const resolved = { provider: 'gemini', modelId: 'm', model: { doGenerate, provider: 'p' } } as unknown as ResolvedModel;
    const meter = meterModel(resolved, { read: (k) => store.get(k) ?? null, write: (k, v) => void store.set(k, JSON.parse(JSON.stringify(v)) as SavedAnswer), now: () => now, sleep, gapMs: 10_000, maxRequests });
    const ask = (prompt: string) => meter.model.model.doGenerate({ prompt, abortSignal: new AbortController().signal } as never);
    return { ask, doGenerate, sleep, meter };
  };

  it('keeps requests apart and reuses saved answers', async () => {
    const t = setup();
    await t.ask('a');
    await t.ask('b');
    await t.ask('a');
    expect(t.sleep.mock.calls).toEqual([[10_000]]);
    expect(t.meter.requests()).toBe(2);
    expect(t.meter.last().saved).toBe(true);
  });

  it('gives a date back as a date after saving it as JSON', async () => {
    const t = setup();
    t.doGenerate.mockResolvedValueOnce({ text: '{}', response: { timestamp: new Date(5) } } as never);
    await t.ask('a');
    expect((await t.ask('a')).response?.timestamp).toEqual(new Date(5));
    expect(t.meter.requests()).toBe(1);
  });

  it('stops at the cap, failed requests included, and saves no failures', async () => {
    const t = setup(2);
    t.doGenerate.mockRejectedValueOnce(Object.assign(new Error('slow down'), { statusCode: 429 }));
    await expect(t.ask('a')).rejects.toThrow('slow down');
    expect(t.meter.last().status).toBe(429);
    await t.ask('a');
    await expect(t.ask('b')).rejects.toThrow(RequestCapError);
    expect(t.doGenerate).toHaveBeenCalledTimes(2);
  });
});

describe('two reviewers and a checker', () => {
  const raw = (over: Partial<PrFinding> = {}): PrFinding => ({ path: 'a.ts', line: 3, severity: 'critical', category: 'bug', title: 'T', explanation: 'E', evidence: 'x', ...over });

  it('only sends on what the first reviewer did not say at the same place', () => {
    const text = 'Loop skips the last item';
    const first = [comment({ line: 3, endLine: 5, text })];
    const far = comment({ line: 9, endLine: 9, text });
    const otherKind = comment({ category: 'security', text });
    expect(onlyIn([comment({ line: 6, endLine: 6, text }), far, otherKind], first)).toEqual([far, otherKind]);
  });

  it('sends on a different problem on the same line', () => {
    const first = [comment({ text: 'Redis expiration resets on every failed login attempt. An attacker can keep an account locked.' })];
    const units = comment({ text: 'Expiration time uses minutes but Redis expects seconds. The lock ends far too early.' });
    const repeat = comment({ text: 'Expiration resets with each failed login. The account stays locked for good.' });
    expect(onlyIn([units, repeat], first)).toEqual([units]);
  });

  it('keeps only a clear yes, with the severity of the checker', () => {
    const reports = ['A', 'B', 'C', 'D', 'E'].map((t) => comment({ text: `${t}. E` }));
    const verdicts = [
      { id: 0, reasoning: 'r', trigger: 'normal_use' as const, promise: 'p', verdict: 'real' as const, severity: 'medium' as const },
      { id: 1, reasoning: 'r', trigger: 'normal_use' as const, promise: 'p', verdict: 'not_real' as const, severity: 'high' as const },
      { id: 4, reasoning: 'r', trigger: 'normal_use' as const, promise: 'None.', verdict: 'real' as const, severity: 'low' as const },
      { id: 3, reasoning: 'r', trigger: 'own_code_misuse' as const, promise: 'p', verdict: 'real' as const, severity: 'high' as const },
    ];
    const { approved, judged } = applyVerdicts(reports, verdicts, ['A', 'B', 'C', 'D', 'E'].map((title) => raw({ title })));
    expect(approved).toEqual([raw({ title: 'A', severity: 'medium' })]);
    expect(judged.map((j) => j.verdict)).toEqual(['real', 'not_real', 'no_answer', 'own_code_misuse', 'no_promise']);
  });

  it('puts approved findings through the real filter, and asks nothing when there is nothing to check', async () => {
    const c = cases.find((x) => x.id === 'bugs-ts-pagination')!;
    const code = c.after.get('src/orders/listOrders.ts')!.split('\n');
    const [size, skip] = c.expected.map((e) => spotLines(c, e)[0]!).reverse();
    const found = (line: number, title: string) => raw({ path: 'src/orders/listOrders.ts', line, title, evidence: code[line - 1]! });
    const byModel = (id: string) => ({ provider: 'gemini', modelId: id }) as unknown as ResolvedModel;
    const answers: Record<string, PrFinding[]> = { one: [found(skip!, 'first page skipped')], two: [found(size!, 'limit is a minimum'), { ...found(size!, 'made up'), category: 'security', evidence: 'nope()' }] };
    const run: typeof runCase = (x, model, log, review) =>
      runCase(x, model, log, review ?? (async () => ({ object: { summary: '', findings: answers[model.modelId]! }, provider: 'gemini', model: 'm', inputTokens: 0, outputTokens: 0, durationMs: 0 })));
    const check = vi.fn(async () => [{ id: 0, reasoning: '', trigger: 'normal_use' as const, promise: 'p', verdict: 'real' as const, severity: 'high' as const }]);
    const log = pino({ level: 'silent' });
    const both = await runPair(c, byModel('one'), byModel('two'), log, { run, check });
    expect(both.score.expected.map((e) => e.status)).toEqual(['posted', 'posted']);
    expect(both.judged).toHaveLength(1);
    await runPair(c, byModel('one'), byModel('one'), log, { run, check });
    expect(check).toHaveBeenCalledTimes(1);
  });
});

describe('eval test pull requests', () => {
  it('has bugs, clean ones, repeated reviews and partly shown files', () => {
    const count = (type: EvalCase['type']) => cases.filter((c) => c.type === type).length;
    expect({ bugs: count('bugs'), clean: count('clean'), repeated: count('repeated'), partial: count('partial') }).toEqual({ bugs: 21, clean: 9, repeated: 5, partial: 2 });
    expect(cases.filter((c) => c.changes).every((c) => c.type === 'repeated')).toBe(true);
  });

  it.each(cases.map((c) => [c.id, c] as const))('%s: a perfect review scores full marks', async (_id, c) => {
    const patches = new Map(c.files.map((f) => [f.filename, parsePatch(f.patch)]));
    const findings = c.expected.map((e): PrFinding => {
      const line = spotLines(c, e)[0]!;
      const code = patches.get(e.file)?.lines.get(line);
      expect(code?.added, `${e.id} must be on an added line`).toBe(true);
      return { path: e.file, line, severity: e.severity[0]!, category: 'bug', title: e.what, explanation: '', evidence: code!.text };
    });
    const review = vi.fn(async () => ({ object: { summary: 's', findings }, provider: 'gemini' as const, model: 'm', inputTokens: 1, outputTokens: 1, durationMs: 1 }));
    const { score } = await runCase(c, {} as ResolvedModel, pino({ level: 'silent' }), review);
    expect(score.unexpected).toEqual([]);
    for (const e of score.expected) expect(e, e.id).toMatchObject({ status: e.kind === 'old_minor' ? 'filtered' : 'posted', rated: 'ok' });
  });
});
