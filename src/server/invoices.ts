import 'server-only';
import { z } from 'zod';
import { Prisma } from '@/generated/prisma/client';
import { riyadhDay, riyadhMoment, type Day } from '@/domain/calendar';
import { nationalAddressOf, type NationalAddress } from '@/domain/address';
import { designNumber } from '@/domain/design';
import {
  invoiceAmounts,
  invoiceGaps,
  invoiceKind,
  invoiceNumber,
  owesInvoice,
  parseInvoiceNumber,
  zatcaQr,
  type InvoiceGap,
  type InvoiceKind,
  type InvoiceLine,
  type InvoiceType,
} from '@/domain/invoice';
import { discountOf } from '@/domain/offer';
import { parseItemSnapshot } from '@/domain/order-item';
import { canOpen } from '@/domain/roles';
import { vatStatus, type VatStatus } from '@/domain/shop';
import { audit } from './audit';
import { nextNumber } from './counters';
import { isUuid } from './ids';
import { lockOrder } from './locks';
import { emit } from './modules/events';
import { builtPort } from './modules/gate';
import type { InvoicePaper } from './modules/registry';
import { withTenant, type TenantDb } from './tenant';
import { PermissionError, type Viewer } from './permissions';

/**
 * Tax invoices and credit notes (rule 10; ZATCA's generation phase, src/domain/invoice.ts).
 *
 * An order gets its invoice when it is taken, if the shop has its VAT number and the showroom
 * its address (and a company its address); otherwise the order page, the dashboard and Finance say
 * what is missing, and the invoice can be issued once it is there. A shop that isn't registered
 * for VAT issues none (decision 350). Cancelling an invoiced order issues a credit note for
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
  /** What e-invoicing asks for as well, when the customer's file has it: since decision 396 */
  crNumber?: string | null;
  national?: NationalAddress | null;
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
const BUYER = z.object({
  name: z.string(),
  vatNumber: z.string().nullable(),
  address: z.string(),
  poNumber: z.string().nullable(),
  crNumber: z.string().nullish(),
  national: z.unknown().transform(nationalAddressOf),
});
const LINES = z.array(
  z.object({
    nameAr: z.string(),
    nameEn: z.string().nullable(),
    design: z.string().nullable(),
    rush: z.boolean(),
    quantity: z.number().int(),
    unitPrice: z.number().int(),
    discount: z.object({ amount: z.number().int(), nameAr: z.string(), nameEn: z.string().nullable() }).nullish(),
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
  | { ok: false; reason: 'notFound' | 'cancelled' | 'free' | 'invoiced' | 'notOwed' };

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
      createdAt: true,
      branchId: true,
      tenant: { select: { nameAr: true, nameEn: true, vatNumber: true, noVat: true, invoicesFrom: true, crNumber: true } },
      branch: { select: { nameAr: true, nameEn: true, address: true } },
      customer: { select: { name: true, isCompany: true, vatNumber: true, address: true, poNumber: true, crNumber: true, nationalAddress: true } },
      items: {
        orderBy: { position: 'asc' },
        select: { quantity: true, unitPrice: true, discount: true, discountName: true, total: true, snapshot: true, garmentType: { select: { nameAr: true, nameEn: true } }, design: { select: { number: true } } },
      },
      invoices: { select: { id: true, type: true, invoiceId: true } },
    },
  });
  if (!o) return { ok: false, reason: 'notFound' };
  if (o.cancelledAt) return { ok: false, reason: 'cancelled' };
  if (o.total <= 0) return { ok: false, reason: 'free' };
  if (openInvoiceOf(o.invoices)) return { ok: false, reason: 'invoiced' };
  if (!owesInvoice({ total: o.total, cancelled: false, takenAt: o.createdAt }, { vat: vatStatus(o.tenant), invoicesFrom: o.tenant.invoicesFrom })) return { ok: false, reason: 'notOwed' };
  const gaps = invoiceGaps({ vatNumber: o.tenant.vatNumber, address: o.branch.address, company: o.customer.isCompany, buyerAddress: o.customer.address });
  const { vatNumber } = o.tenant;
  const address = o.branch.address?.trim();
  if (gaps.length || !vatNumber || !address) return { ok: false, reason: 'gaps', gaps };

  const kind = invoiceKind(o.customer.isCompany);
  const amounts = invoiceAmounts(
    o.items.map((i) => {
      const names = parseItemSnapshot(i.snapshot)?.garment ?? i.garmentType;
      const discount = discountOf(i);
      return {
        nameAr: names.nameAr,
        nameEn: names.nameEn,
        design: i.design ? designNumber(i.design.number) : null,
        rush: o.rush,
        quantity: i.quantity,
        unitPrice: i.unitPrice,
        ...(discount ? { discount } : {}),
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
    kind === 'standard'
      ? {
          name: o.customer.name,
          vatNumber: o.customer.vatNumber,
          address: o.customer.address?.trim() ?? '',
          poNumber: o.customer.poNumber,
          crNumber: o.customer.crNumber,
          national: nationalAddressOf(o.customer.nationalAddress),
        }
      : null;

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
      buyer: buyer ? { ...buyer, national: buyer.national ? { ...buyer.national } : null } : Prisma.DbNull,
      lines: amounts.lines.map((l) => ({ ...l })),
      qr: zatcaQr({ sellerName: seller.nameAr, vatNumber, issuedAt: now, total: amounts.total, vat: amounts.vat }),
      staffId,
    },
    select: { id: true },
  });
  await emit(tx, 'invoice.issued', row.id, now);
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
  const note = await tx.invoice.create({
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
    select: { id: true },
  });
  await emit(tx, 'invoice.issued', note.id, now);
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

/** What stops an order without an invoice from having one, for the order page; null when it owes none. */
export async function invoiceGapsOf(
  tx: TenantDb,
  order: { branchId: string; customerId: string; total: number; cancelled: boolean; takenAt: Date },
): Promise<InvoiceGap[] | null> {
  // One after the other: a transaction's queries share its connection.
  const shop = await tx.tenant.findFirstOrThrow({ select: SHOP_VAT });
  if (!owesInvoice(order, { vat: vatStatus(shop), invoicesFrom: shop.invoicesFrom })) return null;
  const branch = await tx.branch.findUniqueOrThrow({ where: { id: order.branchId }, select: { address: true } });
  const customer = await tx.customer.findUniqueOrThrow({ where: { id: order.customerId }, select: { isCompany: true, address: true } });
  return invoiceGaps({ vatNumber: shop.vatNumber, address: branch.address, company: customer.isCompany, buyerAddress: customer.address });
}

/* ---------- orders without one ---------- */

const SHOP_VAT = { vatNumber: true, noVat: true, invoicesFrom: true } as const;

/** The orders that owe a tax invoice and have none: owesInvoice(), asked of the database. */
const uninvoiced = (from: Date | null): Prisma.OrderWhereInput => ({
  cancelledAt: null,
  total: { gt: 0 },
  ...(from ? { createdAt: { gte: from } } : {}),
  invoices: { none: { type: 'invoice', creditNotes: { none: {} } } },
});

/** An address nobody typed: null, or once ''. */
const NO_ADDRESS = { OR: [{ address: null }, { address: '' }] };
/** Of those orders, the ones with nothing missing: invoiceGaps(), once the shop has its number. */
const NOTHING_MISSING: Prisma.OrderWhereInput = {
  branch: { address: { gt: '' } },
  OR: [{ customer: { isCompany: false } }, { customer: { address: { gt: '' } } }],
};

/** The orders that owe a tax invoice and have none (decision 351). */
export interface OwedInvoices {
  /** Registered for VAT, or hasn't said yet: a shop that isn't owes none */
  vat: Exclude<VatStatus, 'notRegistered'>;
  count: number;
  /** What they come to, in halalas */
  total: number;
  /** How many of them can have it now: nothing is missing */
  ready: number;
}

/** For the dashboard and Finance; null when the shop isn't registered for VAT, or no order owes one. */
export async function owedInvoices(tx: TenantDb): Promise<OwedInvoices | null> {
  const shop = await tx.tenant.findFirstOrThrow({ select: SHOP_VAT });
  const vat = vatStatus(shop);
  if (vat === 'notRegistered') return null;
  const where = uninvoiced(shop.invoicesFrom);
  const all = await tx.order.aggregate({ where, _count: { _all: true }, _sum: { total: true } });
  if (!all._count._all) return null;
  const ready = vat === 'registered' ? await tx.order.count({ where: { AND: [where, NOTHING_MISSING] } }) : 0;
  return { vat, count: all._count._all, total: all._sum.total ?? 0, ready };
}

/** Orders shown at most in Finance's list of those without an invoice; it says how many more there are. */
export const OWED_INVOICES_SHOWN = 20;
/** Invoices issued at most by one press, so that the page answers in seconds. */
export const ISSUED_AT_ONCE = 200;

export interface OwedInvoicesList {
  /** `walkIn`: a sale to the cash customer, who gave no name; a customer without either was deleted */
  owed: (OwedInvoices & { orders: { number: number; takenAt: Date; customerName: string | null; walkIn: boolean; total: number }[] }) | null;
  /** What stops some of them, each once: where it is added, and how many orders wait for it */
  missing: {
    branches: { id: string; nameAr: string; nameEn: string | null; orders: number }[];
    customers: { id: string; name: string; orders: number }[];
  };
  /** Orders left without one: the owner said so, or they are from before the shop was registered for VAT */
  leftOut: { count: number; before: Date } | null;
}

/** Finance: the orders that have no tax invoice, what they wait for, and those left without one (decision 351). */
export async function ordersWithoutInvoice(viewer: Viewer): Promise<OwedInvoicesList> {
  assertFinance(viewer);
  return withTenant(viewer.tenantId, async (tx) => {
    const none: OwedInvoicesList = { owed: null, missing: { branches: [], customers: [] }, leftOut: null };
    const shop = await tx.tenant.findFirstOrThrow({ select: SHOP_VAT });
    if (vatStatus(shop) === 'notRegistered') return none;
    const before = shop.invoicesFrom;
    const leftCount = before ? await tx.order.count({ where: { ...uninvoiced(null), createdAt: { lt: before } } }) : 0;
    const leftOut = before && leftCount ? { count: leftCount, before } : null;
    const owed = await owedInvoices(tx);
    if (!owed) return { ...none, leftOut };

    const where = uninvoiced(before);
    const orders = await tx.order.findMany({
      where,
      orderBy: [{ createdAt: 'asc' }, { number: 'asc' }],
      take: OWED_INVOICES_SHOWN,
      select: { number: true, createdAt: true, total: true, customer: { select: { name: true, deletedAt: true, walkIn: true } } },
    });
    const missing: OwedInvoicesList['missing'] = { branches: [], customers: [] };
    if (owed.vat === 'registered' && owed.ready < owed.count) {
      const byBranch = await tx.order.groupBy({ by: ['branchId'], where: { AND: [where, { branch: NO_ADDRESS }] }, _count: { _all: true } });
      const branches = await tx.branch.findMany({ where: { id: { in: byBranch.map((b) => b.branchId) } }, orderBy: [{ sortOrder: 'asc' }, { createdAt: 'asc' }], select: { id: true, nameAr: true, nameEn: true } });
      missing.branches = branches.map((b) => ({ ...b, orders: byBranch.find((x) => x.branchId === b.id)?._count._all ?? 0 }));
      const byCustomer = await tx.order.groupBy({
        by: ['customerId'],
        where: { AND: [where, { customer: { isCompany: true, deletedAt: null, ...NO_ADDRESS } }] },
        _count: { _all: true },
      });
      const customers = await tx.customer.findMany({ where: { id: { in: byCustomer.map((c) => c.customerId) } }, orderBy: { name: 'asc' }, select: { id: true, name: true } });
      missing.customers = customers.map((c) => ({ ...c, orders: byCustomer.find((x) => x.customerId === c.id)?._count._all ?? 0 }));
    }
    return {
      owed: { ...owed, orders: orders.map((o) => ({ number: o.number, takenAt: o.createdAt, customerName: o.customer.deletedAt ? null : o.customer.name, walkIn: o.customer.walkIn, total: o.total })) },
      missing,
      leftOut,
    };
  });
}

/**
 * Issues the invoices of the orders that have none and miss nothing, the oldest first, each dated
 * now and in its own transaction: one that fails leaves the others issued, and itself in the list.
 */
export async function issueOwedInvoices(viewer: Viewer): Promise<{ issued: number }> {
  assertFinance(viewer);
  const ids = await withTenant(viewer.tenantId, async (tx) => {
    const shop = await tx.tenant.findFirstOrThrow({ select: SHOP_VAT });
    if (vatStatus(shop) !== 'registered') return [];
    return tx.order.findMany({ where: { AND: [uninvoiced(shop.invoicesFrom), NOTHING_MISSING] }, orderBy: [{ createdAt: 'asc' }, { number: 'asc' }], take: ISSUED_AT_ONCE, select: { id: true } });
  });
  let issued = 0;
  for (const { id } of ids) {
    try {
      const result = await withTenant(viewer.tenantId, async (tx) => {
        await lockOrder(tx, id);
        return issueInvoiceTx(tx, id, viewer.staffId, new Date());
      });
      if (result.ok) issued++;
    } catch (err) {
      console.error(`[invoices] order ${id} got no invoice`, err);
    }
  }
  return { issued };
}

/**
 * The owner says that the orders without an invoice so far need none (from before the shop was
 * registered for VAT, or invoiced elsewhere), or asks for them again. Orders taken from now on
 * owe theirs as before.
 */
export async function leaveWithoutInvoices(viewer: Viewer, leave: boolean, now = new Date()): Promise<void> {
  assertFinance(viewer);
  await withTenant(viewer.tenantId, async (tx) => {
    const shop = await tx.tenant.findFirstOrThrow({ select: SHOP_VAT });
    if (!leave && !shop.invoicesFrom) return;
    const orders = await tx.order.count({ where: leave ? uninvoiced(shop.invoicesFrom) : { ...uninvoiced(null), createdAt: { lt: shop.invoicesFrom ?? now } } });
    await tx.tenant.update({ where: { id: viewer.tenantId }, data: { invoicesFrom: leave ? now : null } });
    await audit(tx, { actorId: viewer.staffId, action: leave ? 'invoice.left' : 'invoice.asked', entity: 'tenant', entityId: viewer.tenantId, after: { orders } });
  });
}

/* ---------- reading ---------- */

/** What e-invoicing says about their printed copies: nothing in a shop, or a Khayt, without it. */
async function papersOf(tx: TenantDb, ids: string[]): Promise<Map<string, InvoicePaper>> {
  return (ids.length && (await builtPort('einv')?.papers?.(tx, ids, new Date()))) || new Map<string, InvoicePaper>();
}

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
  /** Where it stands with ZATCA; null without e-invoicing */
  einv: InvoicePaper['state'] | null;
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
  const papers = await papersOf(tx, rows.map((r) => r.id));
  return rows.map(({ invoice, creditNotes, ...r }) => ({
    ...r,
    number: invoiceNumber(r.type, r.number),
    credits: invoice ? invoiceNumber('invoice', invoice.number) : null,
    creditedBy: creditNotes[0] ? invoiceNumber('credit_note', creditNotes[0].number) : null,
    einv: papers.get(r.id)?.state ?? null,
  }));
}

/** A whole invoice or credit note, as printed. */
export interface InvoiceDocumentData {
  id: string;
  type: InvoiceType;
  kind: InvoiceKind;
  number: string;
  issuedAt: Date;
  /** The day of the supply, where the invoice was issued on another */
  suppliedAt: Date | null;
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
  /** A company's invoice that ZATCA hasn't cleared: it isn't a tax invoice yet, and the customer doesn't get it */
  uncleared: boolean;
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
  invoice: { select: { id: true, number: true, issuedAt: true } },
  order: { select: { id: true, number: true } },
  tenant: { select: { isDemo: true } },
} as const satisfies Prisma.InvoiceSelect;

type DocumentRow = Prisma.InvoiceGetPayload<{ select: typeof DOCUMENT_SELECT }>;

/** The documents as they are printed: with what ZATCA has, when the shop's invoices go there. */
async function documentsOf(tx: TenantDb, rows: readonly DocumentRow[]): Promise<InvoiceDocumentData[]> {
  const papers = await papersOf(tx, rows.flatMap((r) => (r.invoice ? [r.invoice.id, r.id] : [r.id])));
  return rows.map((r) => documentOf(r, papers.get(r.id) ?? null, (r.invoice && papers.get(r.invoice.id)) ?? null));
}

/** `credited`: what e-invoicing says about the invoice that a credit note cancels. */
function documentOf(r: DocumentRow, paper: InvoicePaper | null, credited: InvoicePaper | null): InvoiceDocumentData {
  const seller = SELLER.parse(r.seller);
  const buyer = r.buyer === null ? null : BUYER.parse(r.buyer);
  return {
    id: r.id,
    type: r.type,
    kind: r.kind,
    number: invoiceNumber(r.type, r.number),
    issuedAt: paper?.issuedAt ?? r.issuedAt,
    suppliedAt: paper?.issuedAt && r.type === 'invoice' ? r.issuedAt : null,
    seller: paper?.sellerAddress ? { ...seller, address: paper.sellerAddress } : seller,
    buyer: buyer && paper?.buyer ? { ...buyer, ...paper.buyer } : buyer,
    lines: LINES.parse(r.lines),
    net: r.net,
    vat: r.vat,
    total: r.total,
    qr: paper?.qr ?? r.qr,
    uncleared: paper ? !paper.handOver : false,
    reason: r.reason,
    credits: r.invoice ? { number: invoiceNumber('invoice', r.invoice.number), issuedAt: credited?.issuedAt ?? r.invoice.issuedAt } : null,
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
    return row ? ((await documentsOf(tx, [row]))[0] ?? null) : null;
  });
}

/** The documents of an order, in the order they were issued: for its receipt link. */
export async function orderDocuments(tx: TenantDb, orderId: string): Promise<InvoiceDocumentData[]> {
  const rows = await tx.invoice.findMany({ where: { orderId }, orderBy: [{ issuedAt: 'asc' }, { id: 'asc' }], select: DOCUMENT_SELECT });
  return documentsOf(tx, rows);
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
  /** The company for a tax invoice, else the order's customer; null once the customer was deleted, and for the cash customer */
  customerName: string | null;
  walkIn: boolean;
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
  /** A page of them; `older`: the last one on it, when there are more to read from there */
  rows: InvoiceListRow[];
  older: string | null;
  invoiced: AmountsSum & { count: number };
  credited: AmountsSum & { count: number };
  /** What the shop said about VAT (decision 350) */
  vat: VatStatus;
}

/** Documents on one page of a month: a shop that sells at its counter has hundreds. */
export const INVOICES_PAGE = 100;

/** Whether Finance shows invoices: a shop that isn't registered for VAT, and never issued one, has none to show (decision 350). */
export async function hasInvoices(viewer: Viewer): Promise<boolean> {
  assertFinance(viewer);
  return withTenant(viewer.tenantId, async (tx) => {
    if (vatStatus(await tx.tenant.findFirstOrThrow({ select: SHOP_VAT })) !== 'notRegistered') return true;
    return (await tx.invoice.findFirst({ select: { id: true } })) !== null;
  });
}

/** The month's invoices and credit notes, newest first, with their sums (Finance, owner only). `before`: the document to read older ones from. */
export async function invoiceMonth(viewer: Viewer, asked: string | null, before: string | null = null, now = new Date()): Promise<InvoiceMonth> {
  assertFinance(viewer);
  const current = monthOf(riyadhDay(now));
  const month = asked && isMonth(asked) ? asked : current;
  const { from, to } = monthSpan(month);
  return withTenant(viewer.tenantId, async (tx) => {
    const during = { issuedAt: { gte: from, lt: to } };
    const last = isUuid(before) ? await tx.invoice.findFirst({ where: { id: before, ...during }, select: { id: true, issuedAt: true } }) : null;
    const page = await tx.invoice.findMany({
      where: { ...during, ...(last ? { OR: [{ issuedAt: { lt: last.issuedAt } }, { issuedAt: last.issuedAt, id: { lt: last.id } }] } : {}) },
      orderBy: [{ issuedAt: 'desc' }, { id: 'desc' }],
      take: INVOICES_PAGE + 1,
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
        order: { select: { id: true, number: true, customer: { select: { name: true, deletedAt: true, walkIn: true } } } },
      },
    });
    const rows = page.slice(0, INVOICES_PAGE);
    const sums = await tx.invoice.groupBy({ by: ['type'], where: during, _sum: { net: true, vat: true, total: true }, _count: { _all: true } });
    const sumOf = (type: InvoiceType) => {
      const s = sums.find((x) => x.type === type);
      return { net: s?._sum.net ?? 0, vat: s?._sum.vat ?? 0, total: s?._sum.total ?? 0, count: s?._count._all ?? 0 };
    };
    const first = await tx.invoice.findFirst({ orderBy: { issuedAt: 'asc' }, select: { issuedAt: true } });
    const shop = await tx.tenant.findUniqueOrThrow({ where: { id: viewer.tenantId }, select: SHOP_VAT });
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
        walkIn: r.order.customer.walkIn,
        net: r.net,
        vat: r.vat,
        total: r.total,
        paid: r.type === 'invoice' ? (paidBy.get(r.order.id) ?? 0) : null,
        creditedBy: r.creditNotes[0] ? invoiceNumber('credit_note', r.creditNotes[0].number) : null,
        credits: r.invoice ? invoiceNumber('invoice', r.invoice.number) : null,
      };
    });
    return {
      month,
      months,
      rows: list,
      older: page.length > INVOICES_PAGE ? (rows.at(-1)?.id ?? null) : null,
      invoiced: sumOf('invoice'),
      credited: sumOf('credit_note'),
      vat: vatStatus(shop),
    };
  });
}

/** The month's documents in full, oldest first, for the archive export (Finance, owner only). */
export async function monthDocuments(viewer: Viewer, month: Month): Promise<InvoiceDocumentData[]> {
  assertFinance(viewer);
  const { from, to } = monthSpan(month);
  return withTenant(viewer.tenantId, async (tx) => {
    const rows = await tx.invoice.findMany({ where: { issuedAt: { gte: from, lt: to } }, orderBy: [{ issuedAt: 'asc' }, { id: 'asc' }], select: DOCUMENT_SELECT });
    return documentsOf(tx, rows);
  });
}
