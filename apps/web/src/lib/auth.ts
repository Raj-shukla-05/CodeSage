import { betterAuth } from 'better-auth';
import { prismaAdapter } from 'better-auth/adapters/prisma';
import { nextCookies } from 'better-auth/next-js';
import { prisma } from '@codesage/db';
import { sendActionEmail } from './email';

// Emails are sent without awaiting, so response time doesn't reveal whether an
// address has an account (and a slow email provider doesn't block the request).
const fireAndForget = (p: Promise<void>) => void p.catch((err) => console.error('[email] send failed', err));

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
  plugins: [nextCookies()],
});

export type Session = typeof auth.$Infer.Session;
