import 'server-only';
import { z } from 'zod';
import { Prisma } from '@/generated/prisma/client';
import { riyadhDay, riyadhMoment, type Day } from '@/domain/calendar';
import { designNumber } from '@/domain/design';
import {
  invoiceAmounts,
  invoiceGaps,
  invoiceKind,
  invoiceNumber,
  parseInvoiceNumber,
  zatcaQr,
  type InvoiceGap,
  type InvoiceKind,
  type InvoiceLine,
  type InvoiceType,
} from '@/domain/invoice';
import { parseItemSnapshot } from '@/domain/order-item';
import { canOpen } from '@/domain/roles';
import { audit } from './audit';
import { nextNumber } from './counters';
import { withTenant, type TenantDb } from './tenant';
import { PermissionError, type Viewer } from './permissions';

/**
 * Tax invoices and credit notes (rule 10; ZATCA's generation phase, src/domain/invoice.ts).
 *
 * An order gets its invoice when it is taken, if the shop has its VAT number and the showroom
 * its address (and a company its address); otherwise the order page says what is missing and the
 * invoice can be issued once it is there. Cancelling an invoiced order issues a credit note for
 * the whole invoice. Invoices are never changed (the app role may not update or delete them).
 */

/* ---------- what an invoice says, frozen when it is issued ---------- */

/** The shop and the showroom that issued it. */
export interface InvoiceSeller {
  nameAr: string;
  nameEn: string | null;
  vatNumber: string;
  crNumber: string | null;
  address: string;
  branchAr: string;
  branchEn: string | null;
}

/** The company a tax invoice is for. */
export interface InvoiceBuyer {
  name: string;
  vatNumber: string | null;
  address: string;
  poNumber: string | null;
}

const SELLER = z.object({
  nameAr: z.string(),
  nameEn: z.string().nullable(),
  vatNumber: z.string(),
  crNumber: z.string().nullable(),
  address: z.string(),
  branchAr: z.string(),
  branchEn: z.string().nullable(),
});
const BUYER = z.object({ name: z.string(), vatNumber: z.string().nullable(), address: z.string(), poNumber: z.string().nullable() });
const LINES = z.array(
  z.object({
    nameAr: z.string(),
    nameEn: z.string().nullable(),
    design: z.string().nullable(),
    rush: z.boolean(),
    quantity: z.number().int(),
    unitPrice: z.number().int(),
    total: z.number().int(),
    unitNet: z.number().int(),
    vat: z.number().int(),
    net: z.number().int(),
  }),
);

/** Who may see invoices: everyone who opens orders (the order page links its invoice). */
function assertOrders(viewer: Viewer): void {
  if (!canOpen(viewer.role, 'orders')) throw new PermissionError('This role does not open orders');
}

function assertFinance(viewer: Viewer): void {
  if (!canOpen(viewer.role, 'finance')) throw new PermissionError('This role does not open finance');
}

interface InvoiceRef {
  id: string;
  type: InvoiceType;
  invoiceId: string | null;
}

/** The order's invoice that no credit note has cancelled, if any. */
function openInvoiceOf<T extends InvoiceRef>(rows: readonly T[]): T | null {
  const credited = new Set(rows.filter((r) => r.type === 'credit_note').map((r) => r.invoiceId));
  return rows.find((r) => r.type === 'invoice' && !credited.has(r.id)) ?? null;
}

/* ---------- issuing ---------- */

export type IssueResult =
  | { ok: true; id: string; number: number }
  | { ok: false; reason: 'gaps'; gaps: InvoiceGap[] }
  | { ok: false; reason: 'notFound' | 'cancelled' | 'free' | 'invoiced' };

/**
 * Issues the order's invoice, in a transaction that holds the order's lock (taking the order, or
 * issuing it later from the order page): a simplified tax invoice, or a tax invoice for a company
 * account, with everything it says frozen and its QR code.
 */
export async function issueInvoiceTx(tx: TenantDb, orderId: string, staffId: string, now: Date): Promise<IssueResult> {
  const o = await tx.order.findUnique({
    where: { id: orderId },
    select: {
      total: true,
      rush: true,
      cancelledAt: true,
      branchId: true,
      tenant: { select: { nameAr: true, nameEn: true, vatNumber: true, crNumber: true } },
      branch: { select: { nameAr: true, nameEn: true, address: true } },
      customer: { select: { name: true, isCompany: true, vatNumber: true, address: true, poNumber: true } },
      items: {
        orderBy: { position: 'asc' },
        select: { quantity: true, unitPrice: true, total: true, snapshot: true, garmentType: { select: { nameAr: true, nameEn: true } }, design: { select: { number: true } } },
      },
      invoices: { select: { id: true, type: true, invoiceId: true } },
    },
  });
  if (!o) return { ok: false, reason: 'notFound' };
  if (o.cancelledAt) return { ok: false, reason: 'cancelled' };
  if (o.total <= 0) return { ok: false, reason: 'free' };
  if (openInvoiceOf(o.invoices)) return { ok: false, reason: 'invoiced' };
  const gaps = invoiceGaps({ vatNumber: o.tenant.vatNumber, address: o.branch.address, company: o.customer.isCompany, buyerAddress: o.customer.address });
  const { vatNumber } = o.tenant;
  const address = o.branch.address?.trim();
  if (gaps.length || !vatNumber || !address) return { ok: false, reason: 'gaps', gaps };

  const kind = invoiceKind(o.customer.isCompany);
  const amounts = invoiceAmounts(
    o.items.map((i) => {
      const names = parseItemSnapshot(i.snapshot)?.garment ?? i.garmentType;
      return {
        nameAr: names.nameAr,
        nameEn: names.nameEn,
        design: i.design ? designNumber(i.design.number) : null,
        rush: o.rush,
        quantity: i.quantity,
        unitPrice: i.unitPrice,
        total: i.total,
      };
    }),
  );
  if (amounts.total !== o.total) throw new Error(`Order ${orderId}: its items come to ${amounts.total}, not its total ${o.total}`);
  const seller: InvoiceSeller = {
    nameAr: o.tenant.nameAr,
    nameEn: o.tenant.nameEn,
    vatNumber,
    crNumber: o.tenant.crNumber,
    address,
    branchAr: o.branch.nameAr,
    branchEn: o.branch.nameEn,
  };
  const buyer: InvoiceBuyer | null =
    kind === 'standard' ? { name: o.customer.name, vatNumber: o.customer.vatNumber, address: o.customer.address?.trim() ?? '', poNumber: o.customer.poNumber } : null;

  const number = await nextNumber(tx, 'invoice');
  const row = await tx.invoice.create({
    data: {
      type: 'invoice',
      kind,
      number,
      issuedAt: now,
      orderId,
      branchId: o.branchId,
      net: amounts.net,
      vat: amounts.vat,
      total: amounts.total,
      seller: { ...seller },
      buyer: buyer ? { ...buyer } : Prisma.DbNull,
      lines: amounts.lines.map((l) => ({ ...l })),
      qr: zatcaQr({ sellerName: seller.nameAr, vatNumber, issuedAt: now, total: amounts.total, vat: amounts.vat }),
      staffId,
    },
    select: { id: true },
  });
  await tx.orderEvent.create({ data: { orderId, at: now, kind: 'invoiced', staffId, data: { number, kind } } });
  await audit(tx, { actorId: staffId, action: 'invoice.issued', entity: 'order', entityId: orderId, after: { number: invoiceNumber('invoice', number), kind, total: amounts.total } });
  return { ok: true, id: row.id, number };
}

/**
 * Cancels the order's invoice with a credit note for all of it (Detailed Guidelines 4.3), in the
 * transaction that cancels the order. The note says what the invoice said, with its own number,
 * time, QR code and the reason. Nothing when the order has no invoice.
 */
export async function creditInvoiceTx(tx: TenantDb, orderId: string, reason: string, staffId: string, now: Date): Promise<{ number: number; invoice: number } | null> {
  const rows = await tx.invoice.findMany({
    where: { orderId },
    select: { id: true, type: true, invoiceId: true, kind: true, number: true, branchId: true, net: true, vat: true, total: true, seller: true, buyer: true, lines: true },
  });
  const open = openInvoiceOf(rows);
  if (!open) return null;
  const seller = SELLER.parse(open.seller);
  const number = await nextNumber(tx, 'credit_note');
  await tx.invoice.create({
    data: {
      type: 'credit_note',
      kind: open.kind,
      number,
      issuedAt: now,
      orderId,
      branchId: open.branchId,
      invoiceId: open.id,
      reason,
      net: open.net,
      vat: open.vat,
      total: open.total,
      seller: open.seller as Prisma.InputJsonValue,
      buyer: open.buyer === null ? Prisma.DbNull : (open.buyer as Prisma.InputJsonValue),
      lines: open.lines as Prisma.InputJsonValue,
      qr: zatcaQr({ sellerName: seller.nameAr, vatNumber: seller.vatNumber, issuedAt: now, total: open.total, vat: open.vat }),
      staffId,
    },
  });
  await tx.orderEvent.create({ data: { orderId, at: now, kind: 'credited', staffId, data: { number, invoice: open.number } } });
  await audit(tx, {
    actorId: staffId,
    action: 'invoice.credited',
    entity: 'order',
    entityId: orderId,
    after: { number: invoiceNumber('credit_note', number), invoice: invoiceNumber('invoice', open.number), total: open.total, reason },
  });
  return { number, invoice: open.number };
}

/** What stops the order's invoice now, for the order page: nothing once it has one, or none is due. */
export async function invoiceGapsOf(tx: TenantDb, tenantId: string, order: { branchId: string; customerId: string }): Promise<InvoiceGap[]> {
  // One after the other: a transaction's queries share its connection.
  const shop = await tx.tenant.findUniqueOrThrow({ where: { id: tenantId }, select: { vatNumber: true } });
  const branch = await tx.branch.findUniqueOrThrow({ where: { id: order.branchId }, select: { address: true } });
  const customer = await tx.customer.findUniqueOrThrow({ where: { id: order.customerId }, select: { isCompany: true, address: true } });
  return invoiceGaps({ vatNumber: shop.vatNumber, address: branch.address, company: customer.isCompany, buyerAddress: customer.address });
}

/* ---------- reading ---------- */

/** An invoice or credit note as the order page lists it. */
export interface InvoiceSummary {
  id: string;
  type: InvoiceType;
  kind: InvoiceKind;
  /** INV-12, CN-3 */
  number: string;
  issuedAt: Date;
  total: number;
  vat: number;
  /** A credit note's reason */
  reason: string | null;
  /** A credit note: the invoice it cancels; an invoice: the credit note that cancelled it */
  credits: string | null;
  creditedBy: string | null;
}

export async function orderInvoices(tx: TenantDb, orderId: string): Promise<InvoiceSummary[]> {
  const rows = await tx.invoice.findMany({
    where: { orderId },
    orderBy: [{ issuedAt: 'asc' }, { id: 'asc' }],
    select: {
      id: true,
      type: true,
      kind: true,
      number: true,
      issuedAt: true,
      total: true,
      vat: true,
      reason: true,
      invoice: { select: { number: true } },
      creditNotes: { select: { number: true } },
    },
  });
  return rows.map(({ invoice, creditNotes, ...r }) => ({
    ...r,
    number: invoiceNumber(r.type, r.number),
    credits: invoice ? invoiceNumber('invoice', invoice.number) : null,
    creditedBy: creditNotes[0] ? invoiceNumber('credit_note', creditNotes[0].number) : null,
  }));
}

/** A whole invoice or credit note, as printed. */
export interface InvoiceDocumentData {
  id: string;
  type: InvoiceType;
  kind: InvoiceKind;
  number: string;
  issuedAt: Date;
  seller: InvoiceSeller;
  buyer: InvoiceBuyer | null;
  lines: InvoiceLine[];
  net: number;
  vat: number;
  total: number;
  qr: string;
  reason: string | null;
  /** The invoice a credit note cancels */
  credits: { number: string; issuedAt: Date } | null;
  order: { id: string; number: number };
  /** Issued by the demo shop, whose numbers are invented: the document says so */
  demo: boolean;
}

const DOCUMENT_SELECT = {
  id: true,
  type: true,
  kind: true,
  number: true,
  issuedAt: true,
  seller: true,
  buyer: true,
  lines: true,
  net: true,
  vat: true,
  total: true,
  qr: true,
  reason: true,
  invoice: { select: { number: true, issuedAt: true } },
  order: { select: { id: true, number: true } },
  tenant: { select: { isDemo: true } },
} as const satisfies Prisma.InvoiceSelect;

type DocumentRow = Prisma.InvoiceGetPayload<{ select: typeof DOCUMENT_SELECT }>;

function documentOf(r: DocumentRow): InvoiceDocumentData {
  return {
    id: r.id,
    type: r.type,
    kind: r.kind,
    number: invoiceNumber(r.type, r.number),
    issuedAt: r.issuedAt,
    seller: SELLER.parse(r.seller),
    buyer: r.buyer === null ? null : BUYER.parse(r.buyer),
    lines: LINES.parse(r.lines),
    net: r.net,
    vat: r.vat,
    total: r.total,
    qr: r.qr,
    reason: r.reason,
    credits: r.invoice ? { number: invoiceNumber('invoice', r.invoice.number), issuedAt: r.invoice.issuedAt } : null,
    order: r.order,
    demo: r.tenant.isDemo,
  };
}

/** An invoice or credit note by its number (INV-12, CN-3), for its PDF. */
export async function invoiceDocument(viewer: Viewer, typed: string): Promise<InvoiceDocumentData | null> {
  assertOrders(viewer);
  const parsed = parseInvoiceNumber(typed);
  if (!parsed) return null;
  return withTenant(viewer.tenantId, async (tx) => {
    const row = await tx.invoice.findUnique({ where: { tenantId_type_number: { tenantId: viewer.tenantId, type: parsed.type, number: parsed.number } }, select: DOCUMENT_SELECT });
    return row ? documentOf(row) : null;
  });
}

/** The documents of an order, in the order they were issued: for its receipt link. */
export async function orderDocuments(tx: TenantDb, orderId: string): Promise<InvoiceDocumentData[]> {
  const rows = await tx.invoice.findMany({ where: { orderId }, orderBy: [{ issuedAt: 'asc' }, { id: 'asc' }], select: DOCUMENT_SELECT });
  return rows.map(documentOf);
}

/* ---------- Finance: the month's invoices ---------- */

/** A month as YYYY-MM, in Riyadh. */
export type Month = string;

const MONTH = /^(\d{4})-(0[1-9]|1[0-2])$/;

export function isMonth(text: string): text is Month {
  return MONTH.test(text);
}

const monthOf = (day: Day): Month => day.slice(0, 7);
const firstDay = (month: Month): Day => `${month}-01`;
function nextMonth(month: Month): Month {
  const [y, m] = month.split('-').map(Number) as [number, number];
  return m === 12 ? `${y + 1}-01` : `${y}-${String(m + 1).padStart(2, '0')}`;
}

/** When a month begins and ends, in Riyadh. */
export function monthSpan(month: Month): { from: Date; to: Date } {
  return { from: riyadhMoment(firstDay(month)), to: riyadhMoment(firstDay(nextMonth(month))) };
}

export interface InvoiceListRow {
  id: string;
  type: InvoiceType;
  kind: InvoiceKind;
  number: string;
  issuedAt: Date;
  orderNumber: number;
  /** The company for a tax invoice, else the order's customer; null once the customer was deleted */
  customerName: string | null;
  net: number;
  vat: number;
  total: number;
  /** An invoice: what its order has had paid, and the credit note that cancelled it */
  paid: number | null;
  creditedBy: string | null;
  /** A credit note: the invoice it cancels */
  credits: string | null;
}

export interface AmountsSum {
  net: number;
  vat: number;
  total: number;
}

export interface InvoiceMonth {
  month: Month;
  /** The months that have documents, newest first, and the current month */
  months: Month[];
  rows: InvoiceListRow[];
  invoiced: AmountsSum & { count: number };
  credited: AmountsSum & { count: number };
  /** Whether the shop can issue invoices at all (its VAT number) */
  hasVatNumber: boolean;
}

const sumOf = (rows: readonly AmountsSum[]): AmountsSum => ({
  net: rows.reduce((s, r) => s + r.net, 0),
  vat: rows.reduce((s, r) => s + r.vat, 0),
  total: rows.reduce((s, r) => s + r.total, 0),
});

/** The month's invoices and credit notes, newest first, with their sums (Finance, owner only). */
export async function invoiceMonth(viewer: Viewer, asked: string | null, now = new Date()): Promise<InvoiceMonth> {
  assertFinance(viewer);
  const current = monthOf(riyadhDay(now));
  const month = asked && isMonth(asked) ? asked : current;
  const { from, to } = monthSpan(month);
  return withTenant(viewer.tenantId, async (tx) => {
    const rows = await tx.invoice.findMany({
      where: { issuedAt: { gte: from, lt: to } },
      orderBy: [{ issuedAt: 'desc' }, { id: 'desc' }],
      select: {
        id: true,
        type: true,
        kind: true,
        number: true,
        issuedAt: true,
        buyer: true,
        net: true,
        vat: true,
        total: true,
        invoice: { select: { number: true } },
        creditNotes: { select: { number: true } },
        order: { select: { id: true, number: true, customer: { select: { name: true, deletedAt: true } } } },
      },
    });
    const first = await tx.invoice.findFirst({ orderBy: { issuedAt: 'asc' }, select: { issuedAt: true } });
    const shop = await tx.tenant.findUniqueOrThrow({ where: { id: viewer.tenantId }, select: { vatNumber: true } });
    const orderIds = [...new Set(rows.filter((r) => r.type === 'invoice').map((r) => r.order.id))];
    const paid = orderIds.length
      ? await tx.payment.groupBy({ by: ['orderId'], where: { orderId: { in: orderIds } }, _sum: { amount: true } })
      : [];
    const paidBy = new Map(paid.map((p) => [p.orderId, p._sum.amount ?? 0]));

    const months: Month[] = [];
    if (first) {
      for (let m = monthOf(riyadhDay(first.issuedAt)); m <= current; m = nextMonth(m)) months.unshift(m);
    }
    if (!months.includes(current)) months.unshift(current);

    const list: InvoiceListRow[] = rows.map((r) => {
      const buyer = r.buyer === null ? null : BUYER.safeParse(r.buyer);
      const customer = r.order.customer.deletedAt ? null : r.order.customer.name;
      return {
        id: r.id,
        type: r.type,
        kind: r.kind,
        number: invoiceNumber(r.type, r.number),
        issuedAt: r.issuedAt,
        orderNumber: r.order.number,
        customerName: buyer?.success ? buyer.data.name : customer,
        net: r.net,
        vat: r.vat,
        total: r.total,
        paid: r.type === 'invoice' ? (paidBy.get(r.order.id) ?? 0) : null,
        creditedBy: r.creditNotes[0] ? invoiceNumber('credit_note', r.creditNotes[0].number) : null,
        credits: r.invoice ? invoiceNumber('invoice', r.invoice.number) : null,
      };
    });
    const invoices = list.filter((r) => r.type === 'invoice');
    const notes = list.filter((r) => r.type === 'credit_note');
    return {
      month,
      months,
      rows: list,
      invoiced: { ...sumOf(invoices), count: invoices.length },
      credited: { ...sumOf(notes), count: notes.length },
      hasVatNumber: !!shop.vatNumber,
    };
  });
}

/** The month's documents in full, oldest first, for the archive export (Finance, owner only). */
export async function monthDocuments(viewer: Viewer, month: Month): Promise<InvoiceDocumentData[]> {
  assertFinance(viewer);
  const { from, to } = monthSpan(month);
  return withTenant(viewer.tenantId, async (tx) => {
    const rows = await tx.invoice.findMany({ where: { issuedAt: { gte: from, lt: to } }, orderBy: [{ issuedAt: 'asc' }, { id: 'asc' }], select: DOCUMENT_SELECT });
    return rows.map(documentOf);
  });
}
