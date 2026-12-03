import type { NextConfig } from 'next';

const nextConfig: NextConfig = {
  transpilePackages: ['@codesage/ai', '@codesage/db'],
  serverExternalPackages: ['@prisma/client'],
};

export default nextConfig;
