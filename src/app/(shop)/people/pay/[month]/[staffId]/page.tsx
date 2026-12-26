import type { Metadata } from 'next';
import { getLocale, getTranslations } from 'next-intl/server';
import { notFound } from 'next/navigation';
import { ActionForm, FormMessage } from '@/components/forms/ActionForm';
import { CheckboxField, SubmitButton, TextField } from '@/components/forms/fields';
import { SlipLines } from '@/components/modules/team/SlipLines';
import { monthText, nameOf, spanText } from '@/components/modules/team/text';
import { BackLink } from '@/components/ui/BackLink';
import { Card } from '@/components/ui/Card';
import { PageHeader } from '@/components/ui/PageHeader';
import { runsPeople } from '@/domain/modules/team/access';
import { formatDayMonth } from '@/i18n/format';
import { payMonth, WHY_MAX } from '@/server/modules/team/pay';
import { requireModule } from '@/server/viewer';
import { adjustAction } from '../../../actions';

export async function generateMetadata(): Promise<Metadata> {
  return { title: (await getTranslations('people'))('pay.change') };
}

/** Somebody's pay for a month, changed before it is agreed to: absence, overtime, something added or taken off. */
export default async function AdjustPage({ params }: { params: Promise<{ month: string; staffId: string }> }) {
  const viewer = await requireModule('team');
  if (!runsPeople(viewer.role)) notFound();
  const { month, staffId } = await params;
  const [pay, locale, t] = await Promise.all([payMonth(viewer, month), getLocale(), getTranslations('people')]);
  const line = pay?.draft?.lines.find((l) => l.staffId === staffId);
  if (!line) notFound();
  const absent = line.said.absent, listed = absent.slice(0, 10).map((d) => formatDayMonth(d, locale)).join(locale === 'en' ? ', ' : '، ') + (absent.length > 10 ? '…' : '');
  const a = line.adjust, money = { inputMode: 'decimal', dir: 'ltr', autoComplete: 'off', maxLength: 12 } as const;
  return (
    <>
      <BackLink href={`/people?tab=pay&month=${month}`} label={t('tabs.pay')} />
      <PageHeader title={t('adjust.title', { name: nameOf(line, locale), month: monthText(month, locale) })} />
      <div className="grid items-start gap-4 wide:grid-cols-[minmax(0,3fr)_minmax(0,2fr)]">
        <Card>
          <ActionForm action={adjustAction.bind(null, staffId, month)} className="flex flex-col gap-4">
            <div className="grid gap-4 wide:grid-cols-2">
              <TextField name="absentDays" label={t('adjust.absentDays')} hint={t('adjust.absentHint', { days: `${t('days', { count: absent.length })}${listed ? ` (${listed})` : ''}` })} defaultValue={a.absentDays === null ? '' : String(a.absentDays)} inputMode="numeric" dir="ltr" autoComplete="off" maxLength={2} />
              {line.kind === 'month' ? <TextField name="overtimeHours" label={t('adjust.overtime')} hint={t('adjust.overtimeHint', { time: spanText(t, line.said.overtimeMinutes) })} defaultValue={a.overtimeMinutes === null ? '' : String(Math.round((a.overtimeMinutes / 60) * 100) / 100)} {...money} maxLength={6} /> : null}
            </div>
            <div className="grid gap-4 wide:grid-cols-[180px_minmax(0,1fr)]">
              <TextField name="added" label={t('adjust.added')} defaultValue={a.added ? String(a.added / 100) : ''} {...money} />
              <TextField name="addedWhy" label={t('adjust.addedWhy')} hint={t('adjust.addedHint')} defaultValue={a.addedWhy} maxLength={WHY_MAX} />
            </div>
            <div className="grid gap-4 wide:grid-cols-[180px_minmax(0,1fr)]">
              <TextField name="taken" label={t('adjust.taken')} defaultValue={a.taken ? String(a.taken / 100) : ''} {...money} />
              <TextField name="takenWhy" label={t('adjust.takenWhy')} hint={t('adjust.takenHint')} defaultValue={a.takenWhy} maxLength={WHY_MAX} />
            </div>
            {line.advanceLeft > 0 ? <CheckboxField name="noInstalment" label={t('adjust.noInstalment')} defaultChecked={a.noInstalment} /> : null}
            <FormMessage />
            <SubmitButton className="self-start">{t('adjust.save')}</SubmitButton>
          </ActionForm>
        </Card>
        <Card title={t('adjust.now')} titleId="now">
          <SlipLines slip={{ ...line, addedWhy: a.addedWhy, takenWhy: a.takenWhy }} locale={locale} t={t} />
        </Card>
      </div>
    </>
  );
}
