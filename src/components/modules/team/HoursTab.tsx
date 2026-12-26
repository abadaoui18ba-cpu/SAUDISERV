import { removeClosedAction } from '@/app/(shop)/people/actions';
import { ActionForm, FormMessage } from '@/components/forms/ActionForm';
import { SubmitButton } from '@/components/forms/fields';
import { ButtonLink } from '@/components/ui/Button';
import { Card, DefinitionList } from '@/components/ui/Card';
import { Chip } from '@/components/ui/Chip';
import { Icon } from '@/components/ui/Icon';
import { addDays, daysBetween } from '@/domain/calendar';
import type { Closed } from '@/domain/modules/team/closures';
import { hoursNotes, minutesIn } from '@/domain/modules/team/hours';
import { formatDays, formatMetres, formatWeekday } from '@/i18n/format';
import { isolate, localName } from '@/i18n/text';
import type { ClosedBoard } from '@/server/modules/team/closures';
import type { PlaceRow } from '@/server/modules/team/places';
import { dateText, periodsText, spanText, type TabProps } from './text';

/** A Sunday: day n of the week is n days after it. */
export const A_SUNDAY = '2026-01-04';

/** The days a closure is of. */
export const closedText = (c: { fromDay: string; toDay: string }, locale: string): string => isolate(formatDays(c.fromDay, c.toDay, locale));

/** The form of a closure, filled in with these days. */
export const closedHref = (c: { fromDay: string; toDay: string; kind?: Closed['kind']; branchId?: string | null }): string =>
  `/people/closed/new?${new URLSearchParams({ ...(c.kind && { kind: c.kind }), from: c.fromDay, to: c.toDay, ...(c.branchId && { branch: c.branchId }) })}`;

/** Each branch's hours, days off and zone, and the days the shop is closed; then how checking in from a phone works, and what it can't do. */
export function HoursTab({ places, closed, locale, t }: TabProps & { places: PlaceRow[]; closed: ClosedBoard }) {
  return (
    <>
      <ul className="m-0 grid list-none gap-4 p-0 wide:grid-cols-2">
        {places.map((b) => {
          const p = b.place, name = localName(locale, b.nameAr, b.nameEn);
          const notes = p ? [...hoursNotes(p.periods, false).map((n) => t(`hours.${n}`)), ...(p.ramadan ? hoursNotes(p.ramadan, true).filter((n) => n === 'long').map(() => t('hours.longRamadan')) : [])] : [];
          return (
            <li key={b.branchId} className="min-w-0">
              <Card
                title={name} titleId={`place-${b.branchId}`} className="h-full"
                actions={<ButtonLink href={`/people/places/${b.branchId}`} size="sm" variant={p ? 'secondary' : 'primary'} prefetch={false} aria-label={p ? t('hours.editOf', { branch: name }) : `${t('hours.set')}: ${name}`}>{t(p ? 'hours.edit' : 'hours.set')}</ButtonLink>}
              >
                {p ? (
                  <DefinitionList
                    items={[
                      { key: 'ordinary', term: t('hours.ordinary'), value: <>{periodsText(p.periods)}<small className="block font-normal text-muted">{t('hours.perDay', { time: spanText(t, minutesIn(p.periods)) })}</small></> },
                      { key: 'ramadan', term: t('hours.ramadan'), value: p.ramadan ? <>{periodsText(p.ramadan)}<small className="block font-normal text-muted">{t('hours.perDay', { time: spanText(t, minutesIn(p.ramadan)) })}</small></> : t('hours.sameRamadan') },
                      { key: 'off', term: t('hours.offDays'), value: p.offDays.length ? p.offDays.map((d) => formatWeekday(addDays(A_SUNDAY, d), locale)).join(locale === 'en' ? ', ' : '، ') : t('hours.noOff') },
                      { key: 'grace', term: t('hours.grace'), value: t('minutes', { count: p.grace }) },
                      { key: 'zone', term: t('hours.zone'), value: p.spot ? t('hours.zoneOf', { metres: isolate(formatMetres(p.radius * 100, locale)) }) : <span className="text-late">{t('hours.noZone')}</span> },
                    ]}
                  />
                ) : (
                  <p className="m-0"><Chip tone="late">{t('hours.notSet')}</Chip></p>
                )}
                {b.since ? <p className="m-0 text-[12.5px] text-muted">{t('hours.since', { date: dateText(b.since, locale) })}</p> : null}
                {notes.map((n) => <p key={n} className="m-0 text-[12.5px] text-late">{n}</p>)}
              </Card>
            </li>
          );
        })}
      </ul>
      <ClosedCard board={closed} locale={locale} t={t} />
      <Card title={t('hours.how')} titleId="how">
        <ol className="m-0 flex list-decimal flex-col gap-1.5 ps-5 text-muted">
          {(['how1', 'how2', 'how3', 'how4', 'how5'] as const).map((k) => <li key={k}>{t(`hours.${k}`)}</li>)}
        </ol>
      </Card>
    </>
  );
}

/** The holidays and other days the shop said it is closed, and the next ones it hasn't. */
function ClosedCard({ board, locale, t }: TabProps & { board: ClosedBoard }) {
  const branch = (id: string | null) => { const b = board.branches.find((x) => x.id === id); return b ? localName(locale, b.nameAr, b.nameEn) : null; };
  return (
    <Card title={t('closed.title')} titleId="closed" actions={<ButtonLink href="/people/closed/new" size="sm" prefetch={false}><Icon name="plus" size={15} />{t('closed.new')}</ButtonLink>}>
      <p className="m-0 text-muted">{t('closed.lead')}</p>
      {board.closed.length ? (
        <ul className="m-0 flex list-none flex-col p-0">
          {board.closed.map((c) => (
            <li key={c.id} className="flex flex-wrap items-center gap-x-3 gap-y-1 border-b border-line py-2 last:border-b-0">
              <span className="min-w-0 flex-1">
                {t(`closed.kinds.${c.kind}`)}
                <small className="block text-[12.5px] text-muted">{[closedText(c, locale), t('days', { count: daysBetween(c.fromDay, c.toDay) + 1 }), ...(c.branchId ? [branch(c.branchId) ?? '—'] : board.branches.length > 1 ? [t('closed.every')] : [])].join(' · ')}</small>
              </span>
              <ActionForm action={removeClosedAction.bind(null, c.id)} className="flex flex-col items-end gap-2">
                <FormMessage />
                <SubmitButton variant="quiet" size="sm" label={t('closed.undoOf', { why: t(`closed.kinds.${c.kind}`), days: closedText(c, locale) })}>{t('closed.undo')}</SubmitButton>
              </ActionForm>
            </li>
          ))}
        </ul>
      ) : null}
      {board.next.length ? (
        <div className="flex flex-col gap-2">
          <h3 className="m-0 text-[13px] font-bold">{t('closed.next')}</h3>
          <ul className="m-0 flex list-none flex-wrap gap-2 p-0">
            {board.next.map((c) => (
              <li key={c.fromDay}>
                <ButtonLink href={closedHref(c)} size="sm" prefetch={false}>{t(`closed.kinds.${c.kind}`)}: {closedText(c, locale)}</ButtonLink>
              </li>
            ))}
          </ul>
        </div>
      ) : null}
    </Card>
  );
}
