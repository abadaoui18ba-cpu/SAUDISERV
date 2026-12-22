import type { MetadataRoute } from 'next';
import { env } from '@/server/env';

/** Read when asked for: the address is this server's (APP_URL), not the build's. */
export const dynamic = 'force-dynamic';

/**
 * What search engines may read: Khayt's public pages. A shop's private links (/l, /r, /o, /join,
 * /password) aren't named here: they say "noindex" themselves, which a page has to be read for,
 * and the title WhatsApp shows of a link is read under the same rules.
 */
export default function robots(): MetadataRoute.Robots {
  const base = env().APP_URL.replace(/\/$/, '');
  return { rules: { userAgent: '*', allow: '/', disallow: '/api/' }, sitemap: `${base}/sitemap.xml`, host: base };
}
