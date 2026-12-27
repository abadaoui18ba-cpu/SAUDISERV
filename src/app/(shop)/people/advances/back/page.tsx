import type { Metadata } from 'next';
import { getLocale, getTranslations } from 'next-intl/server';
import { notFound } from 'next/navigation';
import { ActionForm, FormMessage } from '@/components/forms/ActionForm';
import { SubmitButton, TextField } from '@/components/forms/fields';
import { SourceFields } from '@/components/forms/SourceFields';
import { nameOf } from '@/components/modules/team/text';
import { BackLink } from '@/components/ui/BackLink';
import { Card } from '@/components/ui/Card';
import { PageHeader } from '@/components/ui/PageHeader';
import { runsPeople } from '@/domain/modules/team/access';
import { formatMoney } from '@/i18n/format';
import { isolate } from '@/i18n/text';
import { advancesBoard } from '@/server/modules/team/advances';
import { requireModule } from '@/server/viewer';
import { advanceBackAction } from '../../actions';

export async function generateMetadata(): Promise<Metadata> {
  return { title: (await getTranslations('people'))('advances.back') };
}

/** Somebody paid back some of their advance outside the month's pay. */
export default async function AdvanceBackPage({ searchParams }: { searchParams: Promise<{ person?: string | string[] }> }) {
  const viewer = await requireModule('team');
  if (!runsPeople(viewer.role)) notFound();
  const [board, search, locale, t] = await Promise.all([advancesBoard(viewer), searchParams, getLocale(), getTranslations('people')]);
  const person = board.people.find((p) => p.id === search.person && p.rest > 0);
  if (!person) notFound();
  return (
    <>
      <BackLink href="/people?tab=leave" label={t('tabs.leave')} />
      <PageHeader title={t('advances.backTitle', { name: nameOf(person, locale) })} subtitle={t('advances.backLeft', { rest: isolate(formatMoney(person.rest, locale)) })} />
      <Card className="max-w-[560px]">
        <ActionForm action={advanceBackAction.bind(null, person.id)} className="flex flex-col gap-4">
          <TextField name="amount" label={t('advances.amount')} inputMode="decimal" dir="ltr" autoComplete="off" maxLength={14} />
          <SourceFields drawers={board.drawers} today={board.today} back first={board.drawers[0] ? `drawer:${board.drawers[0].id}` : 'cash'} />
          <FormMessage />
          <SubmitButton className="self-start">{t('advances.backSave')}</SubmitButton>
        </ActionForm>
      </Card>
    </>
  );
}
