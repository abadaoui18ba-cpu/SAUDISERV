import Link from 'next/link';
import { buttonClass, ButtonLink } from '@/components/ui/Button';
import { Card, DefinitionList } from '@/components/ui/Card';
import { Icon } from '@/components/ui/Icon';
import { Rows } from '@/components/ui/Rows';
import { riyadhDay } from '@/domain/calendar';
import { LATE_DAYS } from '@/domain/modules/buy/account';
import { purchaseNumber } from '@/domain/order';
import { formatDate, formatDayMonth, formatMoney, signedMoney } from '@/i18n/format';
import { isolate } from '@/i18n/text';
import { billList, type BillRow } from '@/server/modules/buy/bills';
import type { Viewer } from '@/server/permissions';
import { BillChip, LINK, nameOf, NUMBER_LINK, shortDay, type BuyT, type TabProps } from './text';

/** The suppliers' invoices: what is left to pay as it falls due, what came without one, and the VAT the shop paid. */
export async function BillsTab({ viewer, locale, t, before }: TabProps & { viewer: Viewer; before: string | null }) {
  const data = await billList(viewer, before);
  const today = riyadhDay(new Date());
  const money = (n: number) => formatMoney(n, locale);
  const rows = (bills: readonly BillRow[], open: boolean) =>
    bills.map((b) => ({
      key: b.id,
      name: (
        <span className="flex flex-col">
          <Link href={`/purchasing/invoices/${b.id}`} prefetch={false} className={b.number ? `${NUMBER_LINK} whitespace-nowrap` : LINK}>
            {b.number ? <bdi dir="ltr">{b.number}</bdi> : t(b.kind === 'opening' ? 'bills.opening' : 'bills.noNumber')}
          </Link>
          <small className="text-[12.5px] font-normal text-muted">{[...b.orders.map((n) => isolate(purchaseNumber(n))), shortDay(b.day, today, locale)].join(' · ')}</small>
        </span>
      ),
      cells: [
        nameOf(b.supplier, locale),
        open ? (
          <span key="open" className="flex flex-col">
            <b>{money(b.open)}</b>
            {b.open < b.total ? <small className="text-[12.5px] text-muted">{t('bills.ofTotal', { total: isolate(money(b.total)) })}</small> : null}
          </span>
        ) : b.kind === 'credit' ? signedMoney(-b.total, locale) : money(b.total),
      ],
      chip: <BillChip bill={b} today={today} t={t} />,
      action: open ? (
        <ButtonLink href={`/purchasing/invoices/${b.id}#pay`} size="sm" prefetch={false} aria-label={`${t('bills.pay')}: ${b.number ?? nameOf(b.supplier, locale)}`}>
          {t('bills.pay')}
        </ButtonLink>
      ) : null,
    }));
  const columns = (open: boolean) => [
    { key: 'bill', head: t('columns.bill') },
    { key: 'supplier', head: t('columns.supplier') },
    { key: 'amount', head: t(open ? 'columns.leftToPay' : 'columns.total'), n: true },
    { key: 'due', head: t(open ? 'columns.due' : 'columns.state') },
  ];
  const ages = [
    { key: 'notYet', value: data.due.notYet, tone: 'bg-info' },
    { key: 'late', value: data.due.late, tone: 'bg-late' },
    { key: 'veryLate', value: data.due.veryLate, tone: 'bg-bad' },
  ] as const;
  const most = Math.max(1, ...ages.map((a) => a.value));
  return (
    <>
      <div className="flex flex-wrap items-center gap-2.5">
        <p className="m-0 min-w-0 flex-[1_1_280px] text-muted">{t('bills.how')}</p>
        {data.suppliers ? (
          <ButtonLink href="/purchasing/invoices/new" variant={data.unbilled.length ? 'primary' : 'secondary'}>
            <Icon name="plus" />
            {t('bills.new')}
          </ButtonLink>
        ) : null}
      </div>
      <div className="grid items-start gap-4 wide:grid-cols-[minmax(0,2fr)_minmax(0,1fr)]">
        <div className="flex min-w-0 flex-col gap-4">
          {before === null ? <Unbilled data={data.unbilled} locale={locale} t={t} /> : null}
          {before === null ? (
            <section className="flex flex-col gap-2.5">
              <h2 className="m-0 text-[15px] font-bold">{t('bills.open')}</h2>
              {data.open.length ? (
                <Rows label={t('bills.open')} columns={columns(true)} rows={rows(data.open, true)} fit />
              ) : (
                <Card>
                  <p className="m-0 text-muted">{t('bills.openNone')}</p>
                </Card>
              )}
            </section>
          ) : null}
          {data.past.length ? (
            <section className="flex flex-col gap-2.5">
              <h2 className="m-0 text-[15px] font-bold">{t('bills.past')}</h2>
              <Rows label={t('bills.past')} columns={columns(false)} rows={rows(data.past, false)} fit />
            </section>
          ) : null}
          {data.older !== null || before !== null ? (
            <div className="flex flex-wrap gap-2">
              {before !== null ? <ButtonLink href="/purchasing?tab=bills">{t('newest')}</ButtonLink> : null}
              {data.older !== null ? (
                <ButtonLink href={`/purchasing?tab=bills&before=${data.older}`} prefetch={false}>
                  {t('older')}
                </ButtonLink>
              ) : null}
            </div>
          ) : null}
        </div>
        <div className="flex min-w-0 flex-col gap-4">
          <Card title={t('bills.byAge')}>
            <dl className="m-0 flex flex-col gap-3">
              {ages.map((a) => (
                <div key={a.key} className="grid grid-cols-[1fr_auto] gap-x-3 gap-y-1">
                  <dt>{t(`bills.ages.${a.key}`, { days: LATE_DAYS })}</dt>
                  <dd className="m-0 font-semibold [font-variant-numeric:tabular-nums]">{money(a.value)}</dd>
                  <dd aria-hidden="true" className="col-span-2 m-0 h-1.5 overflow-hidden rounded-full bg-idle-bg">
                    <span className={`block h-full rounded-full ${a.tone}`} style={{ inlineSize: `${(a.value / most) * 100}%` }} />
                  </dd>
                </div>
              ))}
            </dl>
            <DefinitionList
              items={[
                { key: 'owed', term: t('bills.owed'), value: money(data.owed) },
                ...(data.ahead ? [{ key: 'ahead', term: t('bills.ahead'), value: money(data.ahead) }] : []),
              ]}
            />
          </Card>
          {data.vat ? <VatCard vat={data.vat} locale={locale} t={t} /> : null}
        </div>
      </div>
    </>
  );
}

/** Goods that came, whose invoice nobody recorded: what the shop owes isn't whole without them. */
function Unbilled({ data, locale, t }: { data: Awaited<ReturnType<typeof billList>>['unbilled']; locale: string; t: BuyT }) {
  if (!data.length) return null;
  return (
    <Card title={t('bills.unbilled', { count: data.length })}>
      <ul className="m-0 flex list-none flex-col p-0">
        {data.map((u) => (
          <li key={u.receiptId} className="flex flex-wrap items-center gap-x-3 gap-y-1.5 border-b border-line py-2.5 first:pt-0 last:border-b-0 last:pb-0">
            <span className="min-w-0 flex-[1_1_200px]">
              <b>{nameOf(u.supplier, locale)}</b>
              <span className="block text-[12.5px] text-muted">
                {[isolate(purchaseNumber(u.order)), t('bills.came', { date: formatDate(u.at, locale) }), u.theirNumber ? t('bills.theirNumber', { number: isolate(u.theirNumber) }) : null, u.value === null ? null : t('bills.about', { amount: isolate(formatMoney(u.value, locale)) })].filter(Boolean).join(' · ')}
              </span>
            </span>
            <ButtonLink href={`/purchasing/invoices/new?supplier=${u.supplierId}&receipt=${u.receiptId}`} variant="primary" size="sm" prefetch={false} aria-label={`${t('bills.record')}: ${purchaseNumber(u.order)}`}>
              {t('bills.record')}
            </ButtonLink>
          </li>
        ))}
      </ul>
    </Card>
  );
}

/** The purchases' box of the VAT return, before VAT and the VAT, for the quarter that goes in next and this one. */
function VatCard({ vat, locale, t }: { vat: NonNullable<Awaited<ReturnType<typeof billList>>['vat']>; locale: string; t: BuyT }) {
  return (
    <Card title={t('bills.vatTitle')}>
      <p className="m-0 text-muted">{t('bills.vatBody')}</p>
      {vat.map((v, i) => (
        <div key={v.quarter.from} className="flex flex-col">
          <h3 className="m-0 text-[13px] font-bold">
            {t(i ? 'bills.lastQuarter' : 'bills.thisQuarter')} <span className="font-normal text-muted">{t('bills.quarter', { from: formatDayMonth(v.quarter.from, locale), to: formatDayMonth(v.quarter.to, locale) })}</span>
          </h3>
          <DefinitionList
            items={[
              { key: 'net', term: t('bills.vatNet'), value: formatMoney(v.figures.net, locale) },
              { key: 'vat', term: t('bills.vatOfIt'), value: formatMoney(v.figures.vat, locale) },
            ]}
          />
          {/* A plain link: the list is made when it is opened. */}
          <a href={`/purchasing/export?from=${v.quarter.from}&to=${v.quarter.to}`} className={buttonClass('secondary', 'sm', 'self-start')}>
            <Icon name="download" size={16} />
            {t('bills.download')}
          </a>
        </div>
      ))}
      <p className="m-0 text-[12.5px] text-muted">{t('bills.vatKeep')}</p>
    </Card>
  );
}
