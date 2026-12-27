import { getLocale, getTranslations } from 'next-intl/server';
import { notFound } from 'next/navigation';
import { connection } from 'next/server';
import { runsBooks } from '@/domain/modules/books/access';
import { formatMonth } from '@/i18n/format';
import { localName } from '@/i18n/text';
import { entriesFile, type EntryRow } from '@/server/modules/books/files';
import { requireModule } from '@/server/viewer';

/** GET /accounts/export?month=2026-12: the month's entries as CSV, each one's lines together, for the shop's accountant. */
export async function GET(request: Request): Promise<Response> {
  await connection();
  const viewer = await requireModule('books');
  if (!runsBooks(viewer.role)) notFound();
  const month = new URL(request.url).searchParams.get('month') ?? '', locale = await getLocale(), t = await getTranslations({ locale, namespace: 'books' });
  const word = (r: EntryRow) => ({ ref: r.source === 'wages' || r.source === 'wage_paid' || r.source === 'used' ? formatMonth(r.ref ?? '', locale) : (r.ref ?? ''), name: r.nameAr ? localName(locale, r.nameAr, r.nameEn) : '' });
  const file = await entriesFile(viewer, month, {
    head: { day: t('files.csv.day'), entry: t('files.csv.entry'), code: t('files.csv.code'), account: t('files.csv.account'), debit: t('files.csv.debit'), credit: t('files.csv.credit'), note: t('files.csv.note'), branch: t('files.csv.branch') },
    account: (account, drawer) => t(account === 'cash' ? (drawer ? 'accounts.drawer' : 'accounts.outside') : `accounts.${account}`),
    note: (r) => t(`sources.${r.source === 'invoice' && r.ref?.startsWith('CN-') ? 'credit' : r.source}`, word(r)).replace(/\s+/g, ' ').trim(),
    name: (n) => localName(locale, n.nameAr, n.nameEn),
  });
  if (file === null) notFound();
  return new Response(new TextEncoder().encode(file), {
    headers: { 'Content-Type': 'text/csv; charset=utf-8', 'Content-Disposition': `attachment; filename="entries_${month}.csv"`, 'Cache-Control': 'private, no-store' },
  });
}
