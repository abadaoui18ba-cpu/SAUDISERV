import type { Metadata } from 'next';
import { getTranslations } from 'next-intl/server';
import { SectionPlaceholder } from '@/components/shell/SectionPlaceholder';
import { requireSection } from '@/server/viewer';

export async function generateMetadata(): Promise<Metadata> {
  return { title: (await getTranslations('nav.sections'))('settings') };
}

export default async function SettingsPage() {
  await requireSection('settings');
  const t = await getTranslations('nav.sections');
  return <SectionPlaceholder title={t('settings')} milestone="M1" />;
}
