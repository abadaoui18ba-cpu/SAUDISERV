import 'server-only';
import { addDays, firstOf, lastOf, monthAfter, monthOf, quarterOf, riyadhMoment, type Day, type Month } from '@/domain/calendar';
import { AHEAD_DAYS, runAhead, type Coming, type Running } from '@/domain/modules/books/ahead';
import { returnDue } from '@/domain/modules/books/vat';
import type { TenantDb } from '../../tenant';
import { portOf } from '../gate';
import type { Boxes } from './boxes';
import { dueAgain, vatPaidFor } from './expenses';
import { waysOf } from './shop';
import { quarterFigures } from './vat';

/** The cash ahead (decision 467): the invoices, wages, rent and tax that are known, against what customers usually pay. */

export interface AheadRow extends Coming {
  key: 'bill' | 'wages' | 'wagesMonth' | 'insurance' | 'again' | 'vat' | 'week';
  /** Who, or what, it is for */
  nameAr: string | null;
  nameEn: string | null;
  /** A month or a quarter, or a paper's number */
  of: string | null;
  late: boolean;
}

export interface AheadView {
  start: number;
  days: number;
  rows: Running<AheadRow>[];
  low: { rest: number; day: Day } | null;
  out: number;
}

export async function aheadOf(tx: TenantDb, boxes: Boxes, today: Day, now: Date): Promise<AheadView> {
  const end = addDays(today, AHEAD_DAYS), rows: AheadRow[] = [];
  const add = (key: AheadRow['key'], day: Day, amount: number, more: Partial<AheadRow> = {}) => {
    const on = day < today ? today : day;
    if (amount && on <= end) rows.push({ key, day: on, amount, guess: false, nameAr: null, nameEn: null, of: null, late: day < today, ...more });
  };
  for (const b of (await (await portOf(tx, 'buy', now))?.owing?.(tx, now))?.bills ?? []) add('bill', b.dueOn, -b.amount, { nameAr: b.nameAr, nameEn: b.nameEn, of: b.number });
  const pay = await (await portOf(tx, 'team', now))?.payAhead?.(tx, now);
  if (pay) {
    const insuranceDay = (month: Month) => addDays(firstOf(monthAfter(month)), 14);
    add('wages', today, -pay.agreed);
    // Of the months agreed to, what the ledger still owes the insurance: a payment covers the oldest first, so what is left is of the latest.
    let owed = -((await tx.booksLine.aggregate({ where: { account: 'insuranceDue' }, _sum: { amount: true } }))._sum.amount ?? 0);
    for (const m of pay.insurance) {
      const part = Math.max(0, Math.min(owed, m.amount));
      owed -= part;
      add('insurance', insuranceDay(m.month), -part, { of: m.month });
    }
    for (const m of pay.months) {
      add('wagesMonth', lastOf(m.month), -m.net, { of: m.month, guess: true });
      add('insurance', insuranceDay(m.month), -m.insurance, { of: m.month, guess: true });
    }
  }
  // What comes every month: this month's while nobody recorded it, then the next one's.
  const monthly = await tx.booksExpense.findMany({ where: { removedAt: null, monthly: true, day: { gte: new Date(`${firstOf(monthAfter(monthOf(today), -2))}T00:00:00Z`) } }, orderBy: [{ day: 'desc' }, { at: 'desc' }], select: { id: true, seriesId: true, what: true, amount: true, day: true } });
  const waiting = new Set((await dueAgain(tx, today)).map((a) => a.id)), seen = new Set<string>();
  for (const e of monthly) {
    if (seen.has(e.seriesId ?? e.id)) continue;
    seen.add(e.seriesId ?? e.id);
    const d = e.day.toISOString().slice(8, 10), at = (m: string) => { const last = lastOf(m); return `${m}-${d}` > last ? last : `${m}-${d}`; };
    if (waiting.has(e.id)) add('again', at(monthOf(today)) < today ? today : at(monthOf(today)), -e.amount, { nameAr: e.what });
    for (let n = 1; n <= 2; n += 1) add('again', at(monthAfter(monthOf(today), n)), -e.amount, { nameAr: e.what });
  }
  if ((await waysOf(tx, now)).vat) {
    for (const back of [1, 0]) {
      const q = quarterOf(today, back), due = returnDue(q);
      if (due < today || (await vatPaidFor(tx, q))) continue;
      add('vat', due, -Math.max(0, (await quarterFigures(tx, q)).due), { of: `${q.year}-${q.n}`, guess: back === 0 });
    }
  }
  // What customers paid in the last four weeks, a week at a time.
  const paid = await tx.payment.aggregate({ where: { at: { gte: riyadhMoment(addDays(today, -28)) } }, _sum: { amount: true } }), week = Math.round((paid._sum.amount ?? 0) / 4);
  for (let d = 7; d <= AHEAD_DAYS; d += 7) if (week > 0) add('week', addDays(today, d), week, { guess: true });
  const start = boxes.drawers.reduce((s, b) => s + (b.held ?? 0), 0) + (boxes.cash ?? 0) + (boxes.bank ?? 0);
  const run = runAhead(start, rows);
  return { start, days: AHEAD_DAYS, ...run, out: -rows.filter((r) => r.amount < 0).reduce((s, r) => s + r.amount, 0) };
}
