import { removeExpenseAction, stopAskingAction } from '@/app/(shop)/accounts/actions';
import { ActionForm, FormMessage } from '@/components/forms/ActionForm';
import { SubmitButton } from '@/components/forms/fields';
import { ButtonLink } from '@/components/ui/Button';
import { Card } from '@/components/ui/Card';
import { Chip } from '@/components/ui/Chip';
import { Kpi, KpiList } from '@/components/ui/Kpi';
import { Note } from '@/components/ui/Note';
import { Rows } from '@/components/ui/Rows';
import { formatDay, formatDayMonth, formatMoney } from '@/i18n/format';
import { isolate } from '@/i18n/text';
import type { ExpenseRow, ExpensesView } from '@/server/modules/books/expenses';
import { Brief, MonthOf, nameOf, type TabProps } from './text';

/** What the shop spent in a month, and what comes every month and isn't recorded yet (decision 462). */
export function ExpensesTab({ view, ways, locale, t }: TabProps & { view: ExpensesView; ways: { buy: boolean; team: boolean } }) {
  const money = (n: number) => formatMoney(n, locale);
  const elsewhere = [...(ways.buy ? [t('expenses.elsewhereBuy')] : []), ...(ways.team ? [t('expenses.elsewhereTeam')] : [])];
  return (
    <>
      <MonthOf tab="expenses" month={view.month} before={view.before} after={view.after} locale={locale} t={t} />
      <KpiList label={t('expenses.list')} wide>
        <Kpi label={t('expenses.total')} value={money(view.total)} sub={t(view.registered ? 'expenses.totalWhat' : 'expenses.totalPlain')} />
        {view.registered ? (
          <>
            <Kpi label={t('expenses.claim')} value={money(view.vat)} sub={t('expenses.claimWhat')} />
            <Kpi label={t('expenses.noInvoice')} value={view.noInvoice} sub={t('expenses.noInvoiceWhat')} />
          </>
        ) : <Kpi label={t('expenses.count')} value={view.rows.length} />}
      </KpiList>
      {view.closed ? <Note tone="info">{t('expenses.closed')}</Note> : null}
      {view.again.length ? (
        <Card title={t('expenses.again')} titleId="again">
          <ul className="m-0 flex list-none flex-col p-0">
            {view.again.map((a) => (
              <li key={a.id} className="flex flex-wrap items-center gap-x-3 gap-y-2 border-b border-line py-2.5 first:pt-0 last:border-b-0 last:pb-0">
                <span className="min-w-0 flex-[1_1_200px]">
                  <b><bdi>{a.what}</bdi></b>
                  <span className="block text-[12.5px] text-muted">{t('expenses.againLast', { date: formatDayMonth(a.last, locale), amount: isolate(money(a.amount)) })}</span>
                </span>
                <span className="flex flex-wrap gap-2">
                  <ButtonLink href={`/accounts/expenses/new?like=${a.id}`} variant="primary" size="sm" prefetch={false} aria-label={t('expenses.againRecordOf', { what: isolate(a.what) })}>{t('expenses.againRecord')}</ButtonLink>
                  <ActionForm action={stopAskingAction.bind(null, a.id)}>
                    <SubmitButton variant="secondary" size="sm" label={t('expenses.againStopOf', { what: isolate(a.what) })}>{t('expenses.againStop')}</SubmitButton>
                    <FormMessage />
                  </ActionForm>
                </span>
              </li>
            ))}
          </ul>
        </Card>
      ) : null}
      {view.rows.length ? (
        <Rows
          label={t('expenses.list')}
          columns={[
            { key: 'what', head: t('expenses.what') }, { key: 'day', head: t('expenses.day') }, { key: 'kind', head: t('expenses.kind') }, { key: 'from', head: t('expenses.from') },
            ...(view.registered ? [{ key: 'vat', head: t('expenses.vat'), n: true }] : []), { key: 'amount', head: t('expenses.amount'), n: true },
          ]}
          rows={view.rows.map((e) => {
            const name = (
              <span className="flex min-w-0 flex-col gap-0.5">
                <span><bdi className="font-semibold">{e.what}</bdi>{e.monthly ? <> <Chip>{t('expenses.monthly')}</Chip></> : null}</span>
                {e.branch ? <small className="text-[12.5px] font-normal text-muted">{t('expenses.for', { branch: nameOf(e.branch, locale) })}</small> : null}
                {e.settles ? <small className="text-[12.5px] font-normal text-muted">{t('expenses.settles')}</small> : null}
              </span>
            );
            const action = (
              <ActionForm action={removeExpenseAction.bind(null, e.id)}>
                <SubmitButton variant="secondary" size="sm" label={t('expenses.removeOf', { what: isolate(e.what) })}>{t('expenses.remove')}</SubmitButton>
                <FormMessage />
              </ActionForm>
            );
            return {
              key: e.id, name, action,
              cells: [formatDay(e.day, locale), t(`kinds.${e.kind}`), fromText(e, locale, t), ...(view.registered ? [e.vat ? money(e.vat) : '—'] : []), <b key="amount">{money(e.amount)}</b>],
              brief: (
                <Brief
                  name={name} amount={<b>{money(e.amount)}</b>} action={action}
                  under={[formatDay(e.day, locale), t(`kinds.${e.kind}`), fromText(e, locale, t), ...(e.vat ? [`${t('expenses.vat')} ${isolate(money(e.vat))}`] : [])].join(' · ')}
                />
              ),
            };
          })}
        />
      ) : (
        <Card><p className="m-0 text-muted">{t('expenses.empty')}</p></Card>
      )}
      {elsewhere.length ? <p className="m-0 text-[12.5px] text-muted">{t('expenses.elsewhere', { what: elsewhere.length > 1 ? t('expenses.and', { a: elsewhere[0] ?? '', b: elsewhere[1] ?? '' }) : (elsewhere[0] ?? '') })}</p> : null}
    </>
  );
}

const fromText = (e: ExpenseRow, locale: string, t: TabProps['t']) => (e.drawer ? t('expenses.drawer', { branch: nameOf(e.drawer, locale) }) : t(`expenses.methods.${e.method}`));
