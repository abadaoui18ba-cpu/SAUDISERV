import 'server-only';
import { addDays, firstOf, isMonth, lastOf, monthAfter, monthOf, riyadhMoment, type Day, type Month } from '@/domain/calendar';
import type { Account } from '@/domain/ledger';
import type { ShopWays } from '@/domain/modules/books/expense';
import { breakEven, figuresOf, RUNNING, type MonthFigures } from '@/domain/modules/books/month';
import { owedInvoices } from '../../invoices';
import type { Viewer } from '../../permissions';
import type { TenantDb } from '../../tenant';
import { builtPort, portOf } from '../gate';
import { closedMonth, dateOf, sumsByMonth } from './ledger';
import { withBooks } from './open';
import { owedOrders } from './owed';
import { waysOf } from './shop';

/** From sales to profit, month by month (decision 461). */

/** Months the page goes back to, and those the chart shows. */
export const MONTHS_BACK = 24;
export const CHART_MONTHS = 6;

/** What isn't in the ledger yet for months that are open: the cloth cut, and wages nobody agreed to. */
export interface Live {
  cloth: Map<Month, { cost: number; unpricedCm: number }>;
  wages: Map<Month, { wages: number; pieces: number }>;
}

/** What the cloth cut in each month cost: it was cut, whether the stock is on today or not. */
export async function clothByMonth(tx: TenantDb): Promise<Map<Month, { cost: number; unpricedCm: number }>> {
  return (await builtPort('stock')?.usedByMonth?.(tx)) ?? new Map<Month, { cost: number; unpricedCm: number }>();
}

export async function liveOf(tx: TenantDb, closed: Month | null, now: Date): Promise<Live> {
  const used = await clothByMonth(tx), cloth = new Map<Month, { cost: number; unpricedCm: number }>();
  let late = 0;
  for (const [month, u] of used) {
    if (closed && month <= closed) late += u.cost;
    else cloth.set(month, u);
  }
  if (closed && used.size) {
    // A cut that was told after its month was closed counts in the first month that is open.
    const said = await tx.booksLine.aggregate({ where: { source: 'used', account: 'cloth' }, _sum: { amount: true } });
    const next = monthAfter(closed), now0 = cloth.get(next) ?? { cost: 0, unpricedCm: 0 };
    late -= said._sum.amount ?? 0;
    if (late) cloth.set(next, { ...now0, cost: now0.cost + late });
  }
  const waiting = (await (await portOf(tx, 'team', now))?.wagesSoFar?.(tx, now)) ?? [];
  // Wages of a closed month that nobody agreed to: they count in the first that is open.
  const wages = new Map<Month, { wages: number; pieces: number }>();
  for (const w of waiting) {
    const month = closed && w.month <= closed ? monthAfter(closed) : w.month, have = wages.get(month) ?? { wages: 0, pieces: 0 };
    wages.set(month, { wages: have.wages + w.wages, pieces: have.pieces + w.pieces });
  }
  return { cloth, wages };
}

export interface CostRow {
  key: 'cloth' | 'wages' | (typeof RUNNING)[number] | 'losses';
  amount: number;
}

export interface BranchRow {
  id: string;
  nameAr: string;
  nameEn: string | null;
  sales: number;
  pieces: number;
  /** Its rent and its people; and its share, by its pieces, of what is no showroom's own */
  own: number;
  shared: number;
  profit: number;
}

export interface MonthView {
  month: Month;
  today: Day;
  before: Month | null;
  after: Month | null;
  closed: boolean;
  figures: MonthFigures;
  costs: CostRow[];
  /** Nobody agreed to its wages yet: they are worked out as they stand */
  wagesWait: boolean;
  /** Centimetres cut from rolls without a price */
  unpricedCm: number;
  chart: { month: Month; sales: number; profit: number }[];
  pieces: number;
  even: ReturnType<typeof breakEven>;
  branches: BranchRow[];
  owed: { amount: number; orders: number };
  suppliers: { owed: number; late: number } | null;
  /** Orders that wait for their tax invoice: they are no sale yet. `unsaid`: the shop hasn't said whether it is registered for VAT, so none can be issued */
  uninvoiced: number;
  unsaid: boolean;
  ways: ShopWays;
}

/** Pieces of the orders taken between two days that were kept, by the showroom that took them. */
export async function piecesSold(tx: TenantDb, from: Day, to: Day): Promise<Map<string, number>> {
  const items = await tx.orderItem.findMany({
    where: { order: { cancelledAt: null, total: { gt: 0 }, createdAt: { gte: riyadhMoment(from), lt: riyadhMoment(addDays(to, 1)) } } }, select: { quantity: true, order: { select: { branchId: true } } },
  });
  const map = new Map<string, number>();
  for (const i of items) map.set(i.order.branchId, (map.get(i.order.branchId) ?? 0) + i.quantity);
  return map;
}

const COSTS: readonly Account[] = ['cloth', 'wages', 'insurance', ...RUNNING, 'loss', 'till'];

export async function monthView(viewer: Viewer, asked: string | null, now: Date = new Date()): Promise<MonthView> {
  return withBooks(viewer, now, async (tx, today) => {
    const current = monthOf(today), first = await tx.booksLine.findFirst({ orderBy: { day: 'asc' }, select: { day: true } });
    const oldest = [monthAfter(current, -MONTHS_BACK), first ? monthOf(first.day.toISOString().slice(0, 10)) : current].sort().at(-1) ?? current;
    const month = asked && isMonth(asked) && asked <= current && asked >= oldest ? asked : current;
    const closed = await closedMonth(tx), live = await liveOf(tx, closed, now), ways = await waysOf(tx, now);
    const since = [monthAfter(month, 1 - CHART_MONTHS), oldest].sort().at(-1) ?? month;
    const sums = await sumsByMonth(tx, firstOf(since));
    const of = (m: Month) => figuresOf(sums.get(m) ?? {}, { cloth: live.cloth.get(m)?.cost ?? 0, wages: live.wages.get(m)?.wages ?? 0 });
    const figures = of(month), mine = sums.get(month) ?? {}, sold = await piecesSold(tx, firstOf(month), lastOf(month));
    const pieces = [...sold.values()].reduce((a, b) => a + b, 0);
    const piecePay = live.wages.get(month)?.pieces ?? (await (await portOf(tx, 'team', now))?.piecePay?.(tx, month)) ?? 0;
    const costs: CostRow[] = [
      { key: 'cloth' as const, amount: figures.cloth }, { key: 'wages' as const, amount: figures.wages }, ...RUNNING.map((key) => ({ key, amount: mine[key] ?? 0 })), { key: 'losses' as const, amount: figures.losses },
    ].filter((c) => c.amount !== 0).sort((a, b) => b.amount - a.amount);

    // A showroom's own lines; what is nobody's own is shared by the pieces each sold.
    const rows = await tx.booksLine.groupBy({ by: ['branchId', 'account'], where: { day: { gte: dateOf(firstOf(month)), lte: dateOf(lastOf(month)) }, account: { in: ['sales', ...COSTS] }, branchId: { not: null } }, _sum: { amount: true } });
    const rooms = await tx.branch.findMany({ where: { kind: { not: 'workshop' } }, orderBy: [{ sortOrder: 'asc' }, { createdAt: 'asc' }], select: { id: true, nameAr: true, nameEn: true } });
    const sum = (branchId: string, accounts: readonly string[]) => rows.filter((r) => r.branchId === branchId && accounts.includes(r.account)).reduce((s, r) => s + (r._sum.amount ?? 0), 0);
    const owns = rooms.map((b) => ({ ...b, sales: -sum(b.id, ['sales']) + 0, pieces: sold.get(b.id) ?? 0, own: sum(b.id, COSTS) }));
    const rest = figures.costs - owns.reduce((s, b) => s + b.own, 0);
    const branches = rooms.length > 1 && pieces ? owns.map((b) => { const shared = Math.round((rest * b.pieces) / pieces); return { ...b, shared, profit: b.sales - b.own - shared }; }) : [];

    const waiting = await owedInvoices(tx), owed = await owedOrders(tx, today), suppliers = await (await portOf(tx, 'buy', now))?.owing?.(tx, now);
    const months = Array.from({ length: CHART_MONTHS }, (_, i) => monthAfter(month, i + 1 - CHART_MONTHS)).filter((m) => m >= oldest);
    return {
      month, today, before: month > oldest ? monthAfter(month, -1) : null, after: month < current ? monthAfter(month) : null, closed: closed !== null && month <= closed,
      figures, costs, wagesWait: live.wages.has(month), unpricedCm: live.cloth.get(month)?.unpricedCm ?? 0, chart: months.map((m) => { const f = of(m); return { month: m, sales: f.sales, profit: f.profit }; }),
      pieces, even: breakEven({ sales: figures.sales, cloth: figures.cloth, piecePay, costs: figures.costs, pieces }), branches,
      owed: { amount: owed.reduce((s, o) => s + o.balance, 0), orders: owed.length }, suppliers: suppliers ? { owed: suppliers.owed, late: suppliers.late } : null,
      uninvoiced: waiting?.count ?? 0, unsaid: waiting?.vat === 'unsaid', ways,
    };
  });
}
