import type { Metadata } from 'next';
import { getLocale, getTranslations } from 'next-intl/server';
import { notFound } from 'next/navigation';
import { ActionForm } from '@/components/forms/ActionForm';
import { BackFields } from '@/components/modules/retail/BackFields';
import { AutoSelect } from '@/components/ui/AutoSelect';
import { BackLink } from '@/components/ui/BackLink';
import { Card } from '@/components/ui/Card';
import { PageHeader } from '@/components/ui/PageHeader';
import { sellsProducts } from '@/domain/modules/retail/access';
import { GOODS_GROUPS } from '@/domain/modules/retail/ready';
import { orderNumber, parseOrderNumber, PAYMENT_METHODS } from '@/domain/order';
import { formatDay } from '@/i18n/format';
import { isolate, localName, ltr } from '@/i18n/text';
import { backView } from '@/server/modules/retail/sell';
import { requireModule } from '@/server/viewer';
import { addOwnAction, takeBackAction } from '../../../actions';

export async function generateMetadata(): Promise<Metadata> {
  return { title: (await getTranslations('sale'))('back.title') };
}

/** What a customer brings back of a sale, and what they take instead (decision 495). */
export default async function BackPage({ params, searchParams }: { params: Promise<{ number: string }>; searchParams: Promise<{ branch?: string | string[] }> }) {
  const viewer = await requireModule('retail');
  if (!sellsProducts(viewer.role)) notFound();
  const [{ number: typed }, search, locale, t, to] = await Promise.all([params, searchParams, getLocale(), getTranslations('retail'), getTranslations('orders')]);
  const number = parseOrderNumber(typed);
  if (number === null) notFound();
  const view = await backView(viewer, number), branchId = typeof search.branch === 'string' ? search.branch : null;
  const back = { href: `/orders/${number}`, label: isolate(ltr(orderNumber(number))) };
  if (!view) {
    return (
      <>
        <BackLink {...back} />
        <Card><p className="m-0 text-muted">{t('back.gone')}</p></Card>
      </>
    );
  }
  const here = view.branches.find((b) => b.id === branchId) ?? view.branches.find((b) => b.id === view.branchId) ?? view.branches[0];
  const groups = Object.fromEntries(GOODS_GROUPS.map((g) => [g, t(`groups.${g}`)])) as Record<(typeof GOODS_GROUPS)[number], string>;
  return (
    <>
      <BackLink {...back} />
      <PageHeader
        title={t('back.title', { number: isolate(ltr(orderNumber(number))) })}
        subtitle={t('back.lead', { date: formatDay(view.soldOn, locale) })}
        actions={
          view.branches.length > 1 && here ? (
            <form action={`/products/sales/${number}/back`} method="get">
              <AutoSelect name="branch" label={t('branch')} value={here.id} options={view.branches.map((b) => ({ value: b.id, label: localName(locale, b.nameAr, b.nameEn) }))} />
            </form>
          ) : null
        }
      />
      <ActionForm action={takeBackAction.bind(null, number)} className="flex flex-col gap-4">
        <input type="hidden" name="branch" value={here?.id ?? view.branchId} />
        <BackFields view={view} groups={groups} methods={PAYMENT_METHODS.map((m) => ({ value: m, label: to(`methods.${m}`) }))} add={addOwnAction} />
      </ActionForm>
    </>
  );
}
