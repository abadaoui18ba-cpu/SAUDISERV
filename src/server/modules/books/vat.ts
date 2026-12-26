import 'server-only';
import { daysBetween, quarterOf, type Day, type Quarter } from '@/domain/calendar';
import { parseQuarter, quarterAfter, quarterBefore, quarterToFile, returnDue, returnOf, type VatFigures } from '@/domain/modules/books/vat';
import { owedInvoices } from '../../invoices';
import type { Viewer } from '../../permissions';
import type { TenantDb } from '../../tenant';
import { vatPaidAfter } from './expenses';
import { closedMonth, dateOf } from './ledger';
import { withBooks } from './open';
import { waysOf } from './shop';

/** The VAT return's figures, from the invoices, the suppliers' invoices and the expenses (decision 463). */

export async function quarterFigures(tx: TenantDb, q: Quarter): Promise<VatFigures & { bills: { net: number; vat: number }; spent: { net: number; vat: number } }> {
  const rows = await tx.booksLine.groupBy({ by: ['account', 'source'], where: { account: { in: ['vatOut', 'vatIn'] }, day: { gte: dateOf(q.from), lte: dateOf(q.to) } }, _sum: { amount: true, base: true } });
  const of = (account: string, source?: string) => rows.filter((r) => r.account === account && (!source || r.source === source)).reduce((s, r) => ({ amount: s.amount + (r._sum.amount ?? 0), base: s.base + (r._sum.base ?? 0) }), { amount: 0, base: 0 });
  const bills = of('vatIn', 'bill'), spent = of('vatIn', 'expense');
  return { ...returnOf(of('vatOut'), of('vatIn')), bills: { net: bills.base, vat: bills.amount }, spent: { net: spent.base, vat: spent.amount } };
}

export interface VatView {
  quarter: Quarter;
  today: Day;
  due: Day;
  /** Days until then */
  daysLeft: number;
  /** It isn't over: its figures still grow */
  running: boolean;
  before: Quarter | null;
  after: Quarter | null;
  figures: Awaited<ReturnType<typeof quarterFigures>>;
  /** What was recorded as paid the authority after it ended */
  paid: { amount: number; day: Day } | null;
  /** Orders that wait for their tax invoice, so aren't in it */
  uninvoiced: number;
  /** Every month of it is closed: its figures stay */
  closed: boolean;
}

/** Null in a shop that isn't registered for VAT: it files no return. */
export async function vatView(viewer: Viewer, asked: string | null, now: Date = new Date()): Promise<VatView | null> {
  return withBooks(viewer, now, async (tx, today) => {
    if (!(await waysOf(tx, now)).vat) return null;
    const current = quarterOf(today), first = await tx.booksLine.findFirst({ where: { account: { in: ['vatOut', 'vatIn'] } }, orderBy: { day: 'asc' }, select: { day: true } });
    const oldest = first ? quarterOf(first.day.toISOString().slice(0, 10)) : current;
    const wanted = asked ? parseQuarter(asked) : null, start = quarterToFile(today), quarter = wanted && wanted.from <= current.from && wanted.from >= oldest.from ? wanted : start.from >= oldest.from ? start : current;
    const due = returnDue(quarter), closed = await closedMonth(tx);
    return {
      quarter, today, due, daysLeft: daysBetween(today, due), running: quarter.to >= today, before: quarter.from > oldest.from ? quarterBefore(quarter) : null, after: quarter.from < current.from ? quarterAfter(quarter) : null,
      figures: await quarterFigures(tx, quarter), paid: await vatPaidAfter(tx, quarter.to), uninvoiced: (await owedInvoices(tx))?.count ?? 0, closed: closed !== null && closed >= quarter.to.slice(0, 7),
    };
  });
}
