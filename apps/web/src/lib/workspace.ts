import { prisma } from '@codesage/db';

/**
 * Workspaces = Better Auth "organizations". Every user has one personal
 * workspace (id `personal_<userId>`, metadata { personal: true }) created at
 * sign-up; team workspaces are created from the sidebar switcher.
 */

export type Role = 'owner' | 'admin' | 'member';

export const personalWorkspaceId = (userId: string) => `personal_${userId}`;

export function isPersonal(org: { metadata?: string | null }): boolean {
  try {
    return Boolean(org.metadata && JSON.parse(org.metadata).personal);
  } catch {
    return false;
  }
}

/** Creates the user's personal workspace if it doesn't exist yet (idempotent). */
export async function ensurePersonalWorkspace(user: { id: string; name: string; createdAt?: Date }) {
  const id = personalWorkspaceId(user.id);
  const createdAt = user.createdAt ?? new Date();
  const first = user.name.trim().split(/\s+/)[0] || 'My';
  await prisma.organization.upsert({
    where: { id },
    update: {},
    create: {
      id,
      name: `${first}'s workspace`,
      slug: `personal-${user.id.toLowerCase()}`,
      metadata: JSON.stringify({ personal: true }),
      createdAt,
      members: { create: { id: `member_${user.id}`, userId: user.id, role: 'owner', createdAt } },
    },
  });
  return id;
}

/**
 * The workspace a request acts in: the session's active workspace if the user
 * is still a member of it, otherwise their personal workspace.
 */
export async function resolveWorkspace(userId: string, activeOrganizationId?: string | null) {
  if (activeOrganizationId) {
    const m = await prisma.member.findUnique({
      where: { organizationId_userId: { organizationId: activeOrganizationId, userId } },
      select: { role: true, organizationId: true },
    });
    if (m) return { organizationId: m.organizationId, role: m.role as Role };
  }
  const personal = personalWorkspaceId(userId);
  const m = await prisma.member.findUnique({
    where: { organizationId_userId: { organizationId: personal, userId } },
    select: { role: true },
  });
  if (m) return { organizationId: personal, role: m.role as Role };
  return null;
}

/** Workspace ids the user belongs to. */
export async function memberWorkspaceIds(userId: string): Promise<string[]> {
  const rows = await prisma.member.findMany({ where: { userId }, select: { organizationId: true } });
  return rows.map((r) => r.organizationId);
}

/**
 * Names of team workspaces where this user is the only owner but other people
 * are still members — deleting the account would leave them ownerless.
 */
export async function teamsBlockingAccountDeletion(userId: string): Promise<string[]> {
  const owned = await prisma.member.findMany({
    where: { userId, role: 'owner', organizationId: { not: personalWorkspaceId(userId) } },
    select: { organization: { select: { name: true, members: { select: { userId: true, role: true } } } } },
  });
  return owned
    .filter(({ organization: o }) => {
      const others = o.members.filter((m) => m.userId !== userId);
      return others.length > 0 && !others.some((m) => m.role === 'owner');
    })
    .map(({ organization: o }) => o.name);
}

/** Team workspaces whose only member is this user (deleted along with the account). */
export async function soloTeamIds(userId: string): Promise<string[]> {
  const rows = await prisma.organization.findMany({
    where: {
      id: { not: personalWorkspaceId(userId) },
      members: { some: { userId }, every: { userId } },
    },
    select: { id: true },
  });
  return rows.map((r) => r.id);
}

/** Can this role change workspace settings? */
export const canManage = (role: Role) => role === 'owner' || role === 'admin';
