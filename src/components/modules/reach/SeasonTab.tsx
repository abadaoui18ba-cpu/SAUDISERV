import Link from 'next/link';
import { seasonAction } from '@/app/(shop)/marketing/actions';
import { ActionForm, FormMessage } from '@/components/forms/ActionForm';
import { SelectField, SubmitButton, TextField } from '@/components/forms/fields';
import { Tape } from '@/components/orders/Tape';
import { ButtonLink } from '@/components/ui/Button';
import { Card } from '@/components/ui/Card';
import { Kpi, KpiList } from '@/components/ui/Kpi';
import { Note } from '@/components/ui/Note';
import { daysBetween } from '@/domain/calendar';
import { formatDate, formatDay, formatDayMonth } from '@/i18n/format';
import type { SeasonView } from '@/server/modules/reach/season';
import { LINK, type TabProps } from './text';

/** The workshop before the coming Eid, the last day for its orders, and the year's days that move thobes (decision 473). */
export function SeasonTab({ view, locale, t }: TabProps & { view: SeasonView }) {
  return (
    <div className="grid items-start gap-4 wide:grid-cols-[minmax(0,2fr)_minmax(0,1fr)]">
      {view.eid && view.plan ? <Plan view={view} eid={view.eid} plan={view.plan} locale={locale} t={t} /> : <Card title={t('season.far.title')}><p className="m-0 text-muted">{t('season.far.body')}</p></Card>}
      <Card title={t('season.dates.title')} titleId="season-dates">
        <ul className="m-0 flex list-none flex-col p-0" aria-labelledby="season-dates">
          {view.dates.map((d) => (
            <li key={d.key} className="flex gap-3 border-b border-line py-3 first:pt-0 last:border-b-0 last:pb-0">
              <span className={`grid size-12 flex-none place-content-center rounded-[10px] text-center text-xs leading-tight font-semibold ${d.key === 'lastDay' ? 'bg-tape text-tape-ink' : 'bg-idle-bg'}`}>{formatDayMonth(d.day, locale)}</span>
              <span className="flex min-w-0 flex-col gap-0.5">
                <b>{t(`season.dates.${d.key}.name`)}</b>
                <small className="text-[12.5px] text-muted">{t('inDays', { count: daysBetween(view.today, d.day) })} · {t(`season.dates.${d.key}.what`)}</small>
              </span>
            </li>
          ))}
        </ul>
        <p className="m-0 text-[12.5px] text-muted">{t('season.dates.moon')}</p>
      </Card>
    </div>
  );
}

function Plan({ view, eid, plan, locale, t }: TabProps & { view: SeasonView; eid: NonNullable<SeasonView['eid']>; plan: NonNullable<SeasonView['plan']> }) {
  const { spare, capacity, booked, toCome } = plan, asked = booked + (toCome ?? 0), feast = t(`season.eids.${eid.eid}`);
  const choices = view.choices.map((c) => ({ value: c.day, label: t('season.form.before', { days: c.before, day: formatDay(c.day, locale) }) }));
  // One chosen earlier stays in the list when its day has passed or Eid has moved by one.
  const kept = view.lastDay && !choices.some((c) => c.value === view.lastDay) ? [{ value: view.lastDay, label: formatDay(view.lastDay, locale, true) }] : [];
  return (
    <Card title={t('season.question', { eid: feast })} titleId="season-plan">
      <p className="m-0 text-muted">{t('season.when', { eid: feast, day: formatDay(eid.day, locale, true), count: daysBetween(view.today, eid.day) })}</p>
      <KpiList label={t('season.question', { eid: feast })}>
        <Kpi label={t('season.capacity')} value={view.perDay ? t('about', { count: capacity }) : '—'} sub={view.perDay ? t('season.capacitySub', { perDay: view.perDay, days: plan.days }) : t('season.noCapacity')} />
        <Kpi label={t('season.booked')} value={String(booked)} sub={t('season.bookedSub')} />
        <Kpi
          label={t('season.toCome')}
          value={toCome === null ? '—' : t('about', { count: toCome })}
          sub={view.source === 'owner' && view.expected ? t('season.fromOwner', { count: view.expected.pieces, day: formatDate(view.expected.at, locale) }) : view.source === 'lastYear' ? t('season.fromLastYear') : t('season.fromNobody')}
        />
      </KpiList>
      {view.perDay && toCome !== null ? <Tape value={capacity ? Math.min(1, asked / capacity) : 1} tone={spare !== null && spare < 0 ? 'late' : 'good'} label={t('season.bar', { asked, capacity })} /> : null}
      {!view.perDay ? (
        <Note tone="info">
          {t('season.setCapacity')}{' '}
          <Link href="/settings/team" className={LINK}>{t('season.openTeam')}</Link>
        </Note>
      ) : spare === null ? (
        <Note tone="info">{t('season.sayIt', { count: plan.room })}</Note>
      ) : spare < 0 ? (
        <Note tone="late" icon="alert">
          <b>{t('season.over', { count: -spare })}</b> {plan.fullOn ? t('season.fullOn', { day: formatDay(plan.fullOn, locale) }) : null} {t('season.ways')}
        </Note>
      ) : (
        <Note tone="good" icon="check">{t('season.enough', { count: spare })}</Note>
      )}
      <ActionForm action={seasonAction} className="flex flex-col gap-4">
        <div className="grid items-start gap-3 wide:grid-cols-2">
          <SelectField name="lastDay" label={t('season.form.lastDay')} hint={t('season.form.lastDayHint')} defaultValue={view.lastDay ?? ''} options={[{ value: '', label: t('season.form.none') }, ...kept, ...choices]} />
          <TextField name="expected" label={t('season.form.expected')} hint={t('season.form.expectedHint')} optional inputMode="numeric" autoComplete="off" defaultValue={view.expected ? String(view.expected.pieces) : ''} />
        </div>
        <div className="flex flex-wrap items-center gap-3">
          <SubmitButton>{t('season.form.save')}</SubmitButton>
          <ButtonLink href="/marketing/campaigns/new?group=eid">{t('season.write')}</ButtonLink>
        </div>
        <FormMessage />
      </ActionForm>
    </Card>
  );
}
