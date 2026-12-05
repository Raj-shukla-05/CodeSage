import { prisma } from '@codesage/db';
import { notificationChannel } from '@codesage/queue';
import { sendActionEmail } from './email';
import { KEEP_READ_DAYS, shouldEmail, type NotificationType } from './rules';

export interface NotificationInput {
  userId: string;
  type: NotificationType;
  title: string;
  body?: string;
  /** In-app path, e.g. /review/<id> */
  link?: string;
  organizationId?: string;
}

/** Shape sent to the browser (API list items and live events). */
export interface NotificationDto {
  id: string;
  type: NotificationType;
  title: string;
  body: string;
  link: string | null;
  organizationId: string | null;
  readAt: string | null;
  createdAt: string;
}

export const toDto = (n: {
  id: string; type: string; title: string; body: string; link: string | null; organizationId: string | null; readAt: Date | null; createdAt: Date;
}): NotificationDto => ({
  id: n.id,
  type: n.type as NotificationType,
  title: n.title,
  body: n.body,
  link: n.link,
  organizationId: n.organizationId,
  readAt: n.readAt?.toISOString() ?? null,
  createdAt: n.createdAt.toISOString(),
});

type Publisher = { publish(channel: string, message: string): Promise<unknown> };
type Log = { warn(obj: object, msg: string): void };

/**
 * Saves a notification, pushes it live to the user's open tabs, and emails it
 * if the user's settings say so. Publishing and email are best effort: the
 * saved row is the source of truth, so their failures are only logged.
 */
export async function notify(input: NotificationInput, deps: { publisher: Publisher; log?: Log; appUrl?: string }) {
  const row = await prisma.notification.create({
    data: {
      userId: input.userId,
      type: input.type,
      title: input.title,
      body: input.body ?? '',
      link: input.link ?? null,
      organizationId: input.organizationId ?? null,
    },
  });

  await deps.publisher.publish(notificationChannel(input.userId), JSON.stringify(toDto(row))).catch((err: unknown) =>
    deps.log?.warn({ err: String(err) }, 'could not publish notification'),
  );

  const [user, settings] = await Promise.all([
    prisma.user.findUnique({ where: { id: input.userId }, select: { email: true } }),
    prisma.notificationSettings.findUnique({ where: { userId: input.userId } }),
  ]);
  if (user && shouldEmail(input.type, settings)) {
    const appUrl = deps.appUrl ?? process.env.BETTER_AUTH_URL ?? 'http://localhost:3000';
    await sendActionEmail({
      to: user.email,
      subject: input.title,
      heading: input.title,
      intro: input.body ?? '',
      buttonLabel: 'Open in CodeSage',
      url: `${appUrl}${input.link ?? '/app'}`,
      footnote: 'You can choose which notifications are emailed in Settings → Notifications.',
    }).catch((err: unknown) => deps.log?.warn({ err: String(err) }, 'could not email notification'));
  }
  return row;
}

/** Deletes read notifications older than KEEP_READ_DAYS. Returns how many. */
export async function cleanupNotifications(now = new Date()) {
  const cutoff = new Date(now.getTime() - KEEP_READ_DAYS * 24 * 60 * 60 * 1000);
  const { count } = await prisma.notification.deleteMany({ where: { readAt: { not: null }, createdAt: { lt: cutoff } } });
  return count;
}
