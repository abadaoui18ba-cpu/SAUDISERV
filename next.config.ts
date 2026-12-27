import type { NextConfig } from 'next';
import createNextIntlPlugin from 'next-intl/plugin';

const withNextIntl = createNextIntlPlugin('./src/i18n/request.ts');

// Security headers for every response. Each page's Content-Security-Policy, with its nonce, comes
// from src/proxy.ts. Other sites can't frame the app, open a window that reaches into it, or embed
// its files (logos, signatures, documents).
const securityHeaders = [
  { key: 'X-Content-Type-Options', value: 'nosniff' },
  { key: 'Referrer-Policy', value: 'strict-origin-when-cross-origin' },
  { key: 'X-Frame-Options', value: 'DENY' },
  { key: 'Permissions-Policy', value: 'camera=(), microphone=(), geolocation=(), payment=()' },
  { key: 'Cross-Origin-Opener-Policy', value: 'same-origin' },
  { key: 'Cross-Origin-Resource-Policy', value: 'same-origin' },
];

/**
 * The two pages that ask the phone where it is, each at the moment somebody presses: a worker checking in,
 * and the owner setting the shop's zone. It holds for a page that is loaded, not for one that next/link
 * draws in the page already open: link to them with a plain link (`PlaceLink`).
 */
const WHERE = { key: 'Permissions-Policy', value: 'camera=(), microphone=(), geolocation=(self), payment=()' };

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
      { source: '/w/:path*', headers: [WHERE] },
      { source: '/people/places/:path*', headers: [WHERE] },
      // Private links (a customer's approval, order and stopping offers; a worker's own page; a team invitation; a new password):
      // their address never goes to another site, and search engines leave them out.
      ...['/l/:path*', '/r/:path*', '/o/:path*', '/w/:path*', '/join/:path*', '/password/:path*'].map((source) => ({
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
