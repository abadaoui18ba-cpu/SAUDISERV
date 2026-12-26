import type { Metadata } from 'next';
import { getLocale, getTranslations } from 'next-intl/server';
import Link from 'next/link';
import { notFound } from 'next/navigation';
import { ActionForm } from '@/components/forms/ActionForm';
import { PayFields } from '@/components/modules/buy/PayFields';
import { Payments } from '@/components/modules/buy/Payments';
import { BillChip, billTitle, countText, LINK, nameOf, NUMBER_LINK } from '@/components/modules/buy/text';
import { relDay } from '@/components/orders/text';
import { CopyText } from '@/components/subscription/CopyText';
import { BackLink } from '@/components/ui/BackLink';
import { ButtonLink } from '@/components/ui/Button';
import { Card, DefinitionList } from '@/components/ui/Card';
import { Icon } from '@/components/ui/Icon';
import { Note } from '@/components/ui/Note';
import { PageHeader } from '@/components/ui/PageHeader';
import { riyadhDay } from '@/domain/calendar';
import { priceInput } from '@/domain/catalog';
import { buys } from '@/domain/modules/buy/access';
import { purchaseNumber } from '@/domain/order';
import { formatDate, formatDay, formatMetres, formatMoney } from '@/i18n/format';
import { isolate } from '@/i18n/text';
import { billPage, payFrom } from '@/server/modules/buy/bills';
import { requireModule } from '@/server/viewer';
import { payAction, undoPaymentAction } from '../../actions';

type Search = Partial<Record<'done' | 'amount', string | string[]>>;

export async function generateMetadata(): Promise<Metadata> {
  return { title: (await getTranslations('buy'))('order.bill') };
}

/** A supplier's invoice: what it is for, whether it says what the order said, what was paid of it, and paying it. */
export default async function BillPage({ params, searchParams }: { params: Promise<{ id: string }>; searchParams: Promise<Search> }) {
  const viewer = await requireModule('buy');
  if (!buys(viewer.role)) notFound();
  const [b, drawers, search, locale, t, to] = await Promise.all([billPage(viewer, (await params).id), payFrom(viewer), searchParams, getLocale(), getTranslations('buy'), getTranslations('orders')]);
  if (!b) notFound();
  const today = riyadhDay(new Date());
  const money = (n: number) => isolate(formatMoney(n, locale));
  const credit = b.kind === 'credit';
  const amount = typeof search.amount === 'string' && /^\d{1,12}$/.test(search.amount) ? Number(search.amount) : null;
  const done =
    search.done === 'paid' && amount ? t('pay.done', { amount: money(amount) })
    : search.done === 'gaveBack' && amount ? t('pay.doneBack', { amount: money(amount) })
    : search.done === 'payUndone' ? t('pay.undone')
    : search.done === 'added' ? t(credit ? 'bill.creditAdded' : 'bill.added')
    : search.done === 'saved' ? t('bill.saved')
    : null;
  const paid = b.total - b.open;
  return (
    <>
      <BackLink href="/purchasing?tab=bills" label={t('tabs.bills')} />
      <PageHeader
        title={billTitle(t, b)}
        subtitle={nameOf(b.supplier, locale)}
        actions={
          <ButtonLink href={`/purchasing/invoices/${b.id}/edit`} prefetch={false}>
            <Icon name="edit" />
            {t('order.change')}
          </ButtonLink>
        }
      />
      {done ? (
        <Note tone="good" icon="check">
          <span role="status">{done}</span>
        </Note>
      ) : null}
      {/* What the paper says and the order said aren't the same: worth a word before it is paid. */}
      {b.gap && b.open ? (
        <Note tone={b.gap > 0 ? 'late' : 'info'}>
          <b>{t(b.gap > 0 ? 'bill.above' : 'bill.below', { amount: money(Math.abs(b.gap)) })}</b>
          <span className="block font-normal">{t(b.gap > 0 ? 'bill.aboveBody' : 'bill.belowBody')}</span>
        </Note>
      ) : null}
      {b.off && b.open ? <Note tone="info">{t('bill.off', { amount: money(b.off) })}</Note> : null}
      {b.shortages.map((s) => (
        <Note key={s.lineId} tone="late">
          <b>{t('order.short', { name: nameOf(s, locale), metres: isolate(formatMetres(s.cm, locale)) })}</b>
          <span className="block font-normal">{s.worth === null ? t('order.shortAsk') : t('order.shortWorth', { amount: money(s.worth) })}</span>
        </Note>
      ))}
      <div className="grid items-start gap-4 wide:grid-cols-2">
        <Card title={t(credit ? 'bills.credit' : 'order.bill')} actions={<BillChip bill={b} today={today} t={t} />}>
          <DefinitionList
            items={[
              { key: 'supplier', term: t('columns.supplier'), value: <Link href={`/purchasing/suppliers/${b.supplier.id}`} prefetch={false} className={LINK}>{nameOf(b.supplier, locale)}</Link> },
              { key: 'day', term: t('columns.date'), value: formatDay(b.day, locale, true) },
              ...(credit ? [] : [{ key: 'due', term: t('columns.due'), value: relDay(to, b.dueOn, today, locale) }]),
              ...(b.vat ? [{ key: 'net', term: t('fields.net'), value: formatMoney(b.total - b.vat, locale) }, { key: 'vat', term: t('bill.vat'), value: formatMoney(b.vat, locale) }] : []),
              { key: 'total', term: t('fields.total'), value: formatMoney(b.total, locale) },
              ...(b.bought ? [{ key: 'bought', term: t('bill.goods'), value: t(`fields.boughtKinds.${b.bought}`) }] : []),
              ...(credit
                ? b.credits ? [{ key: 'credits', term: t('fields.credits'), value: <Link href={`/purchasing/invoices/${b.credits.id}`} prefetch={false} className={LINK}>{b.credits.number ? <bdi dir="ltr">{b.credits.number}</bdi> : t('bills.noNumber')}</Link> }] : []
                : [{ key: 'paid', term: t('bill.paid'), value: formatMoney(paid, locale) }, { key: 'open', term: t('columns.leftToPay'), value: <b>{formatMoney(b.open, locale)}</b> }]),
            ]}
          />
          {b.note ? (
            <p dir="auto" className="m-0 text-muted">
              {b.note}
            </p>
          ) : null}
          {credit ? <p className="m-0 text-muted">{t('bill.creditBody')}</p> : null}
          {b.goods.length ? (
            <div className="flex flex-col gap-2">
              <h3 className="m-0 text-[13px] font-bold">{t('bill.goods')}</h3>
              <ul className="m-0 flex list-none flex-col gap-2 p-0">
                {b.goods.map((g, i) => (
                  <li key={i}>
                    <Link href={`/purchasing/orders/${g.order}`} prefetch={false} className={NUMBER_LINK}>
                      <bdi dir="ltr">{purchaseNumber(g.order)}</bdi>
                    </Link>
                    <span className="text-muted"> · {g.at ? t('bills.came', { date: formatDate(g.at, locale) }) : t('bill.notCome')}</span>
                    {g.lines.length ? <span className="block">{g.lines.map((l) => [t('what', { goods: countText(t, l.count, l.unit), name: nameOf(l, locale) }), l.cm === null ? null : `(${isolate(formatMetres(l.cm, locale))})`].filter(Boolean).join(' ')).join(locale === 'en' ? ', ' : '، ')}</span> : null}
                  </li>
                ))}
              </ul>
            </div>
          ) : null}
        </Card>
        {credit ? null : (
          <div className="flex min-w-0 flex-col gap-4">
            <Card title={t('pay.title')}>
              {b.payments.length ? <Payments payments={b.payments} locale={locale} t={t} undo={(id) => undoPaymentAction.bind(null, id, 'bill')} /> : <p className="m-0 text-muted">{t(b.fromAccount ? 'pay.noneOwn' : 'pay.none')}</p>}
              {b.fromAccount ? <p className="m-0 text-muted">{t('pay.fromAccount', { amount: money(b.fromAccount) })}</p> : null}
              {b.lowered.map((c) => (
                <p key={c.id} className="m-0">
                  <Link href={`/purchasing/invoices/${c.id}`} prefetch={false} className={LINK}>
                    {t('bill.loweredBy', { number: c.number ? isolate(c.number) : '—' })}
                  </Link>
                  <span className="text-muted"> · {formatDay(c.day, locale)} · {money(-c.total)}</span>
                </p>
              ))}
            </Card>
            {b.open ? (
              <Card id="pay" title={t('pay.record')}>
                {b.supplier.iban ? (
                  <div className="flex flex-wrap items-center gap-2">
                    <span className="min-w-0 text-muted">
                      {t('fields.iban')} <bdi dir="ltr" className="break-all text-ink">{b.supplier.iban}</bdi>
                    </span>
                    <CopyText value={b.supplier.iban} label={t('fields.copyIban')} copied={t('fields.copied')} />
                  </div>
                ) : null}
                <ActionForm action={payAction.bind(null, b.supplier.id, b.id, false)} className="flex flex-col gap-3">
                  <PayFields drawers={drawers} most={b.owed} today={today} amount={priceInput(b.open)} />
                </ActionForm>
              </Card>
            ) : null}
            <ButtonLink href={`/purchasing/invoices/new?supplier=${b.supplier.id}&kind=credit&credits=${b.id}`} size="sm" prefetch={false} className="self-start">
              {t('bill.gotCredit')}
            </ButtonLink>
          </div>
        )}
      </div>
    </>
  );
}
