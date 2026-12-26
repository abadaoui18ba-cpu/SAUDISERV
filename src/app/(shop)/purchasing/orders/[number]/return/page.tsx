import type { Metadata } from 'next';
import { getLocale, getTranslations } from 'next-intl/server';
import { notFound } from 'next/navigation';
import { ActionForm } from '@/components/forms/ActionForm';
import { ReturnFields } from '@/components/modules/buy/ReturnFields';
import { nameOf } from '@/components/modules/buy/text';
import { BackLink } from '@/components/ui/BackLink';
import { Card } from '@/components/ui/Card';
import { PageHeader } from '@/components/ui/PageHeader';
import { addDays } from '@/domain/calendar';
import { buys } from '@/domain/modules/buy/access';
import { EXPECTED_MAX_DAYS } from '@/domain/modules/buy/order';
import { purchaseNumber } from '@/domain/order';
import { ltr } from '@/i18n/text';
import { returnPage } from '@/server/modules/buy/goods';
import { requireModule } from '@/server/viewer';
import { returnAction } from '../../../actions';

export async function generateMetadata(): Promise<Metadata> {
  return { title: (await getTranslations('buy'))('return.title') };
}

/** Goods of an order that aren't as they should be. */
export default async function ReturnGoodsPage({ params, searchParams }: { params: Promise<{ number: string }>; searchParams: Promise<{ line?: string | string[] }> }) {
  const viewer = await requireModule('buy');
  const [{ number: typed }, { line }] = await Promise.all([params, searchParams]);
  if (!buys(viewer.role) || !/^\d{1,9}$/.test(typed) || typeof line !== 'string') notFound();
  const number = Number(typed);
  const [page, locale, t] = await Promise.all([returnPage(viewer, number, line), getLocale(), getTranslations('buy')]);
  if (!page || !page.kept) notFound();
  return (
    <>
      <BackLink href={`/purchasing/orders/${number}`} label={t('order.title', { number: ltr(purchaseNumber(number)) })} />
      <PageHeader title={t('return.of', { name: nameOf(page.line, locale) })} subtitle={nameOf(page.supplier, locale)} />
      <Card>
        <ActionForm action={returnAction.bind(null, number, page.line.id)} className="flex flex-col gap-4">
          <ReturnFields page={page} latest={addDays(page.today, EXPECTED_MAX_DAYS)} />
        </ActionForm>
      </Card>
    </>
  );
}
