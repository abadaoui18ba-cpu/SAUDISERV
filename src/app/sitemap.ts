import type { MetadataRoute } from 'next';
import { env } from '@/server/env';

/** Read when asked for: the address is this server's (APP_URL), not the build's. */
export const dynamic = 'force-dynamic';

/** Khayt's public pages, for search engines. */
export default function sitemap(): MetadataRoute.Sitemap {
  const base = env().APP_URL.replace(/\/$/, '');
  return [
    { url: `${base}/`, priority: 1 },
    { url: `${base}/sign-up`, priority: 0.8 },
    { url: `${base}/privacy`, priority: 0.2 },
  ];
}
