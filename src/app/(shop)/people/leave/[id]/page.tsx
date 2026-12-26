import type { Metadata } from 'next';
import { getLocale, getTranslations } from 'next-intl/server';
import { notFound } from 'next/navigation';
import { ActionForm, FormMessage } from '@/components/forms/ActionForm';
import { SubmitButton, TextField } from '@/components/forms/fields';
import { Dates } from '@/components/modules/team/LeaveTab';
import { nameOf } from '@/components/modules/team/text';
import { BackLink } from '@/components/ui/BackLink';
import { Card } from '@/components/ui/Card';
import { PageHeader } from '@/components/ui/PageHeader';
import { runsPeople } from '@/domain/modules/team/access';
import { leavePage } from '@/server/modules/team/leave';
import { requireModule } from '@/server/viewer';
import { changeLeaveAction, decideLeaveAction } from '../../actions';

export async function generateMetadata(): Promise<Metadata> {
  return { title: (await getTranslations('people'))('leave.changeTitle') };
}

/** Leave that was agreed to: they came back early, stayed longer, or never went. */
export default async function LeavePage({ params }: { params: Promise<{ id: string }> }) {
  const viewer = await requireModule('team');
  if (!runsPeople(viewer.role)) notFound();
  const [leave, locale, t] = await Promise.all([leavePage(viewer, (await params).id), getLocale(), getTranslations('people')]);
  if (!leave) notFound();
  return (
    <>
      <BackLink href="/people?tab=leave" label={t('tabs.leave')} />
      <PageHeader title={t('leave.changeTitle')} subtitle={nameOf(leave, locale)} />
      <div className="grid items-start gap-4 wide:grid-cols-2">
        <Card title={t('leave.last')} titleId="last">
          <p className="m-0"><Dates leave={leave} locale={locale} t={t} /></p>
          <ActionForm action={changeLeaveAction.bind(null, leave.id)} className="flex flex-col gap-4">
            <TextField name="to" label={t('leave.lastDay')} hint={t('leave.lastHint')} type="date" defaultValue={leave.toDay} min={leave.fromDay} className="max-w-[320px]" />
            {leave.kind === 'unpaid' ? <p className="m-0 text-[12.5px] text-muted">{t('leave.changePay')}</p> : null}
            <FormMessage />
            <SubmitButton className="self-start">{t('leave.changeSave')}</SubmitButton>
          </ActionForm>
        </Card>
        <Card title={t('leave.never')} titleId="never">
          <ActionForm action={decideLeaveAction.bind(null, leave.id, 'cancelled')} className="flex flex-col gap-3">
            <p className="m-0 text-muted">{t('leave.cancelWhat')}</p>
            <FormMessage />
            <SubmitButton variant="danger" className="self-start" label={t('leave.cancelOf', { name: nameOf(leave, locale) })}>{t('leave.cancel')}</SubmitButton>
          </ActionForm>
        </Card>
      </div>
    </>
  );
}
