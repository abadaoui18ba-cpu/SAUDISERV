import type { Metadata } from 'next';
import { getLocale, getTranslations } from 'next-intl/server';
import { notFound } from 'next/navigation';
import type { ReactNode } from 'react';
import { BoxesTab } from '@/components/modules/books/BoxesTab';
import { ExpensesTab } from '@/components/modules/books/ExpensesTab';
import { FilesTab } from '@/components/modules/books/FilesTab';
import { MonthTab } from '@/components/modules/books/MonthTab';
import { OrdersTab } from '@/components/modules/books/OrdersTab';
import { OwedTab } from '@/components/modules/books/OwedTab';
import { PriceTab } from '@/components/modules/books/PriceTab';
import type { BooksT } from '@/components/modules/books/text';
import { VatTab } from '@/components/modules/books/VatTab';
import { ButtonLink } from '@/components/ui/Button';
import { Icon } from '@/components/ui/Icon';
import { Note } from '@/components/ui/Note';
import { PageHeader } from '@/components/ui/PageHeader';
import { SegLinks } from '@/components/ui/SegLinks';
import { isMonth } from '@/domain/calendar';
import { runsBooks } from '@/domain/modules/books/access';
import { formatMoney, formatMonth } from '@/i18n/format';
import { isolate, localName } from '@/i18n/text';
import { boxesView } from '@/server/modules/books/boxes';
import { expensesView } from '@/server/modules/books/expenses';
import { filesView } from '@/server/modules/books/files';
import { monthView } from '@/server/modules/books/month';
import { ordersView } from '@/server/modules/books/orders';
import { owedView } from '@/server/modules/books/owed';
import { priceStart } from '@/server/modules/books/price';
import { shopWays } from '@/server/modules/books/shop';
import { vatView } from '@/server/modules/books/vat';
import { requireModule } from '@/server/viewer';

export async function generateMetadata(): Promise<Metadata> {
  return { title: (await getTranslations('books'))('title') };
}

const TABS = ['month', 'expenses', 'orders', 'owed', 'vat', 'boxes', 'price', 'files'] as const;
type Search = Partial<Record<'tab' | 'month' | 'quarter' | 'all' | 'done' | 'amount', string | string[]>>;

/** The shop's accounts: the month's profit, what it spends, what each order earned, who owes it, its VAT return, its cash and bank, a thobe's price, and the accountant's files. */
export default async function AccountsPage({ searchParams }: { searchParams: Promise<Search> }) {
  const viewer = await requireModule('books');
  if (!runsBooks(viewer.role)) notFound();
  const [search, locale, t, ways] = await Promise.all([searchParams, getLocale(), getTranslations('books'), shopWays(viewer)]);
  // A shop that isn't registered for VAT files no return.
  const tabs = TABS.filter((x) => x !== 'vat' || ways.vat), tab = search.tab === undefined ? 'month' : tabs.find((x) => x === search.tab);
  if (!tab) notFound();
  const one = (name: keyof Search) => (typeof search[name] === 'string' ? search[name] : null), at = { locale, t }, month = one('month');
  let body: ReactNode;
  switch (tab) {
    case 'month':
      body = <MonthTab {...at} view={await monthView(viewer, month)} />;
      break;
    case 'expenses':
      body = <ExpensesTab {...at} view={await expensesView(viewer, month)} ways={ways} />;
      break;
    case 'orders':
      body = <OrdersTab {...at} view={await ordersView(viewer, month)} registered={ways.vat} goods={ways.retail} all={one('all') === '1'} />;
      break;
    case 'owed':
      body = <OwedTab {...at} view={await owedView(viewer)} />;
      break;
    case 'vat': {
      const view = await vatView(viewer, one('quarter'));
      if (!view) notFound();
      body = <VatTab {...at} view={view} buy={ways.buy} />;
      break;
    }
    case 'boxes':
      body = <BoxesTab {...at} view={await boxesView(viewer)} />;
      break;
    case 'price': {
      const { cloths, ...from } = await priceStart(viewer);
      body = <PriceTab from={{ ...from, cloths: cloths.map((c) => ({ id: c.id, name: localName(locale, c.nameAr, c.nameEn), metre: c.metre })) }} />;
      break;
    }
    default:
      body = <FilesTab {...at} view={await filesView(viewer, month)} />;
  }
  const done = doneText(t, one('done'), one('amount'), month, locale);
  return (
    <>
      <PageHeader title={t('title')} subtitle={t('lead')} actions={<ButtonLink href="/accounts/expenses/new" variant="primary"><Icon name="plus" size={16} />{t('newExpense')}</ButtonLink>} />
      <SegLinks label={t('tabs.label')} items={tabs.map((x) => ({ key: x, href: x === 'month' ? '/accounts' : `/accounts?tab=${x}`, current: x === tab, label: t(`tabs.${x}`) }))} />
      {done ? (
        <Note tone="good" icon="check">
          <span role="status">{done}</span>
        </Note>
      ) : null}
      {body}
    </>
  );
}

const DONE = ['spent', 'spentUndone', 'stopped', 'moved', 'moveUndone', 'right', 'figures', 'reminded', 'closed', 'reopened'] as const;

/** What a form that is gone has left to say. */
function doneText(t: BooksT, done: string | null, amount: string | null, month: string | null, locale: string): string | null {
  const key = DONE.find((k) => k === done);
  return key ? t(`done.${key}`, { amount: isolate(formatMoney(/^\d{1,12}$/.test(amount ?? '') ? Number(amount) : 0, locale)), month: month && isMonth(month) ? formatMonth(month, locale) : '' }) : null;
}
