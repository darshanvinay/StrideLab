import type { NextConfig } from 'next';

const nextConfig: NextConfig = {
  // Database-backed Route Handlers need a request-time server, not static export.
  turbopack: { root: process.cwd() },
};
export default nextConfig;
