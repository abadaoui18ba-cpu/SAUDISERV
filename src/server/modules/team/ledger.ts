import 'server-only';
import { lastOf, monthAfter, monthOf, riyadhDay, riyadhMoment, firstOf, type Month } from '@/domain/calendar';
import { moneyAccount, type LedgerEntry, type LedgerLine } from '@/domain/ledger';
import type { EventKind } from '@/domain/modules';
import { MONTH_DAYS, payOf, serviceDays } from '@/domain/modules/team/pay';
import type { TenantDb } from '../../tenant';
import { paidFor } from '@/domain/modules/team/pieces';
import { termsIn } from '@/domain/modules/team/terms';
import { advancesLeft, dayOf, isFiled, loadPeople, piecesBetween, stagesOf } from './load';
import { draftLines, MONTHS_BACK } from './pay';

/* What people's pay means in the shop's accounts (decision 459): a month's wages count in that month, whenever they are paid. */

const NAME = { select: { nameAr: true, nameEn: true } } as const;

export async function entryOf(tx: TenantDb, kind: EventKind, id: string): Promise<LedgerEntry | null> {
  if (kind === 'advance.recorded') {
    const a = await tx.teamAdvance.findUnique({ where: { id }, select: { amount: true, method: true, branchId: true, day: true, staff: NAME } });
    if (!a?.method) return null;
    return { day: dayOf(a.day), ref: null, ...a.staff, lines: [{ account: 'advances', amount: a.amount }, { account: moneyAccount(a.method), amount: -a.amount, branchId: a.method === 'cash' ? a.branchId : null }] };
  }
  if (kind === 'wages.paid') {
    const s = await tx.teamPayslip.findUnique({ where: { id }, select: { net: true, paidOn: true, paidMethod: true, paidBranchId: true, payroll: { select: { month: true } }, staff: NAME } });
    if (!s?.paidOn || !s.paidMethod) return null;
    return {
      day: dayOf(s.paidOn), ref: s.payroll.month, ...s.staff,
      lines: [{ account: 'wagesDue', amount: s.net }, { account: moneyAccount(s.paidMethod), amount: -s.net, branchId: s.paidMethod === 'cash' ? s.paidBranchId : null }],
    };
  }
  if (kind !== 'wages.recorded') return null;
  const roll = await tx.teamPayroll.findUnique({
    where: { id }, select: { month: true, undoneAt: true, payslips: { select: { gross: true, taken: true, insurance: true, instalment: true, net: true, shopInsurance: true, staff: { select: { branchId: true } } } } },
  });
  if (!roll || roll.undoneAt) return null;
  const lines: LedgerLine[] = roll.payslips.flatMap((s) => [
    // What was taken off for a loss, say, is a wage the shop didn't pay.
    { account: 'wages' as const, amount: s.gross - s.taken, branchId: s.staff.branchId },
    { account: 'insurance' as const, amount: s.shopInsurance, branchId: s.staff.branchId },
    { account: 'wagesDue' as const, amount: -s.net },
    { account: 'insuranceDue' as const, amount: -(s.insurance + s.shopInsurance) },
    { account: 'advances' as const, amount: -s.instalment },
  ]);
  return { day: lastOf(roll.month), ref: roll.month, nameAr: null, nameEn: null, lines };
}

/** The wages of months that nobody agreed to yet, as they stand now. */
export interface WagesSoFar {
  month: Month;
  /** With what the shop pays the insurance, up to today */
  wages: number;
  /** Of them, what pieces, overtime and additions come to */
  pieces: number;
}

/** Whether People worked in the shop in some of a month: what nobody agreed to of the others isn't known to it. */
async function monthsOn(tx: TenantDb): Promise<(month: Month) => boolean> {
  const periods = await tx.tenantModule.findMany({ where: { module: 'team' }, select: { onAt: true, offAt: true } });
  return (month) => periods.some((p) => p.onAt < riyadhMoment(firstOf(monthAfter(month))) && (!p.offAt || p.offAt > riyadhMoment(firstOf(month))));
}

/**
 * This month's, by the days gone; and those of each month before it that nobody agreed to, as far back as pay can be
 * agreed to: they were worked, and stay a cost of their month until then.
 */
export async function wagesSoFar(tx: TenantDb, now: Date): Promise<WagesSoFar[]> {
  const today = riyadhDay(now), month = monthOf(today), oldest = monthAfter(month, -MONTHS_BACK), wasOn = await monthsOn(tx);
  const agreed = new Set((await tx.teamPayroll.findMany({ where: { undoneAt: null, month: { gte: oldest } }, select: { month: true } })).map((r) => r.month));
  const gone = Math.min(1, Number(today.slice(8)) / Number(lastOf(month).slice(8)));
  const rows: WagesSoFar[] = [];
  for (let m = oldest; m <= month; m = monthAfter(m)) {
    if (agreed.has(m) || (m !== month && !wasOn(m))) continue;
    const lines = await draftLines(tx, m, now), part = m === month ? gone : 1;
    if (!lines.length) continue;
    const pieces = lines.reduce((sum, l) => sum + l.piecePay + l.overtime + l.added, 0);
    const fixed = lines.reduce((sum, l) => sum + Math.round((l.basic + l.housing + l.other + l.shopInsurance) * part) - l.absence - l.unpaid - l.taken, 0);
    rows.push({ month: m, wages: pieces + fixed, pieces });
  }
  return rows;
}

/** What the workshop is paid for each of these pieces, by what each worker got for one in that month: nothing for who has a monthly wage. */
export async function workOf(tx: TenantDb, itemIds: readonly string[]): Promise<Map<string, number>> {
  if (!itemIds.length) return new Map();
  const files = new Map((await loadPeople(tx, null)).filter(isFiled).map((p) => [p.id, p.file])), work = new Map<string, number>();
  for (const [itemId, { quantity, events }] of await stagesOf(tx, itemIds)) {
    const paid = [...paidFor(events).values()].map(({ workerId, at }) => {
      const file = files.get(workerId), terms = file && termsIn(file.last, file.old, monthOf(riyadhDay(at)));
      return terms?.pay === 'piece' ? (terms.rate ?? 0) : 0;
    });
    work.set(itemId, quantity * paid.reduce((sum, rate) => sum + rate, 0));
  }
  return work;
}

/** The part of a month's agreed pay that pieces and overtime come to: what grows with the work. */
export async function piecePay(tx: TenantDb, month: Month): Promise<number> {
  const sums = await tx.teamPayslip.aggregate({ where: { payroll: { month, undoneAt: null } }, _sum: { piecePay: true, overtime: true } });
  return (sums._sum.piecePay ?? 0) + (sums._sum.overtime ?? 0);
}

export interface PayAhead {
  /** Agreed to, and not paid yet */
  agreed: number;
  /** What the insurance is due for each month agreed to, theirs and the shop's, the latest first: whether it was paid, the accounts know */
  insurance: { month: Month; amount: number }[];
  /** The months nobody agreed to that are still to pay, as a whole: the one before, this one, and the one to come as this one goes */
  months: { month: Month; net: number; insurance: number }[];
}

export async function payAhead(tx: TenantDb, now: Date): Promise<PayAhead> {
  const today = riyadhDay(now), month = monthOf(today), before = monthAfter(month, -1), gone = Math.min(MONTH_DAYS, Number(today.slice(8))), wasOn = await monthsOn(tx);
  const unpaid = await tx.teamPayslip.aggregate({ where: { paidAt: null, payroll: { undoneAt: null } }, _sum: { net: true } });
  const rolls = await tx.teamPayroll.findMany({ where: { undoneAt: null, month: { gte: monthAfter(month, -MONTHS_BACK) } }, orderBy: { month: 'desc' }, select: { month: true, payslips: { select: { insurance: true, shopInsurance: true } } } });
  const months: PayAhead['months'] = [];
  const add = (m: Month, lines: readonly { net: number; insurance: number; shopInsurance: number }[], more = 0) =>
    months.push({ month: m, net: lines.reduce((sum, l) => sum + l.net, 0) + more, insurance: lines.reduce((sum, l) => sum + l.insurance + l.shopInsurance, 0) });
  for (const m of [before, month]) {
    if (rolls.some((r) => r.month === m) || (m === before && !wasOn(m))) continue;
    const lines = await draftLines(tx, m, now);
    // What is made by the piece goes on as it has until today.
    if (lines.length) add(m, lines, m === month ? lines.reduce((sum, l) => sum + Math.round((l.piecePay * (MONTH_DAYS - gone)) / gone), 0) : 0);
  }
  const next = await monthToCome(tx, monthAfter(month), gone, now);
  if (next.length) add(monthAfter(month), next);
  return { agreed: unpaid._sum.net ?? 0, insurance: rolls.map((r) => ({ month: r.month, amount: r.payslips.reduce((sum, s) => sum + s.insurance + s.shopInsurance, 0) })), months };
}

/** The pay of a month that hasn't begun, as far as anybody knows: the wages of whoever will be there, and pieces as this month's go. */
async function monthToCome(tx: TenantDb, month: Month, gone: number, now: Date) {
  const people = (await loadPeople(tx, month)).filter(isFiled).filter((p) => p.active && serviceDays(month, p.file.joinedOn, p.file.leftOn) > 0), left = await advancesLeft(tx);
  const pieces = await piecesBetween(tx, people.map((p) => ({ staffId: p.id, from: riyadhMoment(firstOf(monthAfter(month, -1))), to: now })));
  return people.map(({ id, file: f }) => payOf({
    kind: f.pay, basic: f.basic, housing: f.housing, other: f.other, insurance: f.insurance, days: serviceDays(month, f.joinedOn, f.leftOn), absentDays: 0, unpaidDays: 0, overtimeMinutes: 0,
    pieces: Math.round((Math.max(0, pieces.get(id) ?? 0) * MONTH_DAYS) / gone), rate: f.rate ?? 0, added: 0, taken: 0,
    advance: f.advanceMonthly && (left.get(id) ?? 0) > 0 ? { rest: left.get(id) ?? 0, monthly: f.advanceMonthly, agreed: f.advanceAgreed } : null, on: firstOf(month),
  }));
}
