import type { Metadata } from 'next';
import { getLocale, getTranslations } from 'next-intl/server';
import { notFound, redirect } from 'next/navigation';
import { ActionForm } from '@/components/forms/ActionForm';
import { ReceiveFields } from '@/components/modules/buy/ReceiveFields';
import { nameOf } from '@/components/modules/buy/text';
import { BackLink } from '@/components/ui/BackLink';
import { Card } from '@/components/ui/Card';
import { PageHeader } from '@/components/ui/PageHeader';
import { buys, receives } from '@/domain/modules/buy/access';
import { purchaseNumber } from '@/domain/order';
import { ltr } from '@/i18n/text';
import { receivePage } from '@/server/modules/buy/goods';
import { requireModule } from '@/server/viewer';
import { receiveAction } from '../../../actions';

export async function generateMetadata(): Promise<Metadata> {
  return { title: (await getTranslations('buy'))('receive.title') };
}

/** The goods of an order as they are unpacked, by whoever opens the parcel. */
export default async function ReceivePage({ params }: { params: Promise<{ number: string }> }) {
  const viewer = await requireModule('buy');
  const { number: typed } = await params;
  if (!receives(viewer.role) || !/^\d{1,9}$/.test(typed)) notFound();
  const number = Number(typed);
  const [page, locale, t] = await Promise.all([receivePage(viewer, number), getLocale(), getTranslations('buy')]);
  if (!page) notFound();
  // Nothing of it is to come any more: its own page says so.
  if (page.state === 'done' || page.state === 'cancelled') redirect(`/purchasing/orders/${number}`);
  const order = ltr(purchaseNumber(number));
  return (
    <>
      <BackLink href={`/purchasing/orders/${number}`} label={t('order.title', { number: order })} />
      <PageHeader title={t('receive.of', { number: order })} subtitle={[nameOf(page.supplier, locale), nameOf(page.branch, locale)].join(' · ')} />
      <Card>
        <ActionForm action={receiveAction.bind(null, number)} className="flex flex-col gap-4">
          <ReceiveFields page={page} owner={buys(viewer.role)} />
        </ActionForm>
      </Card>
    </>
  );
}
