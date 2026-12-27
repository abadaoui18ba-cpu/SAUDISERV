import type { Metadata } from 'next';
import { getLocale, getTranslations } from 'next-intl/server';
import Link from 'next/link';
import { notFound } from 'next/navigation';
import { ActionForm, FormMessage } from '@/components/forms/ActionForm';
import { SubmitButton } from '@/components/forms/fields';
import { PayFields } from '@/components/modules/buy/PayFields';
import { billTitle, countText, creditText, LINK, nameOf, NUMBER_LINK, OrderChip, shortDay, totalText, type BuyT } from '@/components/modules/buy/text';
import { relDay } from '@/components/orders/text';
import { CopyText } from '@/components/subscription/CopyText';
import { BackLink } from '@/components/ui/BackLink';
import { ButtonLink } from '@/components/ui/Button';
import { Card, DefinitionList } from '@/components/ui/Card';
import { Chip } from '@/components/ui/Chip';
import { Icon } from '@/components/ui/Icon';
import { Kpi, KpiList } from '@/components/ui/Kpi';
import { Note } from '@/components/ui/Note';
import { PageHeader } from '@/components/ui/PageHeader';
import { Rows } from '@/components/ui/Rows';
import { riyadhDay } from '@/domain/calendar';
import { priceInput } from '@/domain/catalog';
import { handUrl } from '@/domain/messages';
import { buys } from '@/domain/modules/buy/access';
import { isLate } from '@/domain/modules/buy/order';
import { priceRise } from '@/domain/modules/buy/record';
import { purchaseNumber } from '@/domain/order';
import { formatDate, formatMoney, signedMoney } from '@/i18n/format';
import { isolate, ltr } from '@/i18n/text';
import { payFrom } from '@/server/modules/buy/bills';
import { supplierPage, type StatementLine } from '@/server/modules/buy/suppliers';
import { requireModule } from '@/server/viewer';
import { payAction, undoPaymentAction } from '../../actions';

type Search = Partial<Record<'done' | 'amount' | 'all', string | string[]>>;

export async function generateMetadata(): Promise<Metadata> {
  return { title: (await getTranslations('buy'))('columns.supplier') };
}

/** Rows of the account shown at first: a supplier of years has hundreds. */
const STATEMENT_SHOWN = 20;

/** A supplier: what is owed to it and why, line by line; what was bought from it, and at what price each time. */
export default async function SupplierPage({ params, searchParams }: { params: Promise<{ id: string }>; searchParams: Promise<Search> }) {
  const viewer = await requireModule('buy');
  if (!buys(viewer.role)) notFound();
  const [s, drawers, search, locale, t, to] = await Promise.all([supplierPage(viewer, (await params).id), payFrom(viewer), searchParams, getLocale(), getTranslations('buy'), getTranslations('orders')]);
  if (!s) notFound();
  const today = riyadhDay(new Date());
  const money = (n: number) => formatMoney(n, locale);
  const amount = typeof search.amount === 'string' && /^\d{1,12}$/.test(search.amount) ? Number(search.amount) : null;
  const done =
    search.done === 'paid' && amount ? t('pay.done', { amount: isolate(money(amount)) })
    : search.done === 'gaveBack' && amount ? t('pay.doneBack', { amount: isolate(money(amount)) })
    : search.done === 'payUndone' ? t('pay.undone')
    : search.done === 'added' ? t('suppliers.added')
    : search.done === 'saved' ? t('suppliers.saved')
    : null;
  const late = s.due.late + s.due.veryLate;
  const paid = s.statement.some((r) => r.kind === 'paid');
  const shown = search.all === '1' ? s.statement : s.statement.slice(0, STATEMENT_SHOWN);
  const rising = s.prices.filter((p) => p.steps.length > 1);
  return (
    <>
      <BackLink href="/purchasing?tab=suppliers" label={t('tabs.suppliers')} />
      <PageHeader
        title={nameOf(s, locale)}
        subtitle={s.sells ?? undefined}
        actions={
          <>
            {s.active ? null : <Chip>{t('suppliers.off')}</Chip>}
            <ButtonLink href={`/purchasing/suppliers/${s.id}/edit`} prefetch={false}>
              <Icon name="edit" />
              {t('order.change')}
            </ButtonLink>
            {s.active ? (
              <ButtonLink href={`/purchasing/orders/new?supplier=${s.id}`} variant="primary" prefetch={false}>
                <Icon name="plus" />
                {t('orders.new')}
              </ButtonLink>
            ) : null}
          </>
        }
      />
      {done ? (
        <Note tone="good" icon="check">
          <span role="status">{done}</span>
        </Note>
      ) : null}
      <KpiList label={t('suppliers.statement')}>
        <Kpi label={t('suppliers.owedNow')} value={money(s.owed)} tone={late ? 'bad' : undefined} sub={late ? t('suppliers.lateNow', { amount: isolate(money(late)) }) : s.ahead ? t('suppliers.aheadNow', { amount: isolate(money(s.ahead)) }) : s.owed ? t('orders.owedOk') : t('suppliers.nothingOwed')} />
        <Kpi label={t('suppliers.terms')} value={creditText(t, s.creditDays)} />
        <Kpi label={t('tabs.orders')} value={s.orders.length} sub={s.orders[0] ? t('suppliers.lastOrder', { date: formatDate(s.orders[0].createdAt, locale) }) : t('suppliers.noOrders')} />
      </KpiList>
      <div className="grid items-start gap-4 wide:grid-cols-[minmax(0,2fr)_minmax(0,1fr)]">
        <div className="flex min-w-0 flex-col gap-4">
          <section className="flex flex-col gap-2.5">
            <h2 className="m-0 text-[15px] font-bold">{t('suppliers.statement')}</h2>
            {shown.length ? (
              <Rows
                label={t('suppliers.statement')}
                columns={[
                  { key: 'entry', head: t('columns.entry') },
                  { key: 'date', head: t('columns.date') },
                  { key: 'billed', head: t('columns.billed'), n: true },
                  { key: 'paid', head: t('columns.paid'), n: true },
                  { key: 'balance', head: t('columns.balance'), n: true },
                ]}
                rows={shown.map((r) => ({
                  key: r.id,
                  name: <Entry row={r} t={t} />,
                  cells: [
                    <span key="date" className="whitespace-nowrap">{shortDay(r.day, today, locale)}</span>,
                    r.kind === 'paid' || r.kind === 'gaveBack' ? '—' : r.amount < 0 ? signedMoney(r.amount, locale) : money(r.amount),
                    r.kind === 'paid' || r.kind === 'gaveBack' ? (r.amount > 0 ? signedMoney(-r.amount, locale) : money(-r.amount)) : '—',
                    r.balance < 0 ? signedMoney(r.balance, locale) : money(r.balance),
                  ],
                  action:
                    (r.kind === 'paid' || r.kind === 'gaveBack') && !r.corrected && !r.correctsId ? (
                      <ActionForm action={undoPaymentAction.bind(null, r.id, 'supplier')} className="flex flex-col items-end gap-2">
                        <FormMessage />
                        <SubmitButton variant="secondary" size="sm">
                          {t('pay.undo')}
                        </SubmitButton>
                      </ActionForm>
                    ) : null,
                }))}
                fit
              />
            ) : (
              <Card>
                <p className="m-0 text-muted">{t('suppliers.statementNone')}</p>
              </Card>
            )}
            {shown.length < s.statement.length ? (
              <ButtonLink href={`/purchasing/suppliers/${s.id}?all=1`} className="self-start">
                {t('suppliers.wholeStatement', { count: s.statement.length })}
              </ButtonLink>
            ) : null}
          </section>
          {s.orders.length ? (
            <section className="flex flex-col gap-2.5">
              <h2 className="m-0 text-[15px] font-bold">{t('tabs.orders')}</h2>
              <Rows
                label={t('tabs.orders')}
                columns={[
                  { key: 'order', head: t('columns.order') },
                  { key: 'date', head: t('columns.date') },
                  { key: 'total', head: t('columns.total'), n: true },
                  { key: 'arrival', head: t('columns.arrival') },
                  { key: 'state', head: t('columns.state') },
                ]}
                rows={s.orders.map((o) => ({
                  key: String(o.number),
                  name: (
                    <Link href={`/purchasing/orders/${o.number}`} prefetch={false} className={NUMBER_LINK}>
                      <bdi dir="ltr">{purchaseNumber(o.number)}</bdi>
                    </Link>
                  ),
                  cells: [formatDate(o.createdAt, locale), totalText(t, { net: 0, vat: 0, total: o.total, unpriced: o.unpriced }, locale), o.state === 'done' || o.state === 'cancelled' ? '—' : relDay(to, o.expectedOn, today, locale)],
                  chip: <OrderChip state={o.state} late={isLate(o.state, o.expectedOn, today)} t={t} />,
                }))}
                fit
              />
            </section>
          ) : null}
        </div>
        <div className="flex min-w-0 flex-col gap-4">
          {s.owed ? (
            <Card id="pay" title={t('pay.title')}>
              {s.iban ? (
                <div className="flex flex-wrap items-center gap-2">
                  <span className="min-w-0 text-muted">
                    {t('fields.iban')} <bdi dir="ltr" className="break-all text-ink">{s.iban}</bdi>
                  </span>
                  <CopyText value={s.iban} label={t('fields.copyIban')} copied={t('fields.copied')} />
                </div>
              ) : null}
              <p className="m-0 text-muted">{t('pay.oldestFirst')}</p>
              <ActionForm action={payAction.bind(null, s.id, null, false)} className="flex flex-col gap-3">
                <PayFields drawers={drawers} most={s.owed} today={today} amount={priceInput(late || s.owed)} />
              </ActionForm>
            </Card>
          ) : null}
          <Card title={t('suppliers.details')}>
            <DefinitionList
              items={[
                ...(s.person ? [{ key: 'person', term: t('suppliers.contact'), value: <bdi>{s.person}</bdi> }] : []),
                ...(s.mobile ? [{ key: 'mobile', term: t('fields.mobile'), value: <a href={handUrl('whatsapp', s.mobile, '')} target="_blank" rel="noopener noreferrer" className={LINK}>{ltr(s.mobile)}</a> }] : []),
                ...(s.place ? [{ key: 'place', term: t('suppliers.place'), value: <bdi>{s.place}</bdi> }] : []),
                { key: 'terms', term: t('suppliers.terms'), value: creditText(t, s.creditDays) },
                { key: 'vat', term: t('fields.vatNumber'), value: s.vatNumber ? <bdi dir="ltr">{s.vatNumber}</bdi> : t('suppliers.noVat') },
              ]}
            />
            {s.notes ? (
              <p dir="auto" className="m-0 whitespace-pre-wrap text-muted">
                {s.notes}
              </p>
            ) : null}
          </Card>
          {s.prices.length ? (
            <Card title={t('suppliers.prices')}>
              <p className="m-0 text-muted">{t(s.vatNumber ? 'suppliers.pricesHow' : 'suppliers.pricesHowPlain')}</p>
              <ul className="m-0 flex list-none flex-col p-0">
                {(rising.length ? rising : s.prices.slice(0, 8)).map((p) => {
                  const rise = priceRise(p.steps);
                  return (
                    <li key={p.key} className="flex flex-col gap-1 border-b border-line py-2.5 first:pt-0 last:border-b-0 last:pb-0">
                      <span className="flex flex-wrap items-baseline justify-between gap-x-3">
                        <b>{nameOf(p, locale)}</b>
                        {rise ? <span className={`font-semibold ${rise > 0 ? 'text-late' : 'text-good'}`}>{t(rise > 0 ? 'suppliers.rose' : 'suppliers.fell', { percent: Math.abs(rise) })}</span> : null}
                      </span>
                      <span className="text-[12.5px] text-muted">
                        {p.steps.map((x) => t('suppliers.priceSince', { price: isolate(money(x.price)), date: shortDay(x.since, today, locale) })).join(' · ')}
                        {p.steps.length === 1 ? ` · ${countText(t, 1, p.unit)}` : ''}
                      </span>
                    </li>
                  );
                })}
              </ul>
            </Card>
          ) : null}
          {paid || s.ahead ? (
            <details className="rounded-card border border-line bg-surface px-4 py-2.5">
              <summary className="inline-flex min-h-9 cursor-pointer items-center text-muted max-wide:min-h-11">{t('pay.back')}</summary>
              <ActionForm action={payAction.bind(null, s.id, null, true)} className="mt-1 mb-2 flex flex-col gap-3">
                <p className="m-0 text-muted">{t('pay.backBody')}</p>
                <PayFields drawers={drawers} most={0} today={today} amount="" back />
              </ActionForm>
            </details>
          ) : null}
        </div>
      </div>
    </>
  );
}

/** A line of the account: which invoice, or how it was paid. */
function Entry({ row: r, t }: { row: StatementLine; t: BuyT }) {
  if (r.kind === 'paid' || r.kind === 'gaveBack') {
    return (
      <span className="flex flex-col">
        <span className={r.corrected ? 'text-muted line-through' : undefined}>{r.correctsId ? t('pay.takenBack') : t(r.kind === 'paid' ? 'pay.entry' : 'pay.entryBack', { method: r.method ? t(`methods.${r.method}`) : '' })}</span>
        {r.note ? (
          <small dir="auto" className="text-[12.5px] font-normal text-muted">
            {r.note}
          </small>
        ) : null}
      </span>
    );
  }
  return (
    <Link href={`/purchasing/invoices/${r.id}`} prefetch={false} className={LINK}>
      {billTitle(t, r)}
    </Link>
  );
}
