import { closeMonthAction, reopenMonthAction } from '@/app/(shop)/accounts/actions';
import { ActionForm, FormMessage } from '@/components/forms/ActionForm';
import { SubmitButton } from '@/components/forms/fields';
import { buttonClass } from '@/components/ui/Button';
import { Card } from '@/components/ui/Card';
import { Icon } from '@/components/ui/Icon';
import { Note } from '@/components/ui/Note';
import { Rows } from '@/components/ui/Rows';
import { firstOf, lastOf } from '@/domain/calendar';
import { formatMoney, formatMonth } from '@/i18n/format';
import { isolate } from '@/i18n/text';
import type { FilesView } from '@/server/modules/books/files';
import { Brief, MonthOf, type TabProps } from './text';

/** What the accountant gets each month, and the month closed once they have it (decision 468). */
export function FilesTab({ view, locale, t }: TabProps & { view: FilesView }) {
  const month = formatMonth(view.month, locale), money = (n: number) => (n ? formatMoney(n, locale) : '—'), closedTo = view.closedTo ? formatMonth(view.closedTo, locale) : '';
  const files = [
    { key: 'entries', href: `/accounts/export?month=${view.month}`, title: t('files.entries'), what: t('files.entriesWhat', { count: view.entries }), there: view.entries > 0 },
    ...(view.registered ? [{ key: 'invoices', href: `/finance/export?month=${view.month}&format=csv`, title: t('files.invoices'), what: t('files.invoicesWhat'), there: true }] : []),
    ...(view.buy ? [{ key: 'purchases', href: `/purchasing/export?from=${firstOf(view.month)}&to=${lastOf(view.month)}`, title: t('files.purchases'), what: t('files.purchasesWhat'), there: true }] : []),
  ];
  return (
    <>
      <MonthOf tab="files" month={view.month} before={view.before} after={view.after} locale={locale} t={t} />
      <p className="m-0 max-w-[90ch] text-muted">{t('files.what')}</p>
      {view.closed ? <Note tone="good" icon="check">{t('files.closed', { month })}</Note> : null}
      <div className="grid items-start gap-4 wide:grid-cols-2">
        <Card title={t('files.title', { month })} titleId="files">
          <ul className="m-0 flex list-none flex-col p-0">
            {files.map((f) => (
              <li key={f.key} className="flex flex-wrap items-center gap-x-3 gap-y-2 border-b border-line py-2.5 first:pt-0 last:border-b-0 last:pb-0">
                <span className="min-w-0 flex-[1_1_180px]"><b>{f.title}</b><span className="block text-[12.5px] text-muted">{f.what}</span></span>
                {/* A file, so a plain link: next/link would fetch it ahead. */}
                {f.there ? <a href={f.href} className={buttonClass('secondary', 'sm')} aria-label={t('files.downloadOf', { what: f.title })}><Icon name="download" size={15} />{t('files.download')}</a> : null}
              </li>
            ))}
          </ul>
        </Card>
        {view.closable ? (
          <Card title={t('files.close', { month })} titleId="close">
            <ActionForm action={closeMonthAction.bind(null, view.month)} className="flex flex-col gap-3">
              <p className="m-0 text-muted">{t('files.closeWhat')}</p>
              {view.usedWaits ? <Note tone="info">{t('files.usedWaits', { what: view.usedWaits.what, amount: isolate(formatMoney(view.usedWaits.amount, locale)) })}</Note> : null}
              {view.first.wages ? <Note>{t('files.closeWages')}</Note> : null}
              {view.first.invoices ? <Note>{t('files.closeInvoices')}</Note> : null}
              <FormMessage />
              <SubmitButton className="self-start">{t('files.close', { month })}</SubmitButton>
            </ActionForm>
          </Card>
        ) : view.closedTo && view.closedTo === view.month ? (
          <Card title={t('files.reopen', { month: closedTo })} titleId="reopen">
            <ActionForm action={reopenMonthAction} className="flex flex-col gap-3">
              <p className="m-0 text-muted">{t('files.reopenWhat')}</p>
              <FormMessage />
              <SubmitButton variant="secondary" className="self-start">{t('files.reopen', { month: closedTo })}</SubmitButton>
            </ActionForm>
          </Card>
        ) : view.closed ? (
          <Card><p className="m-0 text-muted">{t('files.closedTo', { month: closedTo })}</p></Card>
        ) : (
          <Card><p className="m-0 text-muted">{t('files.runs', { month })}</p></Card>
        )}
      </div>
      <section className="flex min-w-0 flex-col gap-2" aria-labelledby="balances">
        <h2 id="balances" className="m-0 text-[15px] font-bold">{t('files.balances', { month })}</h2>
        {view.accounts.length ? (
          <>
            <Rows
              label={t('files.balances', { month })}
              columns={[{ key: 'account', head: t('files.account') }, { key: 'code', head: t('files.code') }, { key: 'debit', head: t('files.debit'), n: true }, { key: 'credit', head: t('files.credit'), n: true }, { key: 'balance', head: t('files.balance'), n: true }]}
              rows={view.accounts.map((a) => {
                const balance = a.balance ? <span key="b"><b>{formatMoney(Math.abs(a.balance), locale)}</b> <small className="text-muted">{t(a.balance > 0 ? 'files.debitSide' : 'files.creditSide')}</small></span> : '—';
                return {
                  key: a.account, name: t(`accounts.${a.account}`), cells: [a.code, money(a.debit), money(a.credit), balance],
                  brief: <Brief name={<b>{t(`accounts.${a.account}`)}</b>} amount={balance} under={a.code} end={[...(a.debit ? [`${t('files.debitSide')} ${isolate(money(a.debit))}`] : []), ...(a.credit ? [`${t('files.creditSide')} ${isolate(money(a.credit))}`] : [])].join(' · ')} />,
                };
              })}
            />
            <p className="m-0 text-[12.5px] text-muted">{t('files.balancesWhat')}</p>
          </>
        ) : <p className="m-0 text-muted">{t('files.balancesEmpty')}</p>}
      </section>
    </>
  );
}
