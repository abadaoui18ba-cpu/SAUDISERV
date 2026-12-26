import type { Metadata } from 'next';
import { getLocale, getTranslations } from 'next-intl/server';
import { notFound } from 'next/navigation';
import { ActionForm, FormMessage } from '@/components/forms/ActionForm';
import { RadioCards, SelectField, SubmitButton, TextField } from '@/components/forms/fields';
import { nameOf } from '@/components/modules/team/text';
import { BackLink } from '@/components/ui/BackLink';
import { ButtonLink } from '@/components/ui/Button';
import { Card } from '@/components/ui/Card';
import { PageHeader } from '@/components/ui/PageHeader';
import { runsPeople } from '@/domain/modules/team/access';
import { LEAVE_KINDS } from '@/domain/modules/team/leave';
import { leaveBoard } from '@/server/modules/team/leave';
import { requireModule } from '@/server/viewer';
import { leaveAction } from '../../actions';

export async function generateMetadata(): Promise<Metadata> {
  return { title: (await getTranslations('people'))('leave.new') };
}

/** Leave that the owner agreed to face to face, or somebody's sick days, put in by hand. */
export default async function NewLeavePage({ searchParams }: { searchParams: Promise<{ person?: string | string[] }> }) {
  const viewer = await requireModule('team');
  if (!runsPeople(viewer.role)) notFound();
  const [board, search, locale, t] = await Promise.all([leaveBoard(viewer), searchParams, getLocale(), getTranslations('people')]);
  const first = board.people.find((p) => p.id === search.person)?.id;
  return (
    <>
      <BackLink href="/people?tab=leave" label={t('tabs.leave')} />
      <PageHeader title={t('leave.new')} />
      {board.people.length ? (
        <Card className="max-w-[720px]">
          <ActionForm action={leaveAction} className="flex flex-col gap-4">
            <SelectField name="person" label={t('leave.person')} options={board.people.map((p) => ({ value: p.id, label: p.rest === null ? nameOf(p, locale) : `${nameOf(p, locale)} (${t('leave.balance', { days: t('days', { count: p.rest }) })})` }))} defaultValue={first} />
            <RadioCards name="kind" legend={t('leave.kind')} defaultValue="annual" options={LEAVE_KINDS.map((k) => ({ value: k, label: t(`leave.kinds.${k}`), hint: t(`leave.kinds.${k}Hint`) }))} />
            <div className="grid gap-4 wide:grid-cols-2">
              <TextField name="from" label={t('leave.from')} type="date" />
              <TextField name="to" label={t('leave.to')} type="date" />
            </div>
            <FormMessage />
            <SubmitButton className="self-start">{t('leave.save')}</SubmitButton>
          </ActionForm>
        </Card>
      ) : (
        <Card><p className="m-0 text-muted">{t('start.body')}</p><ButtonLink href="/people?tab=people" className="self-start">{t('start.fill')}</ButtonLink></Card>
      )}
    </>
  );
}
