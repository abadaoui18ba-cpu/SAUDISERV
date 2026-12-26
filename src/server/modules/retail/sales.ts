import 'server-only';
import type { Prisma } from '@/generated/prisma/client';
import { riyadhDay, riyadhMoment, type Day } from '@/domain/calendar';
import { parseOrderNumber, type PaymentMethod } from '@/domain/order';
import { parseCustomerQuery } from '@/domain/search';
import { byMethod } from '@/domain/modules/retail/sale';
import { showrooms, type BranchOption } from '../../orders';
import type { Viewer } from '../../permissions';
import { withTenant } from '../../tenant';
import { assertModule } from '../gate';
import { assertSellsProducts } from './access';

/** The sales at the counter, the latest first: the page of the section, and where somebody who comes back with a receipt is found. */

/** Sales on one page; older ones are a link away. */
export const SALES_PAGE = 50;

export interface SaleRow {
  number: number;
  at: Date;
  branch: { nameAr: string; nameEn: string | null };
  lines: { nameAr: string; nameEn: string | null; quantity: number }[];
  /** Null when they were deleted since */
  customer: string | null;
  walkIn: boolean;
  methods: PaymentMethod[];
  total: number;
  /** Taken back, with what was sold in its place; or made in place of another */
  back: boolean;
  again: number | null;
  insteadOf: number | null;
  /** The thobes' order it went with */
  withOrder: number | null;
}

export interface SalesView {
  today: Day;
  branches: BranchOption[];
  branchId: string | null;
  /** The sales of today that stand */
  sold: { count: number; total: number };
  rows: SaleRow[];
  /** The number to read older ones from, when there are more */
  older: number | null;
}

/** A receipt's number, or the customer it was sold to: as the list of orders is searched. */
function searched(typed: string): Prisma.OrderWhereInput {
  const query = parseCustomerQuery(typed), number = parseOrderNumber(typed);
  if (query.kind === 'all') return {};
  if (query.kind === 'mobile') return { customer: { mobile: query.mobile } };
  if (query.kind === 'digits') return { OR: [...(number === null ? [] : [{ number }]), { customer: { mobile: { contains: query.digits } } }] };
  return number === null ? { AND: query.words.map((w) => ({ customer: { nameKey: { contains: w } } })) } : { number };
}

export async function salesView(viewer: Viewer, asked: { branchId: string | null; typed: string; before: number | null }, now: Date = new Date()): Promise<SalesView> {
  assertSellsProducts(viewer);
  return withTenant(viewer.tenantId, async (tx) => {
    await assertModule(tx, 'retail', now);
    const branches = await showrooms(tx), branchId = branches.find((b) => b.id === asked.branchId)?.id ?? null;
    const today = riyadhDay(now), here = branchId === null ? {} : { branchId };
    const sold = await tx.order.aggregate({ where: { counter: true, cancelledAt: null, createdAt: { gte: riyadhMoment(today) }, ...here }, _count: { _all: true }, _sum: { total: true } });
    const rows = await tx.order.findMany({
      where: { AND: [{ counter: true, ...here }, searched(asked.typed), asked.before === null ? {} : { number: { lt: asked.before } }] },
      orderBy: { number: 'desc' }, take: SALES_PAGE + 1,
      select: {
        number: true, createdAt: true, total: true, cancelledAt: true, branch: { select: { nameAr: true, nameEn: true } }, customer: { select: { name: true, walkIn: true, deletedAt: true } },
        items: { orderBy: { position: 'asc' }, select: { quantity: true, snapshot: true } }, payments: { where: { kind: { not: 'refund' } }, orderBy: [{ at: 'asc' }, { id: 'asc' }], select: { method: true, amount: true } },
        withOrder: { select: { number: true } }, insteadOf: { select: { number: true } }, soldAgain: { take: 1, orderBy: { number: 'desc' }, select: { number: true } },
      },
    });
    return {
      today, branches, branchId, sold: { count: sold._count._all, total: sold._sum.total ?? 0 },
      rows: rows.slice(0, SALES_PAGE).map((o) => ({
        number: o.number, at: o.createdAt, branch: o.branch, customer: o.customer.walkIn || o.customer.deletedAt ? null : o.customer.name, walkIn: o.customer.walkIn, total: o.total, back: o.cancelledAt !== null,
        lines: o.items.map((i) => { const g = (i.snapshot as { garment?: { nameAr?: string; nameEn?: string | null } } | null)?.garment; return { nameAr: g?.nameAr ?? '—', nameEn: g?.nameEn ?? null, quantity: i.quantity }; }),
        methods: byMethod(o.payments).map((p) => p.method), withOrder: o.withOrder?.number ?? null, insteadOf: o.insteadOf?.number ?? null, again: o.soldAgain[0]?.number ?? null,
      })),
      older: rows.length > SALES_PAGE ? (rows[SALES_PAGE - 1]?.number ?? null) : null,
    };
  });
}
