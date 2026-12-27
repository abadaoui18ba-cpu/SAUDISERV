import { GUIDE_FRAMES } from '@/domain/guide';

/**
 * The pages' Content-Security-Policy, which src/proxy.ts sets with a new nonce for every page.
 * Next.js puts the nonce on its inline scripts; its other scripts are the app's own files. So a
 * script slipped into a page by its data never runs, in the page or in an attribute, nor one made
 * by a script already running (no 'strict-dynamic': every script is the app's). Nothing may frame
 * a page, forms post only to the app, and nothing is fetched from another site; a page frames only the
 * guide's film, once somebody plays it (decision 511). Styles may be inline
 * (React's style attributes); pictures come from the app, or are data: and blob: (the customer's
 * signature, QR codes).
 */
export function contentSecurityPolicy(nonce: string, { dev, https }: { dev: boolean; https: boolean }): string {
  return [
    "default-src 'self'",
    // React needs eval in development only, for its error overlay.
    `script-src 'self' 'nonce-${nonce}'${dev ? " 'unsafe-eval'" : ''}`,
    "style-src 'self' 'unsafe-inline'",
    "img-src 'self' data: blob:",
    "font-src 'self'",
    "connect-src 'self'",
    `frame-src ${GUIDE_FRAMES}`,
    "object-src 'none'",
    "base-uri 'none'",
    "form-action 'self'",
    "frame-ancestors 'none'",
    ...(https ? ['upgrade-insecure-requests'] : []),
  ].join('; ');
}

/** A new nonce: 128 random bits. */
export function newNonce(): string {
  return Buffer.from(crypto.getRandomValues(new Uint8Array(16))).toString('base64');
}

/**
 * The printed documents (PDF), which the browser's own viewer shows: they run no script, so they
 * get no page policy. Their routes: src/app/(shop)/invoices/[number], src/app/(shop)/orders/[number]/
 * tag, sheet and receipt, src/app/(shop)/stock/labels, and src/app/r/[token]/[document] (with the shop's
 * logo next to them). A new one is added here (tests/static/printed.test.ts).
 */
const PRINTED = /^\/(?:invoices\/[^/]+|orders\/[^/]+\/(?:tag|sheet|receipt)|stock\/labels|r\/[^/]+\/[^/]+)$/;

export const isPrintedDocument = (pathname: string) => PRINTED.test(pathname);
