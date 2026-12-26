import 'server-only';
import type { Prisma } from '@/generated/prisma/client';
import { riyadhDay } from '@/domain/calendar';
import { isPaymentMethod, type PaymentMethod } from '@/domain/order';
import { managesProducts } from '@/domain/modules/retail/access';
import { lineName, SOLD_MAX, type GoodsUnit } from '@/domain/modules/retail/item';
import type { GoodsGroup } from '@/domain/modules/retail/ready';
import { byMethod, keptLine, lineOf, readBasket, SALE_LINES_MAX, SALE_MAX, settle, spread, type BasketLine, type Paid } from '@/domain/modules/retail/sale';
import type { DiscountName } from '@/domain/offer';
import { isUuid } from '../../ids';
import { lockOrder } from '../../locks';
import { saveOnce, type SavedBefore, type Send } from '../../once';
import { showrooms, type BranchOption } from '../../orders';
import type { Viewer } from '../../permissions';
import { sellTx, takeBackTx, type SoldLine } from '../../sales';
import { chargesVat } from '../../shops';
import { withTenant, type TenantDb } from '../../tenant';
import { assertModule } from '../gate';
import { assertManagesProducts, assertSellsProducts } from './access';
import { loadItems } from './items';
import { addMoves, sizesOf, type SizeOf } from './shelf';

/*
 * Selling at the counter, and what comes back (decisions 491 to 495). The sale itself, with its money and its papers, is
 * the base's (src/server/sales.ts): here are the prices, the goods on the shelf, and what a customer keeps of a sale.
 */

const DISCOUNT: DiscountName = { ar: 'خصم', en: 'Discount' };

/* ------------------------------------------------------------------ What the pages show */

/** Something on sale, for the pages that sell: its prices are what the page counts with, and the server counts again. */
export interface OnSale {
  id: string;
  group: GoodsGroup;
  nameAr: string;
  nameEn: string | null;
  unit: GoodsUnit;
  price: number;
  sizes: { id: string; label: string | null; code: string | null; has: number; known: boolean }[];
}

async function onSale(tx: TenantDb, branchId: string): Promise<OnSale[]> {
  return (await loadItems(tx, { active: true }, branchId)).filter((i) => i.sizes.length).map((i) => ({
    id: i.id, group: i.group, nameAr: i.nameAr, nameEn: i.nameEn, unit: i.unit, price: i.price, sizes: i.sizes.map((s) => ({ id: s.id, label: s.label, code: s.code, has: s.has, known: s.known })),
  }));
}

export interface SellView {
  branches: BranchOption[];
  branchId: string | null;
  goods: OnSale[];
  /** The prices include VAT (decision 350) */
  vat: boolean;
  /** The owner's: an amount off the whole sale, and an item that isn't in the list yet */
  manages: boolean;
  /** The order it is sold with (decision 494) */
  order: { number: number; customer: string } | null;
}

/** The page of a sale. `order`: the number of the thobes' order it is sold with; null when that isn't one it can be sold with. */
export async function sellView(viewer: Viewer, asked: { branchId: string | null; order: number | null }, now: Date = new Date()): Promise<SellView | null> {
  assertSellsProducts(viewer);
  return withTenant(viewer.tenantId, async (tx) => {
    await assertModule(tx, 'retail', now);
    const branches = await showrooms(tx);
    const order = asked.order === null ? null : await thobesOrder(tx, asked.order);
    if (asked.order !== null && !order) return null;
    const branchId = [asked.branchId, order?.branchId, viewer.branchId, branches[0]?.id].find((id) => branches.some((b) => b.id === id)) ?? null;
    return {
      branches, branchId, goods: branchId ? await onSale(tx, branchId) : [], vat: await chargesVat(tx), manages: managesProducts(viewer.role),
      order: order && { number: order.number, customer: order.customer.name },
    };
  });
}

/** An order of thobes whose customer buys something too: one that stands, handed over or not, and whose customer wasn't deleted. */
function thobesOrder(tx: TenantDb, number: number) {
  return tx.order.findFirst({ where: { number, counter: false, cancelledAt: null, customer: { deletedAt: null } }, select: { id: true, number: true, branchId: true, customerId: true, profileId: true, customer: { select: { name: true } } } });
}

/* ------------------------------------------------------------------ Selling */

export interface SellInput {
  branchId: string;
  /** What was put in the basket, as readBasket() takes it */
  basket: string;
  /** A customer of the shop; empty for whoever gives no name */
  customerId: string;
  /** The order of thobes it is sold with; null for none */
  order: number | null;
  method: string;
  /** Halalas off the whole sale, the owner's; 0 for none */
  discount: number;
  /** What the page said it comes to */
  shown: number;
}

type Sold = { ok: true; number: number; total: number };
export type SellRefusal =
  | { ok: false; reason: 'invalid' | 'empty' | 'branch' | 'gone' | 'customer' | 'order' | 'method' | 'discount' | 'tooMuch' }
  /** A price changed since the page showed it: what it comes to now */
  | { ok: false; reason: 'price'; total: number };
export type SellResult = Sold | SellRefusal | SavedBefore<Sold>;

/** A size sold, with the line it makes. */
interface Taken extends BasketLine {
  size: SizeOf;
  line: ReturnType<typeof lineOf>;
}

/** What is taken from the shelf, at today's prices, unless something of it isn't sold any more. */
async function taken(tx: TenantDb, basket: readonly BasketLine[]): Promise<Taken[] | 'gone' | 'invalid'> {
  const sizes = await sizesOf(tx, basket.map((b) => b.s));
  const lines: Taken[] = [];
  for (const b of basket) {
    const size = sizes.get(b.s);
    if (!size?.active) return 'gone';
    const line = lineOf(size.price, b.q, size.unit);
    if (b.q > SOLD_MAX[size.unit] || line.total <= 0) return 'invalid';
    lines.push({ ...b, size, line });
  }
  return lines;
}

const soldLine = (t: Taken, discount: number): SoldLine => ({ ...lineName(t.size, t.size.label, t.size.unit, t.q), quantity: t.line.quantity, unitPrice: t.line.unitPrice, discount });

/** The customer's own place in the shop's list of people, which an order needs: a company that has none gets one in its name. */
async function buyerOf(tx: TenantDb, customerId: string): Promise<{ customerId: string; profileId: string } | null> {
  const c = await tx.customer.findFirst({ where: { id: customerId, deletedAt: null }, select: { name: true, profiles: { orderBy: [{ sortOrder: 'asc' }, { createdAt: 'asc' }], select: { id: true, relation: true } } } });
  if (!c) return null;
  const own = c.profiles.find((p) => p.relation === 'self') ?? c.profiles[0] ?? (await tx.customerProfile.create({ data: { customerId, name: c.name, relation: 'self' }, select: { id: true } }));
  return { customerId, profileId: own.id };
}

/** Sells what is in the basket: paid whole, in one way, and handed over. */
export async function sell(viewer: Viewer, input: SellInput, send: Send | null = null): Promise<SellResult> {
  assertSellsProducts(viewer);
  if (input.discount) assertManagesProducts(viewer);
  const basket = readBasket(input.basket), { method, order: number } = input;
  if (!basket) return { ok: false, reason: 'invalid' };
  if (!basket.length) return { ok: false, reason: 'empty' };
  if (basket.length > SALE_LINES_MAX) return { ok: false, reason: 'tooMuch' };
  if (!isPaymentMethod(method)) return { ok: false, reason: 'method' };
  if (input.customerId && !isUuid(input.customerId)) return { ok: false, reason: 'customer' };
  const now = new Date();
  return saveOnce(viewer.tenantId, send, 'retail.sale', async (tx): Promise<Sold | SellRefusal> => {
    await assertModule(tx, 'retail', now);
    if (!(await showrooms(tx)).some((b) => b.id === input.branchId)) return { ok: false, reason: 'branch' };
    const lines = await taken(tx, basket);
    if (typeof lines === 'string') return { ok: false, reason: lines };
    const totals = lines.map((l) => l.line.total), before = totals.reduce((a, b) => a + b, 0);
    if (input.discount < 0 || input.discount >= before) return { ok: false, reason: 'discount' };
    const total = before - input.discount;
    if (total > SALE_MAX) return { ok: false, reason: 'tooMuch' };
    if (total !== input.shown) return { ok: false, reason: 'price', total };
    const order = number === null ? null : await thobesOrder(tx, number);
    if (number !== null && !order) return { ok: false, reason: 'order' };
    const buyer = order ?? (input.customerId ? await buyerOf(tx, input.customerId) : null);
    if (input.customerId && !buyer) return { ok: false, reason: 'customer' };
    const cuts = spread(input.discount, totals);
    const sale = await sellTx(
      tx, viewer,
      { branchId: input.branchId, buyer: buyer && { customerId: buyer.customerId, profileId: buyer.profileId }, lines: lines.map((l, i) => soldLine(l, cuts[i] ?? 0)), discountName: input.discount ? DISCOUNT : null, paid: [{ method, amount: total }], withOrderId: order?.id ?? null },
      now,
    );
    await addMoves(tx, lines.map((l, i) => ({ sizeId: l.s, branchId: input.branchId, kind: 'sold', quantity: -l.q, itemId: sale.itemIds[i] ?? '', staffId: viewer.staffId, at: now })));
    return { ok: true, number: sale.number, total: sale.total };
  });
}

/* ------------------------------------------------------------------ What comes back */

/** A line of a sale, as what comes back of it is chosen. */
export interface SaleLine {
  id: string;
  nameAr: string;
  nameEn: string | null;
  quantity: number;
  unitPrice: number;
  discount: number;
  total: number;
  /** Sold by the metre: it comes back whole or stays */
  whole: boolean;
}

export interface BackView {
  number: number;
  soldOn: string;
  /** Where it comes back to: what is taken instead is from its shelves */
  branches: BranchOption[];
  branchId: string;
  customer: string | null;
  lines: SaleLine[];
  paid: Paid[];
  total: number;
  goods: OnSale[];
  vat: boolean;
  /** The owner's: an item that isn't in the list yet */
  manages: boolean;
}

const SALE = {
  id: true, number: true, createdAt: true, branchId: true, total: true, cancelledAt: true, withOrderId: true, customerId: true, profileId: true,
  customer: { select: { name: true, walkIn: true, deletedAt: true } },
  payments: { orderBy: [{ at: 'asc' }, { id: 'asc' }], select: { method: true, amount: true } },
  items: {
    orderBy: { position: 'asc' },
    select: { id: true, quantity: true, unitPrice: true, discount: true, total: true, snapshot: true, discountName: true, retailMoves: { where: { kind: 'sold' }, select: { sizeId: true, quantity: true, at: true, soldAt: true, size: { select: { item: { select: { unit: true } } } } } } },
  },
} satisfies Prisma.OrderSelect;

/** A sale by its number, while it stands: its lines, each with the size it took from a shelf. */
async function standingSale(tx: TenantDb, number: number) {
  const o = await tx.order.findFirst({ where: { number, counter: true, cancelledAt: null }, select: SALE });
  if (!o) return null;
  const lines = o.items.map((i) => {
    const move = i.retailMoves[0], g = (i.snapshot as { garment?: { nameAr?: string; nameEn?: string | null } } | null)?.garment;
    if (!move) throw new Error('A line of a sale took nothing from a shelf');
    return { id: i.id, nameAr: g?.nameAr ?? '—', nameEn: g?.nameEn ?? null, quantity: i.quantity, unitPrice: i.unitPrice, discount: i.discount, total: i.total, whole: move.size.item.unit === 'metre', sizeId: move.sizeId, moved: -move.quantity, soldAt: move.soldAt ?? move.at, discountName: i.discountName as DiscountName | null };
  });
  return { ...o, lines, paid: byMethod(o.payments) };
}

/**
 * The page where a sale, or a part of it, comes back; null for one that isn't there, or was taken back. It comes to the
 * branch that is asked for; else to the front desk's own, where the customer stands, and for the owner to where it was sold.
 */
export async function backView(viewer: Viewer, number: number, asked: string | null = null, now: Date = new Date()): Promise<BackView | null> {
  assertSellsProducts(viewer);
  return withTenant(viewer.tenantId, async (tx) => {
    await assertModule(tx, 'retail', now);
    const sale = await standingSale(tx, number), branches = await showrooms(tx);
    if (!sale) return null;
    const branchId = [asked, managesProducts(viewer.role) ? null : viewer.branchId, sale.branchId, branches[0]?.id].find((id) => branches.some((b) => b.id === id));
    if (!branchId) return null;
    return {
      number, soldOn: riyadhDay(sale.createdAt), branches, branchId, customer: sale.customer.walkIn || sale.customer.deletedAt ? null : sale.customer.name,
      lines: sale.lines.map(({ id, nameAr, nameEn, quantity, unitPrice, discount, total, whole }) => ({ id, nameAr, nameEn, quantity, unitPrice, discount, total, whole })),
      paid: sale.paid, total: sale.total, goods: await onSale(tx, branchId), vat: await chargesVat(tx), manages: managesProducts(viewer.role),
    };
  });
}

export interface BackInput {
  branchId: string;
  /** By the line's id: how many of its pieces come back, and how many of those can't be sold again */
  back: Record<string, { quantity: number; damaged: number }>;
  /** What the customer takes instead, as a basket */
  instead: string;
  reason: string;
  /** How what is given back, or what is still to pay, is paid; empty when neither is */
  method: string;
  /** What the page said is given back, or is still to pay */
  shown: { back: number; due: number };
}

export const BACK_REASON_MAX = 200;
/** What the credit note says when nobody typed why: a note without a reason isn't one. */
const BACK_REASON = 'إرجاع من العميل';

/** `sale`: the number of what was sold in its place; null when nothing stays and nothing was taken. */
type TookBack = { ok: true; number: number; sale: number | null; back: number; due: number };
export type BackRefusal =
  | { ok: false; reason: 'notFound' | 'invalid' | 'nothing' | 'branch' | 'gone' | 'method' | 'tooLong' | 'tooMuch' }
  | { ok: false; reason: 'price'; back: number; due: number };
export type TakeBackResult = TookBack | BackRefusal | SavedBefore<TookBack>;

/**
 * Takes back what the customer brings of a sale, and gives what they take instead (decision 495). The sale is taken back
 * whole, with its credit note; what stays with them is sold again at the price it was sold at, with what they take now.
 */
export async function takeBack(viewer: Viewer, number: number, input: BackInput, send: Send | null = null): Promise<TakeBackResult> {
  assertSellsProducts(viewer);
  const instead = readBasket(input.instead), reason = input.reason.replace(/\s+/g, ' ').trim();
  if (!instead) return { ok: false, reason: 'invalid' };
  if (reason.length > BACK_REASON_MAX) return { ok: false, reason: 'tooLong' };
  const now = new Date();
  return saveOnce(viewer.tenantId, send, `retail.back:${number}`, async (tx): Promise<TookBack | BackRefusal> => {
    await assertModule(tx, 'retail', now);
    const found = await tx.order.findFirst({ where: { number, counter: true }, select: { id: true } });
    if (!found) return { ok: false, reason: 'notFound' };
    await lockOrder(tx, found.id);
    const sale = await standingSale(tx, number);
    if (!sale) return { ok: false, reason: 'notFound' };
    if (!(await showrooms(tx)).some((b) => b.id === input.branchId)) return { ok: false, reason: 'branch' };

    const lines = sale.lines.map((l) => ({ ...l, ...(input.back[l.id] ?? { quantity: 0, damaged: 0 }), of: l.quantity }));
    const whole = (n: number) => Number.isInteger(n) && n >= 0;
    if (Object.keys(input.back).some((id) => !sale.lines.some((l) => l.id === id)) || lines.some((l) => !whole(l.quantity) || !whole(l.damaged) || l.quantity > l.of || l.damaged > l.quantity)) return { ok: false, reason: 'invalid' };
    if (!lines.some((l) => l.quantity > 0)) return { ok: false, reason: 'nothing' };
    const takes = await taken(tx, instead);
    if (typeof takes === 'string') return { ok: false, reason: takes };

    const kept = lines.flatMap((l) => {
      const stays = keptLine({ quantity: l.of, unitPrice: l.unitPrice, discount: l.discount }, l.quantity);
      return stays.quantity ? [{ ...l, stays }] : [];
    });
    if (kept.length + takes.length > SALE_LINES_MAX) return { ok: false, reason: 'tooMuch' };
    const total = kept.reduce((sum, l) => sum + l.stays.total, 0) + takes.reduce((sum, t) => sum + t.line.total, 0);
    if (total > SALE_MAX) return { ok: false, reason: 'tooMuch' };
    const { carried, back, due } = settle(sale.paid, total);
    if (back !== input.shown.back || due !== input.shown.due) return { ok: false, reason: 'price', back, due };
    const { method } = input;
    if ((back || due) && !isPaymentMethod(method)) return { ok: false, reason: 'method' };

    const by = method as PaymentMethod, all = (extra: number) => byMethod([...carried, { method: by, amount: extra }].filter((p) => p.amount > 0));
    await takeBackTx(tx, viewer, sale.id, { reason: reason || BACK_REASON, refunds: all(back), branchId: input.branchId }, now);
    const at = { branchId: input.branchId, staffId: viewer.staffId, at: now };
    // The whole sale goes back on the shelf, and what stays is sold again; where nothing is sold again, only what came.
    const came = total > 0 ? lines : lines.filter((l) => l.quantity > 0);
    const moves: Parameters<typeof addMoves>[1][number][] = came.map((l) => ({ ...at, sizeId: l.sizeId, kind: 'back', quantity: total > 0 || l.whole ? l.moved : l.quantity, itemId: l.id, soldAt: l.soldAt }));
    // What can't be sold again: metres go as they came, whole.
    moves.push(...lines.flatMap((l) => (l.damaged ? [{ ...at, sizeId: l.sizeId, kind: 'off', quantity: -(l.whole ? l.moved : l.damaged), reason: 'damaged' }] : [])));
    let again: number | null = null;
    if (total > 0) {
      const sold = await sellTx(
        tx, viewer,
        {
          branchId: input.branchId, buyer: sale.customer.walkIn || sale.customer.deletedAt ? null : { customerId: sale.customerId, profileId: sale.profileId },
          lines: [...kept.map((l) => ({ nameAr: l.nameAr, nameEn: l.nameEn, quantity: l.stays.quantity, unitPrice: l.unitPrice, discount: l.stays.discount })), ...takes.map((t) => soldLine(t, 0))],
          discountName: kept.find((l) => l.discountName)?.discountName ?? null, paid: all(due), withOrderId: sale.withOrderId, insteadOfId: sale.id,
        },
        now,
      );
      again = sold.number;
      moves.push(...kept.map((l, i) => ({ ...at, sizeId: l.sizeId, kind: 'sold', quantity: -(l.whole ? l.moved : l.stays.quantity), itemId: sold.itemIds[i] ?? '', soldAt: l.soldAt })));
      moves.push(...takes.map((t, i) => ({ ...at, sizeId: t.s, kind: 'sold', quantity: -t.q, itemId: sold.itemIds[kept.length + i] ?? '' })));
    }
    await addMoves(tx, moves);
    return { ok: true, number, sale: again, back, due };
  });
}
