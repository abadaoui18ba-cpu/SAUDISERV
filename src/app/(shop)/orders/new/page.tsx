import type { Metadata } from 'next';
import { getTranslations } from 'next-intl/server';
import { SectionPlaceholder } from '@/components/shell/SectionPlaceholder';
import { requireSection } from '@/server/viewer';

export async function generateMetadata(): Promise<Metadata> {
  return { title: (await getTranslations('nav'))('newOrder') };
}

export default async function NewOrderPage() {
  await requireSection('orders');
  const t = await getTranslations('nav');
  return <SectionPlaceholder title={t('newOrder')} milestone="M4" />;
}
