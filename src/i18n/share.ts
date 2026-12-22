import type { Metadata } from 'next';
import type { Locale } from './config';

/** The size every site that shows a link's picture asks for. */
export const SHARE = { width: 1200, height: 630 } as const;

/** The picture of a shared link to Khayt, made by scripts/share-pictures.ts. */
export const sharePicture = (locale: Locale) => `/brand/share-${locale}.jpg`;

/**
 * How a link to one of Khayt's own public pages looks where it is shared (WhatsApp, X, an ad):
 * the page's title and line with Khayt's picture. Only for Khayt's pages: a link a shop sends its
 * customer shows no picture of Khayt.
 */
export function shareMetadata(input: { locale: Locale; title: string; description: string; path: string; siteName: string }): Metadata {
  const picture = { url: sharePicture(input.locale), width: SHARE.width, height: SHARE.height, alt: input.title };
  return {
    alternates: { canonical: input.path },
    openGraph: {
      type: 'website',
      url: input.path,
      siteName: input.siteName,
      locale: input.locale === 'ar' ? 'ar_SA' : 'en_US',
      title: input.title,
      description: input.description,
      images: [picture],
    },
    twitter: { card: 'summary_large_image', title: input.title, description: input.description, images: [picture] },
  };
}
