import { betterAuth } from 'better-auth';
import { prismaAdapter } from 'better-auth/adapters/prisma';
import { nextCookies } from 'better-auth/next-js';
import { prisma } from '@codesage/db';

export const auth = betterAuth({
  database: prismaAdapter(prisma, { provider: 'postgresql' }),
  emailAndPassword: {
    enabled: true,
    minPasswordLength: 6,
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
