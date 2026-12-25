/**
 * Notification types and which email setting controls each one. Pure: no
 * database or network, so it's unit tested.
 */

export const NOTIFICATION_TYPES = ['review_done', 'review_failed', 'review_critical', 'invited', 'role_changed', 'member_joined'] as const;
export type NotificationType = (typeof NOTIFICATION_TYPES)[number];

/** Per-user email switches (columns of notification_settings). */
export interface EmailSettings {
  emailCritical: boolean;
  emailFailed: boolean;
  emailDone: boolean;
  emailMemberJoined: boolean;
  emailRoleChanged: boolean;
}

/** Defaults when a user has never saved settings: only critical issues are emailed. */
export const DEFAULT_EMAIL_SETTINGS: EmailSettings = {
  emailCritical: true,
  emailFailed: false,
  emailDone: false,
  emailMemberJoined: false,
  emailRoleChanged: false,
};

/**
 * Setting that decides whether a type is emailed. `invited` has none: the
 * invitation email is always sent by the auth flow itself (the invitee may not
 * have an account yet), so the notifier never emails it a second time.
 */
const EMAIL_SETTING: Record<NotificationType, keyof EmailSettings | null> = {
  review_done: 'emailDone',
  review_failed: 'emailFailed',
  review_critical: 'emailCritical',
  invited: null,
  role_changed: 'emailRoleChanged',
  member_joined: 'emailMemberJoined',
};

export function shouldEmail(type: NotificationType, settings: EmailSettings | null): boolean {
  const key = EMAIL_SETTING[type];
  return key ? (settings ?? DEFAULT_EMAIL_SETTINGS)[key] : false;
}

type Issue = { severity?: string };

/** The notification for a finished review: "critical" wins over plain "done". */
export function reviewDoneNotification(reviewId: string, language: string, issues: Issue[]) {
  const critical = issues.filter((i) => i.severity === 'critical').length;
  const link = `/review/${reviewId}`;
  if (critical > 0) {
    return {
      type: 'review_critical' as const,
      title: `${critical} critical issue${critical === 1 ? '' : 's'} found`,
      body: `Your ${language} review found ${plural(issues.length, 'issue')}, ${critical} of them critical.`,
      link,
    };
  }
  return {
    type: 'review_done' as const,
    title: 'Review finished',
    body: issues.length ? `Your ${language} review found ${plural(issues.length, 'issue')}.` : `Your ${language} review found no issues.`,
    link,
  };
}

/** Like reviewDoneNotification, for a pull request review that waits for someone to publish it. */
export function reviewPreviewNotification(reviewId: string, label: string, issues: Issue[]) {
  const n = reviewDoneNotification(reviewId, label, issues);
  return { ...n, title: n.type === 'review_critical' ? `${n.title}, ready to publish` : 'Review ready to publish', body: `${n.body} Nothing is on GitHub until you publish it.` };
}

export function reviewFailedNotification(reviewId: string, language: string, reason: string) {
  return { type: 'review_failed' as const, title: 'Review failed', body: `Your ${language} review couldn’t finish. ${reason}`, link: `/review/${reviewId}` };
}

const plural = (n: number, word: string) => `${n} ${word}${n === 1 ? '' : 's'}`;

/** Read notifications older than this are deleted by the worker's cleanup. */
export const KEEP_READ_DAYS = 90;
