import type { Metadata } from 'next';
import { getTranslations } from 'next-intl/server';
import { SectionPlaceholder } from '@/components/shell/SectionPlaceholder';
import { requireSection } from '@/server/viewer';

export async function generateMetadata(): Promise<Metadata> {
  return { title: (await getTranslations('nav.sections'))('customers') };
}

export default async function CustomersPage() {
  await requireSection('customers');
  const t = await getTranslations('nav.sections');
  return <SectionPlaceholder title={t('customers')} milestone="M2" />;
}
