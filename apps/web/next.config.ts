import type { NextConfig } from 'next';

const nextConfig: NextConfig = {
  transpilePackages: ['@codesage/ai', '@codesage/db', '@codesage/queue', '@codesage/logger', '@codesage/github'],
  serverExternalPackages: ['@prisma/client', 'bullmq', 'ioredis', 'pino'],
};

export default nextConfig;
