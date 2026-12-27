import type { Metadata } from 'next';
import { getLocale, getTranslations } from 'next-intl/server';
import { notFound } from 'next/navigation';
import { nameOf } from '@/components/modules/team/text';
import { BackLink } from '@/components/ui/BackLink';
import { buttonClass } from '@/components/ui/Button';
import { Card, DefinitionList } from '@/components/ui/Card';
import { INPUT } from '@/components/forms/CellField';
import { Note } from '@/components/ui/Note';
import { PageHeader } from '@/components/ui/PageHeader';
import { isDay } from '@/domain/calendar';
import { runsPeople } from '@/domain/modules/team/access';
import { MONTH_DAYS } from '@/domain/modules/team/pay';
import { isLeaving, LEAVING, serviceAward } from '@/domain/modules/team/service';
import { formatMoney, signedMoney } from '@/i18n/format';
import { personPage } from '@/server/modules/team/files';
import { leaveLeftOf } from '@/server/modules/team/load';
import { requireModule } from '@/server/viewer';

export async function generateMetadata(): Promise<Metadata> {
  return { title: (await getTranslations('people'))('settle.title') };
}

/** What somebody would be due on leaving: an estimate for a specialist to check. Nothing is saved, so the day and the reason are in the address. */
export default async function SettlePage({ params, searchParams }: { params: Promise<{ id: string }>; searchParams: Promise<Partial<Record<'why' | 'day', string | string[]>>> }) {
  const viewer = await requireModule('team');
  if (!runsPeople(viewer.role)) notFound();
  const [person, search, locale, t] = await Promise.all([personPage(viewer, (await params).id), searchParams, getLocale(), getTranslations('people')]);
  if (!person?.file) notFound();
  const { file, today, service } = person, joined = file.joinedOn, money = (n: number) => formatMoney(n, locale);
  const why = isLeaving(search.why) ? search.why : 'ended', typed = typeof search.day === 'string' && isDay(search.day) ? search.day : null, day = typed && joined && typed >= joined ? typed : (file.leftOn ?? today);
  const award = joined && service ? serviceAward(service.wage, joined, day, why) : null;
  // What is left on the last day chosen: until then it grows, and leave after it isn't taken.
  const leaveDays = Math.max(0, leaveLeftOf({ ...person, file }, person.leaves, day, true) ?? 0), leave = service ? Math.round((service.wage / MONTH_DAYS) * leaveDays) : 0;
  return (
    <>
      <BackLink href={`/people/${person.id}`} label={nameOf(person, locale)} />
      <PageHeader title={t('settle.title')} subtitle={nameOf(person, locale)} />
      {!award || !service ? (
        <Card><p className="m-0 text-muted">{t('settle.noJoined')}</p></Card>
      ) : (
        <div className="grid items-start gap-4 wide:grid-cols-2">
          <Card>
            <form className="flex flex-col gap-4">
              <fieldset className="m-0 flex flex-col gap-2 border-0 p-0">
                <legend className="mb-1 p-0 text-xs font-semibold text-muted">{t('settle.why')}</legend>
                {LEAVING.map((w) => (
                  <label key={w} className="flex min-h-9 cursor-pointer items-center gap-2.5 max-wide:min-h-11">
                    <input type="radio" name="why" value={w} defaultChecked={w === why} className="size-4 flex-none accent-[var(--ink)]" />
                    {t(`settle.${w}`)}
                  </label>
                ))}
              </fieldset>
              <label className="flex max-w-[220px] flex-col gap-1 text-xs font-semibold text-muted">
                {t('settle.day')}
                <input type="date" name="day" defaultValue={day} min={joined ?? undefined} className={INPUT} />
              </label>
              <button type="submit" className={buttonClass('secondary', 'md', 'self-start')}>{t('settle.show')}</button>
            </form>
          </Card>
          <Card>
            <DefinitionList
              items={[
                { key: 'years', term: t('settle.years'), value: t('settle.yearsOf', { years: award.years.toFixed(1) }) },
                { key: 'wage', term: <>{t('settle.wage')}{file.pay === 'piece' ? <small className="block">{t('settle.wagePiece')}</small> : null}</>, value: money(service.wage) },
                { key: 'full', term: t('settle.full'), value: money(award.full) },
                { key: 'share', term: t(`settle.share.${award.share}`), value: money(award.award) },
                { key: 'leave', term: t('settle.leave', { days: t('days', { count: leaveDays }) }), value: money(leave) },
                ...(person.advanceLeft > 0 ? [{ key: 'advance', term: t('settle.advance'), value: signedMoney(-person.advanceLeft, locale) }] : []),
                { key: 'total', term: <b className="text-ink">{t('settle.total')}</b>, value: money(award.award + leave - Math.max(0, person.advanceLeft)) },
              ]}
            />
            <Note tone="info">{t('settle.note')}</Note>
            <p className="m-0 text-[12.5px] text-muted">{t('settle.last')}</p>
          </Card>
        </div>
      )}
    </>
  );
}
