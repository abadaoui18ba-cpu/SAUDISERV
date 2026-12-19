import type { Metadata } from 'next';
import { getTranslations } from 'next-intl/server';
import { SectionPlaceholder } from '@/components/shell/SectionPlaceholder';
import { requireSection } from '@/server/viewer';

export async function generateMetadata(): Promise<Metadata> {
  return { title: (await getTranslations('nav.sections'))('dashboard') };
}

export default async function DashboardPage() {
  await requireSection('dashboard');
  const t = await getTranslations('nav.sections');
  return <SectionPlaceholder title={t('dashboard')} milestone="M9" />;
}
