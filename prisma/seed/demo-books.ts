/**
 * The demo shop's accounts, after the sections' prototype (prototype-modules/js/data.js): what it spends each month,
 * what the bank held when it switched them on, the tax it paid, cash taken to the bank and what the owner takes. Its
 * sales are its own invoices (demo-shop.ts), and what the other sections did they say themselves, as they do in a
 * shop. Invented like the rest.
 */
import { addDays, type Day, lastOf, monthAfter, monthOf, quarterOf, riyadhDay, riyadhMoment } from '../../src/domain/calendar';
import { balanced, type LedgerLine } from '../../src/domain/ledger';
import { expenseLines, type ExpenseKind } from '../../src/domain/modules/books/expense';
import { moveLines, type MoveKind, rightLines } from '../../src/domain/modules/books/move';
import { quarterKey, returnDue } from '../../src/domain/modules/books/vat';
import { vatIncluded } from '../../src/domain/order';
import type { Prisma } from '../../src/generated/prisma/client';

const DAY_MS = 24 * 60 * 60 * 1000;
const RIYAL = 100;

/** The whole months behind this one that its accounts have. */
const MONTHS = 6;

/** What comes every month, on its day; the internet isn't recorded for this month yet. */
export const demoMonthly: { what: string; kind: ExpenseKind; amount: number; day: number; branch?: string; waits?: boolean }[] = [
  { what: 'إيجار معرض العليا', kind: 'rent', amount: 10_925, day: 1, branch: 'olaya' },
  { what: 'إيجار معرض الملقا', kind: 'rent', amount: 8_050, day: 1, branch: 'malqa' },
  { what: 'إيجار الورشة', kind: 'rent', amount: 5_175, day: 1, branch: 'workshop' },
  { what: 'كهرباء الورشة', kind: 'power', amount: 1_541, day: 3, branch: 'workshop' },
  { what: 'إنترنت المعارض', kind: 'power', amount: 690, day: 12, waits: true },
];

/** What was spent once, by how long ago. */
export const demoSpent: { what: string; kind: ExpenseKind; amount: number; daysAgo: number; invoice: boolean }[] = [
  { what: 'رسائل واتساب، حملة الشتاء', kind: 'ads', amount: 98.9, daysAgo: 9, invoice: true },
  { what: 'صيانة مكائن الخياطة', kind: 'fix', amount: 747.5, daysAgo: 5, invoice: true },
  { what: 'تجديد إقامة', kind: 'gov', amount: 750, daysAgo: 4, invoice: false },
  { what: 'صيانة مكينة التطريز', kind: 'fix', amount: 1_265, daysAgo: 49, invoice: true },
  { what: 'تصوير الموديلات', kind: 'ads', amount: 2_300, daysAgo: 77, invoice: true },
  { what: 'رخصة البلدية', kind: 'gov', amount: 1_800, daysAgo: 104, invoice: false },
];

/** Wages of the months before the shop agreed to them in People, riyals: from six months ago to two. */
const WAGES = [37_900, 38_400, 41_250, 39_800, 40_600];
/** What the bank held, and the owner takes each month. */
const BANK = 86_000, TAKES = 32_000;

export async function seedBooks(tx: Prisma.TransactionClient, tenantId: string, who: { owner: string; branches: Map<string, string>; /** The first day of its accounts */ since: Day }, now: number): Promise<void> {
  const today = riyadhDay(new Date(now)), month = monthOf(today), on = who.since, onAt = riyadhMoment(on, '00:01'), date = (day: Day) => new Date(`${day}T00:00:00Z`);
  const months = Array.from({ length: MONTHS + 1 }, (_, i) => monthAfter(month, i - MONTHS));
  await tx.tenantModule.create({ data: { tenantId, module: 'books', onAt } });
  const write = (source: string, sourceId: string, day: Day, name: string | null, lines: LedgerLine[]) =>
    tx.booksLine.createMany({ data: balanced(lines).map((l) => ({ tenantId, source, sourceId, day: date(day), account: l.account, branchId: l.branchId ?? null, amount: l.amount, base: l.base ?? 0, nameAr: name, at: riyadhMoment(day, '20:00') })) });
  const inside = (day: Day) => day >= on && day <= today;

  const spend = async (e: { what: string; kind: ExpenseKind; amount: number; day: Day; invoice: boolean; branch?: string; monthly?: boolean; seriesId?: string | null }): Promise<string> => {
    const amount = Math.round(e.amount * RIYAL), vat = e.invoice ? vatIncluded(amount) : 0, branchId = e.branch ? (who.branches.get(e.branch) ?? null) : null, paid = { method: 'bank_transfer' as const, drawerId: null, branchId };
    const row = await tx.booksExpense.create({
      data: { tenantId, what: e.what, kind: e.kind, amount, vat, ...paid, day: date(e.day), monthly: e.monthly ?? false, seriesId: e.seriesId ?? null, staffId: who.owner, at: riyadhMoment(e.day, '20:00') }, select: { id: true },
    });
    await write('expense', row.id, e.day, e.what, expenseLines({ kind: e.kind, amount, vat, ...paid }, { team: e.kind !== 'pay', stock: true }));
    return row.id;
  };
  const move = async (kind: MoveKind, amount: number, account: 'bank' | 'cash', day: Day) => {
    if (!inside(day)) return;
    const row = await tx.booksMove.create({ data: { tenantId, kind, amount: amount * RIYAL, account, day: date(day), staffId: who.owner, at: riyadhMoment(day, '20:30') }, select: { id: true } });
    await write('move', row.id, day, null, moveLines({ kind, amount: amount * RIYAL, box: { account, drawerId: null } }));
  };

  // The bank, set right on the first day: customers had paid into it before.
  const before = await tx.payment.aggregate({ where: { tenantId, method: { not: 'cash' }, at: { lt: onAt } }, _sum: { amount: true } });
  for (const [account, known, holds] of [['bank', before._sum.amount ?? 0, BANK * RIYAL], ['cash', 0, 0]] as const) {
    const row = await tx.booksMove.create({ data: { tenantId, kind: 'right', amount: holds, account, why: 'owner', day: date(on), staffId: who.owner, at: onAt }, select: { id: true } });
    if (holds) await write('move', row.id, on, null, rightLines(account, known, holds, 'owner'));
  }
  for (const m of demoMonthly) {
    let first: string | null = null;
    for (const of of months) {
      const day = `${of}-${String(m.day).padStart(2, '0')}`;
      if (!inside(day) || (m.waits && of === month)) continue;
      const id = await spend({ ...m, day, invoice: true, monthly: true, seriesId: first });
      first ??= id;
    }
  }
  for (const e of demoSpent) await spend({ ...e, day: addDays(today, -e.daysAgo) });
  for (const [i, amount] of WAGES.entries()) {
    const day = lastOf(months[i] ?? month);
    if (inside(day)) await spend({ what: 'رواتب الشهر', kind: 'pay', amount, day, invoice: false });
  }
  for (const of of months) await move('took', TAKES, 'bank', `${of}-28`);
  await move('deposit', 1_500, 'cash', addDays(today, -6));

  // The other sections' papers: they wait for the accounts, which take them the first time they are opened.
  const said = [
    ...(await tx.buyBill.findMany({ where: { tenantId, removedAt: null }, select: { id: true } })).map((x) => ({ kind: 'bill.recorded', entityId: x.id })),
    ...(await tx.buyPayment.findMany({ where: { tenantId }, select: { id: true } })).map((x) => ({ kind: 'supplier.paid', entityId: x.id })),
    ...(await tx.teamPayroll.findMany({ where: { tenantId, undoneAt: null }, select: { id: true } })).map((x) => ({ kind: 'wages.recorded', entityId: x.id })),
    ...(await tx.teamPayslip.findMany({ where: { tenantId, paidAt: { not: null } }, select: { id: true } })).map((x) => ({ kind: 'wages.paid', entityId: x.id })),
    ...(await tx.teamAdvance.findMany({ where: { tenantId, method: { not: null } }, select: { id: true } })).map((x) => ({ kind: 'advance.recorded', entityId: x.id })),
    ...(await tx.stockMove.findMany({ where: { tenantId, kind: { in: ['off', 'count'] } }, select: { id: true } })).map((x) => ({ kind: 'stock.adjusted', entityId: x.id })),
  ];
  await tx.shopEvent.createMany({ data: said.map((s) => ({ ...s, tenantId, at: new Date(now) })) });

  // The returns of the quarters that are over, filed and paid some days before their last day.
  for (const back of [2, 1]) {
    const q = quarterOf(today, back), day = addDays(returnDue(q), -4), within = { gte: date(q.from), lte: date(q.to) };
    if (!inside(day)) continue;
    const sales = await tx.invoice.aggregate({ where: { tenantId, issuedAt: { gte: riyadhMoment(q.from), lt: riyadhMoment(addDays(q.to, 1)) } }, _sum: { vat: true } });
    const spent = await tx.booksExpense.aggregate({ where: { tenantId, day: within }, _sum: { vat: true } }), bills = await tx.buyBill.aggregate({ where: { tenantId, removedAt: null, kind: 'invoice', day: within }, _sum: { vat: true } });
    const due = (sales._sum.vat ?? 0) - (spent._sum.vat ?? 0) - (bills._sum.vat ?? 0);
    if (due > 0) await spend({ what: `ضريبة القيمة المضافة ${quarterKey(q)}`, kind: 'vat', amount: due / RIYAL, day, invoice: false });
  }

  // What a company owes since it took its order: it was reminded once.
  const late = await tx.order.findFirst({ where: { tenantId, number: 1024 }, select: { id: true } });
  if (late) await tx.booksReminder.create({ data: { tenantId, orderId: late.id, staffId: who.owner, at: new Date(now - 10 * DAY_MS) } });
}
