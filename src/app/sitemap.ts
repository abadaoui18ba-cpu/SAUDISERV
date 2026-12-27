import type { MetadataRoute } from 'next';
import { ARTICLES } from '@/content/knowledge';
import { LOCALES } from '@/i18n/config';
import { localPath } from '@/i18n/urls';
import { env } from '@/server/env';
import { guideVideo } from '@/server/subscription';

/** Read when asked for: the address is this server's (APP_URL), not the build's. */
export const dynamic = 'force-dynamic';

/** Khayt's public pages, for search engines; those with an address per language are listed in each, naming the other. */
export default async function sitemap(): Promise<MetadataRoute.Sitemap> {
  const base = env().APP_URL.replace(/\/$/, '');
  const translated = (path: string, priority: number, lastModified?: string): MetadataRoute.Sitemap => {
    const languages = Object.fromEntries(LOCALES.map((locale) => [locale, `${base}${localPath(path, locale)}`]));
    return LOCALES.map((locale) => ({ url: `${base}${localPath(path, locale)}`, priority, lastModified, alternates: { languages } }));
  };
  return [
    ...translated('/', 1),
    ...((await guideVideo()) ? translated('/guide', 0.8) : []),
    ...translated('/knowledge', 0.7),
    ...ARTICLES.flatMap((a) => translated(`/knowledge/${a.slug}`, 0.6, a.updated)),
    { url: `${base}/sign-up`, priority: 0.8 },
    { url: `${base}/privacy`, priority: 0.2 },
  ];
}
