import type { getTranslations } from 'next-intl/server';
import type { ComponentProps, ReactNode } from 'react';
import { Avatar } from '@/components/ui/Avatar';
import { Chip, type ChipTone } from '@/components/ui/Chip';
import { type Day, daysBetween, firstOf, type Month, riyadhTime } from '@/domain/calendar';
import type { DayRecord, DayState } from '@/domain/modules/team/attendance';
import type { Period } from '@/domain/modules/team/hours';
import type { PaperState } from '@/domain/modules/team/papers';
import { formatDate, formatMonth } from '@/i18n/format';
import { isolate, localName, ltr } from '@/i18n/text';

export type PeopleT = Awaited<ReturnType<typeof getTranslations<'people'>>>;

/** What a tab of People's page gets. */
export interface TabProps {
  locale: string;
  t: PeopleT;
}

export const LINK = 'text-inherit underline decoration-line underline-offset-[3px] hover:decoration-ink';

/**
 * To the page where a branch's place is set: a plain link, never next/link. A browser keeps the
 * Permissions-Policy of the page it loaded last, and only that page's own lets it say where it is
 * (`WHERE` in next.config.ts).
 */
export function PlaceLink({ branchId, children, ...rest }: Omit<ComponentProps<'a'>, 'href'> & { branchId: string }) {
  return (
    <a href={`/people/places/${branchId}`} {...rest}>
      {children}
    </a>
  );
}

type Named = { nameAr: string; nameEn: string | null };

export const nameOf = (x: Named, locale: string): string => isolate(localName(locale, x.nameAr, x.nameEn));

/** A person at the head of a row: their initials, their name and what they do. */
export function Who({ person, locale, role, href }: { person: Named; locale: string; role?: ReactNode; href?: ReactNode }) {
  return (
    <span className="flex min-w-0 items-center gap-2.5">
      <Avatar name={localName(locale, person.nameAr, person.nameEn)} />
      <span className="min-w-0">
        {href ?? <bdi className="font-semibold">{localName(locale, person.nameAr, person.nameEn)}</bdi>}
        {role ? <span className="block text-[12.5px] font-normal text-muted">{role}</span> : null}
      </span>
    </span>
  );
}

const STATE_TONE: Record<DayState, ChipTone> = { present: 'good', late: 'late', absent: 'bad', missing: 'bad', waiting: 'idle', off: 'idle', leave: 'info', none: 'idle' };

/** How somebody's day stands. Once they went home, that. `unbegun`: they haven't checked in even once yet, so nothing is asked of them. */
export function StateChip({ record, unbegun = false, t }: { record: DayRecord; unbegun?: boolean; t: PeopleT }) {
  const gone = (record.state === 'present' || record.state === 'late') && record.outAt !== null;
  if (unbegun && record.state === 'none') return <Chip>{t('states.unbegun')}</Chip>;
  return (
    <span className="inline-flex flex-wrap gap-1">
      {record.state === 'late' || !gone ? <Chip tone={STATE_TONE[record.state]}>{t(`states.${record.state}`)}</Chip> : null}
      {gone ? <Chip>{t('states.out')}</Chip> : null}
    </span>
  );
}

/** "1 h 20 min", or the minutes alone under an hour. */
export function spanText(t: PeopleT, minutes: number): string {
  const h = Math.floor(minutes / 60), m = minutes % 60;
  return h ? (m ? t('hoursOf', { h, m }) : t('hoursOnly', { count: h })) : t('minutes', { count: m });
}

export const periodsText = (periods: readonly Period[]): string => periods.map((p) => ltr(`${p.from}–${p.to}`)).join(' · ');

/** A day in full, with its year. */
export const dateText = (day: Day, locale: string): string => formatDate(new Date(`${day}T12:00:00Z`), locale);

export const timeOf = (at: Date): string => ltr(riyadhTime(at));

export const monthText = (month: Month, locale: string): string => formatMonth(firstOf(month), locale);

/** "9.75%" from hundredths of a percent. */
export const percentText = (rate: number): string => ltr(`${rate / 100}%`);

/** Where a paper stands: ended so many days ago, or ending in so many. */
export function PaperChip({ endsOn, state, today, t }: { endsOn: Day; state: PaperState; today: Day; t: PeopleT }) {
  const days = daysBetween(today, endsOn);
  return (
    <Chip tone={state === 'ended' ? 'bad' : state === 'soon' ? 'late' : state === 'near' ? 'info' : 'idle'}>
      {days === 0 ? t('papersTab.today') : t(days < 0 ? 'papersTab.ended' : 'papersTab.endsIn', { days: t('days', { count: Math.abs(days) }) })}
    </Chip>
  );
}

const CELL: Record<DayState, string> = { present: 'bg-good', late: 'bg-late', absent: 'bg-bad', missing: 'bg-bad', leave: 'bg-info', off: 'bg-idle-bg', waiting: 'bg-idle-bg', none: 'bg-idle-bg opacity-50' };

/** The month so far, a small square a day: the words under it say the same. */
export function MonthGrid({ days, t }: { days: readonly DayRecord[]; t: PeopleT }) {
  const count = (...states: DayState[]) => days.filter((d) => states.includes(d.state)).length;
  const said = t('list.legend', { present: count('present', 'late'), late: count('late'), absent: count('absent') });
  return (
    <span className="flex min-w-0 flex-col gap-1">
      <span aria-hidden className="flex max-w-[260px] flex-wrap gap-[3px]">
        {days.map((d) => (
          <i key={d.day} className={`size-[9px] rounded-[2px] ${CELL[d.state]}`} />
        ))}
      </span>
      <small className="text-[12.5px] text-muted">{said}</small>
    </span>
  );
}
