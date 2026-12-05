import { betterAuth, APIError } from 'better-auth';
import { organization } from 'better-auth/plugins';
import { ensurePersonalWorkspace, isPersonal, memberWorkspaceIds, personalWorkspaceId, teamsBlockingAccountDeletion, soloTeamIds } from './workspace';
import { prismaAdapter } from 'better-auth/adapters/prisma';
import { nextCookies } from 'better-auth/next-js';
import { prisma } from '@codesage/db';
import { sendActionEmail } from './email';
import { notifyInvited, notifyMemberJoined, notifyRoleChanged } from './notifications';

// Emails are sent without awaiting, so response time doesn't reveal whether an
// address has an account (and a slow email provider doesn't block the request).
const fireAndForget = (p: Promise<void>) => void p.catch((err) => console.error('[email] send failed', err));

// Teams where the user being deleted is the only member (filled in beforeDelete, used in afterDelete).
const soloTeams = new Map<string, string[]>();

export const auth = betterAuth({
  database: prismaAdapter(prisma, { provider: 'postgresql' }),
  emailAndPassword: {
    enabled: true,
    minPasswordLength: 6,
    // Unverified users can sign in; AI reviews are blocked until they verify (see /api/review).
    requireEmailVerification: false,
    resetPasswordTokenExpiresIn: 60 * 60, // 1 hour
    revokeSessionsOnPasswordReset: true,
    sendResetPassword: async ({ user, url }) =>
      fireAndForget(
        sendActionEmail({
          to: user.email,
          subject: 'Reset your CodeSage password',
          heading: 'Reset your password',
          intro: 'Someone (hopefully you) asked to reset the password for your CodeSage account. The link works for 1 hour.',
          buttonLabel: 'Choose a new password',
          url,
          footnote: 'If you didn’t ask for this, ignore this email. Your password stays the same.',
        }),
      ),
  },
  emailVerification: {
    sendOnSignUp: true,
    autoSignInAfterVerification: true,
    expiresIn: 60 * 60 * 24, // 24 hours
    sendVerificationEmail: async ({ user, url }) =>
      fireAndForget(
        sendActionEmail({
          to: user.email,
          subject: 'Verify your email for CodeSage',
          heading: 'Confirm your email',
          intro: `Hi ${user.name || 'there'}, click below to verify your email and start running code reviews. The link works for 24 hours.`,
          buttonLabel: 'Verify email',
          url,
          footnote: 'If you didn’t create a CodeSage account, you can ignore this email.',
        }),
      ),
  },
  user: {
    // New email gets a confirmation link (the verification email) before it replaces the old one.
    changeEmail: { enabled: true },
    deleteUser: {
      enabled: true,
      // A team can't be left without an owner.
      beforeDelete: async (user) => {
        const blocking = await teamsBlockingAccountDeletion(user.id);
        if (blocking.length) {
          throw new APIError('BAD_REQUEST', {
            message: `You own ${blocking.map((n) => `“${n}”`).join(', ')}, which still ${blocking.length === 1 ? 'has' : 'have'} other members. Transfer ownership or delete ${blocking.length === 1 ? 'it' : 'them'} first.`,
          });
        }
        soloTeams.set(user.id, await soloTeamIds(user.id));
      },
      // The personal workspace (and its reviews) and any team where this user
      // was the only member go with the account. Reviews they ran in teams
      // that live on are kept (author becomes "Deleted user").
      afterDelete: async (user) => {
        await prisma.organization.deleteMany({
          where: { OR: [{ id: personalWorkspaceId(user.id) }, { id: { in: soloTeams.get(user.id) ?? [] } }] },
        });
        soloTeams.delete(user.id);
      },
    },
  },
  // "Continue with GitHub". Only read name, avatar and email — no repo access.
  socialProviders:
    process.env.GITHUB_CLIENT_ID && process.env.GITHUB_CLIENT_SECRET
      ? {
          github: {
            clientId: process.env.GITHUB_CLIENT_ID,
            clientSecret: process.env.GITHUB_CLIENT_SECRET,
          },
        }
      : {},
  // If someone signed up with email first and later uses GitHub with the same
  // (GitHub-verified) email, attach GitHub to the existing account instead of failing.
  account: {
    accountLinking: { enabled: true, trustedProviders: ['github'] },
  },
  session: {
    expiresIn: 60 * 60 * 24 * 7, // 7 days
    updateAge: 60 * 60 * 24, // refresh once a day
  },
  databaseHooks: {
    user: {
      // Every new account (email or GitHub) gets a personal workspace.
      create: { after: async (user) => void (await ensurePersonalWorkspace(user)) },
    },
    session: {
      // New sign-ins start in the personal workspace. Done after insert because
      // the plugin treats activeOrganizationId as non-input and drops it in `before`.
      create: {
        after: async (session) => {
          if ((session as { activeOrganizationId?: string | null }).activeOrganizationId) return;
          const ids = await memberWorkspaceIds(session.userId);
          const personal = personalWorkspaceId(session.userId);
          const active = ids.includes(personal) ? personal : ids[0];
          if (active) await prisma.session.update({ where: { id: session.id }, data: { activeOrganizationId: active } });
        },
      },
    },
  },
  plugins: [
    organization({
      creatorRole: 'owner',
      organizationLimit: 10,
      membershipLimit: 50,
      invitationExpiresIn: 60 * 60 * 24 * 7, // 7 days
      cancelPendingInvitationsOnReInvite: true,
      // The invited email must be verified before accepting, so nobody can
      // join a team by registering someone else's address.
      requireEmailVerificationOnInvitation: true,
      sendInvitationEmail: async ({ id, email, role, organization: org, inviter }) =>
        fireAndForget(
          sendActionEmail({
            to: email,
            subject: `${inviter.user.name} invited you to ${org.name} on CodeSage`,
            heading: `Join ${org.name}`,
            intro: `${inviter.user.name} (${inviter.user.email}) invited you to the ${org.name} workspace on CodeSage as ${role === 'admin' ? 'an admin' : 'a member'}. The invitation expires in 7 days.`,
            buttonLabel: 'View invitation',
            url: `${process.env.BETTER_AUTH_URL}/accept-invitation/${id}`,
            footnote: 'If you weren’t expecting this, you can ignore this email.',
          }),
        ),
      organizationHooks: {
        // A personal workspace is just yours: no invites, can't be deleted.
        beforeCreateInvitation: async ({ organization: org }) => {
          if (isPersonal(org)) {
            throw new APIError('FORBIDDEN', { message: 'Personal workspaces can’t have members. Create a team workspace to invite people.' });
          }
        },
        // Notifications never block or fail the auth action.
        afterCreateInvitation: async ({ invitation, organization: org, inviter }) => {
          await notifyInvited(invitation, org.name, inviter.name).catch(() => {});
        },
        afterAcceptInvitation: async ({ user, organization: org }) => {
          await notifyMemberJoined(org.id, org.name, user).catch(() => {});
        },
        afterUpdateMemberRole: async ({ member, organization: org }) => {
          notifyRoleChanged(member.userId, org.id, org.name, member.role);
        },
        beforeDeleteOrganization: async ({ organization: org }) => {
          if (isPersonal(org)) throw new APIError('FORBIDDEN', { message: 'Your personal workspace can’t be deleted.' });
        },
      },
    }),
    nextCookies(), // must stay last
  ],
});

export type Session = typeof auth.$Infer.Session;
