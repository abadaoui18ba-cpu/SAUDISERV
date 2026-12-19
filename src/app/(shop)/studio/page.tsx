import type { Metadata } from 'next';
import { getTranslations } from 'next-intl/server';
import { SectionPlaceholder } from '@/components/shell/SectionPlaceholder';
import { requireSection } from '@/server/viewer';

export async function generateMetadata(): Promise<Metadata> {
  return { title: (await getTranslations('nav.sections'))('studio') };
}

export default async function StudioPage() {
  await requireSection('studio');
  const t = await getTranslations('nav.sections');
  return <SectionPlaceholder title={t('studio')} milestone="M3" />;
}
