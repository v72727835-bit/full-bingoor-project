import type { NextConfig } from 'next';

// The cPanel host caps processes and has no native SWC, so its deploy script
// sets BINGOOR_LOW_RESOURCE=1: one build worker, no forked webpack worker, and
// type checks left to CI (they take minutes under the WASM compiler there).
const lowResource = process.env.BINGOOR_LOW_RESOURCE === '1';

// Sent with every page: the site may not be framed by other sites (clickjacking),
// the browser must not guess file types, links to other sites carry only the
// origin, and the camera and microphone are off (location stays on for delivery).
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
      // The map page is framed by the shop itself and by the admin panel (order map, warehouse picker).
      {
        source: '/mobile-map.html',
        headers: [
          ...securityHeaders.filter((h) => h.key !== 'X-Frame-Options' && h.key !== 'Content-Security-Policy'),
          { key: 'Content-Security-Policy', value: "frame-ancestors 'self' https://admin.bingoor.com; base-uri 'self'; object-src 'none'" },
        ],
      },
    ];
  },
  // A new value on every build: the app download links carry it, so a phone never reuses an old answer for them.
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
