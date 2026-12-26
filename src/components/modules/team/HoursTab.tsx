import { ButtonLink } from '@/components/ui/Button';
import { Card, DefinitionList } from '@/components/ui/Card';
import { Chip } from '@/components/ui/Chip';
import { addDays } from '@/domain/calendar';
import { hoursNotes, minutesIn } from '@/domain/modules/team/hours';
import { formatMetres, formatWeekday } from '@/i18n/format';
import { isolate, localName } from '@/i18n/text';
import type { PlaceRow } from '@/server/modules/team/places';
import { periodsText, spanText, type TabProps } from './text';

/** A Sunday: day n of the week is n days after it. */
export const A_SUNDAY = '2026-01-04';

/** Each branch's hours, days off and zone; then how checking in from a phone works, and what it can't do. */
export function HoursTab({ places, locale, t }: TabProps & { places: PlaceRow[] }) {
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
                {notes.map((n) => <p key={n} className="m-0 text-[12.5px] text-late">{n}</p>)}
              </Card>
            </li>
          );
        })}
      </ul>
      <Card title={t('hours.how')} titleId="how">
        <ol className="m-0 flex list-decimal flex-col gap-1.5 ps-5 text-muted">
          {(['how1', 'how2', 'how3', 'how4', 'how5'] as const).map((k) => <li key={k}>{t(`hours.${k}`)}</li>)}
        </ol>
      </Card>
    </>
  );
}
