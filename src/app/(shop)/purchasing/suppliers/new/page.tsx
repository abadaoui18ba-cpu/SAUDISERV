import type { Metadata } from 'next';
import { getTranslations } from 'next-intl/server';
import { notFound } from 'next/navigation';
import { ActionForm } from '@/components/forms/ActionForm';
import { SupplierFields } from '@/components/modules/buy/SupplierFields';
import { BackLink } from '@/components/ui/BackLink';
import { Card } from '@/components/ui/Card';
import { PageHeader } from '@/components/ui/PageHeader';
import { buys } from '@/domain/modules/buy/access';
import { requireModule } from '@/server/viewer';
import { saveSupplierAction } from '../../actions';

export async function generateMetadata(): Promise<Metadata> {
  return { title: (await getTranslations('buy'))('suppliers.new') };
}

/** Somebody the shop buys from. */
export default async function NewSupplierPage({ searchParams }: { searchParams: Promise<{ next?: string | string[] }> }) {
  const viewer = await requireModule('buy');
  if (!buys(viewer.role)) notFound();
  const [{ next }, t] = await Promise.all([searchParams, getTranslations('buy')]);
  return (
    <>
      <BackLink href="/purchasing?tab=suppliers" label={t('tabs.suppliers')} />
      <PageHeader title={t('suppliers.new')} subtitle={t('suppliers.newLead')} />
      <Card>
        <ActionForm action={saveSupplierAction.bind(null, null)} className="flex flex-col gap-4">
          <SupplierFields supplier={null} opening next={next === 'order' ? 'order' : undefined} />
        </ActionForm>
      </Card>
    </>
  );
}
