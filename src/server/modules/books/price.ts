import 'server-only';
import { firstOf, lastOf, monthAfter, monthOf, type Month } from '@/domain/calendar';
import { figuresOf } from '@/domain/modules/books/month';
import type { Viewer } from '../../permissions';
import { portOf } from '../gate';
import { closedMonth, sumsByMonth } from './ledger';
import { goodsSales, liveOf, liveSums, piecesSold } from './month';
import { withBooks } from './open';
import { figuresNow } from './orders';
import { waysOf } from './shop';

/** What the shop's own records say of a thobe's cost, for the owner to price one (decision 466). */

export interface PriceStart {
  registered: boolean;
  /** Each cloth with what a metre of it cost the last time; empty without the stock */
  cloths: { id: string; nameAr: string; nameEn: string | null; metre: number }[];
  /** Halalas; null while nobody knows it */
  work: number | null;
  /** The month it is worked out from, its pieces, and what each of them carries of what comes whatever is made, after what the products left (`goods`: they left something) */
  month: Month | null;
  pieces: number;
  fixed: number | null;
  goods: boolean;
}

/** By the last month that is over and sold something; by this one in a shop that has just begun. */
export async function priceStart(viewer: Viewer, now: Date = new Date()): Promise<PriceStart> {
  return withBooks(viewer, now, async (tx, today) => {
    const ways = await waysOf(tx, now), figures = await figuresNow(tx), team = await portOf(tx, 'team', now), stock = await portOf(tx, 'stock', now);
    const closed = await closedMonth(tx), live = await liveOf(tx, closed, now), current = monthOf(today);
    const start: PriceStart = { registered: ways.vat, cloths: (await stock?.metrePrices?.(tx)) ?? [], work: ways.team ? null : figures.work, month: null, pieces: 0, fixed: null, goods: false };
    for (const month of [monthAfter(current, -1), current]) {
      const pieces = [...(await piecesSold(tx, firstOf(month), lastOf(month))).values()].reduce((a, b) => a + b, 0);
      if (!pieces) continue;
      const f = figuresOf((await sumsByMonth(tx, firstOf(month))).get(month) ?? {}, liveSums(live, month)), goods = (await goodsSales(tx, firstOf(month), lastOf(month))) - f.goods;
      const byPiece = live.wages.get(month)?.pieces ?? (await team?.piecePay?.(tx, month)) ?? 0;
      return { ...start, month, pieces, work: ways.team ? Math.round(byPiece / pieces) : figures.work, fixed: Math.max(0, Math.round((f.wages - byPiece + f.running - goods) / pieces)), goods: goods !== 0 };
    }
    return start;
  });
}
