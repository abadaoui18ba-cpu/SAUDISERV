import type { Locale } from './config';

/**
 * Public pages that have an address for each language, so that search engines can find both:
 * Arabic as written (/, /guide, /knowledge/…) and English under /en. Everywhere else the language is the
 * reader's choice (a cookie).
 */

/** The request header src/proxy.ts sets when the address says the language. */
export const LOCALE_HEADER = 'x-khayt-locale';

/** A public page's address in a language. `path` is the Arabic one. */
export const localPath = (path: string, locale: Locale): string => (locale === 'en' ? (path === '/' ? '/en' : `/en${path}`) : path);

/**
 * What an address says about its language: the language, and the address of the page that serves
 * it. Null when the address says nothing: the home page without /en shows the reader's choice.
 */
export function localeOfPath(pathname: string): { locale: Locale; path: string } | null {
  if (pathname === '/en') return { locale: 'en', path: '/' };
  if (/^\/en\/(knowledge|guide)(\/|$)/.test(pathname)) return { locale: 'en', path: pathname.slice(3) };
  if (/^\/(knowledge|guide)(\/|$)/.test(pathname)) return { locale: 'ar', path: pathname };
  return null;
}
