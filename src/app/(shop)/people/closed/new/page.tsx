import type { Metadata } from 'next';
import { getLocale, getTranslations } from 'next-intl/server';
import { notFound } from 'next/navigation';
import { ActionForm, FormMessage } from '@/components/forms/ActionForm';
import { RadioCards, SelectField, SubmitButton, TextField } from '@/components/forms/fields';
import { closedHref, closedText } from '@/components/modules/team/HoursTab';
import { BackLink } from '@/components/ui/BackLink';
import { ButtonLink } from '@/components/ui/Button';
import { Card } from '@/components/ui/Card';
import { PageHeader } from '@/components/ui/PageHeader';
import { isDay } from '@/domain/calendar';
import { runsPeople } from '@/domain/modules/team/access';
import { CLOSURES, isClosure } from '@/domain/modules/team/closures';
import { isolate, localName } from '@/i18n/text';
import { closedBoard } from '@/server/modules/team/closures';
import { requireModule } from '@/server/viewer';
import { closedAction } from '../../actions';

export async function generateMetadata(): Promise<Metadata> {
  return { title: (await getTranslations('people'))('closed.new') };
}

/** Days the shop, or one of its branches, is closed: a holiday that is coming, or days that nobody came. */
export default async function NewClosedPage({ searchParams }: { searchParams: Promise<Partial<Record<'kind' | 'from' | 'to' | 'branch', string | string[]>>> }) {
  const viewer = await requireModule('team');
  if (!runsPeople(viewer.role)) notFound();
  const [board, search, locale, t] = await Promise.all([closedBoard(viewer), searchParams, getLocale(), getTranslations('people')]);
  const day = (name: 'from' | 'to') => (typeof search[name] === 'string' && isDay(search[name]) ? search[name] : undefined), from = day('from'), to = day('to');
  // Days that nobody came and that are a holiday's: that is why, most likely.
  const kind = isClosure(search.kind) ? search.kind : from && to ? (board.next.find((h) => h.fromDay <= to && h.toDay >= from)?.kind ?? 'other') : 'other';
  return (
    <>
      <BackLink href="/people?tab=hours" label={t('tabs.hours')} />
      <PageHeader title={t('closed.new')} subtitle={t('closed.lead')} />
      <Card className="max-w-[760px]">
        {board.next.length ? (
          <div className="flex flex-wrap items-center gap-2">
            <span className="text-[13px] font-semibold text-muted">{t('closed.next')}</span>
            {board.next.map((c) => <ButtonLink key={c.fromDay} href={closedHref(c)} size="sm" replace>{t(`closed.kinds.${c.kind}`)}: {closedText(c, locale)}</ButtonLink>)}
          </div>
        ) : null}
        {/* Filled in again when a holiday is chosen above. */}
        <ActionForm key={`${kind} ${from} ${to}`} action={closedAction} className="flex flex-col gap-4">
          <RadioCards name="kind" legend={t('closed.why')} defaultValue={kind} options={CLOSURES.map((k) => ({ value: k, label: t(`closed.kinds.${k}`) }))} />
          <div className="grid gap-4 wide:grid-cols-2">
            <TextField name="from" label={t('closed.from')} type="date" defaultValue={from} />
            <TextField name="to" label={t('closed.to')} hint={t('closed.moon')} type="date" defaultValue={to} />
          </div>
          {board.branches.length > 1 ? (
            <SelectField
              name="branch" label={t('columns.branch')} defaultValue={board.branches.find((b) => b.id === search.branch)?.id ?? ''}
              options={[{ value: '', label: t('closed.every') }, ...board.branches.map((b) => ({ value: b.id, label: isolate(localName(locale, b.nameAr, b.nameEn)) }))]}
            />
          ) : null}
          <p className="m-0 text-[12.5px] text-muted">{t('closed.what')}</p>
          <FormMessage />
          <SubmitButton className="self-start">{t('closed.save')}</SubmitButton>
        </ActionForm>
      </Card>
    </>
  );
}
