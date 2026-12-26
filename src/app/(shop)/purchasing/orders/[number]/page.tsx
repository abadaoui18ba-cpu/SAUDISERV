import type { Metadata } from 'next';
import { getLocale, getTranslations } from 'next-intl/server';
import Link from 'next/link';
import { notFound } from 'next/navigation';
import { ActionForm, FormMessage } from '@/components/forms/ActionForm';
import { SubmitButton, TextField } from '@/components/forms/fields';
import type { FormAction } from '@/components/forms/state';
import { Deliveries } from '@/components/modules/buy/Deliveries';
import { OrderLines } from '@/components/modules/buy/OrderLines';
import { OrderMessage } from '@/components/modules/buy/OrderMessage';
import { countText, keptIn, LINK, nameOf, OrderChip, type BuyT } from '@/components/modules/buy/text';
import { relDay } from '@/components/orders/text';
import { BackLink } from '@/components/ui/BackLink';
import { buttonClass, ButtonLink } from '@/components/ui/Button';
import { Card, DefinitionList } from '@/components/ui/Card';
import { Icon } from '@/components/ui/Icon';
import { Note } from '@/components/ui/Note';
import { PageHeader } from '@/components/ui/PageHeader';
import { addDays, riyadhDay } from '@/domain/calendar';
import { priceInput } from '@/domain/catalog';
import { buys, receives } from '@/domain/modules/buy/access';
import { EXPECTED_MAX_DAYS, isOnTheWay } from '@/domain/modules/buy/order';
import { purchaseNumber } from '@/domain/order';
import { formatDate, formatMetres, formatMoney } from '@/i18n/format';
import { isolate, localName, ltr } from '@/i18n/text';
import { orderPage, type OrderPage } from '@/server/modules/buy/orders';
import { requireModule } from '@/server/viewer';
import { orderAction, setPricesAction, undoGoodsAction, undoReturnAction } from '../../actions';

type Search = Partial<Record<'done' | 'receipt', string | string[]>>;

const numberIn = (segment: string): number | null => (/^[1-9]\d{0,8}$/.test(segment) ? Number(segment) : null);
/** What was just done, said once on the page. */
const DONE = ['changed', 'sent', 'end', 'reopen', 'expected', 'priced', 'undone', 'back', 'swap', 'less', 'kept'] as const;

export async function generateMetadata({ params }: { params: Promise<{ number: string }> }): Promise<Metadata> {
  const number = numberIn((await params).number);
  return { title: number ? (await getTranslations('buy'))('order.title', { number: purchaseNumber(number) }) : undefined };
}

/** A purchase order: what was asked for and came, what the supplier is told, and what is paid for it. */
export default async function PurchaseOrderPage({ params, searchParams }: { params: Promise<{ number: string }>; searchParams: Promise<Search> }) {
  const viewer = await requireModule('buy');
  if (!receives(viewer.role)) notFound();
  const number = numberIn((await params).number);
  const [o, search, locale, t, to] = await Promise.all([number ? orderPage(viewer, number) : null, searchParams, getLocale(), getTranslations('buy'), getTranslations('orders')]);
  if (!o) notFound();
  const owner = buys(viewer.role);
  const today = riyadhDay(new Date());
  const coming = isOnTheWay(o.state);
  const untouched = !o.deliveries.length && o.state !== 'cancelled';
  const done = DONE.find((x) => x === search.done);
  const act = (what: 'sent' | 'end' | 'reopen' | 'expected') => orderAction.bind(null, o.number, what);
  const day = (x: string) => relDay(to, x, today, locale);
  return (
    <>
      <BackLink href="/purchasing" label={t('tabs.orders')} />
      <PageHeader
        title={t('order.title', { number: ltr(purchaseNumber(o.number)) })}
        subtitle={[nameOf(o.supplier, locale), nameOf(o.branch, locale)].join(' · ')}
        actions={
          <>
            {owner && untouched ? (
              <ButtonLink href={`/purchasing/orders/${o.number}/edit`} prefetch={false}>
                <Icon name="edit" />
                {t('order.change')}
              </ButtonLink>
            ) : null}
            {coming ? (
              <ButtonLink href={`/purchasing/orders/${o.number}/receive`} variant="primary" prefetch={false}>
                <Icon name="truck" />
                {t('order.receive')}
              </ButtonLink>
            ) : null}
          </>
        }
      />
      {search.done === 'received' && typeof search.receipt === 'string' ? <ReceivedNote order={o} receiptId={search.receipt} owner={owner} locale={locale} t={t} /> : null}
      {done || search.done === 'made' ? (
        <Note tone="good" icon="check">
          <span role="status">{done === 'back' || done === 'swap' ? t(`order.done.${done}`, { place: keptIn(o) ?? 'stock' }) : t(`order.done.${done ?? 'made'}`)}</span>
        </Note>
      ) : null}
      <div className="grid items-start gap-4 wide:grid-cols-[minmax(0,2fr)_minmax(0,1fr)]">
        <div className="flex min-w-0 flex-col gap-4">
          <OrderLines order={o} owner={owner} locale={locale} t={t} />
          {owner && (o.state === 'draft' || coming) ? <OrderMessage order={o} shop={{ nameAr: viewer.shopNameAr, nameEn: viewer.shopNameEn }} sent={act('sent')} t={t} /> : null}
          <Deliveries order={o} owner={owner} locale={locale} t={t} undo={(id) => undoGoodsAction.bind(null, o.number, id)} undoReturn={(id) => undoReturnAction.bind(null, o.number, id)} />
        </div>
        <div className="flex min-w-0 flex-col gap-4">
          <Card title={t('order.state')} actions={<OrderChip state={o.state} late={o.late} t={t} />}>
            <DefinitionList
              items={[
                ...(o.state === 'cancelled' || o.doneAt ? [] : [{ key: 'expected', term: t('fields.expectedOn'), value: day(o.expectedOn) }]),
                // The supplier put it off since.
                ...(o.askedOn && o.askedOn !== o.expectedOn ? [{ key: 'asked', term: t('order.asked'), value: day(o.askedOn) }] : []),
                ...(o.doneAt ? [{ key: 'done', term: t(o.cutShort ? 'order.ended' : 'order.allCame'), value: formatDate(o.doneAt, locale) }] : []),
                ...(o.sentAt ? [{ key: 'sent', term: t('order.sentOn'), value: formatDate(o.sentAt, locale) }] : []),
                { key: 'made', term: t('order.madeOn'), value: formatDate(o.createdAt, locale) },
                ...(o.by ? [{ key: 'by', term: t('order.madeBy'), value: nameOf(o.by, locale) }] : []),
                {
                  key: 'supplier',
                  term: t('columns.supplier'),
                  value: owner ? (
                    <Link href={`/purchasing/suppliers/${o.supplier.id}`} prefetch={false} className={LINK}>
                      {nameOf(o.supplier, locale)}
                    </Link>
                  ) : (
                    nameOf(o.supplier, locale)
                  ),
                },
              ]}
            />
            {o.note ? (
              <p dir="auto" className="m-0 whitespace-pre-wrap text-muted">
                {o.note}
              </p>
            ) : null}
            {coming ? (
              <details>
                <summary className="inline-flex min-h-9 cursor-pointer items-center font-semibold max-wide:min-h-11">{t('order.anotherDay')}</summary>
                <ActionForm action={act('expected')} className="mt-2 flex flex-col gap-3">
                  <TextField name="expectedOn" label={t('fields.expectedOn')} type="date" defaultValue={o.expectedOn < today ? today : o.expectedOn} min={today} max={addDays(today, EXPECTED_MAX_DAYS)} />
                  <FormMessage />
                  <SubmitButton variant="secondary" size="sm" className="self-start">
                    {t('order.setDay')}
                  </SubmitButton>
                </ActionForm>
              </details>
            ) : null}
          </Card>
          {owner && (o.bills.length || o.deliveries.length || coming) ? <Bills order={o} locale={locale} t={t} /> : null}
          {owner && o.state !== 'draft' && o.state !== 'cancelled' ? (
            <details className="rounded-card border border-line bg-surface px-4 py-2.5">
              <summary className="inline-flex min-h-9 cursor-pointer items-center text-muted max-wide:min-h-11">{t('order.changePrices')}</summary>
              <ActionForm action={setPricesAction.bind(null, o.number)} className="mt-1 mb-2 flex flex-col gap-3">
                <p className="m-0 text-muted">{t('order.pricesBody')}</p>
                {o.lines.map((l) => (
                  <TextField key={l.id} name={`price:${l.id}`} label={localName(locale, l.nameAr, l.nameEn)} hint={countText(t, l.count, l.unit)} defaultValue={l.price === null ? '' : priceInput(l.price)} inputMode="decimal" dir="ltr" autoComplete="off" maxLength={12} />
                ))}
                <FormMessage />
                <SubmitButton variant="secondary" size="sm" className="self-start">
                  {t('order.savePrices')}
                </SubmitButton>
              </ActionForm>
            </details>
          ) : null}
          {owner ? <End order={o} t={t} end={act('end')} reopen={act('reopen')} /> : null}
        </div>
      </div>
    </>
  );
}

/** What just came, with what to do next: label the rolls, look at the invoice. */
function ReceivedNote({ order: o, receiptId, owner, locale, t }: { order: OrderPage; receiptId: string; owner: boolean; locale: string; t: BuyT }) {
  const d = o.deliveries.find((x) => x.id === receiptId && !x.undone);
  if (!d) return null;
  const rolls = d.came.flatMap((g) => g.roll ?? []);
  const cm = d.came.reduce((sum, g) => sum + (g.roll === null ? 0 : (g.content ?? 0)), 0);
  const place = keptIn(o);
  const left = o.lines.filter((l) => l.toCome > 0).map((l) => t('what', { goods: countText(t, l.toCome, l.unit), name: nameOf(l, locale) }));
  return (
    <Note tone="good" icon="check">
      <span role="status">
        {o.stock && cm ? t('order.done.receivedMetres', { metres: isolate(formatMetres(cm, locale)) }) : place ? t('order.done.receivedStock', { place }) : t('order.done.received')}{' '}
        {left.length ? t('order.done.stillToCome', { goods: left.join(locale === 'en' ? ', ' : '، ') }) : t('order.done.whole')}
      </span>
      <span className="mt-2 flex flex-wrap gap-2">
        {o.stock && rolls.length ? (
          // A plain link: the labels are made when it is opened.
          <a href={`/stock/labels?rolls=${rolls.join(',')}`} target="_blank" rel="noopener" className={buttonClass('secondary', 'sm')}>
            <Icon name="print" size={16} />
            {t('order.labels', { count: rolls.length })}
          </a>
        ) : null}
        {owner && d.bill ? (
          <ButtonLink href={`/purchasing/invoices/${d.bill.id}`} size="sm">
            {t('order.openBill')}
          </ButtonLink>
        ) : null}
      </span>
    </Note>
  );
}

/** The supplier's invoices for this order, and what is left to pay of each. */
function Bills({ order: o, locale, t }: { order: OrderPage; locale: string; t: BuyT }) {
  const missing = o.deliveries.find((d) => !d.undone && !d.noBill && !d.bill);
  const ahead = !o.bills.length && !o.deliveries.length;
  return (
    <Card title={t('order.bills')}>
      {o.bills.length ? (
        <ul className="m-0 flex list-none flex-col p-0">
          {o.bills.map((b) => (
            <li key={b.id} className="flex flex-wrap items-baseline justify-between gap-x-3 gap-y-1 border-b border-line py-2 first:pt-0 last:border-b-0 last:pb-0">
              <Link href={`/purchasing/invoices/${b.id}`} prefetch={false} className={LINK}>
                {b.number ? <bdi dir="ltr">{b.number}</bdi> : t(b.kind === 'credit' ? 'bills.credit' : 'bills.noNumber')}
              </Link>
              <span className="text-end [font-variant-numeric:tabular-nums]">
                <b>{formatMoney(b.kind === 'credit' ? -b.total : b.total, locale)}</b>
                {b.kind === 'credit' ? null : <small className="block text-[12.5px] text-muted">{b.open ? t('order.leftToPay', { amount: isolate(formatMoney(b.open, locale)) }) : t('bills.paid')}</small>}
              </span>
            </li>
          ))}
        </ul>
      ) : (
        <p className="m-0 text-muted">{t(o.deliveries.length ? 'order.billsNone' : 'order.billsLater')}</p>
      )}
      {missing || ahead ? (
        <ButtonLink href={missing ? `/purchasing/invoices/new?supplier=${o.supplier.id}&receipt=${missing.id}` : `/purchasing/invoices/new?supplier=${o.supplier.id}&order=${o.number}`} size="sm" variant={missing ? 'primary' : 'secondary'} prefetch={false} className="self-start">
          {t(missing ? 'bills.record' : 'order.billCame')}
        </ButtonLink>
      ) : null}
    </Card>
  );
}

/** An order that isn't wanted any more, or whose rest won't come; and one taken up again. */
function End({ order: o, t, end, reopen }: { order: OrderPage; t: BuyT; end: FormAction; reopen: FormAction }) {
  if (o.state === 'cancelled' || (o.state === 'done' && o.cutShort)) {
    return (
      <Card title={t(o.state === 'cancelled' ? 'order.cancelledTitle' : 'order.cutShortTitle')}>
        <p className="m-0 text-muted">{t(o.state === 'cancelled' ? 'order.reopenBody' : 'order.reopenRest')}</p>
        <ActionForm action={reopen} className="flex flex-col gap-3">
          <FormMessage />
          <SubmitButton variant="secondary" size="sm" className="self-start">
            {t('order.reopen')}
          </SubmitButton>
        </ActionForm>
      </Card>
    );
  }
  if (o.state === 'done') return null;
  const rest = o.state === 'part';
  return (
    <details className="rounded-card border border-line bg-surface px-4 py-2.5">
      <summary className="inline-flex min-h-9 cursor-pointer items-center text-muted max-wide:min-h-11">{t(rest ? 'order.endRest' : 'order.cancel')}</summary>
      <ActionForm action={end} className="mt-1 mb-2 flex flex-col gap-3">
        <p className="m-0 text-muted">{t(rest ? 'order.endRestBody' : o.state === 'draft' ? 'order.cancelDraftBody' : 'order.cancelBody')}</p>
        <FormMessage />
        <SubmitButton variant="danger" size="sm" className="self-start">
          {t(rest ? 'order.endRest' : 'order.cancel')}
        </SubmitButton>
      </ActionForm>
    </details>
  );
}
