import Link from 'next/link';
import { approveAction, payWagesAction, undoMonthAction } from '@/app/(shop)/people/actions';
import { ActionForm, FormMessage } from '@/components/forms/ActionForm';
import { SubmitButton } from '@/components/forms/fields';
import { buttonClass, ButtonLink } from '@/components/ui/Button';
import { Card } from '@/components/ui/Card';
import { Chip } from '@/components/ui/Chip';
import { Icon } from '@/components/ui/Icon';
import { Kpi, KpiList } from '@/components/ui/Kpi';
import { MonthNav } from '@/components/ui/MonthNav';
import { Note } from '@/components/ui/Note';
import { Rows } from '@/components/ui/Rows';
import { monthAfter } from '@/domain/calendar';
import type { PayFigures } from '@/domain/modules/team/pay';
import { formatDayMonth, formatMoney, signedMoney } from '@/i18n/format';
import { isolate, localName } from '@/i18n/text';
import type { PayLine, PayMonth, SlipLine } from '@/server/modules/team/pay';
import { closedHref, closedText } from './HoursTab';
import { dateText, LINK, monthText, nameOf, spanText, type PeopleT, type TabProps } from './text';
import { WagesPaid } from './WagesPaid';

/** A month's pay: worked out while it runs, agreed to in its last week, then recorded as paid. */
export function PayTab({ pay, locale, t }: TabProps & { pay: PayMonth }) {
  const money = (n: number) => formatMoney(n, locale), month = monthText(pay.month, locale);
  const lines: (PayLine | SlipLine)[] = pay.draft?.lines ?? pay.approved?.slips ?? [];
  const paid = pay.approved?.slips.filter((s) => s.paidOn).reduce((sum, s) => sum + s.net, 0) ?? 0;
  const unpaid = pay.approved?.slips.filter((s) => !s.paidOn && s.net > 0) ?? [];
  const toMonth = (m: string | null) => (m ? { href: `/people?tab=pay&month=${m}`, name: monthText(m, locale) } : null);
  const pieces = lines.reduce((sum, l) => sum + l.piecePay, 0), off = pay.sums.insurance + pay.sums.instalments + pay.sums.taken;
  return (
    <>
      <MonthNav label={t('pay.months')} name={month} before={toMonth(pay.before)} after={toMonth(pay.after)} />
      <KpiList label={t('pay.list', { month })} wide>
        <Kpi label={t('pay.gross')} value={money(pay.sums.gross)} sub={pieces ? t('pay.pieces', { amount: isolate(money(pieces)) }) : undefined} />
        <Kpi label={t('pay.off')} value={money(off)} sub={t('pay.offWhat')} />
        <Kpi label={t('pay.net')} value={money(pay.sums.net)} tone="good" sub={paid ? t('pay.netPaid', { amount: isolate(money(paid)) }) : undefined} />
        <Kpi label={t('pay.shop')} value={money(pay.sums.shopInsurance)} sub={t('pay.shopWhat')} />
      </KpiList>
      {pay.unfiled ? <Note>{t('start.unfiled', { count: pay.unfiled })}{' '}<Link href="/people?tab=people" className="text-inherit underline underline-offset-[3px]">{t('start.fill')}</Link></Note> : null}
      {pay.draft && !pay.draft.may && lines.length ? <Note tone="info">{t('pay.sofar')}</Note> : null}
      {pay.draft?.empty.map((e) => (
        <Note key={`${e.branchId} ${e.fromDay}`}>
          {t(e.branchId ? 'pay.emptyAt' : 'pay.empty', { days: closedText(e, locale), branch: isolate(localName(locale, e.nameAr ?? '', e.nameEn)) })}{' '}
          <Link href={closedHref(e)} prefetch={false} className="text-inherit underline underline-offset-[3px]">{t('pay.emptySay')}</Link>
        </Note>
      ))}
      {pay.draft?.since ? <Note tone="info">{t('pay.since', { month: monthText(monthAfter(pay.month, -1), locale), date: dateText(pay.draft.since, locale) })}</Note> : null}
      {pay.approved ? <Note tone="good" icon="check">{unpaid.length ? t('pay.approvedNow') : t('pay.allPaid', { month })}</Note> : null}
      {lines.length ? (
        <Rows
          label={t('pay.list', { month })}
          columns={[
            { key: 'person', head: t('columns.person') }, { key: 'fixed', head: t('columns.fixed'), n: true }, { key: 'pieces', head: t('columns.pieces'), n: true }, { key: 'more', head: t('columns.more'), n: true },
            { key: 'off', head: t('pay.off'), n: true }, { key: 'net', head: t('columns.net'), n: true },
            ...(pay.approved ? [{ key: 'state', head: t('columns.state') }] : []),
          ]}
          rows={lines.map((l) => ({
            key: l.staffId,
            name: (
              <span className="flex min-w-0 flex-col gap-0.5">
                <Link href={`/people/${l.staffId}`} className={`${LINK} font-semibold whitespace-nowrap`}><bdi>{localName(locale, l.nameAr, l.nameEn)}</bdi></Link>
                {'adjust' in l ? <Said line={l} t={t} locale={locale} /> : null}
              </span>
            ),
            cells: cellsOf(l, locale, t),
            chip: pay.approved ? <PaidChip slip={l as SlipLine} locale={locale} t={t} /> : undefined,
            action: 'adjust' in l ? (
              <ButtonLink href={`/people/pay/${pay.month}/${l.staffId}`} size="sm" prefetch={false} aria-label={t('pay.changeOf', { name: nameOf(l, locale) })}>{t('pay.change')}</ButtonLink>
            ) : (
              <ButtonLink href={`/people/slips/${l.id}`} size="sm" prefetch={false} aria-label={t('pay.slipOf', { name: nameOf(l, locale) })}>{t('pay.slip')}</ButtonLink>
            ),
          }))}
        />
      ) : (
        <Card><p className="m-0 text-muted">{t('pay.nobody')}</p></Card>
      )}
      <div className="grid items-start gap-4 wide:grid-cols-2">
        {pay.draft?.may ? (
          <Card title={t('pay.approve', { amount: isolate(money(pay.sums.net)) })} titleId="approve">
            <ActionForm action={approveAction.bind(null, pay.month)} className="flex flex-col gap-3">
              <p className="m-0">{t('pay.approveWhat')}</p>
              {pay.today.startsWith(pay.month) ? <p className="m-0 text-[12.5px] text-muted">{t('pay.notYet')}</p> : null}
              <input type="hidden" name="seen" value={pay.draft.seen} />
              <FormMessage />
              <SubmitButton className="self-start">{t('pay.approve', { amount: isolate(money(pay.sums.net)) })}</SubmitButton>
            </ActionForm>
          </Card>
        ) : null}
        {pay.approved ? (
          <Card title={t('pay.file')} titleId="wage-file">
            <div className="flex flex-col gap-3">
              <p className="m-0 text-muted">{t('pay.fileWhat')}</p>
              {/* A file, so a plain link: next/link would fetch it ahead. */}
              <a href={`/people/wages/${pay.approved.id}`} className={buttonClass('secondary', 'md', 'self-start')}><Icon name="download" size={16} />{t('pay.file')}</a>
            </div>
          </Card>
        ) : null}
        {pay.approved && unpaid.length ? (
          <Card title={t('pay.record')} titleId="record">
            <ActionForm action={payWagesAction.bind(null, pay.approved.id, pay.month)} className="flex flex-col gap-3">
              <WagesPaid drawers={pay.drawers} today={pay.today} slips={unpaid.map((s) => ({ id: s.id, name: localName(locale, s.nameAr, s.nameEn), net: s.net }))} />
              <FormMessage />
              <SubmitButton className="self-start">{t('pay.recordNow')}</SubmitButton>
            </ActionForm>
          </Card>
        ) : null}
        {pay.approved?.mayUndo ? (
          <Card title={t('pay.undo')} titleId="undo">
            <ActionForm action={undoMonthAction.bind(null, pay.approved.id)} className="flex flex-col gap-3">
              <p className="m-0 text-muted">{t('pay.undoWhat')}</p>
              <FormMessage />
              <SubmitButton variant="secondary" className="self-start">{t('pay.undo')}</SubmitButton>
            </ActionForm>
          </Card>
        ) : null}
        <Card title={t('pay.rules')} titleId="rules">
          <ul className="m-0 flex list-disc flex-col gap-1.5 ps-5 text-muted">
            {(['rulePieces', 'ruleDays', 'ruleOvertime', 'ruleLimits', 'ruleGosi'] as const).map((k) => <li key={k}>{t(`pay.${k}`)}</li>)}
          </ul>
        </Card>
      </div>
    </>
  );
}

/** The figures of a line. What is taken off is one figure, and under it what it is made of; a dash is nothing. */
function cellsOf(l: Omit<PayFigures, 'tooMuch'>, locale: string, t: PeopleT) {
  const on = (n: number) => (n ? formatMoney(n, locale) : '—'), under = (key: string, words: string) => <small key={key} className="text-[12px] text-muted">{words}</small>;
  // Days of leave without pay that weren't taken after all are given back: they are earned.
  const back = Math.max(0, -l.unpaid);
  const parts = ([['insurance', l.insurance], ['advance', l.instalment], ['less', l.absence + l.unpaid + back + l.taken]] as const).filter(([, n]) => n > 0);
  const off = parts.reduce((sum, [, n]) => sum + n, 0);
  return [
    on(l.basic + l.housing + l.other),
    l.piecePay ? <span key="pieces" className="flex flex-col">{formatMoney(l.piecePay, locale)}{under('n', t('pieces', { count: l.pieces }))}</span> : '—',
    on(l.overtime + l.added + back),
    off ? <span key="off" className="flex flex-col">{signedMoney(-off, locale)}{parts.map(([k, n]) => under(k, parts.length > 1 ? `${t(`columns.${k}`)} ${isolate(formatMoney(n, locale))}` : t(`columns.${k}`)))}</span> : '—',
    <b key="net">{formatMoney(l.net, locale)}</b>,
  ];
}

/** Under the name: what the owner changed, and what they should look at first. */
function Said({ line, t, locale }: { line: PayLine; t: PeopleT; locale: string }) {
  const a = line.adjust;
  const said = [
    ...(line.daysBefore ? [t('pay.daysBefore', { days: t('days', { count: line.daysBefore }) })] : []),
    ...(line.unpaidDays ? [t(line.unpaidDays > 0 ? 'pay.unpaidDays' : 'pay.unpaidBack', { days: t('days', { count: Math.abs(line.unpaidDays) }) })] : []),
    ...(line.absentDays ? [`${t('states.absent')} ${t('days', { count: line.absentDays })}`] : []), ...(line.overtimeMinutes ? [t('today.overtime', { time: spanText(t, line.overtimeMinutes) })] : []),
    ...(a.added ? [`${a.addedWhy ?? ''} ${isolate(formatMoney(a.added, locale))}`] : []), ...(a.taken ? [`${a.takenWhy ?? ''} ${isolate(signedMoney(-a.taken, locale))}`] : []),
  ];
  return (
    <>
      {said.length ? <small className="text-[12.5px] font-normal text-muted">{said.join(' · ')}</small> : null}
      {line.notes.map((n) => <small key={n} className={`text-[12.5px] font-normal ${n === 'tooMuch' ? 'text-bad' : 'text-late'}`}>{t(`pay.notes.${n}`)}</small>)}
    </>
  );
}

function PaidChip({ slip, locale, t }: { slip: SlipLine; locale: string; t: PeopleT }) {
  if (slip.paidOn) return <Chip tone="good">{t('pay.paidOn', { date: formatDayMonth(slip.paidOn, locale) })}</Chip>;
  return slip.net > 0 ? <Chip tone="late">{t('pay.unpaid')}</Chip> : <Chip>{t('pay.zero')}</Chip>;
}

