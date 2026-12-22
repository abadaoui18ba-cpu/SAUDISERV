import '@fontsource/inter/400.css';
import '@fontsource/inter/500.css';
import '@fontsource/inter/600.css';
import '@fontsource/inter/700.css';
import '@fontsource/ibm-plex-sans-arabic/400.css';
import '@fontsource/ibm-plex-sans-arabic/500.css';
import '@fontsource/ibm-plex-sans-arabic/600.css';
import '@fontsource/ibm-plex-sans-arabic/700.css';
import '@fontsource/alexandria/500.css';
import '@fontsource/alexandria/600.css';
import '@fontsource/alexandria/700.css';
import './globals.css';
import type { Metadata, Viewport } from 'next';
import { cookies, headers } from 'next/headers';
import { NextIntlClientProvider } from 'next-intl';
import { getLocale, getMessages, getTranslations } from 'next-intl/server';
import type { ReactNode } from 'react';
import { PageTracker } from '@/components/tracking/PageTracker';
import { mayRecord, NO_VISITS_COOKIE, saidNo } from '@/domain/tracking';
import { directionOf, isLocale, isTheme, THEME_COOKIE } from '@/i18n/config';
import { env } from '@/server/env';

export async function generateMetadata(): Promise<Metadata> {
  const t = await getTranslations('meta');
  return {
    // Addresses in the pages' metadata (a shared link's picture) are the live site's.
    metadataBase: new URL(env().APP_URL),
    title: { default: t('title'), template: `%s · ${t('title')}` },
    description: t('description'),
    applicationName: 'Khayt',
    appleWebApp: { capable: true, title: 'خيط', statusBarStyle: 'default' },
  };
}

export const viewport: Viewport = {
  width: 'device-width',
  initialScale: 1,
  viewportFit: 'cover',
  themeColor: [
    { media: '(prefers-color-scheme: light)', color: '#FBF9F4' },
    { media: '(prefers-color-scheme: dark)', color: '#16130F' },
  ],
};

export default async function RootLayout({ children }: { children: ReactNode }) {
  const requested = await getLocale();
  const locale = isLocale(requested) ? requested : 'ar';
  const jar = await cookies();
  const theme = jar.get(THEME_COOKIE)?.value;
  const messages = await getMessages();
  // Whether this browser's visits may be recorded (src/domain/tracking.ts); the server checks again.
  const recordVisits = mayRecord(await headers(), saidNo(jar.get(NO_VISITS_COOKIE)?.value));

  return (
    <html lang={locale} dir={directionOf(locale)} data-theme={isTheme(theme) ? theme : undefined} suppressHydrationWarning>
      <body>
        {/* Client components only get the messages they need. */}
        <NextIntlClientProvider messages={{ errors: messages.errors, forms: messages.forms }}>{children}</NextIntlClientProvider>
        <PageTracker enabled={recordVisits} />
      </body>
    </html>
  );
}
