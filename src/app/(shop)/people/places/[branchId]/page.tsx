import type { Metadata } from 'next';
import { getLocale, getTranslations } from 'next-intl/server';
import { notFound } from 'next/navigation';
import { ActionForm, FormMessage } from '@/components/forms/ActionForm';
import { CheckboxField, SubmitButton, TextField } from '@/components/forms/fields';
import { A_SUNDAY } from '@/components/modules/team/HoursTab';
import { SpotField } from '@/components/modules/team/SpotField';
import { BackLink } from '@/components/ui/BackLink';
import { Card } from '@/components/ui/Card';
import { PageHeader } from '@/components/ui/PageHeader';
import { addDays, riyadhDay, WEEK, type Weekday } from '@/domain/calendar';
import { runsPeople } from '@/domain/modules/team/access';
import { RADIUS_DEFAULT } from '@/domain/modules/team/attendance';
import { GRACE_DEFAULT, PERIODS_MAX, type Period } from '@/domain/modules/team/hours';
import { formatWeekday } from '@/i18n/format';
import { isolate, localName } from '@/i18n/text';
import { HAND_MAX_DAYS } from '@/server/modules/team/attendance';
import { listPlaces } from '@/server/modules/team/places';
import { requireModule } from '@/server/viewer';
import { savePlaceAction } from '../../actions';

export async function generateMetadata(): Promise<Metadata> {
  return { title: (await getTranslations('people'))('hours.set') };
}

/** What most men's tailors keep, filled in for the first time: the owner changes it to theirs. */
const USUAL: { ordinary: Period[]; ramadan: Period[]; off: Weekday[] } = {
  ordinary: [{ from: '08:00', to: '12:00' }, { from: '16:00', to: '20:00' }], ramadan: [{ from: '11:00', to: '15:00' }, { from: '21:00', to: '23:00' }], off: [5],
};

/** A branch's hours, its days off, and the zone that phones check in from. */
export default async function PlacePage({ params }: { params: Promise<{ branchId: string }> }) {
  const viewer = await requireModule('team');
  if (!runsPeople(viewer.role)) notFound();
  const [{ branchId }, places, locale, t] = await Promise.all([params, listPlaces(viewer), getLocale(), getTranslations('people')]);
  const branch = places.find((b) => b.branchId === branchId);
  if (!branch) notFound();
  const p = branch.place, today = riyadhDay(new Date()), name = isolate(localName(locale, branch.nameAr, branch.nameEn));
  const periods = (field: string, kept: readonly Period[]) =>
    Array.from({ length: PERIODS_MAX }, (_, i) => (
      <div key={i} className="grid grid-cols-2 gap-3">
        <TextField name={`${field}:${i}:from`} label={`${t('hours.period', { n: i + 1 })}: ${t('hours.from')}`} type="time" defaultValue={kept[i]?.from} />
        <TextField name={`${field}:${i}:to`} label={t('hours.to')} type="time" defaultValue={kept[i]?.to} />
      </div>
    ));
  return (
    <>
      <BackLink href="/people?tab=hours" label={t('tabs.hours')} />
      <PageHeader title={t('hours.title', { branch: name })} subtitle={t('hours.lead')} />
      <ActionForm action={savePlaceAction.bind(null, branchId)} className="flex flex-col gap-4">
        <Card title={t('hours.ordinary')} titleId="ordinary">
          <div className="grid gap-4 wide:grid-cols-2">{periods('hours', p?.periods ?? USUAL.ordinary)}</div>
          <p className="m-0 text-[12.5px] text-muted">{t('hours.secondHint')}</p>
          <fieldset className="m-0 border-0 p-0">
            <legend className="mb-2 p-0 text-xs font-semibold text-muted">{t('hours.offDays')}</legend>
            <div className="flex flex-wrap gap-x-5 gap-y-2">
              {WEEK.map((d) => <CheckboxField key={d} name={`off:${d}`} label={formatWeekday(addDays(A_SUNDAY, d), locale)} defaultChecked={(p?.offDays ?? USUAL.off).includes(d)} />)}
            </div>
          </fieldset>
          <TextField name="grace" label={t('hours.grace')} hint={t('hours.graceHint')} defaultValue={String(p?.grace ?? GRACE_DEFAULT)} inputMode="numeric" dir="ltr" autoComplete="off" maxLength={2} className="max-w-[220px]" />
        </Card>
        <Card title={t('hours.ramadan')} titleId="ramadan" className="group/ram">
          <CheckboxField name="hasRamadan" label={t('hours.ramadanOn')} hint={t('hours.ramadanHint')} defaultChecked={p ? p.ramadan !== null : true} />
          <div className="hidden gap-4 group-has-[[name=hasRamadan]:checked]/ram:grid wide:grid-cols-2">{periods('ramadan', p?.ramadan ?? USUAL.ramadan)}</div>
        </Card>
        <Card title={t('hours.zone')} titleId="zone">
          <SpotField spot={p?.spot ? `${p.spot.lat}, ${p.spot.lng}` : ''} />
          <TextField name="radius" label={t('hours.radius')} hint={t('hours.radiusHint')} defaultValue={String(p?.radius ?? RADIUS_DEFAULT)} inputMode="numeric" dir="ltr" autoComplete="off" maxLength={3} className="max-w-[320px]" />
        </Card>
        {p ? (
          <Card title={t('hours.start')} titleId="start">
            <TextField name="from" label={t('hours.startDay')} hint={t('hours.startHint')} type="date" defaultValue={today} min={addDays(today, -HAND_MAX_DAYS)} max={today} className="max-w-[420px]" />
          </Card>
        ) : null}
        <FormMessage />
        <SubmitButton className="self-start">{t('hours.save')}</SubmitButton>
      </ActionForm>
    </>
  );
}
