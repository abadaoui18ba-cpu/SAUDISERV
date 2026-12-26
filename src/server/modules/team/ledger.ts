import 'server-only';
import { lastOf, monthAfter, monthOf, riyadhDay, riyadhMoment, firstOf, type Month } from '@/domain/calendar';
import { moneyAccount, type LedgerEntry, type LedgerLine } from '@/domain/ledger';
import type { EventKind } from '@/domain/modules';
import { MONTH_DAYS } from '@/domain/modules/team/pay';
import type { TenantDb } from '../../tenant';
import { dayOf, isFiled, loadPeople } from './load';
import { draftLines } from './pay';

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

/** This month's, by the days gone; and the month before's while it waits, if People was on then. */
export async function wagesSoFar(tx: TenantDb, now: Date): Promise<WagesSoFar[]> {
  const today = riyadhDay(now), month = monthOf(today), before = monthAfter(month, -1);
  const agreed = new Set((await tx.teamPayroll.findMany({ where: { undoneAt: null, month: { in: [month, before] } }, select: { month: true } })).map((r) => r.month));
  const wasOn = await tx.tenantModule.findFirst({ where: { module: 'team', onAt: { lt: riyadhMoment(firstOf(month)) } }, select: { id: true } });
  const gone = Math.min(1, Number(today.slice(8)) / Number(lastOf(month).slice(8)));
  const rows: WagesSoFar[] = [];
  for (const m of [...(wasOn ? [before] : []), month]) {
    if (agreed.has(m)) continue;
    const lines = await draftLines(tx, m, now), part = m === month ? gone : 1;
    if (!lines.length) continue;
    const pieces = lines.reduce((sum, l) => sum + l.piecePay + l.overtime + l.added, 0);
    const fixed = lines.reduce((sum, l) => sum + Math.round((l.basic + l.housing + l.other + l.shopInsurance) * part) - l.absence - l.unpaid - l.taken, 0);
    rows.push({ month: m, wages: pieces + fixed, pieces });
  }
  return rows;
}

/** What the workshop is paid for each of these pieces, by what each worker gets for one: nothing for who has a monthly wage. */
export async function workOf(tx: TenantDb, itemIds: readonly string[]): Promise<Map<string, number>> {
  if (!itemIds.length) return new Map();
  const rate = new Map((await loadPeople(tx)).filter(isFiled).map((p) => [p.id, p.file.pay === 'piece' ? (p.pieceRate ?? 0) : 0]));
  const done = await tx.orderEvent.findMany({ where: { kind: 'stage_done', itemId: { in: [...itemIds] }, workerId: { not: null } }, select: { itemId: true, workerId: true, item: { select: { quantity: true } } } });
  const work = new Map<string, number>();
  for (const e of done) if (e.itemId && e.workerId) work.set(e.itemId, (work.get(e.itemId) ?? 0) + (rate.get(e.workerId) ?? 0) * (e.item?.quantity ?? 0));
  return work;
}

/** The part of a month's agreed pay that pieces and overtime come to: what grows with the work. */
export async function piecePay(tx: TenantDb, month: Month): Promise<number> {
  const sums = await tx.teamPayslip.aggregate({ where: { payroll: { month, undoneAt: null } }, _sum: { piecePay: true, overtime: true } });
  return (sums._sum.piecePay ?? 0) + (sums._sum.overtime ?? 0);
}

/** What is still to pay people: agreed to and not paid; and what the months that wait come to, as a whole. */
export async function payAhead(tx: TenantDb, now: Date): Promise<{ agreed: number; months: { month: Month; net: number; insurance: number }[] }> {
  const today = riyadhDay(now), month = monthOf(today);
  const unpaid = await tx.teamPayslip.aggregate({ where: { paidAt: null, payroll: { undoneAt: null } }, _sum: { net: true } });
  const months: { month: Month; net: number; insurance: number }[] = [];
  for (const { month: m } of await wagesSoFar(tx, now)) {
    const lines = await draftLines(tx, m, now), day = Number(today.slice(8));
    // What is made by the piece goes on as it has until today.
    const grown = m === month ? lines.reduce((sum, l) => sum + Math.round((l.piecePay * Math.max(0, MONTH_DAYS - day)) / Math.max(1, day)), 0) : 0;
    months.push({ month: m, net: lines.reduce((sum, l) => sum + l.net, 0) + grown, insurance: lines.reduce((sum, l) => sum + l.insurance + l.shopInsurance, 0) });
  }
  return { agreed: unpaid._sum.net ?? 0, months };
}
