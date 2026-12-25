import 'server-only';
import { keepsStock } from '@/domain/modules/stock/access';
import { riyadhDay, riyadhMoment } from '@/domain/calendar';
import type { ModuleAlert } from '../registry';
import type { Viewer } from '../../permissions';
import { withTenant, type TenantDb } from '../../tenant';
import { assertModule } from '../gate';
import { assertChoosesCloth } from './access';
import { waitingOrder, type WaitingOrder } from './cloths';
import { cutsOf } from './cuts';
import { unsaidCuts } from './history';
import { loadPieces, loadShelf, type Shelf } from './shelf';
import { loadSupplies, supplyShort } from './supplies';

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
  today: { number: number; who: string; cm: number; clothAr: string; clothEn: string | null; rolls: number[] }[];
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
    const cutToday = await tx.stockMove.findMany({ where: { kind: 'cut', at: { gte: riyadhMoment(riyadhDay(now)) } }, orderBy: { at: 'desc' }, distinct: ['itemId'], select: { itemId: true } });
    const ids = cutToday.flatMap((m) => (m.itemId ? [m.itemId] : []));
    const cuts = await cutsOf(tx, ids);
    const pieces = await loadPieces(tx, { id: { in: ids } });
    return {
      waiting: shelf.waiting.flatMap((p) => (p.source.kind === 'cloth' && shelf.plans.has(p.itemId) ? [{ ...waitingOrder(p, shelf.plans.get(p.itemId)), ...name(p.source.clothId) }] : [])),
      ask: asks(shelf).map((p) => waitingOrder(p, undefined)),
      unsaid: keepsStock(viewer.role) ? (await unsaidCuts(tx)).map(({ piece: p, at, why }) => ({ number: p.number, who: p.who, nameAr: p.nameAr, nameEn: p.nameEn, quantity: p.quantity, at, why })) : [],
      today: ids.flatMap((id) => {
        const p = pieces.find((x) => x.itemId === id);
        const cut = cuts.get(id);
        return p && cut ? [{ number: p.number, who: p.who, cm: cut.reduce((sum, r) => sum + r.cm, 0), ...name(cut[0]?.clothId), rolls: cut.map((r) => r.number) }] : [];
      }),
      unmeasured: shelf.waiting.filter((p) => p.pieceCm === null && p.source.kind !== 'own' && p.source.kind !== 'none').length,
    };
  });
}

/** What the owner should look at. */
export async function attention(tx: TenantDb): Promise<ModuleAlert[]> {
  const shelf = await loadShelf(tx);
  const alerts: ModuleAlert[] = [];
  const add = (key: ModuleAlert['key'], count: number, href: string) => { if (count) alerts.push({ key, count, href }); };
  if (!shelf.cloths.some((c) => c.active) || !shelf.needs.size) return [{ key: 'stockStart', count: 1, href: '/stock' }];
  add('stockShort', [...shelf.plans.values()].filter((p) => p.missing).length, '/stock?tab=cut');
  add('stockSay', asks(shelf).length + (await unsaidCuts(tx)).length, '/stock?tab=cut');
  const lowCloths = shelf.cloths.filter((c) => c.active && (c.standing.state === 'low' || (c.standing.state === 'none' && c.minCm !== null))).length;
  const lowSupplies = (await loadSupplies(tx)).filter(supplyShort).length;
  add('stockLow', lowCloths + lowSupplies, lowCloths ? '/stock' : '/stock?tab=supplies');
  return alerts;
}
