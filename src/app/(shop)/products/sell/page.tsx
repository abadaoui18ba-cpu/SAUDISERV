import type { Metadata } from 'next';
import { getLocale, getTranslations } from 'next-intl/server';
import { notFound } from 'next/navigation';
import { ActionForm } from '@/components/forms/ActionForm';
import { SellFields } from '@/components/modules/retail/SellFields';
import { AutoSelect } from '@/components/ui/AutoSelect';
import { BackLink } from '@/components/ui/BackLink';
import { buttonClass, ButtonLink } from '@/components/ui/Button';
import { Card } from '@/components/ui/Card';
import { Icon } from '@/components/ui/Icon';
import { Note } from '@/components/ui/Note';
import { PageHeader } from '@/components/ui/PageHeader';
import { sellsProducts } from '@/domain/modules/retail/access';
import { GOODS_GROUPS } from '@/domain/modules/retail/ready';
import { orderNumber, parseOrderNumber, PAYMENT_METHODS } from '@/domain/order';
import { isolate, localName, ltr } from '@/i18n/text';
import { sellView } from '@/server/modules/retail/sell';
import { requireModule } from '@/server/viewer';
import { addOwnAction, findBuyersAction, sellAction } from '../actions';

export async function generateMetadata(): Promise<Metadata> {
  return { title: (await getTranslations('retail'))('sell.title') };
}

type Search = Partial<Record<'branch' | 'order' | 'with' | 'item' | 'done', string | string[]>>;

/** A sale at the counter: what the customer buys and how they pay. It is handed over as it is paid (decision 491). */
export default async function SellPage({ searchParams }: { searchParams: Promise<Search> }) {
  const viewer = await requireModule('retail');
  if (!sellsProducts(viewer.role)) notFound();
  const [search, locale, t, to] = await Promise.all([searchParams, getLocale(), getTranslations('retail'), getTranslations('orders')]);
  const one = (name: keyof Search) => (typeof search[name] === 'string' ? search[name] : '');
  const order = one('order') ? parseOrderNumber(one('order')) : null;
  if (one('order') && order === null) notFound();
  const view = await sellView(viewer, { branchId: one('branch') || null, order });
  // An order that was cancelled since, or a customer who was deleted.
  if (!view) notFound();
  const done = /^\d{1,9}$/.test(one('done')) ? Number(one('done')) : null, before = /^\d{1,9}$/.test(one('with')) ? Number(one('with')) : null;
  // Opened from an item's page, that item is the one found.
  const wanted = view.goods.find((g) => g.id === one('item'));
  const groups = Object.fromEntries(GOODS_GROUPS.map((g) => [g, t(`groups.${g}`)])) as Record<(typeof GOODS_GROUPS)[number], string>;
  return (
    <>
      <BackLink href={view.order ? `/orders/${view.order.number}` : '/products'} label={view.order ? isolate(ltr(orderNumber(view.order.number))) : t('title')} />
      <PageHeader
        title={t('sell.title')}
        subtitle={view.order ? t('sell.withOrder', { number: isolate(ltr(orderNumber(view.order.number))), customer: isolate(view.order.customer) }) : t('sell.lead')}
        actions={
          view.branches.length > 1 ? (
            <form action="/products/sell" method="get">
              {view.order ? <input type="hidden" name="order" value={view.order.number} /> : null}
              {wanted ? <input type="hidden" name="item" value={wanted.id} /> : null}
              <AutoSelect name="branch" label={t('branch')} value={view.branchId ?? ''} options={view.branches.map((b) => ({ value: b.id, label: localName(locale, b.nameAr, b.nameEn) }))} />
            </form>
          ) : null
        }
      />
      {done !== null ? (
        <Note tone="good" icon="check">
          <span role="status">{t('sell.done', { number: isolate(ltr(orderNumber(done))) })}</span>
          <span className="mt-1.5 flex flex-wrap gap-2">
            {/* A plain link: the PDF is made on request, never prefetched. */}
            <a href={`/orders/${done}/receipt`} target="_blank" rel="noopener" className={buttonClass('secondary', 'sm')}><Icon name="print" size={16} />{t('sell.receipt')}</a>
            <ButtonLink href={`/orders/${done}`} size="sm" variant="quiet">{t('sell.open')}</ButtonLink>
            {before !== null ? <ButtonLink href={`/orders/${before}`} size="sm" variant="quiet">{t('sell.orderLink', { number: isolate(ltr(orderNumber(before))) })}</ButtonLink> : null}
          </span>
        </Note>
      ) : null}
      {view.branchId && view.goods.length ? (
        // Another sale starts empty: the page is the same, so its key says which one this is.
        <ActionForm key={`${view.branchId}-${done ?? 'new'}`} action={sellAction.bind(null, view.order?.number ?? null)} className="flex flex-col gap-4">
          <input type="hidden" name="branch" value={view.branchId} />
          <SellFields view={view} groups={groups} methods={PAYMENT_METHODS.map((m) => ({ value: m, label: to(`methods.${m}`) }))} find={findBuyersAction} add={addOwnAction} start={wanted ? localName(locale, wanted.nameAr, wanted.nameEn) : ''} />
        </ActionForm>
      ) : (
        <Card>
          <p className="m-0 text-muted">{t('sell.noGoods')}</p>
          {view.branchId && view.manages ? <ButtonLink href="/products/new" variant="primary" className="self-start"><Icon name="plus" />{t('actions.new')}</ButtonLink> : null}
        </Card>
      )}
    </>
  );
}
