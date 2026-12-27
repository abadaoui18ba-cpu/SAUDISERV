import 'server-only';
import { riyadhDay, type Day, type Month } from '@/domain/calendar';
import { balanced, type Account, type LedgerEntry } from '@/domain/ledger';
import { corrections } from '@/domain/modules/books/posting';
import type { Sums } from '@/domain/modules/books/month';
import type { TenantDb } from '../../tenant';

/*
 * The ledger (decision 460). Everything that writes in it goes through post(), or through sync.ts for the base's
 * papers, holding its lock: a line is only ever added. The lock comes last: after a drawer's, never before it.
 */

export type Source = 'order' | 'order_off' | 'invoice' | 'payment' | 'close' | 'bill' | 'supplier_paid' | 'wages' | 'wage_paid' | 'advance' | 'stock_loss' | 'expense' | 'move' | 'used';

/** A day as stored in a date column, and back. */
export const dateOf = (day: Day): Date => new Date(`${day}T00:00:00.000Z`);
export const dayOf = (date: Date): Day => date.toISOString().slice(0, 10);

/** One writer of a shop's ledger at a time. */
export async function lockLedger(tx: TenantDb): Promise<void> {
  await tx.$executeRaw`SELECT pg_advisory_xact_lock(hashtext('books:' || app_current_tenant()::text))`;
}

/** The last month closed; nothing is written in it, or before it. */
export async function closedMonth(tx: TenantDb): Promise<Month | null> {
  return (await tx.booksClose.findFirst({ where: { reopenedAt: null }, orderBy: { month: 'desc' }, select: { month: true } }))?.month ?? null;
}

/** Makes the ledger say of a paper what it means now, and nothing when `entry` is null: only the difference is written, on the paper's own day. True when there was one. */
export async function post(tx: TenantDb, source: Source, sourceId: string, entry: LedgerEntry | null, now: Date): Promise<boolean> {
  await lockLedger(tx);
  const rows = await tx.booksLine.findMany({ where: { source, sourceId }, orderBy: [{ at: 'asc' }, { id: 'asc' }], select: { account: true, branchId: true, amount: true, base: true, day: true, ref: true, nameAr: true, nameEn: true } });
  const have = rows.map((l) => ({ account: l.account as Account, branchId: l.branchId, amount: l.amount, base: l.base, day: dayOf(l.day) }));
  const days = corrections(entry && { day: entry.day, lines: balanced(entry.lines) }, have, await closedMonth(tx), riyadhDay(now)), of = entry ?? rows.at(-1);
  if (!days.length) return false;
  await tx.booksLine.createMany({ data: days.flatMap(({ day, lines }) => lines.map((l) => ({ ...l, source, sourceId, day: dateOf(day), ref: of?.ref, nameAr: of?.nameAr, nameEn: of?.nameEn, at: now }))) });
  return true;
}

/** What each account's lines add up to, between two days or in all. */
export async function sumsOf(tx: TenantDb, from: Day | null = null, to: Day | null = null): Promise<Sums> {
  const rows = await tx.booksLine.groupBy({ by: ['account'], where: { day: { ...(from && { gte: dateOf(from) }), ...(to && { lte: dateOf(to) }) } }, _sum: { amount: true } });
  return Object.fromEntries(rows.map((r) => [r.account as Account, Number(r._sum.amount ?? 0)])) as Sums;
}

/** The same, month by month. */
export async function sumsByMonth(tx: TenantDb, from: Day): Promise<Map<Month, Sums>> {
  const rows = await tx.$queryRaw<{ month: string; account: Account; amount: number }[]>`
    SELECT to_char(day, 'YYYY-MM') AS month, account, SUM(amount)::float8 AS amount FROM books_lines WHERE day >= ${dateOf(from)} GROUP BY 1, 2`;
  const months = new Map<Month, Sums>();
  for (const r of rows) months.set(r.month, { ...months.get(r.month), [r.account]: r.amount });
  return months;
}
