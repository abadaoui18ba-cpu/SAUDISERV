import 'server-only';
import { countsHaveIt } from '@/domain/modules/stock/counted';
import { gapsOf } from '@/domain/modules/stock/pace';
import type { Prisma } from '@/generated/prisma/client';
import type { TenantDb } from '../../tenant';
import { loadPieces, type Piece } from './shelf';

/*
 * What was cut without anybody saying from which roll (decisions 411, 412 and 428): Khayt couldn't tell,
 * or the stock was off at that moment. Someone says it, or a count takes it in. Every page asks here, so
 * that an order which one of them lists has its question on its own page.
 */

export interface Unsaid {
  piece: Piece;
  /** When it was cut */
  at: Date;
  /** missed: the stock was switched off then; unsaid: Khayt couldn't tell from which roll */
  why: 'unsaid' | 'missed';
}

/**
 * When each of these pieces was cut, by its order's own timeline: the last time the cutting was finished,
 * until the quality check sent it back, which is another cut. One moved back by hand wasn't finished yet.
 */
export async function cutTimes(tx: TenantDb, itemIds: readonly string[]): Promise<Map<string, Date>> {
  const times = new Map<string, Date>();
  if (!itemIds.length) return times;
  const events = await tx.orderEvent.findMany({
    where: { itemId: { in: [...itemIds] }, OR: [{ kind: { in: ['stage_done', 'stage_redone'] }, stage: 'cut' }, { kind: 'rework' }] },
    orderBy: [{ at: 'asc' }, { id: 'asc' }],
    select: { itemId: true, kind: true, at: true },
  });
  const sentBack = new Set<string>();
  for (const e of events) {
    if (!e.itemId || sentBack.has(e.itemId)) continue;
    if (e.kind === 'rework') sentBack.add(e.itemId);
    else times.set(e.itemId, e.at);
  }
  return times;
}

/** Those that somebody has to say, the first cut first, and those that the counts have in them. `only`: these pieces, not the whole shop's. */
async function look(tx: TenantDb, only?: readonly string[]): Promise<{ unsaid: Unsaid[]; counted: string[] }> {
  if (only && !only.length) return { unsaid: [], counted: [] };
  const gaps = gapsOf(await tx.tenantModule.findMany({ where: { module: 'stock' }, select: { onAt: true, offAt: true } }));
  // It has left the cutter's table, or came back to it from the quality check.
  const wasCut: Prisma.OrderItemWhereInput = { ...(only ? { id: { in: [...only] } } : {}), OR: [{ stage: { notIn: ['new', 'cut'] } }, { events: { some: { kind: 'rework' } } }] };
  const flagged = await tx.stockItem.findMany({ where: { unsaid: true, cutAt: null, item: { is: wasCut } }, select: { itemId: true } });
  const nothingSaid: Prisma.OrderItemWhereInput = { OR: [{ stockItem: { is: null } }, { stockItem: { is: { cutAt: null, settledAt: null } } }] };
  const missed = gaps.length
    ? await tx.orderEvent.findMany({
        where: { kind: 'stage_done', stage: 'cut', OR: gaps.map((g) => ({ at: { gte: g.from, lt: g.to } })), item: { is: { AND: [wasCut, nothingSaid] } } },
        select: { itemId: true },
      })
    : [];
  const said = new Set(flagged.map((f) => f.itemId));
  const ids = [...new Set([...said, ...missed.flatMap((m) => m.itemId ?? [])])];
  if (!ids.length) return { unsaid: [], counted: [] };
  const times = await cutTimes(tx, ids);
  const pieces = await loadPieces(tx, { id: { in: ids } });
  const cloths = await clothsCounted(tx);
  const unsaid: Unsaid[] = [];
  const counted: string[] = [];
  for (const piece of pieces) {
    const at = times.get(piece.itemId);
    const { source } = piece;
    if (!at || source.kind === 'own' || source.kind === 'none') continue;
    if (countsHaveIt(source.kind === 'cloth' ? source.clothId : null, at, cloths)) counted.push(piece.itemId);
    // Nothing is said of a garment whose metres the shop hasn't typed (decision 407).
    else if (piece.pieceCm !== null) unsaid.push({ piece, at, why: said.has(piece.itemId) ? 'unsaid' : 'missed' });
  }
  return { unsaid: unsaid.sort((a, b) => a.at.getTime() - b.at.getTime()), counted };
}

async function clothsCounted(tx: TenantDb): Promise<{ id: string; leftCm: number; countedAt: Date | null }[]> {
  const left = await tx.stockRoll.groupBy({ by: ['clothId'], where: { leftCm: { gt: 0 } }, _sum: { leftCm: true } });
  const cloths = await tx.stockCloth.findMany({ select: { id: true, countedAt: true } });
  return cloths.map((c) => ({ ...c, leftCm: left.find((l) => l.clothId === c.id)?._sum.leftCm ?? 0 }));
}

/** The orders cut without a roll, which no count has set right since. */
export async function unsaidCuts(tx: TenantDb, only?: readonly string[]): Promise<Unsaid[]> {
  return (await look(tx, only)).unsaid;
}

/** Marks the cuts that the counts have in them, for good: cloth that comes in afterwards doesn't bring the question back. */
export async function settle(tx: TenantDb, now: Date, only?: readonly string[]): Promise<void> {
  const { counted } = await look(tx, only);
  if (!counted.length) return;
  await tx.stockItem.updateMany({ where: { itemId: { in: counted } }, data: { unsaid: false, settledAt: now } });
  await tx.stockItem.createMany({ data: counted.map((itemId) => ({ itemId, settledAt: now })), skipDuplicates: true });
}
