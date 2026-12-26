import type { Metadata } from 'next';
import { getLocale, getTranslations } from 'next-intl/server';
import { notFound } from 'next/navigation';
import { ActionForm } from '@/components/forms/ActionForm';
import { OrderFields } from '@/components/modules/buy/OrderFields';
import { creditText } from '@/components/modules/buy/text';
import { BackLink } from '@/components/ui/BackLink';
import { ButtonLink } from '@/components/ui/Button';
import { Card } from '@/components/ui/Card';
import { PageHeader } from '@/components/ui/PageHeader';
import { buys } from '@/domain/modules/buy/access';
import { orderForm } from '@/server/modules/buy/form';
import { requireModule } from '@/server/viewer';
import { saveOrderAction } from '../../actions';

export async function generateMetadata(): Promise<Metadata> {
  return { title: (await getTranslations('buy'))('orders.new') };
}

const GOODS = ['cloth', 'supply', 'goods'] as const;
type Search = Partial<Record<'supplier' | 'need' | (typeof GOODS)[number], string | string[]>>;
const one = (value: string | string[] | undefined) => (typeof value === 'string' ? value : undefined);

/** A purchase order: written from nothing, from what runs short, or for one cloth, supply or product. */
export default async function NewOrderPage({ searchParams }: { searchParams: Promise<Search> }) {
  const viewer = await requireModule('buy');
  if (!buys(viewer.role)) notFound();
  const search = await searchParams;
  const [good] = GOODS.flatMap((kind) => { const id = one(search[kind]); return id ? [`${kind}:${id}`] : []; });
  const [form, t] = await Promise.all([
    orderForm(viewer, { supplierId: one(search.supplier), need: search.need === '1', good }),
    getTranslations('buy'),
    getLocale(),
  ]);
  if (!form) notFound();
  return (
    <>
      <BackLink href="/purchasing" label={t('tabs.orders')} />
      <PageHeader title={t('orders.new')} subtitle={t(form.stock ? 'form.lead' : form.retail ? 'form.leadShelf' : 'form.leadPlain')} />
      <Card>
        {form.suppliers.length ? (
          <ActionForm action={saveOrderAction.bind(null, null)} className="flex flex-col gap-4">
            <OrderFields form={form} creditText={Object.fromEntries(form.suppliers.map((s) => [s.id, creditText(t, s.creditDays)]))} />
          </ActionForm>
        ) : (
          <>
            <p className="m-0">{t('form.noSuppliers')}</p>
            <ButtonLink href="/purchasing/suppliers/new?next=order" variant="primary" className="self-start">
              {t('suppliers.new')}
            </ButtonLink>
          </>
        )}
      </Card>
    </>
  );
}
