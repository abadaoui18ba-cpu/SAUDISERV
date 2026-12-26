import 'server-only';
import type { Day } from '@/domain/calendar';
import { priceInput } from '@/domain/catalog';
import { managesProducts } from '@/domain/modules/retail/access';
import { earnedOn } from '@/domain/modules/retail/cost';
import { isGoodsUnit, overBranches, shelfState, type GoodsUnit, type ShelfState } from '@/domain/modules/retail/item';
import { isGoodsGroup, type GoodsGroup } from '@/domain/modules/retail/ready';
import { VAT_PERCENT } from '@/domain/order';
import { isUuid } from '../../ids';
import type { Viewer } from '../../permissions';
import { chargesVat } from '../../shops';
import { withTenant } from '../../tenant';
import { askModule, assertModule } from '../gate';
import { assertSellsProducts } from './access';
import { lastCost } from './costs';
import { toShelf } from './goods';
import { goodsBranches, type GoodsBranch } from './items';

/** An item's page: what each branch has of each size, what moved, and what it costs. */

/** Movements the page shows. */
export const MOVES_SHOWN = 40;

export interface ItemSize {
  id: string;
  label: string | null;
  code: string | null;
  active: boolean;
  has: number;
  known: boolean;
  state: ShelfState;
  shelves: { branchId: string; has: number; known: boolean; state: ShelfState; countedAt: Date | null }[];
  /** On its way from suppliers, the soonest first: pieces or centimetres, null when the order doesn't say what a pack holds */
  coming: { number: number; expectedOn: Day; quantity: number | null; /** The packs, or what it is bought by */ count: number }[];
}

export interface ItemMove {
  id: string;
  at: Date;
  kind: string;
  quantity: number;
  label: string | null;
  branch: { nameAr: string; nameEn: string | null };
  /** For what moved: the branch at the other end */
  other: { nameAr: string; nameEn: string | null } | null;
  staff: { nameAr: string; nameEn: string | null } | null;
  /** The sale it was sold with, or came back from */
  sale: number | null;
  reason: string | null;
  ref: string | null;
}

export interface ItemView {
  id: string;
  group: GoodsGroup;
  nameAr: string;
  nameEn: string | null;
  unit: GoodsUnit;
  price: number;
  min: number | null;
  active: boolean;
  branches: GoodsBranch[];
  sizes: ItemSize[];
  moves: ItemMove[];
  /** The owner's: what one costs, as a field has it too, and what it leaves; null for the front desk */
  cost: {
    each: number | null;
    typed: string;
    earned: number | null;
    /** Both without VAT: the shop is registered */
    vat: boolean;
    /** Somebody typed it, and nothing came at a price since */
    byHand: boolean;
    /** Something was sold at it: another one typed says whether that is put right too */
    used: boolean;
  } | null;
}

export async function itemView(viewer: Viewer, id: string, now: Date = new Date()): Promise<ItemView | null> {
  assertSellsProducts(viewer);
  if (!isUuid(id)) return null;
  return withTenant(viewer.tenantId, async (tx) => {
    await assertModule(tx, 'retail', now);
    const i = await tx.retailItem.findUnique({ where: { id }, include: { sizes: { orderBy: { position: 'asc' }, include: { shelf: true } }, costs: { where: { cost: { not: null } }, orderBy: [{ since: 'desc' }, { id: 'desc' }], take: 1, select: { cost: true } } } });
    if (!i) return null;
    const branches = await goodsBranches(tx), sizeIds = i.sizes.map((s) => s.id);
    const coming = (await askModule(tx, 'buy', (p) => p.onTheWay?.(tx), now)) ?? new Map<string, never[]>();
    const names = { select: { nameAr: true, nameEn: true } } as const;
    const moves = await tx.retailMove.findMany({
      where: { sizeId: { in: sizeIds } }, orderBy: [{ at: 'desc' }, { id: 'desc' }], take: MOVES_SHOWN,
      select: { id: true, at: true, kind: true, quantity: true, reason: true, ref: true, pairId: true, size: { select: { label: true } }, branch: names, staff: names, item: { select: { order: { select: { number: true } } } } },
    });
    const pairs = await tx.retailMove.findMany({ where: { pairId: { in: moves.flatMap((m) => m.pairId ?? []) } }, select: { id: true, pairId: true, branch: names } });
    const vat = await chargesVat(tx), each = i.costs[0]?.cost ?? null, last = managesProducts(viewer.role) ? await lastCost(tx, i.id) : null, unit = isGoodsUnit(i.unit) ? i.unit : 'piece';
    return {
      id: i.id, group: isGoodsGroup(i.group) ? i.group : 'other', nameAr: i.nameAr, nameEn: i.nameEn, unit, price: i.price, min: i.min, active: i.active, branches,
      sizes: i.sizes.map((s) => {
        const shelves = branches.map((b) => { const at = s.shelf.find((x) => x.branchId === b.id), has = at?.has ?? 0, known = (at?.knownSince ?? null) !== null; return { branchId: b.id, showroom: b.showroom, has, known, countedAt: at?.countedAt ?? null }; });
        const all = overBranches(shelves, i.min);
        return {
          id: s.id, label: s.label, code: s.code, active: s.active, has: all.has, known: all.known, state: all.state,
          shelves: shelves.map(({ showroom, ...x }) => ({ ...x, state: shelfState({ ...x, min: showroom ? i.min : null }) })),
          coming: (coming.get(s.id) ?? []).map((c) => ({ ...c, quantity: c.quantity === null ? null : toShelf(c.quantity, unit) })),
        };
      }),
      moves: moves.map((m) => ({
        id: m.id, at: m.at, kind: m.kind, quantity: m.quantity, label: m.size.label, branch: m.branch, staff: m.staff, reason: m.reason, ref: m.ref,
        other: m.pairId === null ? null : (pairs.find((p) => p.pairId === m.pairId && p.id !== m.id)?.branch ?? null), sale: m.item?.order.number ?? null,
      })),
      cost: managesProducts(viewer.role) ? { each, typed: each === null ? '' : priceInput(each), earned: earnedOn(i.price, each, vat ? VAT_PERCENT : 0), vat, byHand: last?.typed ?? false, used: last?.used ?? false } : null,
    };
  });
}
