import 'server-only';
import type { Prisma } from '@/generated/prisma/client';
import { parsePrice, PRICE_MAX } from '@/domain/catalog';
import { isGoodsUnit, parseGoods, SHELF_MAX, sizeName, type GoodsUnit } from '@/domain/modules/retail/item';
import { byShelf } from '@/domain/modules/retail/ready';
import { isOffReason, type OffReason } from '@/domain/modules/retail/sale';
import { audit } from '../../audit';
import { isUuid, uuidv7 } from '../../ids';
import { saveOnce, type SavedBefore, type Send } from '../../once';
import type { Viewer } from '../../permissions';
import { chargesVat } from '../../shops';
import { withTenant, type TenantDb } from '../../tenant';
import { assertModule } from '../gate';
import { assertManagesProducts, assertSellsProducts } from './access';
import { cameAt, foundBefore, lockItems } from './costs';
import { goodsBranches, type GoodsBranch } from './items';

/* What a branch has of each size (decisions 489 and 490). It changes only by a movement: a trigger does the sum. */

type Move = Omit<Prisma.RetailMoveCreateManyInput, 'tenantId'>;

/** Writes movements, always in the same order: each changes its shelf, so two people who sell the same things wait for each other. */
export async function addMoves(tx: TenantDb, moves: readonly Move[]): Promise<void> {
  const inOrder = [...moves].sort((a, b) => (a.sizeId === b.sizeId ? (a.branchId < b.branchId ? -1 : 1) : a.sizeId < b.sizeId ? -1 : 1));
  if (inOrder.length) await tx.retailMove.createMany({ data: inOrder });
}

export interface SizeOf {
  id: string;
  label: string | null;
  itemId: string;
  unit: GoodsUnit;
  nameAr: string;
  nameEn: string | null;
  price: number;
  /** Both it and its item are sold now */
  active: boolean;
}

/** These sizes with their items; one that isn't there is missing. */
export async function sizesOf(tx: TenantDb, ids: readonly string[]): Promise<Map<string, SizeOf>> {
  const rows = await tx.retailSize.findMany({ where: { id: { in: [...ids] } }, select: { id: true, label: true, active: true, item: { select: { id: true, unit: true, nameAr: true, nameEn: true, price: true, active: true } } } });
  return new Map(rows.map((s) => [s.id, { id: s.id, label: s.label, itemId: s.item.id, unit: isGoodsUnit(s.item.unit) ? s.item.unit : 'piece', nameAr: s.item.nameAr, nameEn: s.item.nameEn, price: s.item.price, active: s.active && s.item.active }]));
}

/* ------------------------------------------------------------------ What came */

/** The most sizes taken in at once. */
export const CAME_MAX = 200;

/** Something that came, as it was typed: how many pieces or metres, and what one of them cost, for the owner who says it. */
export interface CameLine {
  id: string;
  quantity: string;
  cost: string;
}

type TakenIn = { ok: true; sizes: number };
export type TakeInResult =
  | TakenIn
  | { ok: false; reason: 'empty' | 'tooMany' | 'branch' | 'gone' }
  /** By the size: a number that isn't one */
  | { ok: false; reason: 'invalid'; problems: Record<string, { quantity?: true; cost?: true }> }
  | SavedBefore<TakenIn>;

/** Takes in what came to a branch without a purchase order: the count says so, and the owner may say what it cost. */
export async function takeInGoods(viewer: Viewer, branchId: string, typed: readonly CameLine[], send: Send | null = null): Promise<TakeInResult> {
  assertSellsProducts(viewer);
  const named = [...new Map(typed.filter((t) => isUuid(t.id) && t.quantity.trim()).map((t) => [t.id, t])).values()];
  if (!named.length) return { ok: false, reason: 'empty' };
  if (named.length > CAME_MAX) return { ok: false, reason: 'tooMany' };
  if (named.some((t) => t.cost.trim())) assertManagesProducts(viewer);
  const now = new Date();
  return saveOnce(viewer.tenantId, send, 'retail.in', async (tx): Promise<Exclude<TakeInResult, SavedBefore<TakenIn>>> => {
    await assertModule(tx, 'retail', now);
    const branch = (await goodsBranches(tx)).find((b) => b.id === branchId);
    if (!branch) return { ok: false, reason: 'branch' };
    const sizes = await sizesOf(tx, named.map((t) => t.id));
    if (named.some((t) => !sizes.get(t.id)?.active)) return { ok: false, reason: 'gone' };
    const problems: Record<string, { quantity?: true; cost?: true }> = {};
    const lines = named.map((t) => {
      const unit = sizes.get(t.id)?.unit ?? 'piece', q = parseGoods(t.quantity, unit), c = t.cost.trim() ? parsePrice(t.cost) : null;
      if (!q || q > SHELF_MAX[unit]) problems[t.id] = { ...problems[t.id], quantity: true };
      if (t.cost.trim() && (c === null || c > PRICE_MAX)) problems[t.id] = { ...problems[t.id], cost: true };
      return { s: t.id, q: q ?? 0, c };
    });
    if (Object.keys(problems).length) return { ok: false, reason: 'invalid', problems };
    const moves = lines.map((l) => ({ line: l, move: { id: uuidv7(), sizeId: l.s, branchId, kind: 'in', quantity: l.q, staffId: viewer.staffId, at: now } }));
    const priced = moves.flatMap(({ line, move }) => (line.c === null ? [] : [{ itemId: sizes.get(line.s)?.itemId ?? '', moveId: move.id, each: line.c }]));
    await lockItems(tx, priced.map((p) => p.itemId));
    await addMoves(tx, moves.map((m) => m.move));
    await cameAt(tx, priced, now);
    await audit(tx, { actorId: viewer.staffId, action: 'retail.taken_in', entity: 'retail_shelf', after: { branchId, goods: namedGoods(lines.map((l) => ({ size: sizes.get(l.s), quantity: l.q }))) } });
    return { ok: true, sizes: lines.length };
  });
}

/** What the activity log keeps of goods: their names, and how many of each. */
function namedGoods(goods: readonly { size: SizeOf | undefined; quantity: number }[]): { nameAr: string; nameEn: string | null; quantity: number; unit: GoodsUnit }[] {
  return goods.flatMap(({ size, quantity }) => (size ? [{ ...sizeName(size, size.label), quantity, unit: size.unit }] : []));
}

/* ------------------------------------------------------------------ Counting */

export interface CountItem {
  id: string;
  nameAr: string;
  nameEn: string | null;
  unit: GoodsUnit;
  group: string;
  sizes: { id: string; label: string | null; code: string | null; /** What is written of it; with nobody's count behind it when it isn't known */ has: number; known: boolean; countedAt: Date | null }[];
}

export interface CountView {
  branches: GoodsBranch[];
  branch: GoodsBranch | null;
  items: CountItem[];
  /** The shop is registered: a cost is typed without VAT */
  vat: boolean;
}

/** What a count of a branch asks for: every item sold, or one of them. */
export async function countView(viewer: Viewer, asked: { branchId: string | null; itemId: string | null }, now: Date = new Date()): Promise<CountView> {
  assertSellsProducts(viewer);
  return withTenant(viewer.tenantId, async (tx) => {
    await assertModule(tx, 'retail', now);
    const branches = await goodsBranches(tx);
    const branch = branches.find((b) => b.id === asked.branchId) ?? branches.find((b) => b.id === viewer.branchId) ?? branches[0] ?? null;
    const vat = await chargesVat(tx);
    if (!branch) return { branches, branch, items: [], vat };
    const rows = await tx.retailItem.findMany({
      where: { active: true, ...(isUuid(asked.itemId) ? { id: asked.itemId } : {}) },
      select: {
        id: true, nameAr: true, nameEn: true, unit: true, group: true, ready: true,
        sizes: { where: { active: true }, orderBy: { position: 'asc' }, select: { id: true, label: true, code: true, shelf: { where: { branchId: branch.id }, select: { has: true, knownSince: true, countedAt: true } } } },
      },
    });
    const items = rows.sort(byShelf).map((i): CountItem => ({
      id: i.id, nameAr: i.nameAr, nameEn: i.nameEn, group: i.group, unit: isGoodsUnit(i.unit) ? i.unit : 'piece',
      sizes: i.sizes.map(({ shelf: [at], ...s }) => ({ ...s, has: at?.has ?? 0, known: (at?.knownSince ?? null) !== null, countedAt: at?.countedAt ?? null })),
    }));
    return { branches, branch, items, vat };
  });
}

/** The most sizes one count may have. */
const COUNTED_MAX = 3_000;

type Counted = { ok: true; counted: number; differed: number };
export type CountResult =
  | Counted
  | { ok: false; reason: 'empty' | 'branch' | 'gone' }
  /** By the size: a number that isn't one, or one that was sold or moved since the page showed it, with what is written of it now */
  | { ok: false; reason: 'invalid'; problems: Record<string, { kind: 'invalid' } | { kind: 'changed'; has: number }> }
  | SavedBefore<Counted>;

/**
 * Writes what somebody counted in a branch; what they left empty isn't touched. What a first count finds was there before,
 * and isn't a gain (decision 490). What was sold while they counted is asked again: nobody knows on which side of it the count was.
 */
export async function countShelf(viewer: Viewer, branchId: string, typed: readonly { id: string; shown: number; quantity: string }[], send: Send | null = null): Promise<CountResult> {
  assertSellsProducts(viewer);
  const named = typed.filter((t) => t.quantity.trim() && isUuid(t.id)).slice(0, COUNTED_MAX);
  if (!named.length) return { ok: false, reason: 'empty' };
  const now = new Date();
  return saveOnce(viewer.tenantId, send, `retail.count:${branchId}`, async (tx): Promise<Exclude<CountResult, SavedBefore<Counted>>> => {
    await assertModule(tx, 'retail', now);
    if (!(await goodsBranches(tx)).some((b) => b.id === branchId)) return { ok: false, reason: 'branch' };
    const ids = [...new Set(named.map((n) => n.id))].sort(), sizes = await sizesOf(tx, ids);
    if (sizes.size < ids.length) return { ok: false, reason: 'gone' };
    // A first count may find what was there before something came at a price: what those items cost is worked out again, and they are held before the shelves.
    const known = new Set((await tx.retailShelf.findMany({ where: { branchId, sizeId: { in: ids }, countedAt: { not: null } }, select: { sizeId: true } })).map((s) => s.sizeId));
    await lockItems(tx, [...sizes.values()].flatMap((s) => (known.has(s.id) ? [] : [s.itemId])));
    // Two people counting a size for the first time: the second finds the first one's.
    await tx.retailShelf.createMany({ data: ids.map((sizeId) => ({ sizeId, branchId })), skipDuplicates: true });
    const rows = await tx.$queryRaw<{ size_id: string; has: number; counted: boolean }[]>`
      SELECT size_id, "left" AS has, counted_at IS NOT NULL AS counted FROM retail_shelf WHERE branch_id = ${branchId}::uuid AND size_id = ANY(${ids}::uuid[]) ORDER BY size_id FOR UPDATE`;
    const shelf = new Map(rows.map((r) => [r.size_id, r]));
    const problems: Record<string, { kind: 'invalid' } | { kind: 'changed'; has: number }> = {};
    const counts: { sizeId: string; difference: number; first: boolean }[] = [];
    for (const n of named) {
      const { has, counted } = shelf.get(n.id) ?? { has: 0, counted: false }, unit = sizes.get(n.id)?.unit ?? 'piece';
      const quantity = parseGoods(n.quantity, unit);
      if (quantity === null || quantity > SHELF_MAX[unit]) problems[n.id] = { kind: 'invalid' };
      else if (has !== n.shown) problems[n.id] = { kind: 'changed', has };
      else counts.push({ sizeId: n.id, difference: quantity - has, first: !counted && quantity > has });
    }
    if (Object.keys(problems).length) return { ok: false, reason: 'invalid', problems };
    await addMoves(tx, counts.filter((c) => c.difference).map((c) => ({ sizeId: c.sizeId, branchId, kind: c.first ? 'start' : 'count', quantity: c.difference, staffId: viewer.staffId, at: now })));
    await tx.$executeRaw`UPDATE retail_shelf SET counted_at = ${now}, known_since = COALESCE(known_since, ${now}) WHERE branch_id = ${branchId}::uuid AND size_id = ANY(${ids}::uuid[])`;
    await foundBefore(tx, [...new Set(counts.flatMap((c) => (c.first ? (sizes.get(c.sizeId)?.itemId ?? []) : [])))]);
    const differed = counts.filter((c) => c.difference && !c.first).length;
    await audit(tx, { actorId: viewer.staffId, action: 'retail.counted', entity: 'retail_shelf', after: { branchId, sizes: counts.length, differed } });
    return { ok: true, counted: counts.length, differed };
  });
}

/* ------------------------------------------------------------------ Between branches, and off the shelf */

type Done = { ok: true };
export type ShelfField = 'size' | 'from' | 'to' | 'quantity' | 'reason';
export type ShelfResult = Done | { ok: false; reason: 'gone' } | { ok: false; reason: 'invalid'; problems: Partial<Record<ShelfField, 'required' | 'invalid' | 'same'>> } | SavedBefore<Done>;

/** Moves some of a size from one branch to another. */
export async function moveGoods(viewer: Viewer, itemId: string, input: { size: string; from: string; to: string; quantity: string }, send: Send | null = null): Promise<ShelfResult> {
  assertSellsProducts(viewer);
  const now = new Date();
  return saveOnce(viewer.tenantId, send, `retail.move:${itemId}`, async (tx): Promise<Exclude<ShelfResult, SavedBefore<Done>>> => {
    await assertModule(tx, 'retail', now);
    const branches = await goodsBranches(tx), size = (await sizesOf(tx, isUuid(input.size) ? [input.size] : [])).get(input.size);
    if (size && size.itemId !== itemId) return { ok: false, reason: 'gone' };
    const problems: Partial<Record<ShelfField, 'required' | 'invalid' | 'same'>> = {};
    if (!size) problems.size = 'required';
    for (const at of ['from', 'to'] as const) if (!branches.some((b) => b.id === input[at])) problems[at] = 'required';
    if (!problems.to && input.from === input.to) problems.to = 'same';
    const unit = size?.unit ?? 'piece', quantity = parseGoods(input.quantity, unit);
    if (!input.quantity.trim()) problems.quantity = 'required';
    else if (!quantity || quantity > SHELF_MAX[unit]) problems.quantity = 'invalid';
    if (!size || !quantity || Object.keys(problems).length) return { ok: false, reason: 'invalid', problems };
    const both = { sizeId: size.id, kind: 'moved', pairId: uuidv7(), staffId: viewer.staffId, at: now };
    await addMoves(tx, [{ ...both, branchId: input.from, quantity: -quantity }, { ...both, branchId: input.to, quantity }]);
    await audit(tx, { actorId: viewer.staffId, action: 'retail.moved', entity: 'retail_item', entityId: itemId, after: { branchId: input.from, toBranchId: input.to, goods: namedGoods([{ size, quantity }]) } });
    return { ok: true };
  });
}

/** Takes something off the shelf that wasn't sold: damaged, given, used by the shop, given back to who sold it, or written by mistake. */
export async function writeOff(viewer: Viewer, itemId: string, input: { size: string; from: string; quantity: string; reason: string }, send: Send | null = null): Promise<ShelfResult> {
  assertManagesProducts(viewer);
  const now = new Date();
  return saveOnce(viewer.tenantId, send, `retail.off:${itemId}`, async (tx): Promise<Exclude<ShelfResult, SavedBefore<Done>>> => {
    await assertModule(tx, 'retail', now);
    const branches = await goodsBranches(tx), size = (await sizesOf(tx, isUuid(input.size) ? [input.size] : [])).get(input.size);
    if (size && size.itemId !== itemId) return { ok: false, reason: 'gone' };
    const problems: Partial<Record<ShelfField, 'required' | 'invalid' | 'same'>> = {};
    if (!size) problems.size = 'required';
    if (!branches.some((b) => b.id === input.from)) problems.from = 'required';
    const unit = size?.unit ?? 'piece', quantity = parseGoods(input.quantity, unit);
    if (!input.quantity.trim()) problems.quantity = 'required';
    else if (!quantity || quantity > SHELF_MAX[unit]) problems.quantity = 'invalid';
    if (!isOffReason(input.reason)) problems.reason = 'required';
    if (!size || !quantity || Object.keys(problems).length) return { ok: false, reason: 'invalid', problems };
    const reason = input.reason as OffReason;
    await addMoves(tx, [{ sizeId: size.id, branchId: input.from, kind: 'off', quantity: -quantity, reason, staffId: viewer.staffId, at: now }]);
    await audit(tx, { actorId: viewer.staffId, action: 'retail.written_off', entity: 'retail_item', entityId: itemId, after: { branchId: input.from, reason, goods: namedGoods([{ size, quantity }]) } });
    return { ok: true };
  });
}

