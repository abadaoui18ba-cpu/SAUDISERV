import { type NextRequest, NextResponse } from 'next/server';
import { mayRecord, NO_VISITS_COOKIE, pageOf, saidNo, VISITOR_COOKIE, VISITOR_COOKIE_SECONDS } from '@/domain/tracking';
import { LOCALE_COOKIE } from '@/i18n/config';
import { LOCALE_HEADER, localeOfPath } from '@/i18n/urls';
import { contentSecurityPolicy, isPrintedDocument, newNonce } from '@/server/csp';
import { isUuid, uuidv7 } from '@/server/ids';

/**
 * Gives every page its Content-Security-Policy with a new nonce (src/server/csp.ts). Next.js reads
 * the nonce from the request's policy and puts it on its scripts; every page is rendered for its
 * request (the root layout reads cookies), so every page has it. Over https, browsers are also
 * told to come back only over https.
 *
 * A browser opening a page whose visits may be recorded (src/domain/tracking.ts) gets its random
 * visitor id here, the first time, so that the page's first event already carries it.
 *
 * An address that says its language (src/i18n/urls.ts) is served by the page without /en, told
 * the language in a header.
 */
export function proxy(request: NextRequest) {
  const path = request.nextUrl.pathname;
  if (isPrintedDocument(path)) return NextResponse.next();
  const https = (process.env.APP_URL ?? '').startsWith('https://');
  const policy = contentSecurityPolicy(newNonce(), { dev: process.env.NODE_ENV === 'development', https });
  const headers = new Headers(request.headers);
  headers.set('Content-Security-Policy', policy);
  // Only the address says it: whatever a browser sent under this name is dropped.
  headers.delete(LOCALE_HEADER);
  const said = localeOfPath(path);
  if (said) headers.set(LOCALE_HEADER, said.locale);
  const served = request.nextUrl.clone();
  if (said) served.pathname = said.path;
  const response = said && said.path !== path ? NextResponse.rewrite(served, { request: { headers } }) : NextResponse.next({ request: { headers } });
  // Someone who came in through an English address goes on in English, unless they chose before.
  if (said?.locale === 'en' && !request.cookies.has(LOCALE_COOKIE)) {
    response.cookies.set(LOCALE_COOKIE, 'en', { sameSite: 'lax', secure: https, path: '/', maxAge: 400 * 24 * 60 * 60 });
  }
  response.headers.set('Content-Security-Policy', policy);
  if (https) response.headers.set('Strict-Transport-Security', 'max-age=31536000');
  if (pageOf(path) && !isUuid(request.cookies.get(VISITOR_COOKIE)?.value) && mayRecord(request.headers, saidNo(request.cookies.get(NO_VISITS_COOKIE)?.value))) {
    // Set once and never extended: it ends 13 months after it was set.
    response.cookies.set(VISITOR_COOKIE, uuidv7(), { httpOnly: true, sameSite: 'lax', secure: https, path: '/', maxAge: VISITOR_COOKIE_SECONDS });
  }
  return response;
}

export const config = {
  matcher: [
    {
      // Not the files: the framework's, the public folder's, the icons and the API.
      source: '/((?!api/|_next/static|_next/image|favicon\\.ico|robots\\.txt|sitemap\\.xml|llms\\.txt|llms-full\\.txt|icon\\.svg|apple-icon\\.png|manifest\\.webmanifest|brand/|icons/|landing/|thobe/).*)',
      // Nor prefetches, which carry no page.
      missing: [
        { type: 'header', key: 'next-router-prefetch' },
        { type: 'header', key: 'purpose', value: 'prefetch' },
      ],
    },
  ],
};
