import { getLocale, getTranslations } from 'next-intl/server';
import { notFound } from 'next/navigation';
import { connection } from 'next/server';
import { runsPeople } from '@/domain/modules/team/access';
import { localName } from '@/i18n/text';
import { wageFile } from '@/server/modules/team/pay';
import { requireModule } from '@/server/viewer';

const COLUMNS = ['id', 'name', 'iban', 'basic', 'housing', 'other', 'off', 'net'] as const;

/** GET /people/wages/<payroll>: a month's wages as CSV, with the columns that banks and Mudad ask for. Khayt moves no money. */
export async function GET(_: Request, { params }: { params: Promise<{ id: string }> }): Promise<Response> {
  await connection();
  const viewer = await requireModule('team');
  if (!runsPeople(viewer.role)) notFound();
  const locale = await getLocale(), t = await getTranslations({ locale, namespace: 'people.csv' });
  const file = await wageFile(viewer, (await params).id, COLUMNS.map((c) => t(c)), (ar, en) => localName(locale, ar, en));
  if (!file) notFound();
  return new Response(new TextEncoder().encode(file.csv), {
    headers: { 'Content-Type': 'text/csv; charset=utf-8', 'Content-Disposition': `attachment; filename="wages_${file.month}.csv"`, 'Cache-Control': 'private, no-store' },
  });
}
