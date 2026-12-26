import 'server-only';
import type { Day } from '@/domain/calendar';
import { accountOf, type Account, type AccountBill, type AccountPayment, type BillKind } from '@/domain/modules/buy/account';
import { standing, stateOf, type GoodsKind, type GoodsLine, type GoodsMove, type LineKind, type LineUnit, type PurchaseState, type ReturnReason } from '@/domain/modules/buy/order';
import type { PaymentMethod } from '@/domain/order';
import type { Prisma } from '@/generated/prisma/client';
import type { TenantDb } from '../../tenant';

/*
 * Purchasing's rows as its rules read them: a purchase order with what came of it, and what a supplier's
 * account is made of. What of it an order's page or a list shows is their own business, and no amount goes
 * to anyone but the owner.
 */

/** A day as stored in a date column, and back. */
export const dateOf = (day: Day): Date => new Date(`${day}T00:00:00.000Z`);
export const dayOf = (date: Date): Day => date.toISOString().slice(0, 10);

const NAMES = { select: { nameAr: true, nameEn: true } } as const;

const ORDER_SELECT = {
  id: true, number: true, supplierId: true, branchId: true, vatPercent: true, expectedOn: true, askedOn: true, note: true, sentAt: true, doneAt: true, cutShort: true, cancelledAt: true, createdAt: true,
  supplier: NAMES, branch: NAMES, staff: NAMES,
  lines: { orderBy: { position: 'asc' }, select: { id: true, kind: true, stockId: true, goodsId: true, nameAr: true, nameEn: true, unit: true, count: true, content: true, price: true } },
  receipts: {
    orderBy: [{ at: 'asc' }, { id: 'asc' }],
    select: {
      id: true, at: true, theirNumber: true, billId: true, noBill: true, staff: NAMES,
      moves: { orderBy: [{ at: 'asc' }, { id: 'asc' }], select: { id: true, lineId: true, receiptId: true, kind: true, count: true, content: true, roll: true, lot: true, shelfMove: true, reason: true, amount: true, correctsId: true, at: true, staff: NAMES } },
    },
  },
} as const satisfies Prisma.BuyOrderSelect;

type Name = { nameAr: string; nameEn: string | null };

export interface Line extends GoodsLine {
  kind: LineKind;
  /** The cloth, the supply or the product's size it is; null for anything else */
  stockId: string | null;
  nameAr: string;
  nameEn: string | null;
  unit: LineUnit;
}

export interface Move extends GoodsMove {
  id: string;
  lot: string | null;
  /** For a product that came: its movement on the shelf; null when nobody counted it there */
  shelfMove: string | null;
  correctsId: string | null;
  at: Date;
  staff: Name | null;
}

export interface Receipt {
  id: string;
  at: Date;
  theirNumber: string | null;
  billId: string | null;
  noBill: boolean;
  staff: Name | null;
}

export interface Purchase {
  id: string;
  number: number;
  supplierId: string;
  supplier: Name;
  branchId: string;
  branch: Name;
  staff: Name | null;
  vatPercent: number;
  expectedOn: Day;
  askedOn: Day | null;
  note: string | null;
  sentAt: Date | null;
  doneAt: Date | null;
  cutShort: boolean;
  cancelledAt: Date | null;
  createdAt: Date;
  state: PurchaseState;
  lines: Line[];
  receipts: Receipt[];
  /** What came and what went, without what was recorded by mistake; and that, for the page to say so */
  moves: Move[];
  mistakes: Move[];
}

/** A product is "other" with its size beside it, so that Khayt's version before it reads the order as it always did. */
export const kindOf = (l: { kind: string; goodsId: string | null }): LineKind => (l.goodsId ? 'goods' : (l.kind as LineKind));
/** The same, to write it. */
export const lineRow = ({ kind, stockId, ...l }: Pick<Line, 'kind' | 'stockId' | 'nameAr' | 'nameEn' | 'unit' | 'count' | 'content' | 'price'>) => ({
  ...l, kind: kind === 'goods' ? 'other' : kind, stockId: kind === 'goods' ? null : stockId, goodsId: kind === 'goods' ? stockId : null,
});

function purchaseOf(o: Prisma.BuyOrderGetPayload<{ select: typeof ORDER_SELECT }>): Purchase {
  const all = o.receipts.flatMap((r) => r.moves).map((m): Move => ({ ...m, kind: m.kind as GoodsKind, reason: m.reason as ReturnReason | null }));
  const moves = standing(all);
  const takenBack = new Set(all.flatMap((m) => m.correctsId ?? []));
  const { receipts, lines, expectedOn, askedOn, ...rest } = o;
  return {
    ...rest,
    expectedOn: dayOf(expectedOn),
    askedOn: askedOn && dayOf(askedOn),
    state: stateOf({ sent: o.sentAt !== null, done: o.doneAt !== null, cancelled: o.cancelledAt !== null }, moves.some((m) => m.kind === 'in')),
    lines: lines.map(({ goodsId, ...l }) => ({ ...l, kind: kindOf({ ...l, goodsId }), stockId: l.stockId ?? goodsId, unit: l.unit as LineUnit })),
    receipts: receipts.map(({ moves: _, ...r }) => r),
    moves,
    mistakes: all.filter((m) => takenBack.has(m.id)),
  };
}

/** Purchase orders, the latest first. */
export async function loadOrders(tx: TenantDb, where: Prisma.BuyOrderWhereInput, take?: number): Promise<Purchase[]> {
  return (await tx.buyOrder.findMany({ where, orderBy: { number: 'desc' }, ...(take ? { take } : {}), select: ORDER_SELECT })).map(purchaseOf);
}

export async function loadOrder(tx: TenantDb, number: number): Promise<Purchase | null> {
  return (await loadOrders(tx, { number }))[0] ?? null;
}

/** Those that something is still to come of. */
export const STILL_OPEN = { doneAt: null, cancelledAt: null } as const satisfies Prisma.BuyOrderWhereInput;

/** Holds a purchase order until the transaction ends, before the supplier, the stock and the drawer: always in that order. */
export async function lockPurchase(tx: TenantDb, number: number): Promise<Purchase | null> {
  await tx.$queryRaw`SELECT id FROM buy_orders WHERE number = ${number} FOR UPDATE`;
  return loadOrder(tx, number);
}

/** Holds a supplier: its invoices and what it is paid change one at a time. */
export async function lockSupplier(tx: TenantDb, id: string): Promise<boolean> {
  return (await tx.$queryRaw<{ id: string }[]>`SELECT id FROM buy_suppliers WHERE id = ${id}::uuid FOR UPDATE`).length > 0;
}

/* ---------- a supplier's account ---------- */

export interface Bill extends AccountBill {
  supplierId: string;
  orderId: string | null;
  number: string | null;
  vat: number;
}

export interface Paid extends AccountPayment {
  method: PaymentMethod;
  branchId: string | null;
  note: string | null;
  correctsId: string | null;
}

export interface SupplierAccount extends Account {
  bills: Bill[];
  payments: Paid[];
}

const NOTHING_YET: SupplierAccount = { bills: [], payments: [], ...accountOf([], []) };

/** What the shop owes each supplier, by its id; one it never bought from isn't there. Invoices taken out are left out. */
export async function loadAccounts(tx: TenantDb, supplierId?: string): Promise<Map<string, SupplierAccount>> {
  const of = supplierId ? { supplierId } : {};
  const bills = await tx.buyBill.findMany({
    where: { ...of, removedAt: null }, orderBy: [{ day: 'asc' }, { createdAt: 'asc' }],
    select: { id: true, supplierId: true, orderId: true, kind: true, creditsId: true, number: true, day: true, dueOn: true, total: true, vat: true, createdAt: true },
  });
  const payments = await tx.buyPayment.findMany({
    where: of, orderBy: [{ paidOn: 'asc' }, { at: 'asc' }, { id: 'asc' }],
    select: { id: true, supplierId: true, billId: true, amount: true, method: true, branchId: true, paidOn: true, note: true, correctsId: true, at: true },
  });
  const rows = new Map<string, { bills: Bill[]; payments: Paid[] }>();
  const at = (id: string) => rows.get(id) ?? rows.set(id, { bills: [], payments: [] }).get(id) ?? { bills: [], payments: [] };
  for (const { createdAt, day, dueOn, kind, ...b } of bills) at(b.supplierId).bills.push({ ...b, kind: kind as BillKind, day: dayOf(day), dueOn: dayOf(dueOn), at: createdAt });
  for (const { supplierId: whose, paidOn, ...p } of payments) at(whose).payments.push({ ...p, on: dayOf(paidOn) });
  return new Map([...rows].map(([id, r]) => [id, { ...r, ...accountOf(r.bills, r.payments) }]));
}

export async function loadAccount(tx: TenantDb, supplierId: string): Promise<SupplierAccount> {
  return (await loadAccounts(tx, supplierId)).get(supplierId) ?? NOTHING_YET;
}

/** Orders by the ids of their suppliers, their invoices or their lines: what the lists point at. */
export async function supplierNames(tx: TenantDb, ids: readonly string[]): Promise<Map<string, Name>> {
  const rows = ids.length ? await tx.buySupplier.findMany({ where: { id: { in: [...new Set(ids)] } }, select: { id: true, nameAr: true, nameEn: true } }) : [];
  return new Map(rows.map(({ id, ...name }) => [id, name]));
}
