import 'server-only';
import { addDays, firstOf, isMonth, lastOf, monthAfter, monthOf, riyadhMoment, type Day, type Month } from '@/domain/calendar';
import type { Account } from '@/domain/ledger';
import type { ShopWays } from '@/domain/modules/books/expense';
import { breakEven, figuresOf, RUNNING, type BreakEven, type MonthFigures } from '@/domain/modules/books/month';
import { notWritten, USED, usedSum, type Used, type UsedAccount } from '@/domain/modules/books/used';
import { owedInvoices } from '../../invoices';
import type { Viewer } from '../../permissions';
import type { TenantDb } from '../../tenant';
import { portOf } from '../gate';
import { closedMonth, dateOf, sumsByMonth } from './ledger';
import { withBooks } from './open';
import { owedOrders } from './owed';
import { waysOf } from './shop';
import { usedUp, type UsedUp } from './used';

/** From sales to profit, month by month (decision 461). */

/** Months the page goes back to, and those the chart shows. */
export const MONTHS_BACK = 24;
export const CHART_MONTHS = 6;

/** What isn't in the ledger yet for months that are open: the cloth cut and the products sold in them, and wages nobody agreed to. */
export interface Live {
  used: Map<Month, Used[]>;
  unpriced: UsedUp['unpriced'];
  wages: Map<Month, { wages: number; pieces: number }>;
}

export async function liveOf(tx: TenantDb, closed: Month | null, now: Date): Promise<Live> {
  const up = await usedUp(tx);
  const waiting = (await (await portOf(tx, 'team', now))?.wagesSoFar?.(tx, now)) ?? [];
  // Wages of a closed month that nobody agreed to: they count in the first that is open.
  const wages = new Map<Month, { wages: number; pieces: number }>();
  for (const w of waiting) {
    const month = closed && w.month <= closed ? monthAfter(closed) : w.month, have = wages.get(month) ?? { wages: 0, pieces: 0 };
    wages.set(month, { wages: have.wages + w.wages, pieces: have.pieces + w.pieces });
  }
  // What was told of a closed month since, such as a cut or a price, counts in the first month that is open.
  return { used: notWritten(up.used, up.written, closed && monthAfter(closed)), unpriced: new Map([...up.unpriced].filter(([month]) => !closed || month > closed)), wages };
}

/** The same, for a month's figures. */
export function liveSums(live: Live, month: Month): Record<UsedAccount | 'wages', number> {
  const [cloth, goods, loss] = USED.map((account) => usedSum(live.used.get(month), account));
  return { cloth: cloth ?? 0, goods: goods ?? 0, loss: loss ?? 0, wages: live.wages.get(month)?.wages ?? 0 };
}

export interface CostRow {
  key: 'cloth' | 'goods' | 'wages' | (typeof RUNNING)[number] | 'losses';
  amount: number;
}

export interface BranchRow {
  id: string;
  nameAr: string;
  nameEn: string | null;
  sales: number;
  pieces: number;
  /** Its rent, its people and its products; and its share, by its pieces, of what is no showroom's own */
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
  /** Of the sales, what the products sold for */
  goodsSales: number;
  costs: CostRow[];
  /** Nobody agreed to its wages yet: they are worked out as they stand */
  wagesWait: boolean;
  /** Centimetres cut from rolls without a price, and products sold whose cost nobody typed */
  unpricedCm: number;
  unpricedGoods: number;
  chart: { month: Month; sales: number; profit: number }[];
  pieces: number;
  even: BreakEven | null;
  branches: BranchRow[];
  owed: { amount: number; orders: number };
  suppliers: { owed: number; late: number } | null;
  /** Orders that wait for their tax invoice: they are no sale yet. `unsaid`: the shop hasn't said whether it is registered for VAT, so none can be issued */
  uninvoiced: number;
  unsaid: boolean;
  ways: ShopWays;
}

/** Pieces of the orders taken between two days that were kept, by the showroom that took them. What is sold at the counter was made elsewhere. */
export async function piecesSold(tx: TenantDb, from: Day, to: Day): Promise<Map<string, number>> {
  const items = await tx.orderItem.findMany({
    where: { order: { cancelledAt: null, counter: false, total: { gt: 0 }, createdAt: { gte: riyadhMoment(from), lt: riyadhMoment(addDays(to, 1)) } } }, select: { quantity: true, order: { select: { branchId: true } } },
  });
  const map = new Map<string, number>();
  for (const i of items) map.set(i.order.branchId, (map.get(i.order.branchId) ?? 0) + i.quantity);
  return map;
}

/** What the products sold for between two days, as the ledger has it: the sales made at the counter. */
export async function goodsSales(tx: TenantDb, from: Day, to: Day): Promise<number> {
  const [row] = await tx.$queryRaw<{ sales: number }[]>`
    SELECT COALESCE(-SUM(b.amount), 0)::float8 AS sales FROM books_lines b
    LEFT JOIN invoices i ON b.source = 'invoice' AND i.tenant_id = b.tenant_id AND i.id = b.source_id
    JOIN orders o ON o.tenant_id = b.tenant_id AND o.id = CASE b.source WHEN 'invoice' THEN i.order_id ELSE b.source_id END AND o.counter
    WHERE b.account = 'sales' AND b.source IN ('invoice', 'order', 'order_off') AND b.day >= ${dateOf(from)} AND b.day <= ${dateOf(to)}`;
  return (row?.sales ?? 0) + 0;
}

const COSTS: readonly Account[] = ['cloth', 'goods', 'wages', 'insurance', ...RUNNING, 'loss', 'till'];

export async function monthView(viewer: Viewer, asked: string | null, now: Date = new Date()): Promise<MonthView> {
  return withBooks(viewer, now, async (tx, today) => {
    const current = monthOf(today), first = await tx.booksLine.findFirst({ orderBy: { day: 'asc' }, select: { day: true } });
    const oldest = [monthAfter(current, -MONTHS_BACK), first ? monthOf(first.day.toISOString().slice(0, 10)) : current].sort().at(-1) ?? current;
    const month = asked && isMonth(asked) && asked <= current && asked >= oldest ? asked : current;
    const closed = await closedMonth(tx), live = await liveOf(tx, closed, now), ways = await waysOf(tx, now);
    const since = [monthAfter(month, 1 - CHART_MONTHS), oldest].sort().at(-1) ?? month;
    const sums = await sumsByMonth(tx, firstOf(since));
    const of = (m: Month) => figuresOf(sums.get(m) ?? {}, liveSums(live, m));
    const figures = of(month), mine = sums.get(month) ?? {}, sold = await piecesSold(tx, firstOf(month), lastOf(month)), goods = await goodsSales(tx, firstOf(month), lastOf(month));
    const pieces = [...sold.values()].reduce((a, b) => a + b, 0);
    const piecePay = live.wages.get(month)?.pieces ?? (await (await portOf(tx, 'team', now))?.piecePay?.(tx, month)) ?? 0;
    const costs: CostRow[] = [
      { key: 'cloth' as const, amount: figures.cloth }, { key: 'goods' as const, amount: figures.goods }, { key: 'wages' as const, amount: figures.wages },
      ...RUNNING.map((key) => ({ key, amount: mine[key] ?? 0 })), { key: 'losses' as const, amount: figures.losses },
    ].filter((c) => c.amount !== 0).sort((a, b) => b.amount - a.amount);

    // A showroom's own lines; what is nobody's own is shared by the pieces each sold.
    const rows = await tx.booksLine.groupBy({ by: ['branchId', 'account'], where: { day: { gte: dateOf(firstOf(month)), lte: dateOf(lastOf(month)) }, account: { in: ['sales', ...COSTS] }, branchId: { not: null } }, _sum: { amount: true } });
    const rooms = await tx.branch.findMany({ where: { kind: { not: 'workshop' } }, orderBy: [{ sortOrder: 'asc' }, { createdAt: 'asc' }], select: { id: true, nameAr: true, nameEn: true } });
    const sum = (branchId: string, accounts: readonly string[]) => rows.filter((r) => r.branchId === branchId && accounts.includes(r.account)).reduce((s, r) => s + (r._sum.amount ?? 0), 0);
    const owns = rooms.map((b) => ({ ...b, sales: -sum(b.id, ['sales']) + 0, pieces: sold.get(b.id) ?? 0, own: sum(b.id, COSTS) + usedSum(live.used.get(month), undefined, b.id) }));
    const rest = figures.costs - owns.reduce((s, b) => s + b.own, 0);
    const branches = rooms.length > 1 && pieces ? owns.map((b) => { const shared = Math.round((rest * b.pieces) / pieces); return { ...b, shared, profit: b.sales - b.own - shared }; }) : [];

    const waiting = await owedInvoices(tx), owed = await owedOrders(tx, today), suppliers = await (await portOf(tx, 'buy', now))?.owing?.(tx, now);
    const months = Array.from({ length: CHART_MONTHS }, (_, i) => monthAfter(month, i + 1 - CHART_MONTHS)).filter((m) => m >= oldest);
    return {
      month, today, before: month > oldest ? monthAfter(month, -1) : null, after: month < current ? monthAfter(month) : null, closed: closed !== null && month <= closed,
      figures, goodsSales: goods, costs, wagesWait: live.wages.has(month), unpricedCm: live.unpriced.get(month)?.cm ?? 0, unpricedGoods: live.unpriced.get(month)?.products ?? 0,
      chart: months.map((m) => { const f = of(m); return { month: m, sales: f.sales, profit: f.profit }; }),
      pieces, even: breakEven({ figures, goods, piecePay, pieces }), branches,
      owed: { amount: owed.reduce((s, o) => s + o.balance, 0), orders: owed.length }, suppliers: suppliers ? { owed: suppliers.owed, late: suppliers.late } : null,
      uninvoiced: waiting?.count ?? 0, unsaid: waiting?.vat === 'unsaid', ways,
    };
  });
}
