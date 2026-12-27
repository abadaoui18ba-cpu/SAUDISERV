import type { Metadata } from 'next';
import { getLocale, getTranslations } from 'next-intl/server';
import { notFound } from 'next/navigation';
import { ActionForm } from '@/components/forms/ActionForm';
import { SupplierFields } from '@/components/modules/buy/SupplierFields';
import { nameOf } from '@/components/modules/buy/text';
import { BackLink } from '@/components/ui/BackLink';
import { Card } from '@/components/ui/Card';
import { PageHeader } from '@/components/ui/PageHeader';
import { buys } from '@/domain/modules/buy/access';
import { supplierFields } from '@/server/modules/buy/suppliers';
import { requireModule } from '@/server/viewer';
import { saveSupplierAction } from '../../../actions';

export async function generateMetadata(): Promise<Metadata> {
  return { title: (await getTranslations('buy'))('suppliers.edit') };
}

/** A supplier's details, changed; one the shop left is taken out of the lists, and keeps its account. */
export default async function EditSupplierPage({ params }: { params: Promise<{ id: string }> }) {
  const viewer = await requireModule('buy');
  if (!buys(viewer.role)) notFound();
  const [supplier, locale, t] = await Promise.all([supplierFields(viewer, (await params).id), getLocale(), getTranslations('buy')]);
  if (!supplier) notFound();
  const { opening, ...data } = supplier;
  return (
    <>
      <BackLink href={`/purchasing/suppliers/${supplier.id}`} label={nameOf(supplier, locale)} />
      <PageHeader title={t('suppliers.edit')} subtitle={nameOf(supplier, locale)} />
      <Card>
        <ActionForm action={saveSupplierAction.bind(null, supplier.id)} className="flex flex-col gap-4">
          <SupplierFields supplier={data} opening={opening} />
        </ActionForm>
      </Card>
    </>
  );
}
