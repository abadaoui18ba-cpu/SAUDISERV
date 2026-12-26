import Link from 'next/link';
import { Tape } from '@/components/orders/Tape';
import { ButtonLink } from '@/components/ui/Button';
import { Card, DefinitionList } from '@/components/ui/Card';
import { Kpi, KpiList } from '@/components/ui/Kpi';
import { Note } from '@/components/ui/Note';
import { Rows } from '@/components/ui/Rows';
import { share } from '@/domain/modules/books/month';
import { formatMetres, formatMoney, formatMonth, signedMoney } from '@/i18n/format';
import { isolate, localName } from '@/i18n/text';
import type { MonthView } from '@/server/modules/books/month';
import { ProfitChart } from './ProfitChart';
import { MonthOf, type BooksT, type TabProps } from './text';

/** A month from its sales to its profit, where the money went, and the months before it (decision 461). */
export function MonthTab({ view, locale, t }: TabProps & { view: MonthView }) {
  const money = (n: number) => formatMoney(n, locale), f = view.figures, now = view.after === null, month = formatMonth(view.month, locale), of = share(f.profit, f.sales);
  const signed = (n: number) => (n < 0 ? signedMoney(n, locale) : money(n)), less = (n: number) => (n > 0 ? signedMoney(-n, locale) : money(-n + 0)), nothing = !f.sales && !f.costs;
  return (
    <>
      <MonthOf tab={null} month={view.month} before={view.before} after={view.after} locale={locale} t={t} />
      <KpiList label={t('month.toProfit', { month })} wide>
        <Kpi label={t('month.sales')} value={signed(f.sales)} sub={t(view.unsaid ? 'month.salesWait' : view.ways.vat ? 'month.salesInvoices' : 'month.salesOrders')} />
        <Kpi label={t('month.costs')} value={signed(f.costs)} sub={t('month.costsWhat', { goods: view.ways.retail || f.goods ? 'yes' : 'no' })} />
        <Kpi label={t(f.profit < 0 ? (now ? 'month.lossNow' : 'month.loss') : now ? 'month.profitNow' : 'month.profit')} value={signed(f.profit)} tone={nothing ? undefined : f.profit < 0 ? 'bad' : 'good'} sub={of === null ? undefined : t('month.ofSales', { n: of })} />
      </KpiList>
      <KpiList label={t('month.stands')} wide>
        <Kpi label={t('month.owed')} value={money(view.owed.amount)} sub={t('month.owedWhat', { count: view.owed.orders })} href="/accounts?tab=owed" />
        {view.suppliers ? (
          <Kpi label={t('month.suppliers')} value={money(view.suppliers.owed)} tone={view.suppliers.late ? 'bad' : undefined} sub={view.suppliers.late ? t('month.suppliersLate', { count: view.suppliers.late }) : undefined} href="/purchasing?tab=bills" />
        ) : null}
      </KpiList>
      <Notes view={view} locale={locale} t={t} />
      {nothing ? (
        <Card><p className="m-0 text-muted">{t('month.empty')}</p><ButtonLink href="/accounts/expenses/new" className="self-start">{t('newExpense')}</ButtonLink></Card>
      ) : null}
      <div className="grid items-start gap-4 wide:grid-cols-2">
        {nothing ? null : (
          <Card title={t('month.toProfit', { month })} titleId="to-profit">
            <DefinitionList
              items={[
                { key: 'sales', term: t(view.ways.vat ? 'month.rowSales' : 'month.rowSalesPlain'), value: signed(f.sales) },
                ...(view.goodsSales ? [{ key: 'goodsSales', term: <span className="ps-4">{t('month.rowGoodsSales')}</span>, value: signed(view.goodsSales) }] : []),
                { key: 'cloth', term: t('month.rowCloth'), value: less(f.cloth) },
                ...(f.goods ? [{ key: 'goods', term: t('month.rowGoods'), value: less(f.goods) }] : []),
                { key: 'wages', term: t('month.rowWages'), value: less(f.wages) },
                { key: 'running', term: t('month.rowRunning'), value: less(f.running) },
                ...(f.losses ? [{ key: 'losses', term: t('month.rowLosses'), value: less(f.losses) }] : []),
                { key: 'profit', term: <b className="text-ink">{t(f.profit < 0 ? 'month.loss' : 'month.profit')}</b>, value: <b className={f.profit < 0 ? 'text-bad' : 'text-good'}>{signed(f.profit)}</b> },
              ]}
            />
            <p className="m-0 text-[12.5px] text-muted">{t(view.ways.stock ? (view.ways.retail ? 'month.whyBoth' : 'month.whyStock') : view.ways.retail ? 'month.whyGoods' : 'month.why')}</p>
          </Card>
        )}
        {view.costs.length ? (
          <Card title={t('month.where')} titleId="where">
            <Costs view={view} locale={locale} t={t} />
          </Card>
        ) : null}
        {view.chart.length > 1 ? (
          <Card title={t('month.six')} titleId="six">
            <ProfitChart months={view.chart} current={view.month} running={now} locale={locale} t={t} />
          </Card>
        ) : null}
        {nothing ? null : <Even view={view} locale={locale} t={t} />}
      </div>
      {view.branches.length ? (
        <section className="flex min-w-0 flex-col gap-2" aria-labelledby="rooms">
          <h2 id="rooms" className="m-0 text-[15px] font-bold">{t('month.rooms')}</h2>
          <Rows
            label={t('month.rooms')}
            columns={[
              { key: 'room', head: t('month.room') }, { key: 'sales', head: t('month.sales'), n: true }, { key: 'pieces', head: t('month.roomPieces'), n: true }, { key: 'own', head: t('month.roomOwn'), n: true },
              { key: 'shared', head: t('month.roomShared'), n: true }, { key: 'profit', head: t('month.roomProfit'), n: true },
            ]}
            rows={view.branches.map((b) => ({
              key: b.id, name: <bdi className="font-semibold">{localName(locale, b.nameAr, b.nameEn)}</bdi>,
              cells: [money(b.sales), String(b.pieces), signed(b.own), signed(b.shared), <b key="p" className={b.profit < 0 ? 'text-bad' : 'text-good'}>{signed(b.profit)}</b>],
            }))}
          />
          <p className="m-0 text-[12.5px] text-muted">{t('month.roomsWhat')}</p>
        </section>
      ) : null}
    </>
  );
}

/** What the owner should know before they read the figures. */
function Notes({ view, locale, t }: TabProps & { view: MonthView }) {
  const link = 'text-inherit underline underline-offset-[3px]';
  return (
    <>
      {view.closed ? <Note tone="good" icon="check">{t('files.closed', { month: formatMonth(view.month, locale) })}</Note> : null}
      {view.unsaid ? <Note>{t('month.unsaid', { count: view.uninvoiced })} <Link href="/settings/shop" className={link}>{t('month.sayIt')}</Link></Note> : null}
      {view.uninvoiced && !view.unsaid ? <Note>{t('month.uninvoiced', { count: view.uninvoiced })} <Link href="/finance" className={link}>{t('month.issueThem')}</Link></Note> : null}
      {view.unpricedCm > 0 ? <Note>{t('month.unpriced', { metres: isolate(formatMetres(view.unpricedCm, locale)) })} <Link href="/stock" className={link}>{t('month.addPrices')}</Link></Note> : null}
      {view.unpricedGoods ? <Note>{t('month.unpricedGoods', { count: view.unpricedGoods })} <Link href={`/products?tab=earned&month=${view.month}`} className={link}>{t('month.addCosts')}</Link></Note> : null}
      {view.wagesWait ? <Note tone="info">{t(view.after ? 'month.wagesOver' : 'month.wagesWait')} {view.after ? <Link href={`/people?tab=pay&month=${view.month}`} className={link}>{t('month.approveThem')}</Link> : null}</Note> : null}
      {!view.ways.team && !view.figures.wages && view.figures.sales ? <Note tone="info">{t('month.noWages')}</Note> : null}
    </>
  );
}

/** Each cost by its size: one measure, so one colour, with its name and its amount written. */
function Costs({ view, locale, t }: TabProps & { view: MonthView }) {
  const max = Math.max(1, ...view.costs.map((c) => c.amount));
  return (
    <ul className="m-0 flex list-none flex-col gap-3 p-0">
      {view.costs.map((c) => (
        <li key={c.key} className="flex flex-col gap-1">
          <span className="flex flex-wrap items-baseline justify-between gap-x-4">
            <span>{t(c.key === 'losses' ? 'month.losses' : `accounts.${c.key}`)}</span>
            <b className="[font-variant-numeric:tabular-nums]">{c.amount < 0 ? signedMoney(c.amount, locale) : formatMoney(c.amount, locale)}</b>
          </span>
          <span aria-hidden="true" className="block h-2 rounded-full bg-idle-bg"><span className="block h-full rounded-full bg-brand" style={{ width: `${Math.max(0, Math.round((c.amount / max) * 100))}%` }} /></span>
        </li>
      ))}
    </ul>
  );
}

/** How many pieces cover what comes whatever is made. */
function Even({ view, locale, t }: TabProps & { view: MonthView }) {
  const { even, pieces } = view, money = (n: number) => formatMoney(n, locale);
  return (
    <Card title={t('month.even')} titleId="even">
      {even ? (
        <>
          <Tape value={even.pieces ? pieces / even.pieces : 1} tone={pieces >= even.pieces ? 'good' : 'late'} label={evenText(view, t)} />
          <p className="m-0">{evenText(view, t)}</p>
          <DefinitionList
            items={[
              { key: 'leaves', term: t('month.evenLeaves'), value: money(even.leaves) }, { key: 'carries', term: t('month.evenCarries'), value: money(Math.max(0, Math.round((even.fixed - even.goods) / pieces))) },
              { key: 'fixed', term: t('month.evenFixed'), value: <span className="whitespace-nowrap">{money(Math.max(0, even.fixed))}</span> },
              ...(even.goods ? [{ key: 'goods', term: t('month.evenGoods'), value: <span className="whitespace-nowrap">{even.goods < 0 ? signedMoney(even.goods, locale) : money(even.goods)}</span> }] : []),
            ]}
          />
          <p className="m-0 text-[12.5px] text-muted">{t('month.evenWhat')}</p>
        </>
      ) : (
        <p className="m-0 text-muted">{t('month.evenNone')}</p>
      )}
    </Card>
  );
}

function evenText({ even, pieces }: MonthView, t: BooksT): string {
  const needed = even?.pieces ?? 0, count = (n: number) => t('pieces', { count: n });
  return pieces >= needed ? t('month.evenDone', { needed: count(needed) }) : t('month.evenOf', { sold: count(pieces), needed: count(needed) });
}
