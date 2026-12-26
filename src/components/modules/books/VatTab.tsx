import Link from 'next/link';
import { CopyText } from '@/components/subscription/CopyText';
import { buttonClass, ButtonLink } from '@/components/ui/Button';
import { Card, CardTable, DefinitionList } from '@/components/ui/Card';
import { MonthNav } from '@/components/ui/MonthNav';
import { Note } from '@/components/ui/Note';
import type { Quarter } from '@/domain/calendar';
import { sar } from '@/domain/invoice';
import { quarterKey } from '@/domain/modules/books/vat';
import { formatDay, formatMoney, signedMoney } from '@/i18n/format';
import { isolate } from '@/i18n/text';
import type { VatView } from '@/server/modules/books/vat';
import type { TabProps } from './text';

/** A quarter's return: the two boxes a tailoring shop fills, and where they come from (decision 463). Khayt files nothing. */
export function VatTab({ view, buy, locale, t }: TabProps & { view: VatView; buy: boolean }) {
  const { figures: f, quarter: q } = view, money = (n: number) => (n < 0 ? signedMoney(n, locale) : formatMoney(n, locale)), name = (x: Quarter) => t('vat.quarter', { n: x.n, year: x.year });
  const to = (x: Quarter | null) => (x ? { href: `/accounts?tab=vat&quarter=${quarterKey(x)}`, name: name(x) } : null), due = formatDay(view.due, locale, true);
  const figures = [`1) ${sar(f.sales.net)} | ${sar(f.sales.vat)}`, `7) ${sar(f.purchases.net)} | ${sar(f.purchases.vat)}`, `${t('vat.net')}: ${sar(f.due)}`].join('\n');
  return (
    <>
      <MonthNav label={t('vat.quarters')} name={name(q)} before={to(view.before)} after={to(view.after)} />
      {view.paid ? (
        <Note tone="good" icon="check">{t('vat.paid', { amount: isolate(money(view.paid.amount)), date: formatDay(view.paid.day, locale) })}</Note>
      ) : (
        <Note tone={view.running ? 'info' : view.daysLeft < 14 ? 'late' : 'info'}>
          <b>{view.running ? t('vat.runs', { quarter: name(q), date: formatDay(q.to, locale) }) : t('vat.file', { quarter: name(q), date: due })}</b>{' '}
          {view.running ? null : view.daysLeft < 0 ? t('vat.past') : t('vat.left', { count: view.daysLeft })} {t('vat.you')}
        </Note>
      )}
      <div className="grid items-start gap-4 wide:grid-cols-[minmax(0,3fr)_minmax(0,2fr)]">
        <Card title={t('vat.figures')} titleId="figures">
          <div className="max-wide:hidden">
            <CardTable label={t('vat.figures')}>
              <table className="k-table min-w-0" aria-labelledby="figures">
                <thead><tr><th scope="col">{t('vat.box')}</th><th scope="col">{t('vat.line')}</th><th scope="col" className="n">{t('vat.amount')}</th><th scope="col" className="n">{t('vat.tax')}</th></tr></thead>
                <tbody>
                  <tr><td>1</td><th scope="row" className="font-normal">{t('vat.sales')}</th><td className="n">{money(f.sales.net)}</td><td className="n">{money(f.sales.vat)}</td></tr>
                  <tr><td>7</td><th scope="row" className="font-normal">{t('vat.purchases')}</th><td className="n">{money(f.purchases.net)}</td><td className="n">{money(f.purchases.vat)}</td></tr>
                  <tr><td /><th scope="row">{t(f.due < 0 ? 'vat.credit' : 'vat.due')}</th><td /><td className="n"><b>{formatMoney(Math.abs(f.due), locale)}</b></td></tr>
                </tbody>
              </table>
            </CardTable>
          </div>
          {/* On a phone, a line a box: the table would squeeze its figures. */}
          <ul className="m-0 flex list-none flex-col p-0 wide:hidden">
            {([['1', 'vat.sales', f.sales], ['7', 'vat.purchases', f.purchases]] as const).map(([box, key, x]) => (
              <li key={box} className="flex flex-col gap-1 border-b border-line py-2.5 first:pt-0">
                <span>{t('vat.boxOf', { n: box })}: {t(key)}</span>
                <span className="flex flex-wrap justify-between gap-x-4 [font-variant-numeric:tabular-nums]"><b>{money(x.net)}</b><span>{t('vat.tax')} <b>{money(x.vat)}</b></span></span>
              </li>
            ))}
            <li className="flex flex-wrap justify-between gap-x-4 pt-2.5"><b>{t(f.due < 0 ? 'vat.credit' : 'vat.due')}</b><b className="[font-variant-numeric:tabular-nums]">{formatMoney(Math.abs(f.due), locale)}</b></li>
          </ul>
          <div className="flex flex-wrap gap-2 pt-1">
            <CopyText value={figures} label={t('vat.copy')} copied={t('vat.copied')} />
            {/* Files, so plain links: next/link would fetch them ahead. */}
            {buy ? <a href={`/purchasing/export?from=${q.from}&to=${q.to}`} className={buttonClass('secondary', 'sm')}>{t('vat.purchasesFile')}</a> : null}
            {view.running || view.paid || f.due <= 0 ? null : <ButtonLink href={`/accounts/expenses/new?vat=${quarterKey(q)}`} variant="primary" size="sm" prefetch={false}>{t('vat.pay')}</ButtonLink>}
          </div>
          <p className="m-0 text-[12.5px] text-muted">{t('vat.boxes')}</p>
        </Card>
        <div className="flex min-w-0 flex-col gap-4">
          <Card title={t('vat.from')} titleId="from">
            <DefinitionList
              items={[
                { key: 'bills', term: t('vat.bills'), value: money(f.bills.net) }, { key: 'spent', term: t('vat.spent'), value: money(f.spent.net) }, { key: 'sum', term: <b className="text-ink">{t('vat.sum')}</b>, value: <b>{money(f.purchases.net)}</b> },
              ]}
            />
          </Card>
          <Card title={t('vat.before')} titleId="before">
            <ul className="m-0 flex list-disc flex-col gap-1.5 ps-5">
              <li>{view.uninvoiced ? <Link href="/finance" className="text-inherit underline underline-offset-[3px]">{t('vat.checkInvoices', { count: view.uninvoiced })}</Link> : t('vat.checkAll')}</li>
              <li>{t('vat.checkExpenses')}</li>
              <li>{t('vat.checkKeep')}</li>
              <li>{t('vat.checkOutside')}</li>
            </ul>
          </Card>
        </div>
      </div>
    </>
  );
}
