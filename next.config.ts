import type { NextConfig } from 'next';
import createNextIntlPlugin from 'next-intl/plugin';

const withNextIntl = createNextIntlPlugin('./src/i18n/request.ts');

// Baseline security headers. A full Content-Security-Policy comes with the hardening milestone (M9).
const securityHeaders = [
  { key: 'X-Content-Type-Options', value: 'nosniff' },
  { key: 'Referrer-Policy', value: 'strict-origin-when-cross-origin' },
  { key: 'X-Frame-Options', value: 'DENY' },
  { key: 'Permissions-Policy', value: 'camera=(), microphone=(), geolocation=(), payment=()' },
];

const nextConfig: NextConfig = {
  // The Docker image builds a standalone server; local runs and CI use `next start`.
  output: process.env.NEXT_OUTPUT === 'standalone' ? 'standalone' : undefined,
  // Read from disk at run time, so not traced on their own: the typefaces the printed documents
  // embed (src/server/documents/fonts.ts) and the browser list of Playwright, which prints them.
  outputFileTracingIncludes: {
    '/orders/\\[number\\]/*': [
      './node_modules/playwright-core/browsers.json',
      './node_modules/@fontsource/inter/files/inter-latin-{400,700}-normal.woff2',
      './node_modules/@fontsource/ibm-plex-sans-arabic/files/ibm-plex-sans-arabic-arabic-{400,700}-normal.woff2',
      './node_modules/@fontsource/alexandria/files/alexandria-arabic-600-normal.woff2',
    ],
  },
  poweredByHeader: false,
  reactStrictMode: true,
  // CLAUDE.md is the project's guide for coding agents; Next.js should not write its own.
  agentRules: false,
  devIndicators: false,
  experimental: {
    agentUpgrade: false,
    // A logo may be up to 1 MB (src/domain/image.ts); leave room for the rest of the form.
    serverActions: { bodySizeLimit: '2mb' },
  },
  async headers() {
    return [
      { source: '/:path*', headers: securityHeaders },
      // A customer's private links (approval, order, stopping offers): their address never goes to another site, and search engines leave them out.
      ...['/l/:path*', '/r/:path*', '/o/:path*'].map((source) => ({
        source,
        headers: [
          { key: 'Referrer-Policy', value: 'no-referrer' },
          { key: 'X-Robots-Tag', value: 'noindex, nofollow' },
        ],
      })),
    ];
  },
};

export default withNextIntl(nextConfig);
