import type { Metadata } from 'next';
import { getTranslations } from 'next-intl/server';
import { notFound } from 'next/navigation';
import { ActionForm } from '@/components/forms/ActionForm';
import { ExpenseFields, type ExpenseStart } from '@/components/modules/books/ExpenseFields';
import { BackLink } from '@/components/ui/BackLink';
import { Card } from '@/components/ui/Card';
import { PageHeader } from '@/components/ui/PageHeader';
import { runsBooks } from '@/domain/modules/books/access';
import { quarterKey } from '@/domain/modules/books/vat';
import { expenseForm } from '@/server/modules/books/expenses';
import { vatView } from '@/server/modules/books/vat';
import { requireModule } from '@/server/viewer';
import { expenseAction } from '../../actions';

export async function generateMetadata(): Promise<Metadata> {
  return { title: (await getTranslations('books'))('expense.title') };
}

/** An expense. With `?like=`, one that comes every month, as it was the last time; with `?vat=`, a quarter's tax paid. */
export default async function NewExpensePage({ searchParams }: { searchParams: Promise<Partial<Record<'like' | 'vat', string | string[]>>> }) {
  const viewer = await requireModule('books');
  if (!runsBooks(viewer.role)) notFound();
  const [search, t] = await Promise.all([searchParams, getTranslations('books')]);
  const form = await expenseForm(viewer, typeof search.like === 'string' ? search.like : null), quarter = typeof search.vat === 'string' ? await vatView(viewer, search.vat) : null;
  const start: ExpenseStart = quarter
    ? { what: t('vat.what', { quarter: t('vat.quarter', { n: quarter.quarter.n, year: quarter.quarter.year }) }), kind: 'vat', amount: quarter.figures.due > 0 ? String(quarter.figures.due / 100) : '', from: 'bank_transfer', quarter: quarterKey(quarter.quarter) }
    : form.start;
  return (
    <>
      <BackLink href="/accounts?tab=expenses" label={t('tabs.expenses')} />
      <PageHeader title={t('expense.title')} />
      <Card className="max-w-[720px]">
        <ActionForm action={expenseAction}>
          {form.start.seriesOf ? <input type="hidden" name="series" value={form.start.seriesOf} /> : null}
          <ExpenseFields kinds={form.kinds} settling={form.settling} drawers={form.drawers} branches={form.branches} registered={form.registered} quarters={form.quarters} today={form.today} start={start} />
        </ActionForm>
      </Card>
    </>
  );
}
