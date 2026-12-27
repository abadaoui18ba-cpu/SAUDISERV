import type { Metadata } from 'next';
import { getTranslations } from 'next-intl/server';
import { notFound } from 'next/navigation';
import { ActionForm } from '@/components/forms/ActionForm';
import { CheckboxField, RadioCards, SubmitButton, TextField } from '@/components/forms/fields';
import { BackLink } from '@/components/ui/BackLink';
import { ButtonLink } from '@/components/ui/Button';
import { Card } from '@/components/ui/Card';
import { PageHeader } from '@/components/ui/PageHeader';
import { addDays, riyadhDay } from '@/domain/calendar';
import { sendsReach } from '@/domain/modules/reach/access';
import { OCCASION_AHEAD_DAYS, OCCASION_NOTE_MAX, OCCASIONS } from '@/domain/modules/reach/groups';
import { isolate } from '@/i18n/text';
import { occasionFor } from '@/server/modules/reach/occasions';
import { requireModule } from '@/server/viewer';
import { addOccasionAction } from '../../actions';

export async function generateMetadata(): Promise<Metadata> {
  return { title: (await getTranslations('reach'))('occasion.title') };
}

/** A day a customer's family needs thobes by, written down while they are at the counter (decision 478). */
export default async function NewOccasionPage({ searchParams }: { searchParams: Promise<{ customer?: string | string[] }> }) {
  const viewer = await requireModule('reach');
  if (!sendsReach(viewer.role)) notFound();
  const [search, t] = await Promise.all([searchParams, getTranslations('reach')]);
  const customer = await occasionFor(viewer, typeof search.customer === 'string' ? search.customer : ''), today = riyadhDay(new Date());
  if (!customer) notFound();
  return (
    <>
      <BackLink href={`/customers/${customer.id}`} label={isolate(customer.name)} />
      <PageHeader title={t('occasion.title')} subtitle={isolate(customer.name)} />
      <Card className="max-w-[720px]">
        <ActionForm action={addOccasionAction.bind(null, customer.id)} className="flex flex-col gap-4">
          <RadioCards name="kind" legend={t('occasion.kind')} defaultValue="wedding" options={OCCASIONS.map((k) => ({ value: k, label: t(`occasion.kinds.${k}`) }))} />
          <div className="grid items-start gap-3 wide:grid-cols-2">
            <TextField name="day" type="date" label={t('occasion.day')} min={addDays(today, 1)} max={addDays(today, OCCASION_AHEAD_DAYS)} />
            <TextField name="pieces" label={t('occasion.pieces')} hint={t('occasion.piecesHint')} inputMode="numeric" autoComplete="off" />
          </div>
          <TextField name="note" label={t('occasion.note')} hint={t('occasion.noteHint')} optional maxLength={OCCASION_NOTE_MAX} dir="auto" autoComplete="off" />
          {customer.reachable ? <CheckboxField name="remind" label={t('occasion.remind')} hint={t('occasion.remindHint')} /> : <p className="m-0 text-[12.5px] text-muted">{t('occasion.unreachable')}</p>}
          <div className="flex flex-wrap items-center gap-3">
            <SubmitButton>{t('occasion.save')}</SubmitButton>
            <ButtonLink href={`/customers/${customer.id}`}>{t('occasion.cancel')}</ButtonLink>
          </div>
        </ActionForm>
      </Card>
    </>
  );
}
