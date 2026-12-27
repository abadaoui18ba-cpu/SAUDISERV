import type { Metadata } from 'next';
import { getLocale, getTranslations } from 'next-intl/server';
import { notFound } from 'next/navigation';
import { ActionForm, FormMessage } from '@/components/forms/ActionForm';
import { SubmitButton } from '@/components/forms/fields';
import { BillFields } from '@/components/modules/buy/BillFields';
import { billTitle, nameOf } from '@/components/modules/buy/text';
import { BackLink } from '@/components/ui/BackLink';
import { Card } from '@/components/ui/Card';
import { PageHeader } from '@/components/ui/PageHeader';
import { buys } from '@/domain/modules/buy/access';
import { billForm } from '@/server/modules/buy/bills';
import { requireModule } from '@/server/viewer';
import { removeBillAction, saveBillAction } from '../../../actions';

export async function generateMetadata(): Promise<Metadata> {
  return { title: (await getTranslations('buy'))('bill.edit') };
}

/** An invoice that was typed wrongly, put right or taken out. */
export default async function EditBillPage({ params }: { params: Promise<{ id: string }> }) {
  const viewer = await requireModule('buy');
  if (!buys(viewer.role)) notFound();
  const [form, locale, t] = await Promise.all([billForm(viewer, { billId: (await params).id }), getLocale(), getTranslations('buy')]);
  if (!form?.bill) notFound();
  const { bill } = form;
  return (
    <>
      <BackLink href={`/purchasing/invoices/${bill.id}`} label={billTitle(t, bill)} />
      <PageHeader title={t('bill.edit')} subtitle={nameOf(form.supplier, locale)} />
      <Card>
        <ActionForm action={saveBillAction.bind(null, bill.id, form.supplier.id)} className="flex flex-col gap-4">
          <BillFields form={form} kind={bill.kind} receipt={null} creditsId={null} order={null} />
        </ActionForm>
      </Card>
      <details className="rounded-card border border-line bg-surface px-4 py-2.5">
        <summary className="inline-flex min-h-9 cursor-pointer items-center text-muted max-wide:min-h-11">{t('bill.remove')}</summary>
        <ActionForm action={removeBillAction.bind(null, bill.id)} className="mt-1 mb-2 flex flex-col gap-3">
          <p className="m-0 text-muted">{t('bill.removeBody')}</p>
          <FormMessage />
          <SubmitButton variant="danger" size="sm" className="self-start">
            {t('bill.remove')}
          </SubmitButton>
        </ActionForm>
      </details>
    </>
  );
}
