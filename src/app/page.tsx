import type { Metadata } from 'next';
import { getLocale, getTranslations } from 'next-intl/server';
import { redirect } from 'next/navigation';
import { Landing } from '@/components/landing/Landing';
import { homePath } from '@/components/shell/nav';
import { isLocale } from '@/i18n/config';
import { shareMetadata } from '@/i18n/share';
import { confirmFirst } from '@/server/auth/confirm-first';
import { currentSession } from '@/server/auth/session';
import { currentSeat, getViewer } from '@/server/viewer';
import { currentDevice } from '@/server/workshop';

export async function generateMetadata(): Promise<Metadata> {
  const [t, locale] = await Promise.all([getTranslations(), getLocale()]);
  const page = { title: t('landing.meta.title'), description: t('landing.meta.description') };
  return { ...shareMetadata({ ...page, locale: isLocale(locale) ? locale : 'ar', path: '/', siteName: t('meta.title'), translated: true }), title: { absolute: page.title }, description: page.description };
}

/**
 * The address everyone opens. Someone signed in goes to their role's home screen, a workshop
 * tablet to the workshop screen, someone whose email address must be confirmed first to /confirm,
 * someone whose shop is locked to its subscription page, someone signed in without a shop to the
 * choice of shops, and the installed app (it opens
 * /?source=pwa) to sign-in. Everyone else sees the landing page.
 */
export default async function Home({ searchParams }: { searchParams: Promise<{ source?: string | string[] }> }) {
  const viewer = await getViewer();
  if (viewer) redirect(homePath(viewer.role));
  if (await currentDevice()) redirect('/workshop');
  await confirmFirst();
  // A shop whose free days or paid time ended opens on its subscription page (decision 294).
  const seat = await currentSeat();
  if (seat && !seat.paused) redirect('/subscribe');
  if (await currentSession()) redirect('/sign-in/shop');
  if ((await searchParams).source === 'pwa') redirect('/sign-in');
  return <Landing />;
}
