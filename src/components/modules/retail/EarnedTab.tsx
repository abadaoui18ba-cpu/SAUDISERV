import Link from 'next/link';
import { AutoSelect } from '@/components/ui/AutoSelect';
import { Card } from '@/components/ui/Card';
import { Kpi, KpiList } from '@/components/ui/Kpi';
import { MonthNav } from '@/components/ui/MonthNav';
import { Note } from '@/components/ui/Note';
import { Rows } from '@/components/ui/Rows';
import { formatMoney, formatMonth, signedMoney } from '@/i18n/format';
import { localName } from '@/i18n/text';
import type { EarnedView } from '@/server/modules/retail/earned';
import { amountText, Brief, LINK, nameOf, type TabProps } from './text';

/** What the products of a month sold for, what they cost, and what they left: the owner's. */
export function EarnedTab({ view, locale, t }: TabProps & { view: EarnedView }) {
  const money = (n: number) => (n < 0 ? signedMoney(n, locale) : formatMoney(n, locale)), month = formatMonth(view.month, locale), known = view.sales > 0;
  const to = (m: string | null) => (m ? { href: `/products?${new URLSearchParams({ tab: 'earned', month: m, ...(view.branchId ? { branch: view.branchId } : {}) })}`, name: formatMonth(m, locale) } : null);
  const name = (r: EarnedView['rows'][number]) => <Link href={`/products/${r.id}`} prefetch={false} className={LINK}>{nameOf(r, locale)}</Link>;
  return (
    <>
      <div className="flex flex-wrap items-center gap-2.5">
        <MonthNav label={t('earned.months')} name={month} before={to(view.before)} after={to(view.after)} />
        {view.branches.length > 1 ? (
          <form action="/products" method="get" className="ms-auto max-wide:ms-0">
            <input type="hidden" name="tab" value="earned" />
            <input type="hidden" name="month" value={view.month} />
            <AutoSelect name="branch" label={t('branch')} value={view.branchId ?? ''} options={[{ value: '', label: t('allBranches') }, ...view.branches.map((b) => ({ value: b.id, label: localName(locale, b.nameAr, b.nameEn) }))]} />
          </form>
        ) : null}
      </div>
      <KpiList label={t('tabs.earned')} wide>
        <Kpi label={t('earned.sales')} value={money(view.sales)} sub={view.vat ? t('earned.beforeVat') : undefined} />
        <Kpi label={t('earned.cost')} value={money(view.cost)} />
        <Kpi label={t('earned.earned')} value={money(view.earned)} tone={known ? (view.earned < 0 ? 'bad' : 'good') : undefined} sub={known && !view.unpriced ? t('earned.share', { percent: Math.round((view.earned * 100) / view.sales) }) : undefined} />
      </KpiList>
      {view.unpriced ? <Note tone="late">{t('earned.unpriced', { count: view.unpriced })}</Note> : null}
      {view.lost ? <Note tone="info" icon="scissors">{t('earned.lost', { amount: money(view.lost) })}</Note> : null}
      {view.rows.length ? (
        <Rows
          label={t('tabs.earned')}
          columns={[
            { key: 'item', head: t('columns.item') },
            { key: 'sold', head: t('earned.columns.sold'), n: true },
            { key: 'sales', head: t('earned.columns.sales'), n: true },
            { key: 'cost', head: t('earned.columns.cost'), n: true },
            { key: 'earned', head: t('earned.columns.earned'), n: true },
          ]}
          rows={view.rows.map((r) => {
            const earned = r.cost === null ? null : r.sales - r.cost, ink = earned !== null && earned < 0 ? 'text-bad' : '';
            return {
              key: r.id,
              name: name(r),
              cells: [amountText(r.sold, r.unit, locale), money(r.sales), r.cost === null ? <span key="c" className="text-muted">{t('earned.noCost')}</span> : money(r.cost), earned === null ? '—' : <b key="e" className={ink}>{money(earned)}</b>],
              brief: <Brief name={name(r)} amount={earned === null ? '—' : <span className={ink}>{money(earned)}</span>} under={`${t('earned.brief', { sold: amountText(r.sold, r.unit, locale), sales: money(r.sales) })}${r.cost === null ? ` · ${t('earned.briefNoCost')}` : ''}`} />,
            };
          })}
        />
      ) : (
        <Card><p className="m-0 text-muted">{t('earned.none', { month })}</p></Card>
      )}
    </>
  );
}
