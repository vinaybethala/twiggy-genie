import type { NextConfig } from 'next';

const nextConfig: NextConfig = {
  reactStrictMode: true,
  transpilePackages: ['@twiggy/shared'],
  poweredByHeader: false,
};

export default nextConfig;
