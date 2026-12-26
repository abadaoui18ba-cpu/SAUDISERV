import { getTranslations } from 'next-intl/server';
import Link from 'next/link';
import { hereNowAction } from '@/app/(shop)/people/actions';
import { ActionForm, FormMessage } from '@/components/forms/ActionForm';
import { SubmitButton } from '@/components/forms/fields';
import { ButtonLink } from '@/components/ui/Button';
import { Card } from '@/components/ui/Card';
import { Icon } from '@/components/ui/Icon';
import { Kpi, KpiList } from '@/components/ui/Kpi';
import { Note } from '@/components/ui/Note';
import { Rows } from '@/components/ui/Rows';
import { addDays, riyadhTime } from '@/domain/calendar';
import type { DayState } from '@/domain/modules/team/attendance';
import { formatDay, formatMetres } from '@/i18n/format';
import { isolate, localName } from '@/i18n/text';
import type { TodayBoard, TodayPerson } from '@/server/modules/team/attendance';
import { LINK, nameOf, periodsText, spanText, StateChip, timeOf, Who, type TabProps } from './text';

/** A day at the shop: who is in, who is late and who didn't come, branch by branch. */
export async function TodayTab({ board, locale, t }: TabProps & { board: TodayBoard }) {
  const tr = await getTranslations('roles');
  const people = board.branches.flatMap((b) => b.people), now = board.day === board.today;
  const count = (...states: DayState[]) => people.filter((p) => states.includes(p.record.state)).length;
  const inNow = people.filter((p) => p.record.inNow).length;
  return (
    <>
      <nav className="flex flex-wrap items-center gap-2" aria-label={t('tabs.today')}>
        <ButtonLink href={`/people?day=${addDays(board.day, -1)}`} size="sm" aria-label={t('today.back')}>
          <Icon name="prev" size={15} className="rtl:-scale-x-100" />
        </ButtonLink>
        <h2 className="m-0 text-[15px] font-bold">{formatDay(board.day, locale)}</h2>
        {now ? null : (
          <ButtonLink href={addDays(board.day, 1) === board.today ? '/people' : `/people?day=${addDays(board.day, 1)}`} size="sm" aria-label={t('today.next')}>
            <Icon name="next" size={15} className="rtl:-scale-x-100" />
          </ButtonLink>
        )}
      </nav>
      <KpiList label={t('tabs.today')}>
        <Kpi label={now ? t('today.present') : t('states.present')} value={now ? inNow : count('present', 'late')} sub={t('today.presentOf', { count: people.filter((p) => !['off', 'none', 'leave'].includes(p.record.state)).length })} tone="good" />
        <Kpi label={t('today.late')} value={count('late')} tone={count('late') ? 'late' : undefined} />
        <Kpi label={now ? t('today.missing') : t('today.absent')} value={count('missing', 'absent')} tone={count('missing', 'absent') ? 'bad' : undefined} />
        <Kpi label={t('today.onLeave')} value={count('leave')} />
      </KpiList>
      {board.ramadan ? <Note tone="info" icon="sun">{t('today.ramadan')}</Note> : null}
      {board.branches.length ? null : (
        <Card>
          <p className="m-0 text-muted">{t('today.nobody')}</p>
        </Card>
      )}
      {board.branches.map((b) => (
        <section key={b.id} className="flex flex-col gap-2.5" aria-labelledby={`branch-${b.id}`}>
          <div className="flex flex-wrap items-baseline justify-between gap-x-4 gap-y-1">
            <h3 id={`branch-${b.id}`} className="m-0 text-[15px] font-bold">{localName(locale, b.nameAr, b.nameEn)}</h3>
            <p className="m-0 text-[12.5px] text-muted">
              {b.closed ? `${t('today.closed', { why: t(`closed.kinds.${b.closed}`) })} · ` : null}
              {b.place && b.periods ? (
                <>
                  {t('today.hours', { hours: periodsText(b.periods) })}
                  {b.place.spot ? <> · {t('today.zone', { metres: isolate(formatMetres(b.place.radius * 100, locale)) })}</> : null}
                </>
              ) : (
                <>
                  {t('today.noHours')}{' '}
                  <Link href={`/people/places/${b.id}`} className={LINK}>
                    {t('today.setHours')}
                  </Link>
                </>
              )}
            </p>
          </div>
          <Rows
            label={localName(locale, b.nameAr, b.nameEn)}
            columns={[{ key: 'person', head: t('columns.person') }, { key: 'time', head: t('columns.time') }, { key: 'state', head: t('columns.state') }]}
            rows={b.people.map((p) => {
              const chip = <StateChip record={p.record} unbegun={p.unbegun} t={t} />, times = <Times person={p} t={t} />, action = <Doing person={p} day={board.day} now={now} locale={locale} t={t} />;
              return {
                key: p.id, name: <Who person={p} locale={locale} role={tr(p.role)} />, cells: [times], chip, action,
                brief: (
                  <div className="flex flex-col gap-2">
                    <div className="flex items-start justify-between gap-3"><Who person={p} locale={locale} role={tr(p.role)} />{chip}</div>
                    <div className="flex flex-wrap items-center justify-between gap-2">{p.record.inAt ? times : <span />}{action}</div>
                  </div>
                ),
              };
            })}
            fit
          />
        </section>
      ))}
    </>
  );
}

/** What the owner can do about a day: record that somebody without a phone is here, or put it right. */
function Doing({ person: p, day, now, locale, t }: { person: TodayPerson; day: string; now: boolean; locale: string; t: TabProps['t'] }) {
  return (
    <span className="flex flex-wrap items-start justify-end gap-2">
      {now && !p.record.inAt && p.record.state !== 'leave' && p.attends ? (
        <ActionForm action={hereNowAction.bind(null, p.id)} className="flex flex-col items-end gap-2">
          <FormMessage />
          <SubmitButton variant="secondary" size="sm" label={t('today.hereNowOf', { name: nameOf(p, locale) })}>
            {t('today.hereNow')}
          </SubmitButton>
        </ActionForm>
      ) : null}
      <ButtonLink href={`/people/${p.id}?day=${day}#hand`} size="sm" variant="quiet" prefetch={false} aria-label={t('today.fixOf', { name: nameOf(p, locale) })}>
        {t('today.fix')}
      </ButtonLink>
    </span>
  );
}

/** When they came in and went out, how late, and how it was recorded. */
function Times({ person: { record, marks }, t }: { person: TodayPerson; t: TabProps['t'] }) {
  if (!record.inAt) return <span className="text-muted">—</span>;
  const first = marks.find((m) => m.kind === 'in');
  return (
    <span>
      <span className="whitespace-nowrap [font-variant-numeric:tabular-nums]">
        <time dateTime={record.inAt.toISOString()}>{timeOf(record.inAt)}</time>
        {record.outAt ? <> – <time dateTime={record.outAt.toISOString()}>{riyadhTime(record.outAt)}</time></> : null}
      </span>
      <small className="block text-[12.5px] text-muted">
        {[...(record.late ? [t('today.lateBy', { time: spanText(t, record.late) })] : []), ...(record.overtime ? [t('today.overtime', { time: spanText(t, record.overtime) })] : []), ...(first ? [t(`via.${first.via}`)] : [])].join(' · ')}
      </small>
    </span>
  );
}
