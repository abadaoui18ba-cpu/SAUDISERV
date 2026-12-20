import { type NextRequest, NextResponse } from 'next/server';
import { contentSecurityPolicy, isPrintedDocument, newNonce } from '@/server/csp';

/**
 * Gives every page its Content-Security-Policy with a new nonce (src/server/csp.ts). Next.js reads
 * the nonce from the request's policy and puts it on its scripts; every page is rendered for its
 * request (the root layout reads cookies), so every page has it. Over https, browsers are also
 * told to come back only over https.
 */
export function proxy(request: NextRequest) {
  if (isPrintedDocument(request.nextUrl.pathname)) return NextResponse.next();
  const https = (process.env.APP_URL ?? '').startsWith('https://');
  const policy = contentSecurityPolicy(newNonce(), { dev: process.env.NODE_ENV === 'development', https });
  const headers = new Headers(request.headers);
  headers.set('Content-Security-Policy', policy);
  const response = NextResponse.next({ request: { headers } });
  response.headers.set('Content-Security-Policy', policy);
  if (https) response.headers.set('Strict-Transport-Security', 'max-age=31536000');
  return response;
}

export const config = {
  matcher: [
    {
      // Not the files: the framework's, the public folder's, the icons and the API.
      source: '/((?!api/|_next/static|_next/image|favicon\\.ico|icon\\.svg|apple-icon\\.png|manifest\\.webmanifest|brand/|icons/|landing/|thobe/).*)',
      // Nor prefetches, which carry no page.
      missing: [
        { type: 'header', key: 'next-router-prefetch' },
        { type: 'header', key: 'purpose', value: 'prefetch' },
      ],
    },
  ],
};
