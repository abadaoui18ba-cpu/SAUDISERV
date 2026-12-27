import type { Metadata } from 'next';
import { getTranslations } from 'next-intl/server';
import { notFound } from 'next/navigation';
import { SupplyForm } from '@/components/modules/stock/SupplyForm';
import { BackLink } from '@/components/ui/BackLink';
import { Card } from '@/components/ui/Card';
import { PageHeader } from '@/components/ui/PageHeader';
import { keepsStock } from '@/domain/modules/stock/access';
import { requireModule } from '@/server/viewer';
import { saveSupplyAction } from '../../actions';

export async function generateMetadata(): Promise<Metadata> {
  return { title: (await getTranslations('stock.supplies'))('newTitle') };
}

/** A new supply: buttons, interlining, thread. */
export default async function NewSupplyPage() {
  const viewer = await requireModule('stock');
  if (!keepsStock(viewer.role)) notFound();
  const t = await getTranslations('stock.supplies');
  return (
    <>
      <BackLink href="/stock?tab=supplies" label={t('back')} />
      <PageHeader title={t('newTitle')} subtitle={t('how')} />
      <Card>
        <SupplyForm action={saveSupplyAction.bind(null, null)} value={null} />
      </Card>
    </>
  );
}
