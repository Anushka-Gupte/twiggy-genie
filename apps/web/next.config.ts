import type { NextConfig } from 'next';

const nextConfig: NextConfig = {
  transpilePackages: ['@twiggy/shared'],
  reactStrictMode: true,
  devIndicators: false,
};

export default nextConfig;
