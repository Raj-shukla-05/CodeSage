import { describe, expect, it } from 'vitest';
import { DEFAULT_EMAIL_SETTINGS, reviewDoneNotification, reviewFailedNotification, shouldEmail } from '../src/rules';

describe('shouldEmail', () => {
  it('emails only critical issues by default', () => {
    expect(shouldEmail('review_critical', null)).toBe(true);
    expect(shouldEmail('review_done', null)).toBe(false);
    expect(shouldEmail('review_failed', null)).toBe(false);
    expect(shouldEmail('member_joined', null)).toBe(false);
    expect(shouldEmail('role_changed', null)).toBe(false);
  });

  it('follows the user settings', () => {
    const s = { ...DEFAULT_EMAIL_SETTINGS, emailCritical: false, emailDone: true };
    expect(shouldEmail('review_critical', s)).toBe(false);
    expect(shouldEmail('review_done', s)).toBe(true);
  });

  it('never emails invitations (the auth flow already does)', () => {
    const all = { emailCritical: true, emailFailed: true, emailDone: true, emailMemberJoined: true, emailRoleChanged: true };
    expect(shouldEmail('invited', all)).toBe(false);
  });
});

describe('review notifications', () => {
  it('marks reviews with critical issues as critical', () => {
    const n = reviewDoneNotification('r1', 'python', [{ severity: 'critical' }, { severity: 'low' }, { severity: 'critical' }]);
    expect(n.type).toBe('review_critical');
    expect(n.title).toBe('2 critical issues found');
    expect(n.body).toContain('3 issues');
    expect(n.link).toBe('/review/r1');
  });

  it('plain done otherwise', () => {
    expect(reviewDoneNotification('r1', 'go', [{ severity: 'high' }]).type).toBe('review_done');
    expect(reviewDoneNotification('r1', 'go', []).body).toBe('Your go review found no issues.');
  });

  it('failed includes the reason', () => {
    expect(reviewFailedNotification('r1', 'go', 'Try later.').body).toContain('Try later.');
  });
});
