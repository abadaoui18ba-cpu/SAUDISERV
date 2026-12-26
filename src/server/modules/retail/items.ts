import 'server-only';
import type { Prisma } from '@/generated/prisma/client';
import { parsePrice, PRICE_MAX, priceInput } from '@/domain/catalog';
import {
  CODE_MAX, GOODS_NAME_MAX, goodsInput, isGoodsUnit, loudest, overBranches, parseGoods, readCode, readSizes, SHELF_MAX, SIZE_LABEL_MAX, SIZES_MAX,
  type GoodsUnit, type Shelf, type ShelfState,
} from '@/domain/modules/retail/item';
import { byShelf, isGoodsGroup, READY_ITEMS, readyItem, type GoodsGroup } from '@/domain/modules/retail/ready';
import { audit } from '../../audit';
import { isUuid } from '../../ids';
import { saveOnce, type SavedBefore, type Send } from '../../once';
import type { Viewer } from '../../permissions';
import { chargesVat } from '../../shops';
import { withTenant, type TenantDb } from '../../tenant';
import { assertModule } from '../gate';
import { assertManagesProducts, assertSellsProducts } from './access';
import { lockItems, typeCost } from './costs';

/* The products of the shop (decisions 487 and 488): its items, each in its sizes, and what its branches have of them. */

export interface SizeRow {
  id: string;
  label: string | null;
  code: string | null;
  /** Pieces, or centimetres: in the branch asked for, or in all of them */
  has: number;
  /** Somebody counted it, or some came */
  known: boolean;
  state: ShelfState;
  /** Worth buying more of */
  low: boolean;
}

export interface ItemRow {
  id: string;
  group: GoodsGroup;
  ready: string | null;
  nameAr: string;
  nameEn: string | null;
  unit: GoodsUnit;
  price: number;
  min: number | null;
  active: boolean;
  sizes: SizeRow[];
  state: ShelfState;
  low: boolean;
}

export interface GoodsBranch {
  id: string;
  nameAr: string;
  nameEn: string | null;
  showroom: boolean;
}

/** The branches where there may be products, the showrooms first. */
export async function goodsBranches(tx: TenantDb): Promise<GoodsBranch[]> {
  const rows = await tx.branch.findMany({ where: { active: true }, orderBy: [{ sortOrder: 'asc' }, { createdAt: 'asc' }], select: { id: true, nameAr: true, nameEn: true, kind: true } });
  return rows.map(({ kind, ...b }) => ({ ...b, showroom: kind === 'showroom' })).sort((a, b) => Number(b.showroom) - Number(a.showroom));
}

/** The items as they are listed, with what one branch has of them, or all of them together. */
export async function loadItems(tx: TenantDb, where: Prisma.RetailItemWhereInput = { active: true }, branchId: string | null = null): Promise<ItemRow[]> {
  const branches = (await goodsBranches(tx)).filter((b) => branchId === null || b.id === branchId);
  const rows = await tx.retailItem.findMany({
    where,
    select: {
      id: true, group: true, ready: true, nameAr: true, nameEn: true, unit: true, price: true, min: true, active: true,
      sizes: { where: { active: true }, orderBy: { position: 'asc' }, select: { id: true, label: true, code: true, shelf: { where: branchId === null ? {} : { branchId }, select: { branchId: true, has: true, knownSince: true } } } },
    },
  });
  return rows.sort(byShelf).map(({ sizes, ...i }) => {
    const own: SizeRow[] = sizes.map(({ shelf, ...s }) => {
      const at = (id: string) => shelf.find((x) => x.branchId === id);
      const shelves: Shelf[] = branches.map((b) => ({ showroom: b.showroom, has: at(b.id)?.has ?? 0, known: (at(b.id)?.knownSince ?? null) !== null }));
      return { ...s, ...overBranches(shelves, i.min) };
    });
    return { ...i, group: isGoodsGroup(i.group) ? i.group : 'other', unit: isGoodsUnit(i.unit) ? i.unit : 'piece', sizes: own, state: loudest(own.map((s) => s.state)), low: own.some((s) => s.low) };
  });
}

/* ------------------------------------------------------------------ New ones */

/** An item as it is typed in: one of the ready list, by its key, or the shop's own. */
export interface NewItem {
  ready: string | null;
  group: string;
  nameAr: string;
  nameEn: string;
  unit: string;
  price: string;
  sizes: string;
  cost: string;
}
export type NewItemField = 'nameAr' | 'nameEn' | 'price' | 'sizes' | 'cost';
export type ItemProblem = 'required' | 'invalid' | 'tooLong' | 'tooMany' | 'twice' | 'taken';

/** The most added at once. */
export const NEW_ITEMS_MAX = 80;

type Added = { ok: true; added: number };
export type AddItemsResult =
  | Added
  | { ok: false; reason: 'empty' | 'tooMany' }
  /** By the item's place in what was sent */
  | { ok: false; reason: 'invalid'; problems: Record<number, Partial<Record<NewItemField, ItemProblem>>> }
  | SavedBefore<Added>;

const words = (typed: string) => typed.replace(/\s+/g, ' ').trim();

export interface NewItemsView {
  /** The ready items the shop has already, by their keys: its page says so instead of offering them again */
  have: Map<string, string>;
  /** Its prices are typed with VAT in them (decision 350) */
  vat: boolean;
}

/** The page that adds items. */
export async function newItemsView(viewer: Viewer, now: Date = new Date()): Promise<NewItemsView> {
  assertManagesProducts(viewer);
  return withTenant(viewer.tenantId, async (tx) => {
    await assertModule(tx, 'retail', now);
    const rows = await tx.retailItem.findMany({ where: { ready: { in: READY_ITEMS.map((r) => r.key) }, active: true }, orderBy: { createdAt: 'desc' }, select: { id: true, ready: true } });
    return { have: new Map(rows.flatMap((r) => (r.ready ? [[r.ready, r.id] as const] : []))), vat: await chargesVat(tx) };
  });
}

/** Adds items with their sizes. What there is of them comes with the first count. */
export async function addItems(viewer: Viewer, typed: readonly NewItem[], send: Send | null = null): Promise<AddItemsResult> {
  assertManagesProducts(viewer);
  if (!typed.length) return { ok: false, reason: 'empty' };
  if (typed.length > NEW_ITEMS_MAX) return { ok: false, reason: 'tooMany' };
  const items = typed.map(readNew);
  const problems = Object.fromEntries(items.flatMap(({ wrong }, at) => (Object.keys(wrong).length ? [[at, wrong] as const] : [])));
  if (Object.keys(problems).length) return { ok: false, reason: 'invalid', problems };
  const now = new Date();
  return saveOnce(viewer.tenantId, send, 'retail.items', async (tx): Promise<Added> => {
    await assertModule(tx, 'retail', now);
    for (const { data, labels, cost } of items) {
      const { id } = await tx.retailItem.create({ data: { ...data, createdAt: now }, select: { id: true } });
      await tx.retailSize.createMany({ data: (labels.length ? labels : [null]).map((label, position) => ({ itemId: id, label, position })) });
      if (cost !== null) await typeCost(tx, id, cost, false, now);
    }
    await recordAdded(tx, viewer, items.map((i) => i.data));
    return { ok: true, added: items.length };
  });
}

type AtTill = { ok: true; size: string };
export type AddAtTillResult =
  | AtTill
  | { ok: false; reason: 'invalid'; problems: Partial<Record<'nameAr' | 'price' | 'code', ItemProblem>>; /** What has that barcode already */ other?: HasCode }
  | SavedBefore<AtTill>;

/**
 * Something being sold that isn't in the list (decision 501): the owner names it and prices it at the counter, with
 * the barcode it was scanned by if it has one, and it is one of the shop's items from then on. `size` is what goes in the basket.
 */
/** What has a barcode already; it may be something that isn't sold any more. */
export interface HasCode {
  nameAr: string;
  nameEn: string | null;
  active: boolean;
}

export async function addAtTill(viewer: Viewer, typed: { nameAr: string; price: string; code: string }, send: Send | null = null): Promise<AddAtTillResult> {
  assertManagesProducts(viewer);
  const { wrong, data } = readNew({ ready: null, group: 'other', nameAr: typed.nameAr, nameEn: '', unit: 'piece', price: typed.price, sizes: '', cost: '' });
  const problems: Partial<Record<'nameAr' | 'price' | 'code', ItemProblem>> = { ...(wrong.nameAr && { nameAr: wrong.nameAr }), ...(wrong.price && { price: wrong.price }) };
  const code = readCode(typed.code);
  if (code && code.length > CODE_MAX) problems.code = 'tooLong';
  if (Object.keys(problems).length) return { ok: false, reason: 'invalid', problems };
  const now = new Date();
  return saveOnce(viewer.tenantId, send, 'retail.till', async (tx): Promise<Exclude<AddAtTillResult, SavedBefore<AtTill>>> => {
    await assertModule(tx, 'retail', now);
    const taken = code && (await tx.retailSize.findFirst({ where: { code, active: true }, select: { item: { select: { nameAr: true, nameEn: true, active: true } } } }));
    if (taken) return { ok: false, reason: 'invalid', problems: { code: 'taken' }, other: taken.item };
    const item = await tx.retailItem.create({ data: { ...data, createdAt: now }, select: { id: true } });
    const size = await tx.retailSize.create({ data: { itemId: item.id, code, position: 0 }, select: { id: true } });
    await recordAdded(tx, viewer, [data]);
    return { ok: true, size: size.id };
  });
}

/** A new item as it was typed, read: what is wrong with it, by its field, and what is saved of it. */
function readNew(n: NewItem) {
  const wrong: Partial<Record<NewItemField, ItemProblem>> = {};
  const ready = n.ready === null ? null : readyItem(n.ready);
  const nameAr = ready?.nameAr ?? words(n.nameAr), nameEn = ready?.nameEn ?? (words(n.nameEn) || null);
  if (!nameAr) wrong.nameAr = 'required';
  if (nameAr.length > GOODS_NAME_MAX) wrong.nameAr = 'tooLong';
  if (nameEn && nameEn.length > GOODS_NAME_MAX) wrong.nameEn = 'tooLong';
  const price = parsePrice(n.price);
  if (!n.price.trim()) wrong.price = 'required';
  else if (price === null || price <= 0 || price > PRICE_MAX) wrong.price = 'invalid';
  const cost = n.cost.trim() ? parsePrice(n.cost) : null;
  if (n.cost.trim() && (cost === null || cost > PRICE_MAX)) wrong.cost = 'invalid';
  const sizes = readSizes(n.sizes);
  if (!sizes.ok) wrong.sizes = sizes.reason;
  return {
    wrong, cost, labels: sizes.ok ? sizes.sizes : [],
    data: { ready: ready?.key ?? null, group: ready?.group ?? (isGoodsGroup(n.group) ? n.group : 'other'), nameAr, nameEn, unit: ready?.unit ?? (isGoodsUnit(n.unit) ? n.unit : 'piece'), price: price ?? 0 },
  };
}

const recordAdded = (tx: TenantDb, viewer: Viewer, items: readonly { nameAr: string; nameEn: string | null; price: number }[]) =>
  audit(tx, { actorId: viewer.staffId, action: 'retail.items_added', entity: 'tenant', entityId: viewer.tenantId, after: { items: items.map(({ nameAr, nameEn, price }) => ({ nameAr, nameEn, price })) } });

/* ------------------------------------------------------------------ Changes */

export interface ItemFields {
  id: string;
  nameAr: string;
  nameEn: string;
  group: GoodsGroup;
  unit: GoodsUnit;
  price: string;
  min: string;
  active: boolean;
  /** Its price is typed with VAT in it */
  vat: boolean;
  sizes: { id: string; label: string; code: string; active: boolean; has: number }[];
}

export async function itemFields(viewer: Viewer, id: string, now: Date = new Date()): Promise<ItemFields | null> {
  assertManagesProducts(viewer);
  if (!isUuid(id)) return null;
  return withTenant(viewer.tenantId, async (tx) => {
    await assertModule(tx, 'retail', now);
    const i = await tx.retailItem.findUnique({ where: { id }, include: { sizes: { orderBy: { position: 'asc' }, include: { shelf: { select: { has: true } } } } } });
    if (!i) return null;
    const unit = isGoodsUnit(i.unit) ? i.unit : 'piece';
    return {
      id: i.id, nameAr: i.nameAr, nameEn: i.nameEn ?? '', group: isGoodsGroup(i.group) ? i.group : 'other', unit, price: priceInput(i.price), min: i.min === null ? '' : goodsInput(i.min, unit), active: i.active, vat: await chargesVat(tx),
      sizes: i.sizes.map((s) => ({ id: s.id, label: s.label ?? '', code: s.code ?? '', active: s.active, has: s.shelf.reduce((sum, x) => sum + x.has, 0) })),
    };
  });
}

export interface ItemInput {
  nameAr: string;
  nameEn: string;
  group: string;
  price: string;
  min: string;
  active: boolean;
  /** Its sizes as they are typed, in their order; one without an id is new, and one without anything typed isn't there */
  sizes: { id: string | null; label: string; code: string; active: boolean }[];
}

type Saved = { ok: true };
export type SaveItemResult =
  | Saved
  | { ok: false; reason: 'notFound' }
  | {
      ok: false;
      reason: 'invalid';
      problems: Partial<Record<'nameAr' | 'nameEn' | 'price' | 'min' | 'sizes', ItemProblem>>;
      /** By the size's place in what was sent; `other`: what has that barcode already */
      sizes: Record<number, { label?: ItemProblem; code?: ItemProblem; other?: HasCode }>;
    }
  | SavedBefore<Saved>;

/** Changes an item and its sizes. How it is sold stays: what there is of it is counted so. */
export async function saveItem(viewer: Viewer, id: string, input: ItemInput, send: Send | null = null): Promise<SaveItemResult> {
  assertManagesProducts(viewer);
  if (!isUuid(id)) return { ok: false, reason: 'notFound' };
  const now = new Date();
  return saveOnce(viewer.tenantId, send, `retail.item:${id}`, async (tx): Promise<Exclude<SaveItemResult, SavedBefore<Saved>>> => {
    await assertModule(tx, 'retail', now);
    await lockItems(tx, [id]);
    const before = await tx.retailItem.findUnique({ where: { id }, include: { sizes: { orderBy: { position: 'asc' } } } });
    if (!before) return { ok: false, reason: 'notFound' };
    const unit = isGoodsUnit(before.unit) ? before.unit : 'piece';
    const problems: Partial<Record<'nameAr' | 'nameEn' | 'price' | 'min' | 'sizes', ItemProblem>> = {};
    const nameAr = words(input.nameAr), nameEn = words(input.nameEn) || null;
    if (!nameAr) problems.nameAr = 'required';
    if (nameAr.length > GOODS_NAME_MAX) problems.nameAr = 'tooLong';
    if (nameEn && nameEn.length > GOODS_NAME_MAX) problems.nameEn = 'tooLong';
    const price = parsePrice(input.price);
    if (!input.price.trim()) problems.price = 'required';
    else if (price === null || price <= 0 || price > PRICE_MAX) problems.price = 'invalid';
    const min = input.min.trim() ? parseGoods(input.min, unit) : null;
    if (input.min.trim() && (min === null || min > SHELF_MAX[unit])) problems.min = 'invalid';

    const wrong: Record<number, { label?: ItemProblem; code?: ItemProblem; other?: HasCode }> = {};
    const known = new Map(before.sizes.map((s) => [s.id, s]));
    const sizes = input.sizes.flatMap((s, at) => {
      const label = words(s.label) || null, code = readCode(s.code);
      if (s.id === null && label === null && code === null) return [];
      return [{ at, id: s.id, label, code, active: s.id === null || s.active }];
    });
    // One the page didn't have: added by somebody else meanwhile.
    if (sizes.some((s) => s.id !== null && !known.has(s.id)) || before.sizes.some((s) => !sizes.some((x) => x.id === s.id))) return { ok: false, reason: 'notFound' };
    const there = sizes.filter((s) => s.active);
    if (sizes.length > SIZES_MAX * 2 || there.length > SIZES_MAX) problems.sizes = 'tooMany';
    else if (!there.length) problems.sizes = 'required';
    for (const s of there) {
      const at = (wrong[s.at] = {} as (typeof wrong)[number]);
      if (s.label === null && there.length > 1) at.label = 'required';
      else if (s.label && s.label.length > SIZE_LABEL_MAX) at.label = 'tooLong';
      else if (there.some((x) => x.at < s.at && (x.label ?? '').toLowerCase() === (s.label ?? '').toLowerCase())) at.label = 'twice';
      if (s.code && s.code.length > CODE_MAX) at.code = 'tooLong';
      else if (s.code && there.some((x) => x.at < s.at && x.code === s.code)) at.code = 'twice';
      else if (s.code) {
        const other = await tx.retailSize.findFirst({ where: { code: s.code, active: true, itemId: { not: id } }, select: { item: { select: { nameAr: true, nameEn: true, active: true } } } });
        if (other) Object.assign(at, { code: 'taken', other: other.item });
      }
      if (!at.label && !at.code) delete wrong[s.at];
    }
    if (Object.keys(problems).length || Object.keys(wrong).length) return { ok: false, reason: 'invalid', problems, sizes: wrong };

    const data = { nameAr, nameEn, group: isGoodsGroup(input.group) ? input.group : before.group, price: price ?? before.price, min, active: input.active };
    const changed: string[] = (Object.keys(data) as (keyof typeof data)[]).filter((k) => before[k] !== data[k]);
    const moved = sizes.filter((s, position) => {
      const was = s.id === null ? null : known.get(s.id);
      return !was || was.label !== s.label || was.code !== s.code || was.active !== s.active || was.position !== position;
    });
    if (moved.length) {
      changed.push('sizes');
      // Taken off first, so that a barcode or a label may go from one size to another.
      await tx.retailSize.updateMany({ where: { id: { in: moved.flatMap((s) => s.id ?? []) } }, data: { active: false } });
      for (const s of moved) {
        const row = { label: s.label, code: s.code, active: s.active, position: sizes.indexOf(s) };
        if (s.id === null) await tx.retailSize.create({ data: { ...row, itemId: id } });
        else await tx.retailSize.update({ where: { id: s.id }, data: row });
      }
    }
    if (!changed.length) return { ok: true };
    await tx.retailItem.update({ where: { id }, data });
    const priced = changed.includes('price') ? { before: { price: before.price }, after: { nameAr, nameEn, changed, price: data.price } } : { after: { nameAr, nameEn, changed } };
    await audit(tx, { actorId: viewer.staffId, action: 'retail.item_changed', entity: 'retail_item', entityId: id, ...priced });
    return { ok: true };
  });
}

type Typed = { ok: true };
/** Says what one costs the shop from now on (decision 497). `past`: what was said last was a mistake, and what was sold at it is put right too. */
export async function saveCost(viewer: Viewer, id: string, typed: string, past = false, send: Send | null = null): Promise<Typed | { ok: false; reason: 'notFound' | 'required' | 'invalid' } | SavedBefore<Typed>> {
  assertManagesProducts(viewer);
  if (!isUuid(id)) return { ok: false, reason: 'notFound' };
  if (!typed.trim()) return { ok: false, reason: 'required' };
  const each = parsePrice(typed);
  if (each === null || each > PRICE_MAX) return { ok: false, reason: 'invalid' };
  const now = new Date();
  return saveOnce(viewer.tenantId, send, `retail.cost:${id}`, async (tx): Promise<Typed | { ok: false; reason: 'notFound' }> => {
    await assertModule(tx, 'retail', now);
    await lockItems(tx, [id]);
    const item = await tx.retailItem.findUnique({ where: { id }, select: { nameAr: true, nameEn: true } });
    if (!item) return { ok: false, reason: 'notFound' };
    await typeCost(tx, id, each, past, now);
    await audit(tx, { actorId: viewer.staffId, action: 'retail.cost_typed', entity: 'retail_item', entityId: id, after: { ...item, each, past } });
    return { ok: true };
  });
}

/* ------------------------------------------------------------------ The list */

export const ITEM_SHOWS = ['all', 'low', 'under', 'unknown', 'gone'] as const;
/** Which of them the page lists: those to buy more of, those sold beyond what there was, those nobody counted, and those no longer sold. */
export type ItemShow = (typeof ITEM_SHOWS)[number];

export function isItemShow(value: unknown): value is ItemShow {
  return typeof value === 'string' && (ITEM_SHOWS as readonly string[]).includes(value);
}

export interface ItemsView {
  branches: GoodsBranch[];
  /** The branch whose shelves these are; null for all of them */
  branchId: string | null;
  items: ItemRow[];
  /** How many each choice lists */
  counts: Record<ItemShow, number>;
}

const SHOWN: Record<ItemShow, (i: ItemRow) => boolean> = {
  all: (i) => i.active,
  low: (i) => i.active && i.low,
  under: (i) => i.active && i.sizes.some((s) => s.state === 'under'),
  unknown: (i) => i.active && i.sizes.some((s) => s.state === 'unknown'),
  gone: (i) => !i.active,
};

export async function itemsView(viewer: Viewer, asked: { show: ItemShow; branchId: string | null }, now: Date = new Date()): Promise<ItemsView> {
  assertSellsProducts(viewer);
  return withTenant(viewer.tenantId, async (tx) => {
    await assertModule(tx, 'retail', now);
    const branches = await goodsBranches(tx);
    const branchId = branches.find((b) => b.id === asked.branchId)?.id ?? null;
    const all = await loadItems(tx, {}, branchId);
    return { branches, branchId, items: all.filter(SHOWN[asked.show]), counts: Object.fromEntries(ITEM_SHOWS.map((s) => [s, all.filter(SHOWN[s]).length])) as Record<ItemShow, number> };
  });
}
