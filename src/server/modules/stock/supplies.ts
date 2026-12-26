import 'server-only';
import { isSupplyUnit, parseQuantity, quantityInput, QUANTITY_MAX, type SupplyUnit } from '@/domain/amounts';
import { CLOTH_NAME_MAX } from '@/domain/modules/stock/cloth';
import { enoughFor } from '@/domain/modules/stock/pace';
import { audit } from '../../audit';
import { isUuid } from '../../ids';
import { saveOnce, type SavedBefore, type Send } from '../../once';
import type { Viewer } from '../../permissions';
import { withTenant, type TenantDb } from '../../tenant';
import { assertModule } from '../gate';
import type { GoodsComing } from '../registry';
import { assertKeepsStock } from './access';
import { onTheWay } from './ahead';
import type { Problems } from './cloths';

/* Buttons, interlining, thread (decision 414): how much there is, and how many thobes it is enough for. */

export type SupplyState = 'none' | 'low' | 'enough';

export interface SupplyRow {
  id: string;
  nameAr: string;
  nameEn: string | null;
  unit: SupplyUnit;
  /** Thousandths of the unit */
  leftQty: number;
  min: number | null;
  perThobe: number;
  /** Thobes it is enough for; null when none of it comes off by itself */
  enough: number | null;
  active: boolean;
  state: SupplyState;
  countedAt: Date | null;
}

export async function loadSupplies(tx: TenantDb): Promise<SupplyRow[]> {
  const rows = await tx.stockSupply.findMany({ orderBy: [{ active: 'desc' }, { nameAr: 'asc' }, { createdAt: 'asc' }] });
  return rows.map((s) => ({
    id: s.id, nameAr: s.nameAr, nameEn: s.nameEn, unit: s.unit as SupplyUnit, leftQty: s.leftQty, min: s.min, perThobe: s.perThobe, enough: enoughFor(s.leftQty, s.perThobe), active: s.active,
    state: !s.leftQty ? 'none' : s.min !== null && s.leftQty < s.min ? 'low' : 'enough', countedAt: s.countedAt,
  }));
}

/** Worth ordering more of: it ran out, or went under what the shop wants to have. */
export const supplyShort = (s: SupplyRow): boolean => s.active && s.state !== 'enough';

/** `coming`: ordered from a supplier, and not here yet. */
export async function supplyList(viewer: Viewer, now: Date = new Date()): Promise<(SupplyRow & { coming: GoodsComing[] })[]> {
  assertKeepsStock(viewer);
  return withTenant(viewer.tenantId, async (tx) => {
    await assertModule(tx, 'stock', now);
    const ahead = await onTheWay(tx, now);
    return (await loadSupplies(tx)).filter((s) => s.active || s.leftQty).map((s) => ({ ...s, coming: ahead.get(s.id) ?? [] }));
  });
}

export interface SupplyInput {
  nameAr: string;
  nameEn: string;
  unit: string;
  perThobe: string;
  min: string;
  active: boolean;
  /** What there is of a new one */
  first: string;
}
export type SupplyField = 'nameAr' | 'nameEn' | 'unit' | 'perThobe' | 'min' | 'first';

export async function supplyFields(viewer: Viewer, id: string, now: Date = new Date()): Promise<(SupplyInput & { id: string; leftQty: number; coming: GoodsComing[] }) | null> {
  assertKeepsStock(viewer);
  if (!isUuid(id)) return null;
  return withTenant(viewer.tenantId, async (tx) => {
    await assertModule(tx, 'stock', now);
    const s = await tx.stockSupply.findUnique({ where: { id } });
    const coming = (await onTheWay(tx, now)).get(id) ?? [];
    return s && { id: s.id, nameAr: s.nameAr, nameEn: s.nameEn ?? '', unit: s.unit, perThobe: s.perThobe ? quantityInput(s.perThobe) : '', min: s.min === null ? '' : quantityInput(s.min), active: s.active, first: '', leftQty: s.leftQty, coming };
  });
}

type Saved = { ok: true; id: string };
export type SaveSupplyResult = Saved | { ok: false; reason: 'notFound' } | { ok: false; reason: 'invalid'; problems: Problems<SupplyField> } | SavedBefore<Saved>;

/** Adds a supply with what there is of it, or changes one (`id`). Its unit stays: its movements are counted in it. */
export async function saveSupply(viewer: Viewer, id: string | null, input: SupplyInput, send: Send | null = null): Promise<SaveSupplyResult> {
  assertKeepsStock(viewer);
  if (id !== null && !isUuid(id)) return { ok: false, reason: 'notFound' };
  const now = new Date();
  return saveOnce(viewer.tenantId, send, `stock.supply:${id ?? 'new'}`, async (tx): Promise<Saved | { ok: false; reason: 'notFound' } | { ok: false; reason: 'invalid'; problems: Problems<SupplyField> }> => {
    await assertModule(tx, 'stock', now);
    const before = id ? await tx.stockSupply.findUnique({ where: { id } }) : null;
    if (id && !before) return { ok: false, reason: 'notFound' };
    const problems: Problems<SupplyField> = {};
    const name = (field: 'nameAr' | 'nameEn') => {
      const value = input[field].replace(/\s+/g, ' ').trim() || null;
      if (value && value.length > CLOTH_NAME_MAX) problems[field] = 'tooLong';
      return value;
    };
    const unit = before?.unit ?? input.unit;
    if (!isSupplyUnit(unit)) problems.unit = 'required';
    const quantity = (field: 'perThobe' | 'min' | 'first') => {
      if (!input[field].trim()) return null;
      const value = isSupplyUnit(unit) ? parseQuantity(input[field], unit) : null;
      if (value === null || value > QUANTITY_MAX) problems[field] = 'invalid';
      return value;
    };
    const data = { nameAr: name('nameAr') ?? '', nameEn: name('nameEn'), perThobe: quantity('perThobe') ?? 0, min: quantity('min'), active: input.active };
    if (!data.nameAr) problems.nameAr = 'required';
    const first = before ? null : quantity('first');
    if (Object.keys(problems).length) return { ok: false, reason: 'invalid', problems };
    if (before) {
      const changed = (Object.keys(data) as (keyof typeof data)[]).filter((k) => before[k] !== data[k]);
      if (changed.length) {
        await tx.stockSupply.update({ where: { id: before.id }, data });
        await audit(tx, { actorId: viewer.staffId, action: 'stock.supply_changed', entity: 'stock_supply', entityId: before.id, after: { nameAr: data.nameAr, nameEn: data.nameEn, changed } });
      }
      return { ok: true, id: before.id };
    }
    const supply = await tx.stockSupply.create({ data: { ...data, unit }, select: { id: true } });
    if (first) await tx.stockSupplyMove.create({ data: { supplyId: supply.id, kind: 'in', quantity: first, staffId: viewer.staffId, at: now } });
    await audit(tx, { actorId: viewer.staffId, action: 'stock.supply_added', entity: 'stock_supply', entityId: supply.id, after: { nameAr: data.nameAr, nameEn: data.nameEn } });
    return { ok: true, id: supply.id };
  });
}

type Added = { ok: true; leftQty: number };
export type AddSupplyResult = Added | { ok: false; reason: 'notFound' | 'required' | 'invalid' } | SavedBefore<Added>;

/** Takes more of a supply in. */
export async function addSupply(viewer: Viewer, id: string, typed: string, send: Send | null = null): Promise<AddSupplyResult> {
  assertKeepsStock(viewer);
  if (!isUuid(id)) return { ok: false, reason: 'notFound' };
  if (!typed.trim()) return { ok: false, reason: 'required' };
  return saveOnce(viewer.tenantId, send, `stock.supply-in:${id}`, async (tx): Promise<Added | { ok: false; reason: 'notFound' | 'invalid' }> => {
    await assertModule(tx, 'stock');
    await tx.$queryRaw`SELECT id FROM stock_supplies WHERE id = ${id}::uuid FOR UPDATE`;
    const supply = await tx.stockSupply.findUnique({ where: { id }, select: { unit: true, leftQty: true } });
    if (!supply || !isSupplyUnit(supply.unit)) return { ok: false, reason: 'notFound' };
    const quantity = parseQuantity(typed, supply.unit);
    if (!quantity || supply.leftQty + quantity > QUANTITY_MAX) return { ok: false, reason: 'invalid' };
    await tx.stockSupplyMove.create({ data: { supplyId: id, kind: 'in', quantity, staffId: viewer.staffId } });
    return { ok: true, leftQty: supply.leftQty + quantity };
  });
}
