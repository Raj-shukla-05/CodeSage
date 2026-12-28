import { describe, expect, it, vi } from 'vitest';
import pino from 'pino';
import { mergeIssues, processReview, PermanentReviewError, type ReviewDeps } from '../src/processReview';

const result = {
  review: { improvedCode: 'fixed', explanation: 'ok', detectedIssues: [{}, {}], suggestions: ['s'] },
  provider: 'gemini',
  model: 'gemini-2.5-flash',
  inputTokens: 10,
  outputTokens: 20,
  durationMs: 1234,
  cached: false,
} as never;

function deps(overrides: Partial<ReviewDeps> = {}, status = 'queued') {
  const updates: Record<string, unknown>[] = [];
  const events: { status: string; message?: string }[] = [];
  const notes: { type: string; userId: string; title: string }[] = [];
  const d: ReviewDeps = {
    loadReview: async (id) => ({ id, status, originalCode: 'x', language: 'javascript', organizationId: 'org1', userId: 'u1', detectedIssues: [] }),
    loadPreferences: async () => null,
    updateReview: async (_id, data) => void updates.push(data),
    runReview: async () => result,
    saveCall: async () => {},
    publish: async (_id, e) => void events.push(e),
    notify: async (n) => void notes.push(n),
    log: pino({ level: 'silent' }),
    ...overrides,
  };
  return { d, updates, events, notes };
}

const first = { number: 1, max: 3, nextDelayMs: 5000 };

describe('processReview', () => {
  it('notifies the reviewer when done, as critical when a critical issue is found', async () => {
    const plain = deps();
    await processReview('r1', first, plain.d);
    expect(plain.notes).toMatchObject([{ type: 'review_done', userId: 'u1' }]);

    const critical = deps({ runReview: async () => ({ ...(result as object), review: { ...(result as { review: object }).review, detectedIssues: [{ severity: 'critical' }] } }) as never });
    await processReview('r1', first, critical.d);
    expect(critical.notes).toMatchObject([{ type: 'review_critical', title: '1 critical issue found' }]);
  });

  it('notifies on final failure only, and not when the author was deleted', async () => {
    const fail = vi.fn().mockRejectedValue(new Error('503 overloaded'));
    const retry = deps({ runReview: fail });
    await expect(processReview('r1', first, retry.d)).rejects.toThrow();
    expect(retry.notes).toEqual([]);

    const last = deps({ runReview: fail });
    await expect(processReview('r1', { number: 3, max: 3, nextDelayMs: 0 }, last.d)).rejects.toThrow();
    expect(last.notes).toMatchObject([{ type: 'review_failed' }]);

    const orphan = deps({ loadReview: async (id) => ({ id, status: 'queued', originalCode: 'x', language: 'go', organizationId: 'o', userId: null, detectedIssues: [] }) });
    await processReview('r1', first, orphan.d);
    expect(orphan.notes).toEqual([]);
  });

  it('saves every AI call for the review, and survives a failed save', async () => {
    const call = { provider: 'gemini', model: 'm', outcome: 'ok', costUsd: 0.001 } as never;
    const saveCall = vi.fn().mockRejectedValue(new Error('db down'));
    const t = deps({
      saveCall,
      runReview: async (_c, _l, _p, onCall) => {
        await onCall(call);
        return result;
      },
    });
    await expect(processReview('r1', first, t.d)).resolves.toBe('done');
    expect(saveCall).toHaveBeenCalledWith(call, expect.objectContaining({ id: 'r1', organizationId: 'org1' }));
  });

  it('still finishes the review if creating the notification fails', async () => {
    const { d } = deps({ notify: async () => { throw new Error('db down'); } });
    await expect(processReview('r1', first, d)).resolves.toBe('done');
  });

  it('runs a queued review to done and saves the result', async () => {
    const { d, updates, events } = deps();
    await expect(processReview('r1', first, d)).resolves.toBe('done');
    expect(updates[0]).toMatchObject({ status: 'running', attempts: 1 });
    expect(updates[1]).toMatchObject({ status: 'done', explanation: 'ok', provider: 'gemini', durationMs: 1234 });
    expect(events.map((e) => e.status)).toEqual(['running', 'done']);
    expect(events[1].message).toBe('Found 2 issue(s).');
  });

  it('puts passwords found before the AI ran first, and drops what the AI says about the same ones', async () => {
    const secret = { type: 'security', severity: 'critical', line: 3, endLine: 3, description: 'This looks like a GitHub token.', recommendation: 'r' };
    const ai = (over: object) => ({ type: 'security' as const, severity: 'high' as const, line: 3, description: 'Hardcoded token', recommendation: 'r', ...over });
    const others = [ai({ line: 30 }), ai({ type: 'bug' }), ai({ description: 'SQL injection' })];
    expect(mergeIssues([secret], [ai({}), ai({ line: 5 }), ai({ line: null }), ...others])).toEqual([secret, ...others]);
    // Nothing found before: every AI issue stays.
    expect(mergeIssues([], [ai({}), ai({ line: null })])).toHaveLength(2);

    const t = deps({
      loadReview: async (id) => ({ id, status: 'queued', originalCode: 'x', language: 'go', organizationId: 'o', userId: 'u1', detectedIssues: [secret] }),
      runReview: async () => ({ ...(result as object), review: { ...(result as { review: object }).review, detectedIssues: [ai({})] } }) as never,
    });
    await processReview('r1', first, t.d);
    expect(t.updates.at(-1)).toMatchObject({ status: 'done', detectedIssues: [secret] });
    expect(t.events.at(-1)?.message).toBe('Found 1 issue(s).');
    expect(t.notes).toMatchObject([{ type: 'review_critical' }]);
  });

  it('puts the review back to queued and rethrows when a retry is left', async () => {
    const { d, updates, events } = deps({ runReview: vi.fn().mockRejectedValue(new Error('503 overloaded')) });
    await expect(processReview('r1', first, d)).rejects.toThrow('503');
    expect(updates.at(-1)).toEqual({ status: 'queued' });
    expect(events.at(-1)).toMatchObject({ status: 'queued', retryInMs: 5000 });
    expect(events.at(-1)?.message).toContain('Retrying in 5s');
  });

  it('marks the review failed on the last attempt', async () => {
    const { d, updates, events } = deps({ runReview: vi.fn().mockRejectedValue(new Error('503 overloaded')) });
    await expect(processReview('r1', { number: 3, max: 3, nextDelayMs: 0 }, d)).rejects.toThrow('503');
    expect(updates.at(-1)).toMatchObject({ status: 'failed' });
    expect(String(updates.at(-1)?.error)).toContain('busy or unavailable');
    expect(events.at(-1)?.status).toBe('failed');
  });

  it('fails immediately, without retrying, when no AI provider is configured', async () => {
    const { d, updates } = deps({ runReview: vi.fn().mockRejectedValue(new Error('No AI provider is configured. Set GEMINI_API_KEY')) });
    await expect(processReview('r1', first, d)).rejects.toBeInstanceOf(PermanentReviewError);
    expect(updates.at(-1)).toMatchObject({ status: 'failed' });
  });

  it('skips reviews that are already finished (safe to run twice)', async () => {
    const run = vi.fn();
    const { d, updates } = deps({ runReview: run }, 'done');
    await expect(processReview('r1', first, d)).resolves.toBe('skipped');
    expect(run).not.toHaveBeenCalled();
    expect(updates).toHaveLength(0);
  });

  it('passes the workspace preferences to the AI', async () => {
    const prefs = { strictness: 'strict', focusAreas: ['bug'], defaultLanguage: null, customInstructions: 'No semicolons' } as const;
    const run = vi.fn().mockResolvedValue(result);
    const load = vi.fn().mockResolvedValue(prefs);
    const { d } = deps({ runReview: run, loadPreferences: load });
    await processReview('r1', first, d);
    expect(load).toHaveBeenCalledWith('org1');
    expect(run).toHaveBeenCalledWith('x', 'javascript', prefs, expect.any(Function));
  });

  it('skips reviews that were deleted', async () => {
    const { d } = deps({ loadReview: async () => null });
    await expect(processReview('gone', first, d)).resolves.toBe('skipped');
  });
});
