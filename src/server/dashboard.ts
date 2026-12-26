import 'server-only';
import { Prisma } from '@/generated/prisma/client';
import { addDays, riyadhDay, riyadhMoment, type Day } from '@/domain/calendar';
import {
  dayFigures,
  DESIGN_ACTIVE_DAYS,
  DESIGN_WAIT_HOURS,
  FAILED_MESSAGE_DAYS,
  greetingAt,
  needsAttention,
  SALES_WEEKS,
  weeklySales,
  weekStart,
  type AttentionReason,
  type DayFigures,
  type Greeting,
  type Ramadan,
} from '@/domain/dashboard';
import { opensModule } from '@/domain/modules';
import { canDesign, canManageShop, canOpen } from '@/domain/roles';
import { designsToMeasure, designsWaiting, unanswered, type DesignListItem } from './designs';
import { owedInvoices, type OwedInvoices } from './invoices';
import { messagesToSend, shopSendsByHand, type HandMessage } from './messages';
import { askModule, moduleAlerts, moduleRunning } from './modules/gate';
import type { ModuleAlert } from './modules/registry';
import { fittingsOn, openOrders, showrooms, type BranchOption, type FittingCard, type OrderListItem } from './orders';
import { upcomingRamadan } from './seasons';
import { chargesVat } from './shops';
import { withTenant, type TenantDb } from './tenant';
import { PermissionError, type Viewer } from './permissions';

/**
 * The dashboard (M9): the day's figures, what needs attention and the suggestions, from the shop's
 * own data. Each part is for the roles that open what it leads to: the orders' figures for those
 * who see orders, designs for those who design, sales for those who open finance, failed messages
 * for the owner, who has the outbox. Whoever opens the dashboard also hands orders over, and so
 * sends the messages the shop sends itself. The workshop's load comes from the board (productionBoard).
 */

/** An open order with its pieces counted. */
export interface DashboardOrder extends OrderListItem {
  pieces: number;
}

export interface Dashboard {
  today: Day;
  greeting: Greeting;
  figures: DayFigures;
  attention: { order: DashboardOrder; reason: AttentionReason }[];
  /** Ready to collect, the earliest promised first */
  ready: DashboardOrder[];
  /** Today's fittings, for those who open fittings */
  fittings: FittingCard[] | null;
  branches: BranchOption[];
  /** For those who design */
  designs: {
    /** Sent, or sent back with a change: the home's "Designs waiting" */
    waiting: DesignListItem[];
    /** Sent over a day ago with no answer yet */
    unanswered: { count: number; oldest: { id: string; personName: string } | null };
    /** In progress, with measurements that would stop the order */
    toMeasure: { id: string; personName: string; freshness: 'stale' | 'estimated' | 'none' }[];
  } | null;
  /** Sales per week (the orders taken, less those cancelled since), the oldest first, for those who open finance */
  sales: { start: Day; amount: number }[] | null;
  /** The shop's prices include VAT (decision 350) */
  vat: boolean;
  /** The orders that owe a tax invoice and have none, for those who open finance (decision 351) */
  owedInvoices: OwedInvoices | null;
  /** What the sections that work in the shop ask of the owner */
  modules: ModuleAlert[];
  /** Messages that failed in the last days, for the owner */
  failedMessages: number | null;
  /** The messages waiting for the shop to send them itself, the most pressing first; null while a provider sends them (decision 342) */
  toSend: HandMessage[] | null;
  ramadan: Ramadan | null;
  /** The shop sells ready-made goods at its counter, and this person does too (decision 487) */
  sells: boolean;
}

/** Designs shown at most in "Designs waiting". */
export const WAITING_DESIGNS_MAX = 8;

/** Sales by day in Riyadh since a day: what the orders taken that day come to, less those cancelled since (decision 352). */
async function salesByDay(tx: TenantDb, from: Day): Promise<{ day: Day; amount: number }[]> {
  const rows = await tx.$queryRaw<{ day: string; amount: number }[]>(Prisma.sql`
    SELECT to_char(timezone('Asia/Riyadh', o.created_at)::date, 'YYYY-MM-DD') AS day, COALESCE(sum(o.total), 0)::int AS amount
      FROM orders o
     WHERE o.tenant_id = app_current_tenant() AND o.created_at >= ${riyadhMoment(from)} AND o.cancelled_at IS NULL
     GROUP BY 1`);
  return rows;
}

/** What stays of a sale at the counter that some came back of is still of the day it was sold, whatever day it was written again (decision 507). */
async function keptOfEarlier(tx: TenantDb, from: Day, now: Date): Promise<{ day: Day; amount: number }[]> {
  const kept = await askModule(tx, 'retail', (p) => p.soldBefore?.(tx, riyadhMoment(from)), now);
  return (kept ?? []).flatMap((k) => [{ day: k.sold, amount: k.amount }, { day: k.written, amount: -k.amount }]);
}

export async function getDashboard(viewer: Viewer, now = new Date()): Promise<Dashboard> {
  if (!canOpen(viewer.role, 'dashboard') || !canOpen(viewer.role, 'orders')) throw new PermissionError('This role does not open the dashboard');
  const today = riyadhDay(now);
  const data = await withTenant(viewer.tenantId, async (tx) => {
    // A transaction is one connection: its queries run one after another.
    const orders = (await openOrders(tx, today)).map((o) => ({ ...o, pieces: o.items.reduce((sum, i) => sum + i.quantity, 0) }));
    const fittings = canOpen(viewer.role, 'fittings') ? await fittingsOn(tx, today) : null;
    const branches = await showrooms(tx);
    const designs = canDesign(viewer.role)
      ? {
          waiting: await designsWaiting(tx, WAITING_DESIGNS_MAX),
          unanswered: await unanswered(tx, new Date(now.getTime() - DESIGN_WAIT_HOURS * 3_600_000)),
          toMeasure: await designsToMeasure(tx, riyadhMoment(addDays(today, -DESIGN_ACTIVE_DAYS)), now),
        }
      : null;
    const firstWeek = addDays(weekStart(today), -7 * (SALES_WEEKS - 1));
    const sales = canOpen(viewer.role, 'finance') ? weeklySales([...(await salesByDay(tx, firstWeek)), ...(await keptOfEarlier(tx, firstWeek, now))], today) : null;
    const owed = canOpen(viewer.role, 'finance') ? await owedInvoices(tx) : null;
    const failedMessages = canManageShop(viewer.role)
      ? await tx.outboundMessage.count({ where: { status: 'failed', updatedAt: { gte: new Date(now.getTime() - FAILED_MESSAGE_DAYS * 86_400_000) } } })
      : null;
    const modules = canManageShop(viewer.role) ? await moduleAlerts(tx, now) : [];
    // Marketing plans for Eid itself, and says what is left to decide: the general word about Ramadan would repeat it (decision 473).
    const planned = canManageShop(viewer.role) && (await moduleRunning(tx, 'reach', now));
    const toSend = (await shopSendsByHand(tx)) ? await messagesToSend(tx, now) : null;
    const sells = opensModule(viewer.role, 'retail') && (await moduleRunning(tx, 'retail', now));
    return { orders, fittings, branches, designs, sales, vat: await chargesVat(tx), owed, failedMessages, modules, planned, toSend, sells };
  });
  return {
    today,
    greeting: greetingAt(now),
    figures: dayFigures(data.orders, today),
    attention: needsAttention(data.orders, today),
    ready: data.orders.filter((o) => o.state === 'ready'),
    fittings: data.fittings,
    branches: data.branches,
    designs: data.designs,
    sales: data.sales,
    vat: data.vat,
    owedInvoices: data.owed,
    failedMessages: data.failedMessages,
    modules: data.modules,
    toSend: data.toSend,
    ramadan: data.planned ? null : await upcomingRamadan(today),
    sells: data.sells,
  };
}
