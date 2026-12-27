import type { Metadata } from 'next';
import { getLocale, getTranslations } from 'next-intl/server';
import { notFound } from 'next/navigation';
import { ActionForm } from '@/components/forms/ActionForm';
import { AdvanceFields } from '@/components/modules/team/AdvanceFields';
import { BackLink } from '@/components/ui/BackLink';
import { ButtonLink } from '@/components/ui/Button';
import { Card } from '@/components/ui/Card';
import { PageHeader } from '@/components/ui/PageHeader';
import { runsPeople } from '@/domain/modules/team/access';
import { localName } from '@/i18n/text';
import { advancesBoard } from '@/server/modules/team/advances';
import { requireModule } from '@/server/viewer';
import { advanceAction } from '../../actions';

export async function generateMetadata(): Promise<Metadata> {
  return { title: (await getTranslations('people'))('advances.new') };
}

/** An advance on the wage; with `?ask=`, the answer to one asked for from the phone. */
export default async function NewAdvancePage({ searchParams }: { searchParams: Promise<Partial<Record<'person' | 'ask', string | string[]>>> }) {
  const viewer = await requireModule('team');
  if (!runsPeople(viewer.role)) notFound();
  const [board, search, locale, t] = await Promise.all([advancesBoard(viewer), searchParams, getLocale(), getTranslations('people')]);
  const ask = board.asks.find((a) => a.id === search.ask);
  // Answered already, in another window or by somebody else.
  if (search.ask !== undefined && !ask) notFound();
  const people = board.people.filter((p) => !ask || p.id === ask.staffId);
  return (
    <>
      <BackLink href="/people?tab=leave" label={t('tabs.leave')} />
      <PageHeader title={t('advances.new')} />
      {people.length ? (
        <Card className="max-w-[720px]">
          <ActionForm action={advanceAction} className="flex flex-col gap-4">
            {ask ? <input type="hidden" name="ask" value={ask.id} /> : null}
            <AdvanceFields
              people={people.map((p) => ({ id: p.id, name: localName(locale, p.nameAr, p.nameEn), wage: p.wage, rest: p.rest, monthly: p.monthly }))}
              first={people.find((p) => p.id === (ask?.staffId ?? search.person))?.id ?? null} amount={ask ? String(ask.amount / 100) : ''} drawers={board.drawers} today={board.today}
            />
          </ActionForm>
        </Card>
      ) : (
        <Card><p className="m-0 text-muted">{t('start.body')}</p><ButtonLink href="/people?tab=people" className="self-start">{t('start.fill')}</ButtonLink></Card>
      )}
    </>
  );
}
