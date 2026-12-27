import 'server-only';
import { firstOf, isMonth, lastOf, monthAfter, monthOf, riyadhDay, type Day, type Month, type Quarter } from '@/domain/calendar';
import { expenseLines, kindsFor, readExpense, settles, type ExpenseField, type ExpenseInput, type ExpenseKind, type ExpenseProblem } from '@/domain/modules/books/expense';
import { payableQuarters, quarterKey } from '@/domain/modules/books/vat';
import type { PaymentMethod } from '@/domain/order';
import { audit } from '../../audit';
import { drawersToPayFrom, payFromDrawer, putBackInDrawer } from '../../drawer';
import { isUuid } from '../../ids';
import { saveOnce, type SavedBefore, type Send } from '../../once';
import type { BranchOption } from '../../orders';
import type { Viewer } from '../../permissions';
import { withTenant, type TenantDb } from '../../tenant';
import { assertModule } from '../gate';
import { assertRunsBooks } from './access';
import { closedMonth, dateOf, dayOf, post } from './ledger';
import { withBooks } from './open';
import { waysOf } from './shop';

/** What the shop spends (decision 462): each expense in the ledger the moment it is recorded, and those that come every month asked about until they are. */

export interface ExpenseRow {
  id: string;
  what: string;
  kind: ExpenseKind;
  amount: number;
  vat: number;
  method: PaymentMethod;
  drawer: { nameAr: string; nameEn: string | null } | null;
  branch: { nameAr: string; nameEn: string | null } | null;
  day: Day;
  monthly: boolean;
  /** It pays what was owed, so it is no cost */
  settles: boolean;
}

/** One that comes every month and isn't recorded for this one yet. */
export interface AgainRow {
  id: string;
  what: string;
  kind: ExpenseKind;
  amount: number;
  last: Day;
}

export interface ExpensesView {
  month: Month;
  today: Day;
  before: Month | null;
  after: Month | null;
  closed: boolean;
  rows: ExpenseRow[];
  again: AgainRow[];
  total: number;
  vat: number;
  /** Those that could have had a tax invoice, and have none */
  noInvoice: number;
  /** Registered for VAT */
  registered: boolean;
}

const SELECT = {
  id: true, what: true, kind: true, amount: true, vat: true, method: true, day: true, monthly: true, seriesId: true,
  drawer: { select: { nameAr: true, nameEn: true } }, branch: { select: { nameAr: true, nameEn: true } },
} as const;

/** The last of each that comes every month, where this month has none yet. */
export async function dueAgain(tx: TenantDb, today: Day): Promise<AgainRow[]> {
  const month = monthOf(today);
  const rows = await tx.booksExpense.findMany({
    where: { removedAt: null, day: { gte: dateOf(firstOf(monthAfter(month, -2))) } }, orderBy: [{ day: 'desc' }, { at: 'desc' }],
    select: { id: true, what: true, kind: true, amount: true, day: true, monthly: true, seriesId: true },
  });
  const latest = new Map<string, (typeof rows)[number]>();
  for (const r of rows) if (!latest.has(r.seriesId ?? r.id)) latest.set(r.seriesId ?? r.id, r);
  return [...latest.values()]
    .filter((r) => r.monthly && monthOf(dayOf(r.day)) < month)
    .map((r) => ({ id: r.id, what: r.what, kind: r.kind as ExpenseKind, amount: r.amount, last: dayOf(r.day) }))
    .sort((a, b) => a.last.slice(8).localeCompare(b.last.slice(8)));
}

export async function expensesView(viewer: Viewer, asked: string | null, now: Date = new Date()): Promise<ExpensesView> {
  return withBooks(viewer, now, async (tx, today) => {
    const current = monthOf(today), oldest = monthAfter(current, -24), month = asked && isMonth(asked) && asked <= current && asked >= oldest ? asked : current;
    const ways = await waysOf(tx, now), closed = await closedMonth(tx);
    const rows = await tx.booksExpense.findMany({ where: { removedAt: null, day: { gte: dateOf(firstOf(month)), lte: dateOf(lastOf(month)) } }, orderBy: [{ day: 'desc' }, { at: 'desc' }], select: SELECT });
    return {
      month, today, before: month > oldest ? monthAfter(month, -1) : null, after: month < current ? monthAfter(month) : null, closed: closed !== null && month <= closed,
      rows: rows.map(({ day, kind, seriesId: _, ...r }) => ({ ...r, kind: kind as ExpenseKind, day: dayOf(day), settles: settles(kind as ExpenseKind, ways) })),
      again: month === current ? await dueAgain(tx, today) : [],
      total: rows.reduce((s, r) => s + r.amount, 0), vat: rows.reduce((s, r) => s + r.vat, 0),
      noInvoice: rows.filter((r) => !r.vat && !['gov', 'pay', 'insurance', 'vat'].includes(r.kind)).length, registered: ways.vat,
    };
  });
}

export interface ExpenseForm {
  today: Day;
  kinds: ExpenseKind[];
  /** Kinds that pay what is owed already */
  settling: ExpenseKind[];
  drawers: (BranchOption & { held: number | null })[];
  branches: BranchOption[];
  registered: boolean;
  /** The quarters whose VAT can have been paid, the last one over first */
  quarters: string[];
  /** Last month's, when it is recorded again; or what somebody came to pay */
  start: Partial<ExpenseInput> & { seriesOf?: string };
}

/** `like`: an expense that comes every month, recorded again. */
export async function expenseForm(viewer: Viewer, like: string | null, now: Date = new Date()): Promise<ExpenseForm> {
  return withBooks(viewer, now, async (tx, today) => {
    const ways = await waysOf(tx, now), kinds = kindsFor(ways);
    const before = like && isUuid(like) ? await tx.booksExpense.findFirst({ where: { id: like, removedAt: null }, select: { id: true, what: true, kind: true, amount: true, vat: true, method: true, drawerId: true, branchId: true, day: true, monthly: true } }) : null;
    return {
      today, kinds, settling: kinds.filter((k) => settles(k, ways)), drawers: await drawersToPayFrom(tx), registered: ways.vat, quarters: payableQuarters(today),
      branches: await tx.branch.findMany({ where: { active: true }, orderBy: [{ sortOrder: 'asc' }, { createdAt: 'asc' }], select: { id: true, nameAr: true, nameEn: true } }),
      start: before
        ? {
            what: before.what, kind: before.kind, amount: String(before.amount / 100), invoice: before.vat > 0, from: before.drawerId ? `drawer:${before.drawerId}` : before.method, branch: before.branchId ?? '',
            monthly: before.monthly, seriesOf: before.id,
          }
        : {},
    };
  });
}

type Recorded = { ok: true; id: string; amount: number };
export type RecordExpenseResult =
  | Recorded
  | { ok: false; reason: 'invalid'; problems: Partial<Record<ExpenseField, ExpenseProblem>> }
  | { ok: false; reason: 'notEnough'; held: number }
  | SavedBefore<Recorded>;

/** `seriesOf`: the one it comes after, when it is the month's of one that comes every month. */
export async function recordExpense(viewer: Viewer, input: ExpenseInput & { seriesOf?: string | null }, send: Send | null = null, now: Date = new Date()): Promise<RecordExpenseResult> {
  assertRunsBooks(viewer);
  const today = riyadhDay(now);
  return saveOnce(viewer.tenantId, send, 'books.expense', async (tx): Promise<Exclude<RecordExpenseResult, SavedBefore<Recorded>>> => {
    await assertModule(tx, 'books', now);
    const ways = await waysOf(tx, now), branches = (await tx.branch.findMany({ where: { active: true }, select: { id: true } })).map((b) => b.id);
    const { data, problems } = readExpense(input, { ...ways, branches }, today);
    if (Object.keys(problems).length) return { ok: false, reason: 'invalid', problems };
    const before = input.seriesOf && isUuid(input.seriesOf) ? await tx.booksExpense.findFirst({ where: { id: input.seriesOf }, select: { id: true, seriesId: true } }) : null;
    const id = crypto.randomUUID();
    if (data.drawerId) {
      if (!isUuid(data.drawerId)) return { ok: false, reason: 'invalid', problems: { from: 'gone' } };
      const out = await payFromDrawer(tx, { branchId: data.drawerId, amount: data.amount, kind: 'expense', nameAr: data.what, nameEn: null, entityId: id, staffId: viewer.staffId, at: now });
      if (!out.ok) return out.reason === 'notEnough' ? out : { ok: false, reason: 'invalid', problems: { from: 'gone' } };
    }
    const { day, ...rest } = data;
    await tx.booksExpense.create({ data: { ...rest, id, day: dateOf(day), seriesId: before ? (before.seriesId ?? before.id) : null, staffId: viewer.staffId, at: now } });
    await post(tx, 'expense', id, { day, ref: null, nameAr: data.what, nameEn: null, lines: expenseLines(data, ways) }, now);
    await audit(tx, { actorId: viewer.staffId, action: 'books.spent', entity: 'books_expense', entityId: id, after: { kind: data.kind, amount: data.amount, method: data.method, branch: data.drawerId } });
    return { ok: true, id, amount: data.amount };
  });
}

/** It was recorded by mistake: the drawer has its cash again, and the ledger takes it back. */
export async function removeExpense(viewer: Viewer, id: string, now: Date = new Date()): Promise<{ ok: true; month: Month } | { ok: false }> {
  assertRunsBooks(viewer);
  if (!isUuid(id)) return { ok: false };
  return withTenant(viewer.tenantId, async (tx): Promise<{ ok: true; month: Month } | { ok: false }> => {
    await assertModule(tx, 'books', now);
    const [locked] = await tx.$queryRaw<{ id: string }[]>`SELECT id FROM books_expenses WHERE id = ${id}::uuid FOR UPDATE`;
    if (!locked) return { ok: false };
    const e = await tx.booksExpense.findUniqueOrThrow({ where: { id }, select: { kind: true, amount: true, day: true, drawerId: true, removedAt: true } }), month = monthOf(dayOf(e.day));
    if (e.removedAt) return { ok: true, month };
    if (e.drawerId) await putBackInDrawer(tx, { entityId: id, correctedBy: id, staffId: viewer.staffId, at: now });
    await tx.booksExpense.update({ where: { id }, data: { removedAt: now } });
    await post(tx, 'expense', id, null, now);
    await audit(tx, { actorId: viewer.staffId, action: 'books.spent_undone', entity: 'books_expense', entityId: id, after: { kind: e.kind, amount: e.amount } });
    return { ok: true, month };
  });
}

/** It doesn't come every month any more: Khayt stops asking about it. */
export async function stopAsking(viewer: Viewer, id: string, now: Date = new Date()): Promise<boolean> {
  assertRunsBooks(viewer);
  if (!isUuid(id)) return false;
  return withTenant(viewer.tenantId, async (tx) => {
    await assertModule(tx, 'books', now);
    return (await tx.booksExpense.updateMany({ where: { id, removedAt: null }, data: { monthly: false } })).count > 0;
  });
}

/** What was paid the authority for a quarter, whenever it was. */
export async function vatPaidFor(tx: TenantDb, q: Quarter): Promise<{ amount: number; day: Day } | null> {
  const rows = await tx.booksExpense.findMany({ where: { kind: 'vat', quarter: quarterKey(q), removedAt: null }, orderBy: { day: 'desc' }, select: { amount: true, day: true } });
  return rows[0] ? { amount: rows.reduce((s, r) => s + r.amount, 0), day: dayOf(rows[0].day) } : null;
}
