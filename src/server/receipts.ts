import 'server-only';
import { invoiceNumber, parseInvoiceNumber, receiptLinkState, type ReceiptLinkState } from '@/domain/invoice';
import { riyadhDay, type Day } from '@/domain/calendar';
import { discountOf, type Discount } from '@/domain/offer';
import type { PaymentMethod, Stage } from '@/domain/order';
import { parseItemSnapshot } from '@/domain/order-item';
import { paidOf, receivedPayments, type PaymentKind } from '@/domain/payment';
import { can, canOpen } from '@/domain/roles';
import { db } from './db';
import { isUuid } from './ids';
import { orderDocuments, type InvoiceDocumentData } from './invoices';
import { LINK_TOKEN, linkHash } from './link-tokens';
import { lockOrder } from './locks';
import { getFile, type StoredFile } from './storage';
import { withTenant, type TenantDb } from './tenant';
import { PermissionError, type Viewer } from './permissions';

/**
 * The customer's order link (brief rule 11; the prototype's order tracking): the order's status
 * while it is made, then its receipt. It goes in the confirmation when the order is taken, in the
 * thank-you when it is handed over, and again from the order page (src/server/messages.ts). No
 * sign-in: an unguessable token, of which only the SHA-256 is kept, that expires and that the shop
 * can stop. The page shows the order's progress, pieces, money and invoice, never internal notes,
 * staff names, costs or margins.
 */

function assertHandOver(viewer: Viewer): void {
  if (!canOpen(viewer.role, 'orders') || !can(viewer.role, 'handOver')) throw new PermissionError('This role does not hand orders over');
}

/** Stops the order's link, e.g. sent to the wrong number. */
export async function stopReceipt(viewer: Viewer, orderId: string): Promise<{ ok: true } | { ok: false; reason: 'notFound' | 'noLink' }> {
  assertHandOver(viewer);
  if (!isUuid(orderId)) return { ok: false, reason: 'notFound' };
  const now = new Date();
  return withTenant(viewer.tenantId, async (tx) => {
    await lockOrder(tx, orderId);
    if (!(await tx.order.findUnique({ where: { id: orderId }, select: { id: true } }))) return { ok: false as const, reason: 'notFound' as const };
    const stopped = await tx.orderLink.updateMany({ where: { orderId, revokedAt: null, expiresAt: { gt: now } }, data: { revokedAt: now } });
    if (!stopped.count) return { ok: false as const, reason: 'noLink' as const };
    await tx.orderEvent.create({ data: { orderId, at: now, kind: 'receipt_stopped', staffId: viewer.staffId } });
    return { ok: true as const };
  });
}

/** The order page's view of its link: the latest one. */
export interface ReceiptLinkInfo {
  createdAt: Date;
  expiresAt: Date;
  openedAt: Date | null;
  state: ReceiptLinkState;
}

export async function receiptLinkOf(tx: TenantDb, orderId: string, now: Date): Promise<ReceiptLinkInfo | null> {
  const link = await tx.orderLink.findFirst({ where: { orderId }, orderBy: { createdAt: 'desc' }, select: { createdAt: true, expiresAt: true, openedAt: true, revokedAt: true } });
  return link ? { createdAt: link.createdAt, expiresAt: link.expiresAt, openedAt: link.openedAt, state: receiptLinkState(link, now) } : null;
}

/* ---------- the link page ---------- */

interface FoundLink {
  tenantId: string;
  id: string;
  orderId: string;
  expiresAt: Date;
  revokedAt: Date | null;
}

/** The link row of a token, read before the shop is known (policy order_link_by_token). */
async function findLink(token: string): Promise<FoundLink | null> {
  if (!LINK_TOKEN.test(token)) return null;
  const hash = linkHash(token);
  return db().$transaction(async (tx) => {
    await tx.$executeRaw`SELECT set_config('app.link_token_hash', ${hash}, true)`;
    return tx.orderLink.findUnique({ where: { tokenHash: hash }, select: { tenantId: true, id: true, orderId: true, expiresAt: true, revokedAt: true } });
  });
}

export interface ReceiptPage {
  state: ReceiptLinkState;
  shop: { nameAr: string; nameEn: string | null; hasLogo: boolean; isDemo: boolean };
  /** Only while the link is open: a stopped link may have gone to the wrong number */
  order: {
    number: number;
    createdAt: Date;
    deliveredAt: Date | null;
    cancelledAt: Date | null;
    /** Bought at the counter, and taken home at once: nothing of it is made (decision 491) */
    sale: boolean;
    /** Where the order is: its piece furthest behind */
    stage: Stage;
    promisedOn: Day;
    /** Past the promised day and not ready yet (the prototype's isLate) */
    late: boolean;
    /** Only once it is ready to collect (rule 9) */
    pickupCode: string | null;
    /** Taken to the customer by the shop's driver */
    delivery: boolean;
    branch: { nameAr: string; nameEn: string | null; phone: string | null; address: string | null };
    /** `discount`: what an offer took off the line, and its name */
    items: { quantity: number; nameAr: string; nameEn: string | null; unitPrice: number; discount: Discount | null; total: number }[];
    total: number;
    paid: number;
    /** Still owed by the customer */
    balance: number;
    /** As the customer made them: one recorded wrongly and its correction are left out (decision 348) */
    payments: { at: Date; kind: PaymentKind; method: PaymentMethod; amount: number }[];
    documents: InvoiceDocumentData[];
    /** The prices include VAT: the shop is registered for it, or it has an invoice (decision 350) */
    vat: boolean;
  } | null;
  expiresAt: Date;
}

/** What the customer's link shows: the order's status, then its receipt. Opening it is noted, so the shop sees that the customer looked, but not when a messaging app draws its preview (`byPerson` false). */
export async function openReceipt(token: string, byPerson = true): Promise<ReceiptPage | null> {
  const link = await findLink(token);
  if (!link) return null;
  const now = new Date();
  return withTenant(link.tenantId, async (tx) => {
    const o = await tx.order.findUnique({
      where: { id: link.orderId },
      select: {
        number: true,
        total: true,
        createdAt: true,
        deliveredAt: true,
        cancelledAt: true,
        counter: true,
        stage: true,
        promisedOn: true,
        pickupCode: true,
        delivery: true,
        tenant: { select: { nameAr: true, nameEn: true, logoKey: true, isDemo: true, vatNumber: true } },
        branch: { select: { nameAr: true, nameEn: true, phone: true, address: true } },
        items: { orderBy: { position: 'asc' }, select: { quantity: true, unitPrice: true, discount: true, discountName: true, total: true, snapshot: true, garmentType: { select: { nameAr: true, nameEn: true } } } },
        payments: { orderBy: [{ at: 'asc' }, { id: 'asc' }], select: { id: true, at: true, kind: true, method: true, amount: true, correctsId: true } },
      },
    });
    if (!o) return null;
    const state = receiptLinkState(link, now);
    const shop = { nameAr: o.tenant.nameAr, nameEn: o.tenant.nameEn, hasLogo: !!o.tenant.logoKey, isDemo: o.tenant.isDemo };
    if (state !== 'open') return { state, shop, order: null, expiresAt: link.expiresAt };
    if (byPerson) await tx.orderLink.update({ where: { id: link.id }, data: { openedAt: now } });
    const paid = paidOf(o.payments);
    const promisedOn = o.promisedOn.toISOString().slice(0, 10);
    const open = !o.deliveredAt && !o.cancelledAt;
    // The customer gets no invoice that ZATCA hasn't cleared yet.
    const documents = (await orderDocuments(tx, link.orderId)).filter((d) => !d.uncleared);
    return {
      state,
      shop,
      expiresAt: link.expiresAt,
      order: {
        number: o.number,
        createdAt: o.createdAt,
        deliveredAt: o.deliveredAt,
        cancelledAt: o.cancelledAt,
        sale: o.counter,
        stage: o.stage,
        promisedOn,
        late: open && o.stage !== 'ready' && promisedOn < riyadhDay(now),
        pickupCode: open && o.stage === 'ready' ? o.pickupCode : null,
        delivery: o.delivery,
        branch: o.branch,
        items: o.items.map((i) => {
          const names = parseItemSnapshot(i.snapshot)?.garment ?? i.garmentType;
          return { quantity: i.quantity, nameAr: names.nameAr, nameEn: names.nameEn, unitPrice: i.unitPrice, discount: discountOf(i), total: i.total };
        }),
        total: o.total,
        paid,
        balance: (o.cancelledAt ? 0 : o.total) - paid,
        payments: receivedPayments(o.payments).map((p) => ({ at: p.at, kind: p.kind, method: p.method, amount: p.amount })),
        documents,
        vat: documents.length > 0 || o.tenant.vatNumber !== null,
      },
    };
  });
}

/** One of the link's order's documents (INV-12, CN-3), for its PDF; only while the link is open. */
export async function linkDocument(token: string, typed: string): Promise<InvoiceDocumentData | null> {
  const parsed = parseInvoiceNumber(typed);
  const link = parsed ? await findLink(token) : null;
  if (!parsed || !link || receiptLinkState(link, new Date()) !== 'open') return null;
  return withTenant(link.tenantId, async (tx) => {
    const docs = await orderDocuments(tx, link.orderId);
    return docs.find((d) => !d.uncleared && d.number === invoiceNumber(parsed.type, parsed.number)) ?? null;
  });
}

/** The shop's logo at the top of the link page, for as long as the link exists. */
export async function receiptLogo(token: string): Promise<StoredFile | null> {
  const link = await findLink(token);
  if (!link) return null;
  const key = await withTenant(link.tenantId, async (tx) => (await tx.tenant.findUniqueOrThrow({ where: { id: link.tenantId }, select: { logoKey: true } })).logoKey);
  return key ? getFile(key) : null;
}
