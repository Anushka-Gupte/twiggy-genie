import type { NextConfig } from 'next';

const nextConfig: NextConfig = {
  transpilePackages: ['@twiggy/shared'],
  reactStrictMode: true,
};

export default nextConfig;
