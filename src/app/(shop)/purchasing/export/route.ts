import { getLocale, getTranslations } from 'next-intl/server';
import { notFound } from 'next/navigation';
import { connection } from 'next/server';
import { daysBetween, isDay } from '@/domain/calendar';
import { csvText } from '@/domain/csv';
import { sar } from '@/domain/invoice';
import { buys } from '@/domain/modules/buy/access';
import { localName } from '@/i18n/text';
import { purchaseRecords } from '@/server/modules/buy/bills';
import { requireModule } from '@/server/viewer';

/** A year at most. */
const DAYS_MAX = 366;

const COLUMNS = ['type', 'number', 'date', 'supplier', 'vatNumber', 'orders', 'net', 'vat', 'total'] as const;

/**
 * GET /purchasing/export?from=2026-10-01&to=2026-12-31: the suppliers' invoices of a quarter as CSV, with
 * what ZATCA's guide says a record of purchases holds, for the VAT return and for the accountant. A credit
 * note's amounts are negative, so the columns add up.
 */
export async function GET(request: Request): Promise<Response> {
  await connection();
  const viewer = await requireModule('buy');
  if (!buys(viewer.role)) notFound();
  const { searchParams } = new URL(request.url);
  const [from, to] = [searchParams.get('from') ?? '', searchParams.get('to') ?? ''];
  if (!isDay(from) || !isDay(to) || to < from || daysBetween(from, to) > DAYS_MAX) notFound();
  const locale = await getLocale();
  const [records, t] = await Promise.all([purchaseRecords(viewer, from, to), getTranslations({ locale, namespace: 'buy' })]);
  const rows = records.map((r) => [t(r.kind === 'credit' ? 'bills.credit' : 'order.bill'), r.number ?? '', r.day, localName(locale, r.supplier.nameAr, r.supplier.nameEn), r.vatNumber ?? '', r.orders, sar(r.net), sar(r.vat), sar(r.total)]);
  return new Response(new TextEncoder().encode(csvText([COLUMNS.map((c) => t(`csv.${c}`)), ...rows])), {
    headers: { 'Content-Type': 'text/csv; charset=utf-8', 'Content-Disposition': `attachment; filename="purchases_${from}_${to}.csv"`, 'Cache-Control': 'private, no-store' },
  });
}
