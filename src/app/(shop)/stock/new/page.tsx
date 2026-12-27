import type { Metadata } from 'next';
import { getTranslations } from 'next-intl/server';
import { notFound } from 'next/navigation';
import { ClothForm } from '@/components/modules/stock/ClothForm';
import { BackLink } from '@/components/ui/BackLink';
import { Card } from '@/components/ui/Card';
import { PageHeader } from '@/components/ui/PageHeader';
import { keepsStock } from '@/domain/modules/stock/access';
import { requireModule } from '@/server/viewer';
import { saveClothAction } from '../actions';

export async function generateMetadata(): Promise<Metadata> {
  return { title: (await getTranslations('stock'))('form.newTitle') };
}

/** A new cloth for the shop's list. */
export default async function NewClothPage() {
  const viewer = await requireModule('stock');
  if (!keepsStock(viewer.role)) notFound();
  const t = await getTranslations('stock');
  return (
    <>
      <BackLink href="/stock?tab=cloth" label={t('tabs.cloth')} />
      <PageHeader title={t('form.newTitle')} subtitle={t('form.newLead')} />
      <Card>
        <ClothForm action={saveClothAction.bind(null, null)} value={null} />
      </Card>
    </>
  );
}
