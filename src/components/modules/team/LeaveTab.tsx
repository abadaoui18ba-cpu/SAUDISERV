import { decideLeaveAction, refuseAskAction, undoAdvanceAction } from '@/app/(shop)/people/actions';
import { ActionForm, FormMessage } from '@/components/forms/ActionForm';
import { SubmitButton } from '@/components/forms/fields';
import { ButtonLink } from '@/components/ui/Button';
import { Card } from '@/components/ui/Card';
import { Chip } from '@/components/ui/Chip';
import { Icon } from '@/components/ui/Icon';
import { Rows } from '@/components/ui/Rows';
import { monthAfter, monthOf } from '@/domain/modules/team/pay';
import { formatDayMonth, formatMoney, signedMoney } from '@/i18n/format';
import { isolate } from '@/i18n/text';
import type { AdvanceRow, AdvancesBoard } from '@/server/modules/team/advances';
import type { LeaveBoard } from '@/server/modules/team/leave';
import { dateText, monthText, nameOf, type TabProps } from './text';

type Leave = LeaveBoard['leaves'][number];

/** What the workers asked for, who is away and when, and who has an advance to repay. */
export function LeaveTab({ leave, advances, locale, t }: TabProps & { leave: LeaveBoard; advances: AdvancesBoard }) {
  const people = new Map([...leave.people, ...advances.people].map((p) => [p.id, p]));
  const who = (id: string) => { const p = people.get(id); return p ? nameOf(p, locale) : ''; };
  const money = (n: number) => isolate(formatMoney(n, locale)), today = leave.today;
  const asked = leave.leaves.filter((l) => l.state === 'asked'), rest = leave.leaves.filter((l) => l.state !== 'asked');
  const owing = advances.people.filter((p) => p.rest !== 0);
  return (
    <>
      {asked.length || advances.asks.length ? (
        <ul className="m-0 grid list-none gap-3 p-0 wide:grid-cols-2" aria-label={t('leave.asked')}>
          {asked.map((l) => (
            <li key={l.id}>
              <Card title={t('leave.askedBy', { name: who(l.staffId) })} titleId={`ask-${l.id}`}>
                <p className="m-0">
                  {t('leave.askedWhat', { kind: t(`leave.kinds.${l.kind}`), days: t('days', { count: l.days }), from: formatDayMonth(l.fromDay, locale), to: formatDayMonth(l.toDay, locale) })}{' '}
                  {l.kind === 'annual' && l.rest !== null ? t(l.days > l.rest ? 'leave.askedMore' : 'leave.askedLeft', { days: t('days', { count: l.rest }) }) : null}
                </p>
                <div className="flex flex-wrap gap-2">
                  <Answer id={l.id} answer="agreed" label={t('leave.agree')} primary />
                  <Answer id={l.id} answer="refused" label={t('leave.refuse')} />
                </div>
              </Card>
            </li>
          ))}
          {advances.asks.map((a) => {
            const p = advances.people.find((x) => x.id === a.staffId);
            return (
              <li key={a.id}>
                <Card title={t('advances.askedBy', { name: who(a.staffId), amount: money(a.amount) })} titleId={`ask-${a.id}`}>
                  {p ? (
                    <p className="m-0">
                      {t('advances.askedWhat', { wage: money(p.wage), tenth: money(Math.floor(p.wage / 10)) })} {p.rest > 0 ? t('advances.askedLeft', { rest: money(p.rest) }) : null}
                    </p>
                  ) : null}
                  <div className="flex flex-wrap items-start gap-2">
                    <ButtonLink href={`/people/advances/new?ask=${a.id}`} variant="primary" size="sm" prefetch={false}>{t('advances.agree')}</ButtonLink>
                    <ActionForm action={refuseAskAction.bind(null, a.id)} className="flex flex-col gap-2">
                      <FormMessage />
                      <SubmitButton variant="secondary" size="sm">{t('advances.refuse')}</SubmitButton>
                    </ActionForm>
                  </div>
                </Card>
              </li>
            );
          })}
        </ul>
      ) : null}
      <div className="grid items-start gap-4 wide:grid-cols-2">
        <Card title={t('leave.title')} titleId="leave" actions={<ButtonLink href="/people/leave/new" size="sm" prefetch={false}><Icon name="plus" size={15} />{t('leave.new')}</ButtonLink>}>
          <p className="m-0 text-[12.5px] text-muted">{t('leave.lead')}</p>
          {rest.length ? (
            <Rows
              label={t('leave.title')}
              columns={[{ key: 'person', head: t('columns.person') }, { key: 'dates', head: t('columns.dates') }, { key: 'state', head: t('columns.state') }]}
              rows={rest.map((l) => ({
                key: l.id, name: <span className="font-semibold">{who(l.staffId)}</span>, cells: [<Dates key="dates" leave={l} locale={locale} t={t} />], chip: <LeaveChip leave={l} today={today} t={t} />,
                action: l.state === 'agreed' && l.toDay >= today ? (
                  <ActionForm action={decideLeaveAction.bind(null, l.id, 'cancelled')} className="flex flex-col items-end gap-2">
                    <FormMessage />
                    <SubmitButton variant="quiet" size="sm" label={t('leave.cancelOf', { name: who(l.staffId) })}>{t('leave.cancel')}</SubmitButton>
                  </ActionForm>
                ) : null,
              }))}
              fit
            />
          ) : (
            <p className="m-0 text-muted">{t('leave.none')}</p>
          )}
        </Card>
        <Card title={t('advances.title')} titleId="advances" actions={<ButtonLink href="/people/advances/new" size="sm" prefetch={false}><Icon name="plus" size={15} />{t('advances.new')}</ButtonLink>}>
          {owing.length ? (
            <Rows
              label={t('advances.title')}
              columns={[{ key: 'person', head: t('columns.person') }, { key: 'left', head: t('columns.left'), n: true }, { key: 'monthly', head: t('columns.monthly') }]}
              rows={owing.map((p) => ({
                key: p.id, name: <span className="font-semibold">{nameOf(p, locale)}</span>,
                cells: [
                  <b key="left">{formatMoney(p.rest, locale)}</b>,
                  p.monthly ? <span key="monthly">{formatMoney(p.monthly, locale)}<small className="block text-[12.5px] text-muted">{t('advances.over', { month: monthText(monthAfter(monthOf(today), Math.max(0, Math.ceil(p.rest / p.monthly) - 1)), locale) })}</small></span> : '—',
                ],
                action: p.rest > 0 ? <ButtonLink href={`/people/advances/back?person=${p.id}`} size="sm" prefetch={false} aria-label={t('advances.backOf', { name: nameOf(p, locale) })}>{t('advances.back')}</ButtonLink> : null,
              }))}
              fit
            />
          ) : (
            <p className="m-0 text-muted">{t('advances.none')}</p>
          )}
          {advances.moves.length ? (
            <details>
              <summary className="cursor-pointer font-semibold">{t('advances.moves')}</summary>
              <ul className="m-0 mt-2 flex list-none flex-col p-0">
                {advances.moves.map((m) => (
                  <li key={m.id} className="flex flex-wrap items-center gap-x-3 gap-y-1 border-b border-line py-2 last:border-b-0">
                    <span className="min-w-0 flex-1">
                      {who(m.staffId)}
                      <small className="block text-[12.5px] text-muted">{moveText(m, locale, t)} · {dateText(m.day, locale)}</small>
                    </span>
                    <span className="whitespace-nowrap [font-variant-numeric:tabular-nums]">{signedMoney(m.amount, locale)}</span>
                    {m.corrected ? <Chip>{t('advances.corrected')}</Chip> : m.correction || m.kind === 'instalment' ? null : (
                      <ActionForm action={undoAdvanceAction.bind(null, m.id)} className="flex flex-col items-end gap-2">
                        <FormMessage />
                        <SubmitButton variant="quiet" size="sm" label={t('advances.undoOf', { what: t(`advances.${m.kind === 'given' ? 'given' : 'paidBack'}`), name: who(m.staffId) })}>{t('advances.undo')}</SubmitButton>
                      </ActionForm>
                    )}
                  </li>
                ))}
              </ul>
            </details>
          ) : null}
        </Card>
      </div>
    </>
  );
}

function moveText(m: AdvanceRow, locale: string, t: TabProps['t']): string {
  const what = m.kind === 'given' ? t('advances.given') : m.kind === 'back' ? t('advances.paidBack') : t('advances.instalment', { month: m.month ? monthText(m.month, locale) : '' });
  return m.correction ? t('advances.correction', { what }) : what;
}

export function Dates({ leave: l, locale, t }: { leave: { fromDay: string; toDay: string; days: number; kind: Leave['kind'] }; locale: string; t: TabProps['t'] }) {
  return (
    <span>
      <span className="whitespace-nowrap">{l.fromDay === l.toDay ? formatDayMonth(l.fromDay, locale) : `${formatDayMonth(l.fromDay, locale)} – ${formatDayMonth(l.toDay, locale)}`}</span>
      <small className="block text-[12.5px] text-muted">{t(`leave.kinds.${l.kind}`)} · {t('days', { count: l.days })}</small>
    </span>
  );
}

export function LeaveChip({ leave: l, today, t }: { leave: { state: Leave['state']; fromDay: string; toDay: string }; today: string; t: TabProps['t'] }) {
  if (l.state === 'refused') return <Chip>{t('leave.refused')}</Chip>;
  if (l.state !== 'agreed') return <Chip tone="late">{t('leave.asked')}</Chip>;
  if (l.toDay < today) return <Chip>{t('leave.over')}</Chip>;
  return l.fromDay <= today ? <Chip tone="info">{t('leave.now')}</Chip> : <Chip tone="good">{t('leave.agreed')}</Chip>;
}

function Answer({ id, answer, label, primary = false }: { id: string; answer: 'agreed' | 'refused'; label: string; primary?: boolean }) {
  return (
    <ActionForm action={decideLeaveAction.bind(null, id, answer)} className="flex flex-col gap-2">
      <FormMessage />
      <SubmitButton variant={primary ? 'primary' : 'secondary'} size="sm">{label}</SubmitButton>
    </ActionForm>
  );
}
