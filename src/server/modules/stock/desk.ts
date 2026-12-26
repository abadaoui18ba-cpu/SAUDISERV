import 'server-only';
import { keepsStock } from '@/domain/modules/stock/access';
import { riyadhDay, riyadhMoment } from '@/domain/calendar';
import type { ModuleAlert } from '../registry';
import type { Viewer } from '../../permissions';
import { withTenant, type TenantDb } from '../../tenant';
import { assertModule, portOf } from '../gate';
import { assertChoosesCloth } from './access';
import { waitingOrder, type WaitingOrder } from './cloths';
import { cutsOf } from './cuts';
import { since } from './history';
import { loadPieces, loadShelf, type Piece, type Shelf } from './shelf';
import { loadSupplies, supplyShort } from './supplies';
import { unsaidCuts } from './unsaid';

/*
 * What waits to be cut, what was cut today, and what somebody still has to say: the page "Held and
 * cutting", and what the stock asks of the owner on their dashboard.
 */

export interface CuttingDesk {
  /** In their turn, each with where it is to be cut from */
  waiting: (WaitingOrder & { clothAr: string; clothEn: string | null })[];
  /** Nobody said what they are made from */
  ask: WaitingOrder[];
  /** Cut, and their roll wasn't said */
  unsaid: { number: number; who: string; nameAr: string; nameEn: string | null; quantity: number; at: Date; why: 'unsaid' | 'missed' }[];
  /** The latest first; `supplies`: its buttons, thread and the rest came off too */
  today: { number: number; who: string; cm: number; clothAr: string; clothEn: string | null; rolls: number[]; supplies: boolean }[];
  /** Orders the stock says nothing about, because the shop hasn't typed what such a piece takes */
  unmeasured: number;
}

const asks = (shelf: Shelf) => shelf.waiting.filter((p) => p.source.kind === 'ask' && p.pieceCm !== null);

export async function cuttingDesk(viewer: Viewer, now: Date = new Date()): Promise<CuttingDesk> {
  assertChoosesCloth(viewer);
  return withTenant(viewer.tenantId, async (tx) => {
    await assertModule(tx, 'stock', now);
    const shelf = await loadShelf(tx);
    const name = (id: string | undefined) => { const c = shelf.cloths.find((x) => x.id === id); return { clothAr: c?.nameAr ?? '', clothEn: c?.nameEn ?? null }; };
    return {
      waiting: shelf.waiting.flatMap((p) => (p.source.kind === 'cloth' && shelf.plans.has(p.itemId) ? [{ ...waitingOrder(p, shelf.plans.get(p.itemId)), ...name(p.source.clothId) }] : [])),
      ask: asks(shelf).map((p) => waitingOrder(p, undefined)),
      unsaid: keepsStock(viewer.role) ? (await unsaidCuts(tx)).map(({ piece: p, at, why }) => ({ number: p.number, who: p.who, nameAr: p.nameAr, nameEn: p.nameEn, quantity: p.quantity, at, why })) : [],
      today: (await cutSince(tx, riyadhMoment(riyadhDay(now)))).map(({ piece: p, clothId, ...cut }) => ({ number: p.number, who: p.who, ...cut, ...name(clothId) })),
      unmeasured: shelf.waiting.filter((p) => p.pieceCm === null && p.source.kind !== 'own' && p.source.kind !== 'none').length,
    };
  });
}

/** What was cut from then on, the latest first: also of an order whose first cut is older, and never one of before that was told since. */
async function cutSince(tx: TenantDb, from: Date): Promise<{ piece: Piece; clothId: string | undefined; cm: number; rolls: number[]; supplies: boolean }[]> {
  const moved = await tx.stockMove.findMany({ where: { kind: 'cut', ...since(from) }, distinct: ['itemId'], select: { itemId: true } });
  const cuts = await cutsOf(tx, moved.flatMap((m) => m.itemId ?? []));
  const ids = [...cuts.keys()];
  const pieces = await loadPieces(tx, { id: { in: ids } });
  const supplies = await tx.stockSupplyMove.groupBy({ by: ['itemId', 'supplyId'], where: { itemId: { in: ids } }, _sum: { quantity: true } });
  return pieces
    .flatMap((piece) => {
      const rolls = cuts.get(piece.itemId) ?? [];
      const lengths = rolls.flatMap((r) => r.lengths.filter((l) => l.cutAt >= from).map((l) => ({ ...l, number: r.number })));
      if (!lengths.length) return [];
      return [{
        at: Math.max(...lengths.map((l) => l.cutAt.getTime())),
        cut: {
          piece, clothId: rolls[0]?.clothId, cm: lengths.reduce((sum, l) => sum + l.cm, 0), rolls: [...new Set(lengths.map((l) => l.number))],
          supplies: supplies.some((s) => s.itemId === piece.itemId && (s._sum.quantity ?? 0) < 0),
        },
      }];
    })
    .sort((a, b) => b.at - a.at)
    .map((c) => c.cut);
}

/** What the owner should look at. What runs low is purchasing's to say while it works: it knows what is on its way. */
export async function attention(tx: TenantDb, now: Date): Promise<ModuleAlert[]> {
  const shelf = await loadShelf(tx);
  const alerts: ModuleAlert[] = [];
  const add = (key: ModuleAlert['key'], count: number, href: string) => { if (count) alerts.push({ key, count, href }); };
  if (!shelf.cloths.some((c) => c.active) || !shelf.needs.size) return [{ key: 'stockStart', count: 1, href: '/stock' }];
  add('stockShort', [...shelf.plans.values()].filter((p) => p.missing).length, '/stock?tab=cut');
  add('stockSay', asks(shelf).length + (await unsaidCuts(tx)).length, '/stock?tab=cut');
  if (await portOf(tx, 'buy', now)) return alerts;
  const lowCloths = shelf.cloths.filter((c) => c.active && (c.standing.state === 'low' || (c.standing.state === 'none' && c.minCm !== null))).length;
  const lowSupplies = (await loadSupplies(tx)).filter(supplyShort).length;
  add('stockLow', lowCloths + lowSupplies, lowCloths ? '/stock' : '/stock?tab=supplies');
  return alerts;
}
