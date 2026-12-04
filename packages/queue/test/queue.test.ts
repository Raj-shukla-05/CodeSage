import { describe, expect, it } from 'vitest';
import { REVIEW_JOB_OPTIONS, isFinal, reviewChannel } from '../src/reviews';

describe('review queue config', () => {
  it('retries failed reviews with exponential backoff', () => {
    expect(REVIEW_JOB_OPTIONS.attempts).toBe(3);
    expect(REVIEW_JOB_OPTIONS.backoff).toEqual({ type: 'exponential', delay: 5_000 });
  });
  it('uses one progress channel per review', () => {
    expect(reviewChannel('abc')).toBe('review-events:abc');
  });
  it('treats done and failed as final', () => {
    expect(isFinal('done')).toBe(true);
    expect(isFinal('failed')).toBe(true);
    expect(isFinal('running')).toBe(false);
  });
});
