import type { NextConfig } from 'next';

// cPanel host: process cap and no native SWC. Its deploy script sets
// BINGOOR_LOW_RESOURCE=1 -> one build worker, no webpack worker, typecheck left to CI.
const lowResource = process.env.BINGOOR_LOW_RESOURCE === '1';

// security headers: no framing by other sites, nosniff, origin-only referrer,
// camera/mic off (geolocation stays on for delivery)
const securityHeaders = [
  { key: 'X-Frame-Options', value: 'DENY' },
  { key: 'X-Content-Type-Options', value: 'nosniff' },
  { key: 'Referrer-Policy', value: 'strict-origin-when-cross-origin' },
  { key: 'Permissions-Policy', value: 'camera=(), microphone=(), geolocation=(self), browsing-topics=()' },
  { key: 'Cross-Origin-Opener-Policy', value: 'same-origin-allow-popups' },
  { key: 'Content-Security-Policy', value: "frame-ancestors 'none'; base-uri 'self'; object-src 'none'" },
];

const nextConfig: NextConfig = {
  reactStrictMode: true,
  poweredByHeader: false,
  async headers() {
    return [
      { source: '/((?!mobile-map\\.html).*)', headers: securityHeaders },
      // map page gets framed by the shop and the admin panel (order map, warehouse picker)
      {
        source: '/mobile-map.html',
        headers: [
          ...securityHeaders.filter((h) => h.key !== 'X-Frame-Options' && h.key !== 'Content-Security-Policy'),
          { key: 'Content-Security-Policy', value: "frame-ancestors 'self' https://admin.bingoor.com; base-uri 'self'; object-src 'none'" },
        ],
      },
    ];
  },
  // changes every build; app download links carry it so phones don't reuse a cached response
  env: { NEXT_PUBLIC_BUILD_ID: String(Date.now()) },
  images: {
    remotePatterns: [
      { protocol: 'https', hostname: '**' },
      { protocol: 'http', hostname: '**' },
    ],
  },
  ...(lowResource
    ? {
        typescript: { ignoreBuildErrors: true },
        experimental: { cpus: 1, workerThreads: true, webpackBuildWorker: false },
      }
    : {}),
};

export default nextConfig;
