import { undoMoveAction } from '@/app/(shop)/accounts/actions';
import { ActionForm, FormMessage } from '@/components/forms/ActionForm';
import { SubmitButton } from '@/components/forms/fields';
import { ButtonLink } from '@/components/ui/Button';
import { Card, DefinitionList } from '@/components/ui/Card';
import { Chip } from '@/components/ui/Chip';
import { Kpi, KpiList } from '@/components/ui/Kpi';
import { Note } from '@/components/ui/Note';
import { Rows } from '@/components/ui/Rows';
import { formatDay, formatDayMonth, formatMoney, formatMonth, signedMoney } from '@/i18n/format';
import { isolate, ltr } from '@/i18n/text';
import type { AheadRow, AheadView } from '@/server/modules/books/ahead';
import type { BoxesView, MoveRow } from '@/server/modules/books/boxes';
import { Brief, nameOf, type BooksT, type TabProps } from './text';

/** Where the shop's money is, what moved it, what it owes, and the weeks ahead (decisions 465 and 467). */
export function BoxesTab({ view, locale, t }: TabProps & { view: BoxesView }) {
  const money = (n: number) => (n < 0 ? signedMoney(n, locale) : formatMoney(n, locale)), owes = view.owes.suppliers || view.owes.wages || view.owes.insurance;
  return (
    <>
      <KpiList label={t('tabs.boxes')} wide>
        {view.drawers.map((d) => (
          <Kpi key={d.id} label={view.drawers.length > 1 ? t('boxes.drawer', { branch: nameOf(d, locale) }) : t('boxes.drawerOne')} value={d.held === null ? '—' : money(d.held)} sub={t(d.held === null ? 'boxes.drawerNever' : 'boxes.drawerWhat')} href="/finance?tab=cash" />
        ))}
        <Kpi label={t('boxes.outside')} value={view.cash === null ? '—' : money(view.cash)} tone={view.cash !== null && view.cash < 0 ? 'bad' : undefined} sub={t(view.cash === null ? 'boxes.say' : 'boxes.outsideWhat')} href="/accounts/right" />
        <Kpi label={t('boxes.bank')} value={view.bank === null ? '—' : money(view.bank)} tone={view.bank !== null && view.bank < 0 ? 'bad' : undefined} sub={t(view.bank === null ? 'boxes.say' : 'boxes.bankWhat')} href="/accounts/right" />
      </KpiList>
      {view.bank === null ? (
        <Card title={t('boxes.start')} titleId="start">
          <p className="m-0 max-w-[70ch] text-muted">{t('boxes.startWhat')}</p>
          <ButtonLink href="/accounts/right" variant="primary" className="self-start">{t('boxes.say')}</ButtonLink>
        </Card>
      ) : null}
      {view.ahead ? <Ahead view={view.ahead} locale={locale} t={t} /> : null}
      <div className="grid items-start gap-4 wide:grid-cols-2">
        <Card title={t('boxes.moves')} titleId="moves" actions={<><ButtonLink href="/accounts/right" size="sm">{t('boxes.setRight')}</ButtonLink><ButtonLink href="/accounts/moves/new" variant="primary" size="sm">{t('boxes.move')}</ButtonLink></>}>
          {view.moves.length ? (
            <ul className="m-0 flex list-none flex-col p-0">
              {view.moves.map((m) => (
                <li key={m.id} className="flex flex-wrap items-center gap-x-3 gap-y-2 border-b border-line py-2.5 first:pt-0 last:border-b-0 last:pb-0">
                  <span className="min-w-0 flex-[1_1_180px]">
                    {moveText(m, locale, t)}
                    <span className="block text-[12.5px] text-muted">{[formatDay(m.day, locale), ...(m.why ? [t(`boxes.whys.${m.why}`)] : [])].join(' · ')}</span>
                  </span>
                  <b className="[font-variant-numeric:tabular-nums]">{money(m.amount)}</b>
                  <ActionForm action={undoMoveAction.bind(null, m.id)}>
                    <SubmitButton variant="secondary" size="sm" label={t('boxes.undoOf', { what: moveText(m, locale, t) })}>{t('boxes.undo')}</SubmitButton>
                    <FormMessage />
                  </ActionForm>
                </li>
              ))}
            </ul>
          ) : <p className="m-0 text-muted">{t('boxes.movesEmpty')}</p>}
        </Card>
        <div className="flex min-w-0 flex-col gap-4">
          <Card title={t('boxes.owes')} titleId="owes">
            {owes ? (
              <DefinitionList
                items={(['suppliers', 'wages', 'insurance'] as const).filter((k) => view.owes[k]).map((k) => ({ key: k, term: t(`boxes.${k === 'suppliers' ? 'owesSuppliers' : k === 'wages' ? 'owesWages' : 'owesInsurance'}`), value: money(view.owes[k]) }))}
              />
            ) : <p className="m-0 text-muted">{t('boxes.owesNone')}</p>}
          </Card>
          <Card title={t('boxes.how')} titleId="how">
            <ul className="m-0 flex list-disc flex-col gap-1.5 ps-5 text-muted">
              {(['how1', 'how2', 'how3', 'how4'] as const).map((k) => <li key={k}>{t(`boxes.${k}`)}</li>)}
            </ul>
          </Card>
        </div>
      </div>
    </>
  );
}

function moveText(m: MoveRow, locale: string, t: BooksT): string {
  if (m.kind === 'right') return t(m.account === 'bank' ? 'boxes.kinds.rightBank' : 'boxes.kinds.rightCash');
  return t(`boxes.kinds.${m.kind}`, { box: m.drawer ? t('expenses.drawer', { branch: nameOf(m.drawer, locale) }) : m.account === 'bank' ? t('boxes.bank') : t('boxes.outside') });
}

/** What is known to go out and to come in, and the lowest it leaves. */
function Ahead({ view, locale, t }: TabProps & { view: AheadView }) {
  const money = (n: number) => (n < 0 ? signedMoney(n, locale) : formatMoney(n, locale)), low = view.low && view.low.rest < view.start ? view.low : { rest: view.start, day: null };
  return (
    <section className="flex min-w-0 flex-col gap-3" aria-labelledby="ahead">
      <h2 id="ahead" className="m-0 text-[15px] font-bold">{t('ahead.title', { days: view.days })}</h2>
      <KpiList wide>
        <Kpi label={t('ahead.start')} value={money(view.start)} />
        <Kpi label={t('ahead.low')} value={money(low.rest)} tone={low.rest < 0 ? 'bad' : low.rest < view.start / 4 ? 'late' : 'good'} sub={low.day ? t('ahead.lowOn', { date: formatDay(low.day, locale) }) : undefined} />
        <Kpi label={t('ahead.out')} value={money(view.out)} />
      </KpiList>
      {low.rest < 0 && low.day ? <Note><b>{t('ahead.short')}</b> {t('ahead.shortWhat', { amount: isolate(money(low.rest)), date: formatDay(low.day, locale) })}</Note> : null}
      {view.rows.length ? (
        <Rows
          label={t('ahead.title', { days: view.days })}
          columns={[{ key: 'what', head: t('ahead.what') }, { key: 'when', head: t('ahead.when') }, { key: 'amount', head: t('ahead.amount'), n: true }, { key: 'after', head: t('ahead.left'), n: true }]}
          rows={view.rows.map((r, i) => {
            const name = <span className="font-normal">{aheadText(r, locale, t)} {r.late ? <Chip tone="bad">{t('ahead.late')}</Chip> : null}{r.guess ? <Chip>{t('ahead.guess')}</Chip> : null}</span>;
            const amount = <span key="amount" className={r.amount > 0 ? 'text-good' : undefined}>{signedMoney(r.amount, locale)}</span>, after = <b key="after" className={r.rest < 0 ? 'text-bad' : undefined}>{money(r.rest)}</b>;
            return {
              key: `${r.key}-${i}`, name, cells: [formatDayMonth(r.day, locale), amount, after],
              brief: <Brief name={name} amount={amount} under={formatDayMonth(r.day, locale)} end={<>{t('ahead.left')} {after}</>} />,
            };
          })}
        />
      ) : <p className="m-0 text-muted">{t('ahead.empty')}</p>}
      <p className="m-0 text-[12.5px] text-muted">{t('ahead.whatFor')}</p>
    </section>
  );
}

function aheadText(r: AheadRow, locale: string, t: BooksT): string {
  const [year = 0, n = 1] = (r.of ?? '').split('-').map(Number);
  const of = r.key === 'vat' ? t('vat.quarter', { n, year }) : r.key === 'bill' ? (r.of ? ltr(r.of) : '') : r.of ? formatMonth(r.of, locale) : '';
  return t(`ahead.rows.${r.key}`, { name: r.nameAr ? nameOf({ nameAr: r.nameAr, nameEn: r.nameEn }, locale) : '', of }).trim();
}
