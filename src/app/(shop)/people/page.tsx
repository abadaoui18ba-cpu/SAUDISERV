import type { Metadata } from 'next';
import { getLocale, getTranslations } from 'next-intl/server';
import Link from 'next/link';
import { notFound } from 'next/navigation';
import type { ReactNode } from 'react';
import { HoursTab } from '@/components/modules/team/HoursTab';
import { LeaveTab } from '@/components/modules/team/LeaveTab';
import { LineTab } from '@/components/modules/team/LineTab';
import { PapersTab } from '@/components/modules/team/PapersTab';
import { PayTab } from '@/components/modules/team/PayTab';
import { PeopleTab } from '@/components/modules/team/PeopleTab';
import { TodayTab } from '@/components/modules/team/TodayTab';
import { ButtonLink } from '@/components/ui/Button';
import { Card } from '@/components/ui/Card';
import { Note } from '@/components/ui/Note';
import { PageHeader } from '@/components/ui/PageHeader';
import { SegLinks } from '@/components/ui/SegLinks';
import { runsPeople } from '@/domain/modules/team/access';
import { formatMoney } from '@/i18n/format';
import { isolate } from '@/i18n/text';
import { advancesBoard } from '@/server/modules/team/advances';
import { dayBoard } from '@/server/modules/team/attendance';
import { closedBoard } from '@/server/modules/team/closures';
import { papersBoard, peopleList } from '@/server/modules/team/files';
import { leaveBoard } from '@/server/modules/team/leave';
import { lineBoard } from '@/server/modules/team/line';
import { payMonth } from '@/server/modules/team/pay';
import { listPlaces } from '@/server/modules/team/places';
import { requireModule } from '@/server/viewer';

export async function generateMetadata(): Promise<Metadata> {
  return { title: (await getTranslations('people'))('title') };
}

const TABS = ['today', 'people', 'pay', 'leave', 'papers', 'hours', 'line'] as const;
type Search = Partial<Record<'tab' | 'day' | 'month' | 'done' | 'amount' | 'count', string | string[]>>;

/** People and pay: who is at work, their files, the month's pay, leave and advances, papers, each branch's hours and zone, and the workshop's line. */
export default async function PeoplePage({ searchParams }: { searchParams: Promise<Search> }) {
  const viewer = await requireModule('team');
  if (!runsPeople(viewer.role)) notFound();
  const [search, locale, t] = await Promise.all([searchParams, getLocale(), getTranslations('people')]);
  const tab = search.tab === undefined ? 'today' : TABS.find((x) => x === search.tab);
  if (!tab) notFound();
  const one = (name: keyof Search) => (typeof search[name] === 'string' ? search[name] : null), at = { locale, t };
  let body: ReactNode;
  switch (tab) {
    case 'today': {
      const board = await dayBoard(viewer, one('day'));
      body = board.branches.length || !board.unfiled ? (
        <>
          {board.unfiled ? <Unfiled count={board.unfiled} t={t} /> : null}
          <TodayTab {...at} board={board} />
        </>
      ) : <Start t={t} />;
      break;
    }
    case 'people': {
      const { people, today } = await peopleList(viewer);
      body = people.length ? <PeopleTab {...at} people={people} today={today} /> : <Nobody t={t} />;
      break;
    }
    case 'pay': {
      const pay = await payMonth(viewer, one('month'));
      if (!pay) notFound();
      body = <PayTab {...at} pay={pay} />;
      break;
    }
    case 'leave':
      body = <LeaveTab {...at} leave={await leaveBoard(viewer)} advances={await advancesBoard(viewer)} />;
      break;
    case 'papers':
      body = <PapersTab {...at} board={await papersBoard(viewer)} />;
      break;
    case 'hours':
      body = <HoursTab {...at} places={await listPlaces(viewer)} closed={await closedBoard(viewer)} />;
      break;
    default:
      body = <LineTab {...at} board={await lineBoard(viewer)} />;
  }
  const done = doneText(t, one('done'), one('amount'), one('count'), locale);
  return (
    <>
      <PageHeader title={t('title')} subtitle={t('lead')} />
      <SegLinks label={t('tabs.label')} items={TABS.map((x) => ({ key: x, href: x === 'today' ? '/people' : `/people?tab=${x}`, current: x === tab, label: t(`tabs.${x}`) }))} />
      {done ? (
        <Note tone="good" icon="check">
          <span role="status">{done}</span>
        </Note>
      ) : null}
      {body}
    </>
  );
}

type PeopleT = Awaited<ReturnType<typeof getTranslations<'people'>>>;

/** What a form that is gone has left to say. */
function doneText(t: PeopleT, done: string | null, amount: string | null, count: string | null, locale: string): string | null {
  const money = isolate(formatMoney(/^\d{1,12}$/.test(amount ?? '') ? Number(amount) : 0, locale));
  switch (done) {
    case 'marked': return t('today.marked');
    case 'placeSaved': return t('hours.saved');
    case 'closedSaved': return t('closed.saved');
    case 'closedUndone': return t('closed.undone');
    case 'leaveSaved': return t('leave.saved');
    case 'leaveChanged': return t('leave.changed');
    case 'leave.agreed': case 'leave.refused': case 'leave.cancelled': return t(`leave.done.${done.slice(6) as 'agreed' | 'refused' | 'cancelled'}`);
    case 'advanceSaved': return t('advances.saved', { amount: money });
    case 'backSaved': return t('advances.backSaved', { amount: money });
    case 'advanceUndone': return t('advances.undone');
    case 'askRefused': return t('advances.refused');
    case 'adjusted': return t('adjust.saved');
    case 'undone': return t('pay.undone');
    case 'wageUndone': return t('pay.wageUndone');
    case 'paid': return t('pay.recorded', { count: /^\d{1,4}$/.test(count ?? '') ? Number(count) : 1, amount: money });
    default: return null;
  }
}

/** Some of the team have no file yet: their pay and attendance aren't counted. */
function Unfiled({ count, t }: { count: number; t: PeopleT }) {
  return (
    <Note>
      {t('start.unfiled', { count })}{' '}
      <Link href="/people?tab=people" className="text-inherit underline underline-offset-[3px]">{t('start.fill')}</Link>
    </Note>
  );
}

/** Nobody has a file: where to begin. */
function Start({ t }: { t: PeopleT }) {
  return (
    <Card title={t('start.title')} titleId="start">
      <p className="m-0 max-w-[62ch] text-muted">{t('start.body')}</p>
      <div className="flex flex-wrap gap-2">
        <ButtonLink href="/people?tab=people" variant="primary">{t('start.fill')}</ButtonLink>
        <ButtonLink href="/people?tab=hours">{t('today.setHours')}</ButtonLink>
      </div>
    </Card>
  );
}

function Nobody({ t }: { t: PeopleT }) {
  return (
    <Card title={t('start.title')} titleId="start">
      <p className="m-0 max-w-[62ch] text-muted">{t('start.nobody')}</p>
      <ButtonLink href="/settings/team" variant="primary" className="self-start">{t('start.addPeople')}</ButtonLink>
    </Card>
  );
}
