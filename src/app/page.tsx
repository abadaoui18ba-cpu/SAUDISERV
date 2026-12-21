import type { Metadata } from 'next';
import { getTranslations } from 'next-intl/server';
import { redirect } from 'next/navigation';
import { Landing } from '@/components/landing/Landing';
import { homePath } from '@/components/shell/nav';
import { confirmFirst } from '@/server/auth/confirm-first';
import { currentSession } from '@/server/auth/session';
import { getViewer } from '@/server/viewer';
import { currentDevice } from '@/server/workshop';

export async function generateMetadata(): Promise<Metadata> {
  const t = await getTranslations('landing.meta');
  return { title: { absolute: t('title') }, description: t('description') };
}

/**
 * The address everyone opens. Someone signed in goes to their role's home screen, a workshop
 * tablet to the workshop screen, someone whose email address must be confirmed first to /confirm,
 * someone signed in without a shop to the choice of shops, and the installed app (it opens
 * /?source=pwa) to sign-in. Everyone else sees the landing page.
 */
export default async function Home({ searchParams }: { searchParams: Promise<{ source?: string | string[] }> }) {
  const viewer = await getViewer();
  if (viewer) redirect(homePath(viewer.role));
  if (await currentDevice()) redirect('/workshop');
  await confirmFirst();
  if (await currentSession()) redirect('/sign-in/shop');
  if ((await searchParams).source === 'pwa') redirect('/sign-in');
  return <Landing />;
}
