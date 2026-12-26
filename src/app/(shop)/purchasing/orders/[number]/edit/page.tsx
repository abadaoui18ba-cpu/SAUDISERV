import type { Metadata } from 'next';
import { getTranslations } from 'next-intl/server';
import { notFound } from 'next/navigation';
import { ActionForm } from '@/components/forms/ActionForm';
import { OrderFields } from '@/components/modules/buy/OrderFields';
import { creditText } from '@/components/modules/buy/text';
import { BackLink } from '@/components/ui/BackLink';
import { Card } from '@/components/ui/Card';
import { Note } from '@/components/ui/Note';
import { PageHeader } from '@/components/ui/PageHeader';
import { buys } from '@/domain/modules/buy/access';
import { purchaseNumber } from '@/domain/order';
import { ltr } from '@/i18n/text';
import { orderForm } from '@/server/modules/buy/form';
import { requireModule } from '@/server/viewer';
import { saveOrderAction } from '../../../actions';

export async function generateMetadata(): Promise<Metadata> {
  return { title: (await getTranslations('buy'))('order.edit') };
}

/** A purchase order that nothing came of yet, changed: one that was sent has to be told to the supplier again. */
export default async function EditOrderPage({ params }: { params: Promise<{ number: string }> }) {
  const viewer = await requireModule('buy');
  const { number: typed } = await params;
  if (!buys(viewer.role) || !/^\d{1,9}$/.test(typed)) notFound();
  const number = Number(typed);
  const [form, t] = await Promise.all([orderForm(viewer, { number }), getTranslations('buy')]);
  if (!form) notFound();
  const title = t('order.title', { number: ltr(purchaseNumber(number)) });
  return (
    <>
      <BackLink href={`/purchasing/orders/${number}`} label={title} />
      <PageHeader title={t('order.edit')} subtitle={title} />
      {form.sent ? <Note tone="late">{t('form.sentAlready')}</Note> : null}
      <Card>
        <ActionForm action={saveOrderAction.bind(null, number)} className="flex flex-col gap-4">
          <OrderFields form={form} creditText={Object.fromEntries(form.suppliers.map((s) => [s.id, creditText(t, s.creditDays)]))} />
        </ActionForm>
      </Card>
    </>
  );
}
