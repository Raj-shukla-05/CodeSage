import { prisma } from '@codesage/db';
import { notify, type NotificationInput } from '@codesage/notify';
import { createRedis } from '@codesage/queue';
import type { Redis } from 'ioredis';
import { log } from './logger';

// One publisher connection per server process (reused across dev reloads).
const g = globalThis as unknown as { __notifyRedis?: Redis };
const publisher = () => (g.__notifyRedis ??= createRedis({ maxRetriesPerRequest: 1 }));

/** Creates a notification without making the calling request wait or fail. */
export function notifyInBackground(input: NotificationInput) {
  void notify(input, { publisher: publisher(), log }).catch((err: unknown) =>
    log.warn({ err: err instanceof Error ? err.message : String(err), type: input.type }, 'could not create notification'),
  );
}

const roleName = (role: string) => (role === 'admin' ? 'an admin' : role === 'owner' ? 'an owner' : 'a member');

/** Invitee already has an account: put the invitation in their inbox too. */
export async function notifyInvited(invitation: { id: string; email: string; role: string }, orgName: string, inviterName: string) {
  const user = await prisma.user.findUnique({ where: { email: invitation.email.toLowerCase() }, select: { id: true } });
  if (!user) return;
  notifyInBackground({
    userId: user.id,
    type: 'invited',
    title: `Invitation to ${orgName}`,
    body: `${inviterName} invited you to join ${orgName} as ${roleName(invitation.role)}.`,
    link: `/accept-invitation/${invitation.id}`,
  });
}

/** Tell the workspace's owners and admins that someone joined. */
export async function notifyMemberJoined(organizationId: string, orgName: string, joiner: { id: string; name: string }) {
  const managers = await prisma.member.findMany({
    where: { organizationId, role: { in: ['owner', 'admin'] }, userId: { not: joiner.id } },
    select: { userId: true },
  });
  for (const m of managers) {
    notifyInBackground({
      userId: m.userId,
      type: 'member_joined',
      title: `${joiner.name} joined ${orgName}`,
      body: `${joiner.name} accepted the invitation and is now a member of ${orgName}.`,
      link: '/app/members',
      organizationId,
    });
  }
}

/** Tell whoever connected GitHub that a repository used up its pull request reviews for today. */
export async function notifyReviewLimit(repositoryId: number, repoFullName: string) {
  const repo = await prisma.githubRepository.findUnique({ where: { id: repositoryId }, select: { installation: { select: { organizationId: true, installedById: true } } } });
  if (!repo?.installation.installedById) return;
  notifyInBackground({
    userId: repo.installation.installedById,
    organizationId: repo.installation.organizationId,
    type: 'review_failed',
    title: 'Daily review limit reached',
    body: `${repoFullName} used all its pull request reviews for today. New pushes are reviewed again when the limit resets, within 24 hours.`,
    link: '/app/repositories',
  });
}

export function notifyRoleChanged(userId: string, organizationId: string, orgName: string, role: string) {
  notifyInBackground({
    userId,
    type: 'role_changed',
    title: `Your role in ${orgName} changed`,
    body: `You are now ${roleName(role)} of ${orgName}.`,
    link: '/app/members',
    organizationId,
  });
}
