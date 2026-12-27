import type { Metadata } from 'next';
import { TRIAL_DAYS } from '@/domain/subscription';
import { LOCALES, type Locale } from './config';
import { localPath } from './urls';

/** The size every site that shows a link's picture asks for. */
export const SHARE = { width: 1200, height: 630 } as const;

/** The picture of a shared link to Khayt, made by scripts/share-pictures.ts. */
export const sharePicture = (locale: Locale) => `/brand/share-${locale}.jpg`;

/**
 * How a link to one of Khayt's own public pages looks where it is shared (WhatsApp, X, an ad):
 * the page's title and line with Khayt's picture. Only for Khayt's pages: a link a shop sends its
 * customer shows no picture of Khayt. Those sites keep a picture by its address, so the free days
 * the picture says are in it: when they change, a shared link gets the new one.
 */
export function shareMetadata(input: { locale: Locale; title: string; description: string; path: string; siteName: string; translated?: boolean; type?: 'website' | 'article' }): Metadata {
  const picture = { url: `${sharePicture(input.locale)}?days=${TRIAL_DAYS}`, width: SHARE.width, height: SHARE.height, alt: input.title };
  return {
    // A page with an address per language (src/i18n/urls.ts) names both, and Arabic for anyone else.
    alternates: input.translated
      ? { canonical: localPath(input.path, input.locale), languages: { ...Object.fromEntries(LOCALES.map((l) => [l, localPath(input.path, l)])), 'x-default': input.path } }
      : { canonical: input.path },
    openGraph: {
      type: input.type ?? 'website',
      url: input.translated ? localPath(input.path, input.locale) : input.path,
      siteName: input.siteName,
      locale: input.locale === 'ar' ? 'ar_SA' : 'en_US',
      title: input.title,
      description: input.description,
      images: [picture],
    },
    twitter: { card: 'summary_large_image', title: input.title, description: input.description, images: [picture] },
  };
}
