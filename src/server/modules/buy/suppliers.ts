import 'server-only';
import { parseRiyals } from '@/domain/amounts';
import { addDays, riyadhDay, type Day } from '@/domain/calendar';
import { dueOf, statementOf, type Due, type StatementRow } from '@/domain/modules/buy/account';
import { priceSteps, type PriceStep } from '@/domain/modules/buy/record';
import { readSupplier, type FieldProblem, type SupplierData, type SupplierField, type SupplierInput } from '@/domain/modules/buy/supplier';
import { totalsOf, type LineUnit, type PurchaseState } from '@/domain/modules/buy/order';
import { VAT_PERCENT, type PaymentMethod } from '@/domain/order';
import { audit } from '../../audit';
import { isUuid } from '../../ids';
import { saveOnce, type SavedBefore, type Send } from '../../once';
import type { Viewer } from '../../permissions';
import { withTenant, type TenantDb } from '../../tenant';
import { emit } from '../events';
import { assertModule } from '../gate';
import { assertBuys } from './access';
import { dateOf, loadAccount, loadAccounts, loadOrders, lockSupplier, type Purchase } from './load';
import { reprice } from './prices';

/*
 * The shop's suppliers (decision 431): the list with what is owed to each, one's own page with its
 * account, and its form. Only the owner opens them.
 */

export interface SupplierRow {
  id: string;
  nameAr: string;
  nameEn: string | null;
  person: string | null;
  mobile: string | null;
  place: string | null;
  sells: string | null;
  creditDays: number;
  active: boolean;
  /** Purchase orders, those cancelled left out */
  orders: number;
  owed: number;
  /** Of that, what is past its day */
  late: number;
  ahead: number;
}

/** Every supplier: those in use first, and of them the ones the shop owes most. */
export async function supplierList(viewer: Viewer, now: Date = new Date()): Promise<SupplierRow[]> {
  assertBuys(viewer);
  return withTenant(viewer.tenantId, async (tx) => {
    await assertModule(tx, 'buy', now);
    const accounts = await loadAccounts(tx);
    const rows = await tx.buySupplier.findMany({
      orderBy: { nameAr: 'asc' },
      select: { id: true, nameAr: true, nameEn: true, person: true, mobile: true, place: true, sells: true, creditDays: true, active: true, _count: { select: { orders: { where: { cancelledAt: null } } } } },
    });
    return rows
      .map(({ _count, ...s }): SupplierRow => {
        const account = accounts.get(s.id);
        const due = account ? dueOf(openBills(account), riyadhDay(now)) : null;
        return { ...s, orders: _count.orders, owed: account?.owed ?? 0, ahead: account?.ahead ?? 0, late: (due?.late ?? 0) + (due?.veryLate ?? 0) };
      })
      .sort((a, b) => Number(b.active) - Number(a.active) || b.owed - a.owed);
  });
}

/** The invoices with something left to pay, as they fall due. */
export function openBills(account: Awaited<ReturnType<typeof loadAccount>>): { id: string; number: string | null; kind: string; day: Day; dueOn: Day; total: number; open: number }[] {
  return account.bills
    .flatMap((b) => { const open = account.open.get(b.id) ?? 0; return open ? [{ id: b.id, number: b.number, kind: b.kind, day: b.day, dueOn: b.dueOn, total: b.total, open }] : []; })
    .sort((a, b) => a.dueOn.localeCompare(b.dueOn) || a.day.localeCompare(b.day));
}

/** A row of the account, with what its page and its amount say of it. */
export type StatementLine = StatementRow & {
  /** An invoice's or a credit note's own number */
  number: string | null;
  /** How it was paid; the payment that this one takes back, and whether it was taken back itself */
  method: PaymentMethod | null;
  note: string | null;
  correctsId: string | null;
  corrected: boolean;
};

/** What one thing cost from this supplier, over its orders. */
export interface GoodPrices {
  key: string;
  nameAr: string;
  nameEn: string | null;
  unit: LineUnit;
  steps: PriceStep[];
}

export interface SupplierPage extends SupplierData {
  id: string;
  owed: number;
  ahead: number;
  due: Due;
  open: ReturnType<typeof openBills>;
  /** The latest first */
  statement: StatementLine[];
  orders: { number: number; state: PurchaseState; expectedOn: Day; createdAt: Date; total: number; unpriced: number }[];
  prices: GoodPrices[];
}

const ORDERS_SHOWN = 10;

export async function supplierPage(viewer: Viewer, id: string, now: Date = new Date()): Promise<SupplierPage | null> {
  assertBuys(viewer);
  if (!isUuid(id)) return null;
  return withTenant(viewer.tenantId, async (tx) => {
    await assertModule(tx, 'buy', now);
    const row = await tx.buySupplier.findUnique({ where: { id } });
    if (!row) return null;
    const account = await loadAccount(tx, id);
    const orders = await loadOrders(tx, { supplierId: id });
    const open = openBills(account);
    const billOf = new Map(account.bills.map((b) => [b.id, b]));
    const paidOf = new Map(account.payments.map((p) => [p.id, p]));
    const takenBack = new Set(account.payments.flatMap((p) => p.correctsId ?? []));
    return {
      id, nameAr: row.nameAr, nameEn: row.nameEn, person: row.person, mobile: row.mobile, place: row.place, sells: row.sells, vatNumber: row.vatNumber, iban: row.iban,
      creditDays: row.creditDays, language: row.language, notes: row.notes, active: row.active,
      owed: account.owed, ahead: account.ahead, due: dueOf(open, riyadhDay(now)), open,
      statement: statementOf(account.bills, account.payments)
        .map((r) => {
          const paid = paidOf.get(r.id);
          return { ...r, number: billOf.get(r.id)?.number ?? null, method: paid?.method ?? null, note: paid?.note ?? null, correctsId: paid?.correctsId ?? null, corrected: takenBack.has(r.id) };
        })
        .reverse(),
      orders: orders.slice(0, ORDERS_SHOWN).map((o) => { const { total, unpriced } = totalsOf(o.lines, o.vatPercent); return { number: o.number, state: o.state, expectedOn: o.expectedOn, createdAt: o.createdAt, total, unpriced }; }),
      prices: pricesOf(orders),
    };
  });
}

/** The things bought more than once, or at more than one price, those whose price moved first. */
function pricesOf(orders: readonly Purchase[]): GoodPrices[] {
  const byGood = new Map<string, Omit<GoodPrices, 'steps'> & { at: { on: Day; price: number }[] }>();
  for (const o of orders) {
    if (o.state === 'cancelled') continue;
    for (const l of o.lines) {
      if (l.price === null) continue;
      const key = `${l.stockId ?? l.nameAr.toLowerCase()} ${l.unit}`;
      const good = byGood.get(key) ?? { key, nameAr: l.nameAr, nameEn: l.nameEn, unit: l.unit, at: [] };
      good.at.push({ on: riyadhDay(o.createdAt), price: l.price });
      byGood.set(key, good);
    }
  }
  return [...byGood.values()].map(({ at, ...good }) => ({ ...good, steps: priceSteps(at) })).sort((a, b) => b.steps.length - a.steps.length);
}

/* ---------- its form ---------- */

export type SupplierFormField = SupplierField | 'opening';

/** Its own fields, for its form; `opening`: what was owed before Khayt was never said. */
export async function supplierFields(viewer: Viewer, id: string): Promise<(SupplierData & { id: string; opening: boolean }) | null> {
  assertBuys(viewer);
  if (!isUuid(id)) return null;
  return withTenant(viewer.tenantId, async (tx) => {
    await assertModule(tx, 'buy');
    const row = await tx.buySupplier.findUnique({ where: { id }, include: { bills: { where: { kind: 'opening', removedAt: null }, select: { id: true }, take: 1 } } });
    return row && {
      id, nameAr: row.nameAr, nameEn: row.nameEn, person: row.person, mobile: row.mobile, place: row.place, sells: row.sells, vatNumber: row.vatNumber, iban: row.iban,
      creditDays: row.creditDays, language: row.language, notes: row.notes, active: row.active, opening: !row.bills.length,
    };
  });
}

type Saved = { ok: true; id: string };
export type SaveSupplierResult = Saved | { ok: false; reason: 'notFound' } | { ok: false; reason: 'invalid'; problems: Partial<Record<SupplierFormField, FieldProblem>> } | SavedBefore<Saved>;

/** Adds a supplier, or changes one (`id`). `opening`: what the shop owed it before Khayt, once. */
export async function saveSupplier(viewer: Viewer, id: string | null, input: SupplierInput & { opening: string }, send: Send | null = null): Promise<SaveSupplierResult> {
  assertBuys(viewer);
  if (id !== null && !isUuid(id)) return { ok: false, reason: 'notFound' };
  const read = readSupplier(input);
  const problems: Partial<Record<SupplierFormField, FieldProblem>> = { ...read.problems };
  const opening = input.opening.trim() ? parseRiyals(input.opening) : 0;
  if (opening === null) problems.opening = 'invalid';
  if (Object.keys(problems).length) return { ok: false, reason: 'invalid', problems };
  const { data } = read;
  const now = new Date();
  return saveOnce(viewer.tenantId, send, `buy.supplier:${id ?? 'new'}`, async (tx): Promise<Saved | { ok: false; reason: 'notFound' }> => {
    await assertModule(tx, 'buy', now);
    if (id === null) {
      const supplier = await tx.buySupplier.create({ data, select: { id: true } });
      await audit(tx, { actorId: viewer.staffId, action: 'buy.supplier_added', entity: 'buy_supplier', entityId: supplier.id, after: { opening: opening ?? 0 } });
      if (opening) await openAccount(tx, viewer, supplier.id, opening, data.creditDays, now);
      return { ok: true, id: supplier.id };
    }
    // Its orders are held first, as whoever receives one of them does.
    if (await vatChanges(tx, id, data)) await tx.$queryRaw`SELECT id FROM buy_orders WHERE supplier_id = ${id}::uuid ORDER BY number FOR UPDATE`;
    if (!(await lockSupplier(tx, id))) return { ok: false, reason: 'notFound' };
    const before = await tx.buySupplier.findUniqueOrThrow({ where: { id } });
    const changed = (Object.keys(data) as (keyof SupplierData)[]).filter((k) => before[k] !== data[k]);
    if (changed.length) {
      await tx.buySupplier.update({ where: { id }, data });
      // Which of its details, never what they are: the log can't be changed, and some of them are a person's.
      await audit(tx, { actorId: viewer.staffId, action: 'buy.supplier_changed', entity: 'buy_supplier', entityId: id, after: { changed } });
    }
    if (!!before.vatNumber !== !!data.vatNumber) await vatOfOrders(tx, id, data.vatNumber ? VAT_PERCENT : 0);
    if (opening && !(await tx.buyBill.findFirst({ where: { supplierId: id, kind: 'opening', removedAt: null }, select: { id: true } }))) await openAccount(tx, viewer, id, opening, data.creditDays, now);
    return { ok: true, id };
  });
}

/** What was owed before Khayt: to be paid by the supplier's own days from today, until the owner says another day. */
async function openAccount(tx: TenantDb, viewer: Viewer, supplierId: string, total: number, creditDays: number, now: Date): Promise<void> {
  const today = riyadhDay(now);
  const bill = await tx.buyBill.create({ data: { supplierId, kind: 'opening', day: dateOf(today), dueOn: dateOf(addDays(today, creditDays)), total, vat: 0, staffId: viewer.staffId, createdAt: now }, select: { id: true } });
  await emit(tx, 'bill.recorded', bill.id, now);
  await audit(tx, { actorId: viewer.staffId, action: 'buy.bill_added', entity: 'buy_bill', entityId: bill.id, after: { supplierId, kind: 'opening', number: null, total } });
}

async function vatChanges(tx: TenantDb, id: string, data: SupplierData): Promise<boolean> {
  const before = await tx.buySupplier.findUnique({ where: { id }, select: { vatNumber: true } });
  return before !== null && !!before.vatNumber !== !!data.vatNumber;
}

/** It turned out to add VAT to its prices, or not to: so do its orders that no invoice was recorded for, and what their rolls cost follows. */
async function vatOfOrders(tx: TenantDb, supplierId: string, vatPercent: number): Promise<void> {
  const orders = await loadOrders(tx, { supplierId, cancelledAt: null, vatPercent: { not: vatPercent }, bills: { none: { removedAt: null } }, receipts: { none: { billId: { not: null } } } });
  for (const o of orders) {
    await tx.buyOrder.update({ where: { id: o.id }, data: { vatPercent } });
    await reprice(tx, o, { ...o, vatPercent });
  }
}
