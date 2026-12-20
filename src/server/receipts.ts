import 'server-only';
import { createHash, randomBytes } from 'node:crypto';
import { invoiceNumber, parseInvoiceNumber, receiptLinkExpiry, receiptLinkState, type ReceiptLinkState } from '@/domain/invoice';
import { orderNumber, type PaymentMethod } from '@/domain/order';
import { parseItemSnapshot } from '@/domain/order-item';
import { can, canOpen } from '@/domain/roles';
import { db } from './db';
import { env } from './env';
import { smsTexts } from './i18n';
import { isUuid } from './ids';
import { orderDocuments, type InvoiceDocumentData } from './invoices';
import { lockOrder } from './locks';
import { smsProvider } from './sms';
import { getFile, type StoredFile } from './storage';
import { withTenant, type TenantDb } from './tenant';
import { PermissionError, type Viewer } from './viewer';

/**
 * The customer's receipt link (brief rule 11; the prototype's "Delivered" message, "Thank you.
 * Your receipt: {link}"): sent by text message when the order is handed over, and again from the
 * order page. No sign-in: an unguessable token, of which only the SHA-256 is kept, that expires
 * after 90 days and that the shop can stop. The page shows the order's pieces, money and invoice,
 * never internal notes, staff names, costs or margins.
 */

/** Receipt links a shop may send in a day, and the wait before the same order's next one. */
export const RECEIPTS_PER_DAY = 300;
export const RESEND_AFTER_SECONDS = 60;

/** 32 random bytes in base64url, as the approval link's. */
const TOKEN = /^[A-Za-z0-9_-]{43}$/;

const hashToken = (token: string) => createHash('sha256').update(token).digest('hex');

export function receiptUrl(token: string): string {
  return new URL(`/r/${token}`, env().APP_URL).toString();
}

function assertHandOver(viewer: Viewer): void {
  if (!canOpen(viewer.role, 'orders') || !can(viewer.role, 'handOver')) throw new PermissionError('This role does not hand orders over');
}

/** The order's new link, stopping the one before; in a transaction that holds the order's lock. */
async function makeLink(tx: TenantDb, orderId: string, staffId: string, now: Date): Promise<string> {
  await tx.orderLink.updateMany({ where: { orderId, revokedAt: null }, data: { revokedAt: now } });
  const token = randomBytes(32).toString('base64url');
  await tx.orderLink.create({ data: { tokenHash: hashToken(token), orderId, createdById: staffId, createdAt: now, expiresAt: receiptLinkExpiry(now) } });
  return token;
}

interface Recipient {
  mobile: string;
  shop: { nameAr: string; nameEn: string | null };
  number: number;
}

/** The text message, in Arabic and English like the approval link's. False when it could not go. */
async function sendText(to: Recipient, token: string): Promise<boolean> {
  const no = orderNumber(to.number);
  const body = [smsTexts('ar')('receipt', { shop: to.shop.nameAr, no }), smsTexts('en')('receipt', { shop: to.shop.nameEn ?? to.shop.nameAr, no }), receiptUrl(token)].join('\n');
  try {
    await smsProvider().send({ to: to.mobile, body });
    return true;
  } catch (err) {
    console.error('[sms] receipt link not sent', err);
    return false;
  }
}

async function noteSent(tenantId: string, orderId: string, staffId: string, delivered: boolean, at: Date): Promise<void> {
  await withTenant(tenantId, (tx) => tx.orderEvent.create({ data: { orderId, at, kind: 'receipt_sent', staffId, data: { delivered } } }));
}

const RECIPIENT_SELECT = {
  number: true,
  cancelledAt: true,
  deliveredAt: true,
  customer: { select: { mobile: true, channel: true } },
  tenant: { select: { nameAr: true, nameEn: true } },
} as const;

/** none: the customer has no mobile number, or takes the printed receipt only. */
export type ReceiptSending = 'sent' | 'failed' | 'none';

/**
 * At the handover, after its transaction: the receipt link by text message to a customer who has
 * a mobile number and gets messages. A message that fails leaves the handover done; the order page
 * can send the link again.
 */
export async function sendReceiptAtHandover(tenantId: string, orderId: string, staffId: string): Promise<ReceiptSending> {
  const now = new Date();
  const made = await withTenant(tenantId, async (tx) => {
    await lockOrder(tx, orderId);
    const o = await tx.order.findUnique({ where: { id: orderId }, select: RECIPIENT_SELECT });
    if (!o || !o.deliveredAt || !o.customer.mobile || o.customer.channel === 'receipt') return null;
    return { token: await makeLink(tx, orderId, staffId, now), to: { mobile: o.customer.mobile, shop: o.tenant, number: o.number } };
  });
  if (!made) return 'none';
  const delivered = await sendText(made.to, made.token);
  await noteSent(tenantId, orderId, staffId, delivered, now);
  return delivered ? 'sent' : 'failed';
}

export type SendReceiptResult =
  | { ok: true; delivered: boolean }
  | { ok: false; reason: 'notFound' | 'notDelivered' | 'noMobile' | 'noMessages' | 'dailyLimit' }
  | { ok: false; reason: 'tooSoon'; seconds: number };

/** From the order page: a new receipt link for a handed-over order, replacing the one before. */
export async function sendReceipt(viewer: Viewer, orderId: string): Promise<SendReceiptResult> {
  assertHandOver(viewer);
  if (!isUuid(orderId)) return { ok: false, reason: 'notFound' };
  const now = new Date();
  const made = await withTenant(viewer.tenantId, async (tx) => {
    await lockOrder(tx, orderId);
    const o = await tx.order.findUnique({ where: { id: orderId }, select: RECIPIENT_SELECT });
    if (!o) return { ok: false as const, reason: 'notFound' as const };
    if (!o.deliveredAt || o.cancelledAt) return { ok: false as const, reason: 'notDelivered' as const };
    if (!o.customer.mobile) return { ok: false as const, reason: 'noMobile' as const };
    if (o.customer.channel === 'receipt') return { ok: false as const, reason: 'noMessages' as const };
    const last = await tx.orderLink.findFirst({ where: { orderId }, orderBy: { createdAt: 'desc' }, select: { createdAt: true } });
    const waitMs = last ? last.createdAt.getTime() + RESEND_AFTER_SECONDS * 1000 - now.getTime() : 0;
    if (waitMs > 0) return { ok: false as const, reason: 'tooSoon' as const, seconds: Math.ceil(waitMs / 1000) };
    if ((await tx.orderLink.count({ where: { createdAt: { gt: new Date(now.getTime() - 86_400_000) } } })) >= RECEIPTS_PER_DAY) {
      return { ok: false as const, reason: 'dailyLimit' as const };
    }
    return { ok: true as const, token: await makeLink(tx, orderId, viewer.staffId, now), to: { mobile: o.customer.mobile, shop: o.tenant, number: o.number } };
  });
  if (!made.ok) return made;
  const delivered = await sendText(made.to, made.token);
  await noteSent(viewer.tenantId, orderId, viewer.staffId, delivered, now);
  return { ok: true, delivered };
}

/** Stops the order's receipt link, e.g. sent to the wrong number. */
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

/** The order page's view of its receipt link: the latest one. */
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
  if (!TOKEN.test(token)) return null;
  const hash = hashToken(token);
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
    branch: { nameAr: string; nameEn: string | null; phone: string | null; address: string | null };
    items: { quantity: number; nameAr: string; nameEn: string | null; unitPrice: number; total: number }[];
    total: number;
    paid: number;
    /** Still owed by the customer */
    balance: number;
    payments: { at: Date; kind: 'deposit' | 'payment' | 'refund'; method: PaymentMethod; amount: number }[];
    documents: InvoiceDocumentData[];
  } | null;
  expiresAt: Date;
}

/** What the receipt link shows. Opening it is noted, so the shop sees that the customer looked. */
export async function openReceipt(token: string): Promise<ReceiptPage | null> {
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
        tenant: { select: { nameAr: true, nameEn: true, logoKey: true, isDemo: true } },
        branch: { select: { nameAr: true, nameEn: true, phone: true, address: true } },
        items: { orderBy: { position: 'asc' }, select: { quantity: true, unitPrice: true, total: true, snapshot: true, garmentType: { select: { nameAr: true, nameEn: true } } } },
        payments: { orderBy: [{ at: 'asc' }, { id: 'asc' }], select: { at: true, kind: true, method: true, amount: true } },
      },
    });
    if (!o) return null;
    const state = receiptLinkState(link, now);
    const shop = { nameAr: o.tenant.nameAr, nameEn: o.tenant.nameEn, hasLogo: !!o.tenant.logoKey, isDemo: o.tenant.isDemo };
    if (state !== 'open') return { state, shop, order: null, expiresAt: link.expiresAt };
    await tx.orderLink.update({ where: { id: link.id }, data: { openedAt: now } });
    const paid = o.payments.reduce((sum, p) => sum + p.amount, 0);
    return {
      state,
      shop,
      expiresAt: link.expiresAt,
      order: {
        number: o.number,
        createdAt: o.createdAt,
        deliveredAt: o.deliveredAt,
        cancelledAt: o.cancelledAt,
        branch: o.branch,
        items: o.items.map((i) => {
          const names = parseItemSnapshot(i.snapshot)?.garment ?? i.garmentType;
          return { quantity: i.quantity, nameAr: names.nameAr, nameEn: names.nameEn, unitPrice: i.unitPrice, total: i.total };
        }),
        total: o.total,
        paid,
        balance: (o.cancelledAt ? 0 : o.total) - paid,
        payments: o.payments,
        documents: await orderDocuments(tx, link.orderId),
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
    return docs.find((d) => d.number === invoiceNumber(parsed.type, parsed.number)) ?? null;
  });
}

/** The shop's logo at the top of the link page, for as long as the link exists. */
export async function receiptLogo(token: string): Promise<StoredFile | null> {
  const link = await findLink(token);
  if (!link) return null;
  const key = await withTenant(link.tenantId, async (tx) => (await tx.tenant.findUniqueOrThrow({ where: { id: link.tenantId }, select: { logoKey: true } })).logoKey);
  return key ? getFile(key) : null;
}
