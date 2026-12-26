import 'server-only';
import { quarterOf, riyadhDay, type Day, type Quarter } from '@/domain/calendar';
import { purchasesVat, dueOf, type BillKind, type Due, type PurchasesVat } from '@/domain/modules/buy/account';
import { readBill, type BillData, type BillField, type BillInput, type BillProblem } from '@/domain/modules/buy/bill';
import { isBoughtFor, type BoughtFor } from '@/domain/modules/buy/share';
import { gapOf, shortageOf, valueOf, type LineUnit, type Shortage } from '@/domain/modules/buy/order';
import { purchaseNumber, type PaymentMethod } from '@/domain/order';
import { audit } from '../../audit';
import { drawersToPayFrom } from '../../drawer';
import { isUuid } from '../../ids';
import { saveOnce, type SavedBefore, type Send } from '../../once';
import type { Viewer } from '../../permissions';
import { withTenant, type TenantDb } from '../../tenant';
import { emit } from '../events';
import { assertModule, moduleRunning } from '../gate';
import { assertBuys } from './access';
import { dateOf, kindOf, loadAccount, loadAccounts, loadOrders, lockSupplier, supplierNames, type Bill, type Purchase } from './load';
import { takesVatOff } from './prices';

/*
 * The suppliers' invoices and credit notes (decision 436): the list, one's own page with what it is for
 * and what is left to pay, and its form. One recorded by mistake is taken out: it stays in the database
 * and is in no figure any more. Only the owner opens them.
 */

type Name = { nameAr: string; nameEn: string | null };

export interface BillRow {
  id: string;
  kind: BillKind;
  number: string | null;
  supplierId: string;
  supplier: Name;
  day: Day;
  dueOn: Day;
  total: number;
  open: number;
  /** The purchase orders it is for */
  orders: number[];
}

/** A delivery that no invoice was recorded for. */
export interface Unbilled {
  receiptId: string;
  order: number;
  supplierId: string;
  supplier: Name;
  at: Date;
  theirNumber: string | null;
  /** What its goods come to by the order's prices; null when one has no price */
  value: number | null;
}

export interface BillList {
  /** With something left to pay, as they fall due */
  open: BillRow[];
  /** Paid in full, and the credit notes: the latest first */
  past: BillRow[];
  /** Where the older ones start; null when there are none */
  older: string | null;
  owed: number;
  ahead: number;
  due: Due;
  unbilled: Unbilled[];
  /** This quarter's and the last one's; null in a shop that isn't registered for VAT */
  vat: { quarter: Quarter; figures: PurchasesVat }[] | null;
  suppliers: number;
}

export const BILLS_PAGE = 30;

/** The orders that invoices are for, by the invoice: those whose deliveries it covers, and the one it names. */
async function ordersOfBills(tx: TenantDb, ids: readonly string[]): Promise<Map<string, number[]>> {
  const orders = ids.length
    ? await tx.buyOrder.findMany({
        where: { OR: [{ receipts: { some: { billId: { in: [...ids] } } } }, { bills: { some: { id: { in: [...ids] } } } }] }, orderBy: { number: 'asc' },
        select: { number: true, receipts: { select: { billId: true } }, bills: { select: { id: true } } },
      })
    : [];
  const map = new Map<string, number[]>();
  for (const o of orders) for (const id of new Set([...o.receipts.flatMap((r) => r.billId ?? []), ...o.bills.map((b) => b.id)])) map.set(id, [...(map.get(id) ?? []), o.number]);
  return map;
}

/** Goods that came without an invoice being recorded, and that one is to come for: the oldest first. */
export async function unbilled(tx: TenantDb, supplierId?: string): Promise<Unbilled[]> {
  const orders = await loadOrders(tx, { ...(supplierId ? { supplierId } : {}), receipts: { some: { billId: null, noBill: false } } });
  return orders
    .flatMap((o) =>
      o.receipts.flatMap((r): Unbilled[] => {
        if (r.billId || r.noBill || !o.moves.some((m) => m.receiptId === r.id && m.kind === 'in')) return [];
        const value = valueOf(o, new Set([r.id]));
        // Everything it brought went back for its value: there is nothing to invoice.
        if (!value.unpriced && !value.total) return [];
        return [{ receiptId: r.id, order: o.number, supplierId: o.supplierId, supplier: o.supplier, at: r.at, theirNumber: r.theirNumber, value: value.unpriced ? null : value.total }];
      }),
    )
    .sort((a, b) => a.at.getTime() - b.at.getTime());
}

/** `before`: the id of the last paid invoice that was read. */
export async function billList(viewer: Viewer, before: string | null, now: Date = new Date()): Promise<BillList> {
  assertBuys(viewer);
  const today = riyadhDay(now);
  return withTenant(viewer.tenantId, async (tx) => {
    await assertModule(tx, 'buy', now);
    const accounts = [...(await loadAccounts(tx)).values()];
    const all = accounts.flatMap((a) => a.bills.map((b) => ({ ...b, open: a.open.get(b.id) ?? 0 })));
    const names = await supplierNames(tx, all.map((b) => b.supplierId));
    const orders = await ordersOfBills(tx, all.map((b) => b.id));
    const rowOf = (b: Bill & { open: number }): BillRow => ({
      id: b.id, kind: b.kind, number: b.number, supplierId: b.supplierId, supplier: names.get(b.supplierId) ?? { nameAr: '', nameEn: null }, day: b.day, dueOn: b.dueOn, total: b.total, open: b.open,
      orders: orders.get(b.id) ?? [],
    });
    const open = all.filter((b) => b.open).sort((a, b) => a.dueOn.localeCompare(b.dueOn) || a.day.localeCompare(b.day));
    const past = all.filter((b) => !b.open).sort((a, b) => b.day.localeCompare(a.day) || b.at.getTime() - a.at.getTime());
    const from = before === null ? 0 : past.findIndex((b) => b.id === before) + 1;
    const page = past.slice(from, from + BILLS_PAGE);
    const quarters = [quarterOf(today), quarterOf(today, 1)];
    return {
      open: open.map(rowOf), past: page.map(rowOf), older: past.length > from + BILLS_PAGE ? (page.at(-1)?.id ?? null) : null,
      owed: accounts.reduce((sum, a) => sum + a.owed, 0), ahead: accounts.reduce((sum, a) => sum + a.ahead, 0), due: dueOf(open, today), unbilled: await unbilled(tx),
      vat: (await takesVatOff(tx)) ? quarters.map((quarter) => ({ quarter, figures: purchasesVat(all.filter((b) => b.day >= quarter.from && b.day <= quarter.to)) })) : null,
      suppliers: await tx.buySupplier.count(),
    };
  });
}

/* ---------- one invoice ---------- */

export interface BillPayment {
  id: string;
  amount: number;
  method: PaymentMethod;
  branch: Name | null;
  on: Day;
  note: string | null;
  by: Name;
  /** Taken back since; or it takes another one back */
  corrected: boolean;
  correction: boolean;
}

export interface BillPage {
  id: string;
  kind: BillKind;
  number: string | null;
  supplier: Name & { id: string; iban: string | null; vat: boolean };
  day: Day;
  dueOn: Day;
  total: number;
  vat: number;
  note: string | null;
  open: number;
  /** What the shop owes this supplier in all */
  owed: number;
  /** The invoice a credit note lowers */
  credits: { id: string; number: string | null } | null;
  /** What the shop said it was for, where nothing else does */
  bought: BoughtFor | null;
  /** The deliveries it is for, and the order it was recorded ahead of */
  goods: { order: number; at: Date | null; lines: (Name & { unit: LineUnit; count: number; cm: number | null })[] }[];
  /** More than its goods come to by the order's prices, or less; and what was taken off them, which a credit note says */
  gap: number | null;
  off: number;
  shortages: (Name & Shortage & { order: number; lineId: string })[];
  lowered: { id: string; number: string | null; day: Day; total: number }[];
  payments: BillPayment[];
  /** Paid on the supplier's account without naming this invoice, or left over from another */
  fromAccount: number;
}

export async function billPage(viewer: Viewer, id: string, now: Date = new Date()): Promise<BillPage | null> {
  assertBuys(viewer);
  if (!isUuid(id)) return null;
  return withTenant(viewer.tenantId, async (tx) => {
    await assertModule(tx, 'buy', now);
    const found = await tx.buyBill.findFirst({ where: { id, removedAt: null }, select: { supplierId: true, note: true, bought: true, supplier: { select: { id: true, nameAr: true, nameEn: true, iban: true, vatNumber: true } } } });
    if (!found) return null;
    const account = await loadAccount(tx, found.supplierId);
    const bill = account.bills.find((b) => b.id === id);
    if (!bill) return null;
    const orders = await loadOrders(tx, { OR: [{ receipts: { some: { billId: id } } }, ...(bill.orderId ? [{ id: bill.orderId }] : [])] });
    const lowered = account.bills.filter((b) => b.kind === 'credit' && b.creditsId === id);
    const payments = await tx.buyPayment.findMany({
      where: { billId: id }, orderBy: [{ paidOn: 'desc' }, { at: 'desc' }],
      select: { id: true, amount: true, method: true, paidOn: true, note: true, correctsId: true, correctedBy: { select: { id: true } }, branch: { select: { nameAr: true, nameEn: true } }, staff: { select: { nameAr: true, nameEn: true } } },
    });
    const covers = (o: Purchase) => new Set(o.receipts.flatMap((r) => (r.billId === id ? [r.id] : [])));
    const goods = orders.reverse().flatMap((o): BillPage['goods'] => {
      const receipts = o.receipts.filter((r) => r.billId === id);
      if (!receipts.length) return [{ order: o.number, at: null, lines: [] }];
      return receipts.map((r) => {
        const came = o.moves.filter((m) => m.receiptId === r.id && m.kind === 'in');
        const lines = o.lines.flatMap((l) => {
          const of = came.filter((m) => m.lineId === l.id);
          return of.length ? [{ nameAr: l.nameAr, nameEn: l.nameEn, unit: l.unit, count: of.reduce((sum, m) => sum + m.count, 0), cm: l.kind === 'cloth' && of.every((m) => m.content !== null) ? of.reduce((sum, m) => sum + (m.content ?? 0) * m.count, 0) : null }] : [];
        });
        return { order: o.number, at: r.at, lines };
      });
    });
    const values = orders.flatMap((o) => (covers(o).size ? [valueOf(o, covers(o))] : []));
    const value = values.reduce((sum, v) => ({ total: sum.total + v.total, off: sum.off + v.off, unpriced: sum.unpriced || v.unpriced }), { total: 0, off: 0, unpriced: false });
    const credited = lowered.reduce((sum, b) => sum + b.total, 0);
    const named = payments.reduce((sum, p) => sum + p.amount, 0);
    const open = account.open.get(id) ?? 0;
    return {
      id, kind: bill.kind, number: bill.number, supplier: { id: found.supplier.id, nameAr: found.supplier.nameAr, nameEn: found.supplier.nameEn, iban: found.supplier.iban, vat: found.supplier.vatNumber !== null },
      day: bill.day, dueOn: bill.dueOn, total: bill.total, vat: bill.vat, note: found.note, open, owed: account.owed,
      credits: bill.creditsId ? { id: bill.creditsId, number: account.bills.find((b) => b.id === bill.creditsId)?.number ?? null } : null,
      bought: isBoughtFor(found.bought) ? found.bought : null, goods,
      gap: bill.kind === 'invoice' && values.length ? gapOf(bill.total - credited, value) : null, off: Math.max(0, value.off - credited),
      shortages: bill.kind === 'invoice'
        ? orders.flatMap((o) => o.lines.flatMap((l) => {
            const receipts = covers(o);
            const short = l.kind === 'cloth' ? shortageOf(l, o.moves.filter((m) => receipts.has(m.receiptId)), o.vatPercent) : null;
            return short ? [{ ...short, nameAr: l.nameAr, nameEn: l.nameEn, order: o.number, lineId: l.id }] : [];
          }))
        : [],
      lowered: lowered.map((b) => ({ id: b.id, number: b.number, day: b.day, total: b.total })),
      payments: payments.map((p) => ({
        id: p.id, amount: p.amount, method: p.method, branch: p.branch, on: p.paidOn.toISOString().slice(0, 10), note: p.note, by: p.staff, corrected: p.correctedBy !== null, correction: p.correctsId !== null,
      })),
      fromAccount: bill.kind === 'credit' ? 0 : Math.max(0, bill.total - open - credited - named),
    };
  });
}

/* ---------- its form ---------- */

export interface BillForm {
  /** The one that is changed; null for a new one */
  bill: (BillData & { id: string; kind: BillKind; creditsId: string | null; receipts: string[]; order: number | null; bought: BoughtFor | null }) | null;
  supplier: Name & { id: string; vat: boolean; creditDays: number };
  /** Deliveries it can be for: those without an invoice, and its own */
  deliveries: Unbilled[];
  /** Orders that nothing came of yet, for one that came before its goods */
  orders: number[];
  /** The invoices a credit note can name */
  invoices: { id: string; number: string | null; day: Day; total: number }[];
  /** The shop sells products beside what it cuts, so one without a delivery or an order says what it was for: as this supplier's last one did, if any. Null when it isn't asked */
  asks: { bought: BoughtFor | null } | null;
  today: Day;
}

/** What this supplier's papers were for the last time somebody said it, or what was ordered from it when that was one of the two. */
async function usually(tx: TenantDb, supplierId: string): Promise<BoughtFor | null> {
  const last = await tx.buyBill.findFirst({ where: { supplierId, removedAt: null, bought: { not: null } }, orderBy: { createdAt: 'desc' }, select: { bought: true } });
  if (isBoughtFor(last?.bought)) return last.bought;
  const lines = await tx.buyLine.findMany({ where: { order: { supplierId, cancelledAt: null } }, select: { kind: true, goodsId: true } });
  const kinds = new Set(lines.map((l) => (kindOf(l) === 'goods' ? 'goods' : 'cloth')));
  return kinds.size === 1 ? ([...kinds][0] ?? null) : null;
}

/** The form of a new invoice of a supplier, or of one that is changed. */
export async function billForm(viewer: Viewer, of: { supplierId: string } | { billId: string }, now: Date = new Date()): Promise<BillForm | null> {
  assertBuys(viewer);
  if (!isUuid('billId' in of ? of.billId : of.supplierId)) return null;
  return withTenant(viewer.tenantId, async (tx) => {
    await assertModule(tx, 'buy', now);
    const bill = 'billId' in of ? await tx.buyBill.findFirst({ where: { id: of.billId, removedAt: null }, include: { receipts: { select: { id: true } }, order: { select: { number: true } } } }) : null;
    const supplierId = 'billId' in of ? bill?.supplierId : of.supplierId;
    const supplier = supplierId ? await tx.buySupplier.findUnique({ where: { id: supplierId }, select: { id: true, nameAr: true, nameEn: true, vatNumber: true, creditDays: true } }) : null;
    if (!supplier) return null;
    const account = await loadAccount(tx, supplier.id);
    const waiting = await unbilled(tx, supplier.id);
    const own = bill?.receipts.length
      ? (await loadOrders(tx, { receipts: { some: { billId: bill.id } } })).flatMap((o) => o.receipts.flatMap((r): Unbilled[] => {
          if (r.billId !== bill.id) return [];
          const value = valueOf(o, new Set([r.id]));
          return [{ receiptId: r.id, order: o.number, supplierId: o.supplierId, supplier: o.supplier, at: r.at, theirNumber: r.theirNumber, value: value.unpriced ? null : value.total }];
        }))
      : [];
    const ahead = await tx.buyOrder.findMany({ where: { supplierId: supplier.id, cancelledAt: null, receipts: { none: {} } }, orderBy: { number: 'desc' }, select: { number: true } });
    const isoDay = (date: Date): Day => date.toISOString().slice(0, 10);
    return {
      bill: bill && {
        id: bill.id, kind: bill.kind as BillKind, number: bill.number, day: isoDay(bill.day), dueOn: isoDay(bill.dueOn), total: bill.total, vat: bill.vat, note: bill.note, creditsId: bill.creditsId,
        receipts: bill.receipts.map((r) => r.id), order: bill.receipts.length ? null : (bill.order?.number ?? null), bought: isBoughtFor(bill.bought) ? bill.bought : null,
      },
      supplier: { id: supplier.id, nameAr: supplier.nameAr, nameEn: supplier.nameEn, vat: supplier.vatNumber !== null, creditDays: supplier.creditDays },
      deliveries: [...own, ...waiting].sort((a, b) => a.at.getTime() - b.at.getTime()),
      orders: ahead.map((o) => o.number),
      invoices: account.bills.filter((b) => b.kind === 'invoice').reverse().map((b) => ({ id: b.id, number: b.number, day: b.day, total: b.total })),
      asks: (await moduleRunning(tx, 'retail', now)) ? { bought: await usually(tx, supplier.id) } : null, today: riyadhDay(now),
    };
  });
}

export type BillProblems = Partial<Record<BillField, BillProblem | 'taken'>> & {
  /** One of the deliveries has its invoice already, or isn't this supplier's; and so for the order and the invoice a credit note names */
  goods?: 'changed';
  credits?: 'changed' | 'tooMuch';
  /** Nothing says what it was for */
  bought?: 'required';
};
type SavedBill = { ok: true; id: string };
export type SaveBillResult = SavedBill | { ok: false; reason: 'notFound' } | { ok: false; reason: 'invalid'; problems: BillProblems; other: string | null } | SavedBefore<SavedBill>;

export interface SaveBillInput extends BillInput {
  kind: string;
  supplierId: string;
  receipts: readonly string[];
  /** The order's number, for an invoice that came before its goods */
  order: string;
  creditsId: string;
  /** What it was for, where nothing else says it: "cloth" or "goods" */
  bought?: string;
}

/** What an invoice is written with, once everything in it was checked. */
export interface CheckedBill extends BillData {
  supplierId: string;
  kind: BillKind;
  creditsId: string | null;
  orderId: string | null;
  receipts: readonly string[];
  /** Said by the shop, for one without a delivery or an order */
  bought?: BoughtFor | null;
}

/** Whether another one of this supplier has this number. */
export async function numberTaken(tx: TenantDb, supplierId: string, kind: BillKind, number: string | null, but: string | null = null): Promise<string | null> {
  if (!number) return null;
  return (await tx.buyBill.findFirst({ where: { supplierId, kind, number, removedAt: null, ...(but ? { id: { not: but } } : {}) }, select: { id: true } }))?.id ?? null;
}

/** Writes an invoice that was checked, or puts one right (`id`), and says so to whoever keeps the accounts. The caller holds the supplier. */
export async function writeBill(tx: TenantDb, viewer: Viewer, id: string | null, bill: CheckedBill, now: Date): Promise<string> {
  const { receipts, day, dueOn, ...rest } = bill;
  const data = { ...rest, day: dateOf(day), dueOn: dateOf(dueOn) };
  const saved = id === null
    ? await tx.buyBill.create({ data: { ...data, staffId: viewer.staffId, createdAt: now }, select: { id: true } })
    : await tx.buyBill.update({ where: { id }, data, select: { id: true } });
  await tx.buyReceipt.updateMany({ where: { billId: saved.id, id: { notIn: [...receipts] } }, data: { billId: null } });
  await tx.buyReceipt.updateMany({ where: { id: { in: [...receipts] } }, data: { billId: saved.id } });
  await emit(tx, 'bill.recorded', saved.id, now);
  await audit(tx, { actorId: viewer.staffId, action: id === null ? 'buy.bill_added' : 'buy.bill_changed', entity: 'buy_bill', entityId: saved.id, after: { supplierId: bill.supplierId, kind: bill.kind, number: bill.number, total: bill.total } });
  return saved.id;
}

/** Records a supplier's invoice or its credit note, or puts one right (`id`). */
export async function saveBill(viewer: Viewer, id: string | null, input: SaveBillInput, send: Send | null = null): Promise<SaveBillResult> {
  assertBuys(viewer);
  if (id !== null && !isUuid(id)) return { ok: false, reason: 'notFound' };
  const now = new Date();
  const today = riyadhDay(now);
  return saveOnce(viewer.tenantId, send, `buy.bill:${id ?? 'new'}`, async (tx): Promise<SavedBill | Extract<SaveBillResult, { ok: false; reason: 'notFound' | 'invalid' }>> => {
    await assertModule(tx, 'buy', now);
    const before = id === null ? null : await tx.buyBill.findFirst({ where: { id, removedAt: null }, select: { supplierId: true, kind: true, bought: true } });
    if (id !== null && !before) return { ok: false, reason: 'notFound' };
    // Whose it is, and what it is, never change: such a mistake is taken out and recorded again.
    const supplierId = before?.supplierId ?? input.supplierId;
    const kind = (before?.kind ?? (input.kind === 'credit' ? 'credit' : 'invoice')) as BillKind;
    if (!isUuid(supplierId)) return { ok: false, reason: 'notFound' };
    // The orders of its deliveries are held before the supplier, as whoever receives goods does.
    const receipts = kind === 'invoice' ? [...new Set(input.receipts.filter(isUuid))].sort() : [];
    if (receipts.length) await tx.$queryRaw`SELECT o.id FROM buy_orders o WHERE EXISTS (SELECT 1 FROM buy_receipts r WHERE r.tenant_id = o.tenant_id AND r.order_id = o.id AND r.id = ANY(${receipts}::uuid[])) ORDER BY o.number FOR UPDATE`;
    if (!(await lockSupplier(tx, supplierId))) return { ok: false, reason: 'notFound' };
    const supplier = await tx.buySupplier.findUniqueOrThrow({ where: { id: supplierId }, select: { vatNumber: true, creditDays: true } });
    const { data, problems: found } = readBill(kind, input, { vat: supplier.vatNumber !== null, creditDays: supplier.creditDays }, today);
    const problems: BillProblems = { ...found };
    const other = found.number ? null : await numberTaken(tx, supplierId, kind, data.number, id);
    if (other) problems.number = 'taken';
    const theirs = receipts.length ? await tx.buyReceipt.findMany({ where: { id: { in: receipts }, noBill: false, order: { supplierId }, OR: [{ billId: null }, ...(id ? [{ billId: id }] : [])] }, select: { orderId: true } }) : [];
    if (theirs.length !== receipts.length) problems.goods = 'changed';
    let orderId = theirs.length && theirs.every((r) => r.orderId === theirs[0]?.orderId) ? (theirs[0]?.orderId ?? null) : null;
    if (kind === 'invoice' && !receipts.length && /^[1-9]\d{0,8}$/.test(input.order)) {
      orderId = (await tx.buyOrder.findFirst({ where: { number: Number(input.order), supplierId, cancelledAt: null }, select: { id: true } }))?.id ?? null;
      if (!orderId) problems.goods = 'changed';
    }
    let creditsId: string | null = null;
    if (kind === 'credit' && input.creditsId) {
      const account = await loadAccount(tx, supplierId);
      const lowers = account.bills.find((b) => b.id === input.creditsId && b.kind === 'invoice');
      const others = account.bills.reduce((sum, b) => (b.kind === 'credit' && b.creditsId === input.creditsId && b.id !== id ? sum + b.total : sum), 0);
      if (!lowers) problems.credits = 'changed';
      else if (data.total + others > lowers.total) problems.credits = 'tooMuch';
      creditsId = lowers?.id ?? null;
    }
    // A shop that sells products too says which of the two it bought: cloth costs otherwise than what waits on a shelf.
    let bought = isBoughtFor(before?.bought) ? before.bought : null;
    if (receipts.length || orderId || creditsId || kind === 'opening') bought = null;
    else if (await moduleRunning(tx, 'retail', now)) {
      bought = isBoughtFor(input.bought) ? input.bought : null;
      if (!bought && !problems.goods && !problems.credits) problems.bought = 'required';
    }
    if (Object.keys(problems).length) return { ok: false, reason: 'invalid', problems, other };
    return { ok: true, id: await writeBill(tx, viewer, id, { ...data, supplierId, kind, creditsId, orderId, receipts, bought }, now) };
  });
}

/** It was recorded by mistake: it is in no figure any more. What was paid for it stays paid, on the supplier's account. */
export async function removeBill(viewer: Viewer, id: string, now: Date = new Date()): Promise<{ ok: true; supplierId: string } | { ok: false; reason: 'notFound' }> {
  assertBuys(viewer);
  if (!isUuid(id)) return { ok: false, reason: 'notFound' };
  return withTenant(viewer.tenantId, async (tx) => {
    await assertModule(tx, 'buy', now);
    const found = await tx.buyBill.findFirst({ where: { id, removedAt: null }, select: { supplierId: true } });
    if (!found || !(await lockSupplier(tx, found.supplierId))) return { ok: false, reason: 'notFound' };
    const bill = await tx.buyBill.findFirst({ where: { id, removedAt: null }, select: { kind: true, number: true, total: true } });
    if (!bill) return { ok: false, reason: 'notFound' };
    await tx.buyBill.update({ where: { id }, data: { removedAt: now } });
    await tx.buyReceipt.updateMany({ where: { billId: id }, data: { billId: null } });
    await emit(tx, 'bill.recorded', id, now);
    await audit(tx, { actorId: viewer.staffId, action: 'buy.bill_removed', entity: 'buy_bill', entityId: id, after: { supplierId: found.supplierId, ...bill } });
    return { ok: true, supplierId: found.supplierId };
  });
}

/** Where a payment can come from: the showrooms' drawers, with what each should hold. */
export async function payFrom(viewer: Viewer): Promise<{ id: string; nameAr: string; nameEn: string | null; held: number | null }[]> {
  assertBuys(viewer);
  return withTenant(viewer.tenantId, async (tx) => {
    await assertModule(tx, 'buy');
    return (await drawersToPayFrom(tx)).map(({ id, nameAr, nameEn, held }) => ({ id, nameAr, nameEn, held }));
  });
}

/* ---------- the quarter's purchases, as a file ---------- */

export interface PurchaseRecord {
  day: Day;
  number: string | null;
  kind: 'invoice' | 'credit';
  supplier: Name;
  vatNumber: string | null;
  orders: string;
  /** Before VAT, the VAT, and both; less than nothing for a credit note */
  net: number;
  vat: number;
  total: number;
}

/** The invoices and credit notes of these days, for the VAT return and for whoever keeps the books. */
export async function purchaseRecords(viewer: Viewer, from: Day, to: Day): Promise<PurchaseRecord[]> {
  assertBuys(viewer);
  return withTenant(viewer.tenantId, async (tx) => {
    await assertModule(tx, 'buy');
    const bills = await tx.buyBill.findMany({
      where: { removedAt: null, kind: { not: 'opening' }, day: { gte: dateOf(from), lte: dateOf(to) } }, orderBy: [{ day: 'asc' }, { createdAt: 'asc' }],
      select: { id: true, day: true, number: true, kind: true, total: true, vat: true, supplier: { select: { nameAr: true, nameEn: true, vatNumber: true } } },
    });
    const orders = await ordersOfBills(tx, bills.map((b) => b.id));
    return bills.map((b): PurchaseRecord => {
      const sign = b.kind === 'credit' ? -1 : 1;
      return {
        day: b.day.toISOString().slice(0, 10), number: b.number, kind: b.kind === 'credit' ? 'credit' : 'invoice', supplier: { nameAr: b.supplier.nameAr, nameEn: b.supplier.nameEn }, vatNumber: b.supplier.vatNumber,
        orders: (orders.get(b.id) ?? []).map(purchaseNumber).join(' '), net: sign * (b.total - b.vat), vat: sign * b.vat, total: sign * b.total,
      };
    });
  });
}
