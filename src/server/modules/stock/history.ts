import 'server-only';
import { stockTabs, seesCosts } from '@/domain/modules/stock/access';
import { isWaste, type StudioCloth } from '@/domain/modules/stock/cloth';
import { daysKnown, PACE_DAYS, paceOf, weeksLeft, type Pace } from '@/domain/modules/stock/pace';
import { smallestCm } from '@/domain/modules/stock/need';
import type { Prisma } from '@/generated/prisma/client';
import { isUuid } from '../../ids';
import { PermissionError, type Viewer } from '../../permissions';
import { withTenant, type TenantDb } from '../../tenant';
import { assertModule } from '../gate';
import { assertKeepsStock } from './access';
import { loadShelf } from './shelf';

/* What the movements say (decision 417): the log, how fast each cloth goes, the offcuts and the waste. */

const DAY_MS = 86_400_000;

/** What moved from then on: a cut by the day it was cut, whenever it was told. */
export const since = (from: Date): Prisma.StockMoveWhereInput => ({ OR: [{ cutAt: { gte: from } }, { cutAt: null, at: { gte: from } }] });

/* ---------- the pace ---------- */

export interface ClothPace {
  /** Centimetres cut from each cloth since `from`, what was taken back off it */
  cutCm: Map<string, number>;
  lastCut: Map<string, Date>;
  /** When its first roll came in */
  first: Map<string, Date>;
  /** How many of the days looked back on there is a record of: of the shop's stock, and of each cloth, whose pace is by its own */
  days: number;
  daysOf: Map<string, number>;
}

/** The last eight weeks of the shop's cuts, cloth by cloth. */
export async function paceNow(tx: TenantDb, now: Date): Promise<ClothPace> {
  const from = new Date(now.getTime() - PACE_DAYS * DAY_MS);
  const rows = await tx.$queryRaw<{ clothId: string; cut: number; last: Date | null; first: Date }[]>`
    SELECT r.cloth_id AS "clothId", GREATEST(0, COALESCE(-sum(m.cm) FILTER (WHERE m.kind IN ('cut', 'back') AND COALESCE(m.cut_at, m.at) >= ${from}), 0))::int AS cut,
           max(COALESCE(m.cut_at, m.at)) FILTER (WHERE m.kind = 'cut') AS last, min(m.at) AS first
      FROM stock_moves m JOIN stock_rolls r ON r.tenant_id = m.tenant_id AND r.id = m.roll_id
     GROUP BY r.cloth_id`;
  const daysOf = new Map(rows.map((r) => [r.clothId, daysKnown(r.first, now)]));
  return {
    cutCm: new Map(rows.map((r) => [r.clothId, r.cut])),
    lastCut: new Map(rows.flatMap((r) => (r.last ? [[r.clothId, r.last]] : []))),
    first: new Map(rows.map((r) => [r.clothId, r.first])),
    days: Math.max(0, ...daysOf.values()),
    daysOf,
  };
}

export interface PaceRow {
  id: string;
  nameAr: string;
  nameEn: string | null;
  studio: StudioCloth | null;
  leftCm: number;
  cutCm: number;
  /** Its part of all that was cut, 0 to 1 */
  share: number;
  lastCut: Date | null;
  idleDays: number;
  weeks: number | null;
  pace: Pace;
  worth: number;
  unpriced: number;
}

/** Fast and slow cloth, for the owner: the cloths with something left, those that stand still first by what they are worth. */
export async function paceList(viewer: Viewer, now: Date = new Date()): Promise<{ rows: PaceRow[]; days: number }> {
  if (!stockTabs(viewer.role).includes('pace')) throw new PermissionError('Only the owner sees what the cloths are worth');
  return withTenant(viewer.tenantId, async (tx) => {
    await assertModule(tx, 'stock', now);
    const shelf = await loadShelf(tx);
    const pace = await paceNow(tx, now);
    const all = [...pace.cutCm.values()].reduce((sum, cm) => sum + cm, 0);
    const rows = shelf.cloths.filter((c) => c.rolls.length).map((c): PaceRow => {
      const cutCm = pace.cutCm.get(c.id) ?? 0;
      const last = pace.lastCut.get(c.id) ?? null;
      const idleDays = Math.floor((now.getTime() - (last ?? pace.first.get(c.id) ?? now).getTime()) / DAY_MS);
      const share = all ? cutCm / all : 0;
      const priced = c.rolls.filter((r) => r.price !== null);
      return {
        id: c.id, nameAr: c.nameAr, nameEn: c.nameEn, studio: c.studio, leftCm: c.standing.leftCm, cutCm, share, lastCut: last, idleDays,
        weeks: weeksLeft(c.standing.freeCm, cutCm, pace.daysOf.get(c.id) ?? 0), pace: paceOf(idleDays, share, last !== null),
        worth: priced.reduce((sum, r) => sum + Math.round(((r.price ?? 0) * r.cm) / r.lengthCm), 0), unpriced: c.rolls.length - priced.length,
      };
    });
    return { rows: rows.sort((a, b) => b.cutCm - a.cutCm || b.idleDays - a.idleDays), days: pace.days };
  });
}

/* ---------- offcuts and waste ---------- */

export interface Offcut {
  number: number;
  lot: string | null;
  cm: number;
  clothId: string;
  nameAr: string;
  nameEn: string | null;
  studio: StudioCloth | null;
  /** The garments it is still long enough for, by what the shop typed for them */
  goodFor: { nameAr: string; nameEn: string | null }[];
  worth: number | null;
}

export interface Offcuts {
  rows: Offcut[];
  /** The last thirty days, centimetres: thrown away, and cut for orders */
  wastedCm: number;
  cutCm: number;
  measured: boolean;
}

const WASTE_DAYS = 30;

/** The rolls too short for the shop's own thobe, and what was thrown away lately. */
export async function offcuts(viewer: Viewer, now: Date = new Date()): Promise<Offcuts> {
  assertKeepsStock(viewer);
  return withTenant(viewer.tenantId, async (tx) => {
    await assertModule(tx, 'stock', now);
    const shelf = await loadShelf(tx);
    const garments = await tx.garmentType.findMany({ where: { active: true }, orderBy: [{ sortOrder: 'asc' }, { createdAt: 'asc' }], select: { id: true, nameAr: true, nameEn: true } });
    const thobe = shelf.thobeCm;
    const costs = seesCosts(viewer.role);
    const rows = thobe === null ? [] : shelf.cloths.flatMap((c) => c.rolls.filter((r) => r.cm < thobe).map((r): Offcut => ({
      number: r.number, lot: r.lot, cm: r.cm, clothId: c.id, nameAr: c.nameAr, nameEn: c.nameEn, studio: c.studio,
      goodFor: garments.flatMap((g) => { const need = shelf.needs.get(g.id); return need && smallestCm(need) <= r.cm ? [{ nameAr: g.nameAr, nameEn: g.nameEn }] : []; }),
      worth: costs && r.price !== null ? Math.round((r.price * r.cm) / r.lengthCm) : null,
    })));
    const from = new Date(now.getTime() - WASTE_DAYS * DAY_MS);
    const moves = await tx.stockMove.groupBy({ by: ['kind', 'reason'], where: { ...since(from), kind: { in: ['cut', 'back', 'off'] } }, _sum: { cm: true } });
    const sum = (rowsOf: typeof moves) => rowsOf.reduce((total, m) => total - (m._sum.cm ?? 0), 0);
    return {
      rows: rows.sort((a, b) => b.cm - a.cm), measured: thobe !== null,
      wastedCm: sum(moves.filter((m) => m.kind === 'off' && isWaste(m.reason))),
      cutCm: Math.max(0, sum(moves.filter((m) => m.kind !== 'off'))),
    };
  });
}

/* ---------- the log ---------- */

/** Movements on one page of the log; older ones are a link away. */
export const LOG_PAGE = 50;

export interface LogEntry {
  id: string;
  at: Date;
  kind: string;
  /** Centimetres of cloth, or thousandths of a supply's unit */
  amount: number;
  /** Null for cloth */
  unit: string | null;
  nameAr: string;
  nameEn: string | null;
  roll: number | null;
  reason: string | null;
  orderNumber: number | null;
  staffAr: string | null;
  staffEn: string | null;
}

const PERSON = { select: { nameAr: true, nameEn: true } } as const;
const OF_ORDER = { select: { order: { select: { number: true } } } } as const;

/** Every metre, or every supply, in and out: the latest first, under the name of who did it. `before` is the id of the last one read. */
export async function stockLog(viewer: Viewer, of: 'cloth' | 'supplies', before: string | null): Promise<{ entries: LogEntry[]; more: string | null }> {
  if (!stockTabs(viewer.role).includes('log')) throw new PermissionError('Only the owner reads the stock’s movements');
  return withTenant(viewer.tenantId, async (tx) => {
    await assertModule(tx, 'stock');
    const order = [{ at: 'desc' as const }, { id: 'desc' as const }];
    const after = (from: { at: Date; id: string } | null) => (from ? { OR: [{ at: { lt: from.at } }, { at: from.at, id: { lt: from.id } }] } : {});
    const known = isUuid(before) ? { where: { id: before }, select: { id: true, at: true } } : null;
    const who = (m: { item: { order: { number: number } } | null; staff: { nameAr: string; nameEn: string | null } | null }) => ({ orderNumber: m.item?.order.number ?? null, staffAr: m.staff?.nameAr ?? null, staffEn: m.staff?.nameEn ?? null });
    let entries: LogEntry[];
    if (of === 'cloth') {
      const rows = await tx.stockMove.findMany({
        where: after(known && (await tx.stockMove.findUnique(known))), orderBy: order, take: LOG_PAGE + 1,
        select: { id: true, at: true, kind: true, cm: true, reason: true, roll: { select: { number: true, cloth: PERSON } }, item: OF_ORDER, staff: PERSON },
      });
      entries = rows.map((m) => ({ id: m.id, at: m.at, kind: m.kind, amount: m.cm, unit: null, nameAr: m.roll.cloth.nameAr, nameEn: m.roll.cloth.nameEn, roll: m.roll.number, reason: m.reason, ...who(m) }));
    } else {
      const rows = await tx.stockSupplyMove.findMany({
        where: after(known && (await tx.stockSupplyMove.findUnique(known))), orderBy: order, take: LOG_PAGE + 1,
        select: { id: true, at: true, kind: true, quantity: true, reason: true, supply: { select: { nameAr: true, nameEn: true, unit: true } }, item: OF_ORDER, staff: PERSON },
      });
      entries = rows.map((m) => ({ id: m.id, at: m.at, kind: m.kind, amount: m.quantity, unit: m.supply.unit, nameAr: m.supply.nameAr, nameEn: m.supply.nameEn, roll: null, reason: m.reason, ...who(m) }));
    }
    const page = entries.slice(0, LOG_PAGE);
    return { entries: page, more: entries.length > LOG_PAGE ? (page.at(-1)?.id ?? null) : null };
  });
}
