import { NextResponse } from 'next/server';
import { prisma } from '@codesage/db';
import { getContext, jsonError } from '@/lib/api';
import { canManage } from '@/lib/workspace';
import { githubApp } from '@/lib/github';

export const dynamic = 'force-dynamic';

/** GitHub accounts connected to the active workspace, with their repositories. */
export async function GET() {
  const ctx = await getContext();
  if (!ctx) return jsonError(401, 'Please sign in first.');
  const gh = githubApp();
  const rows = await prisma.githubInstallation.findMany({
    where: { organizationId: ctx.organizationId },
    orderBy: { createdAt: 'asc' },
    include: { repositories: { orderBy: { fullName: 'asc' } } },
  });
  // Nothing here: tell people who connected GitHub in another of their workspaces where it is.
  const elsewhere = rows.length
    ? []
    : await prisma.organization.findMany({
        where: { members: { some: { userId: ctx.user.id } }, githubInstallations: { some: {} } },
        orderBy: { name: 'asc' },
        select: { id: true, name: true },
      });
  return NextResponse.json({
    success: true,
    connectedElsewhere: elsewhere,
    configured: Boolean(gh),
    canManage: canManage(ctx.role),
    installations: rows.map((i) => ({
      id: i.id,
      accountLogin: i.accountLogin,
      accountType: i.accountType,
      repositorySelection: i.repositorySelection,
      suspended: Boolean(i.suspendedAt),
      manageUrl: gh?.manageUrl(i) ?? null,
      repositories: i.repositories.map((r) => ({ id: r.id, fullName: r.fullName, private: r.private, defaultBranch: r.defaultBranch, htmlUrl: r.htmlUrl, reviewMode: r.reviewMode, repliesEnabled: r.repliesEnabled, secondReviewer: r.secondReviewer, syncedAt: r.syncedAt })),
    })),
  });
}
