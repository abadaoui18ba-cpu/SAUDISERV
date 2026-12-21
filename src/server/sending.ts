import 'server-only';
import { fromPrisma } from 'pg-boss';
import type { Prisma } from '@/generated/prisma/client';
import { afterReport, fillTemplate, messageChannel, messageText, retryDelay, SENDING_STUCK_SECONDS, sendTime, type DeliveryReport, type MessageChannel, type NotSent } from '@/domain/messages';
import { isLocked } from '@/domain/subscription';
import { db } from './db';
import { smsTexts } from './i18n';
import { isUuid } from './ids';
import { linkHash, linkToken, linkUrl } from './link-tokens';
import { providerFor, type MessageProvider, type SendOutcome } from './provider';
import { jobQueue, MESSAGE_QUEUE, type MessageJob } from './queue';
import { withTenant, type TenantDb } from './tenant';

/**
 * The sending of customer messages (src/server/messages.ts makes them): the job of each message
 * in the queue, its sending through the shop's provider when the worker runs the job, tries again
 * after a passing failure, and the provider's delivery reports. The worker loads only this, not
 * the app's pages and sign-in.
 */

/** Notes kept on a message that didn't go, beside the reasons of messageChannel. */
export type StopNote =
  | NotSent
  /** Its link was stopped, replaced or ran out before it went */
  | 'linkClosed'
  /** The order was cancelled, handed over or moved on, and the message no longer says what's true */
  | 'outdated'
  /** The customer stopped offers (marketing) */
  | 'optedOut'
  /** Someone at the shop stopped it in the outbox */
  | 'stopped'
  /** The sender stopped while it was going: nobody can tell whether it went */
  | 'interrupted'
  /** Khayt's team paused the shop (decision 281) */
  | 'shopPaused'
  /** The shop's free days or paid time ended (decision 294) */
  | 'shopLocked';

/** Queues the message's job in the transaction that adds it: both are saved, or neither. */
export async function enqueue(tx: TenantDb, tenantId: string, jobs: { messageId: string; sendAt: Date }[]): Promise<void> {
  if (!jobs.length) return;
  const boss = await jobQueue();
  const data = (messageId: string): MessageJob => ({ tenantId, messageId });
  if (jobs.length === 1) {
    const [job] = jobs as [{ messageId: string; sendAt: Date }];
    await boss.send(MESSAGE_QUEUE, data(job.messageId), { db: fromPrisma(tx), startAfter: job.sendAt });
  } else {
    await boss.insert(
      MESSAGE_QUEUE,
      jobs.map((j) => ({ data: data(j.messageId), startAfter: j.sendAt })),
      { db: fromPrisma(tx) },
    );
  }
}

/**
 * Queues again every message still waiting to go, in every shop: those queued, and those caught
 * while going (the sender then decides what became of them). For a restored database, whose backup
 * holds the messages but not the queue (scripts/restore.ts). A message with two jobs goes once:
 * the first takes it, the second finds it taken.
 */
export async function requeueWaitingMessages(): Promise<number> {
  // The app role sees one shop at a time: this function gives the shops' ids (migration "retention").
  const shops = await db().$queryRaw<{ id: string }[]>`SELECT app_shop_ids() AS id`;
  let count = 0;
  for (const { id } of shops) {
    count += await withTenant(id, async (tx) => {
      const waiting = await tx.outboundMessage.findMany({ where: { status: { in: ['queued', 'sending'] } }, select: { id: true, sendAt: true } });
      await enqueue(tx, id, waiting.map((m) => ({ messageId: m.id, sendAt: m.sendAt })));
      return waiting.length;
    });
  }
  return count;
}

export const CUSTOMER = { id: true, mobile: true, channel: true, marketingConsent: true, deletedAt: true, language: true } as const satisfies Prisma.CustomerSelect;
export type CustomerRow = Prisma.CustomerGetPayload<{ select: typeof CUSTOMER }>;

export const recipientOf = (c: CustomerRow) => ({ mobile: c.mobile, channel: c.channel, marketingConsent: c.marketingConsent, deleted: c.deletedAt !== null });

/* ---------- sending ---------- */

const SENDING_SELECT = {
  id: true,
  kind: true,
  status: true,
  body: true,
  language: true,
  attempts: true,
  updatedAt: true,
  orderLinkId: true,
  designLinkId: true,
  customer: { select: CUSTOMER },
  order: { select: { stage: true, cancelledAt: true, deliveredAt: true } },
  fitting: { select: { status: true } },
  orderLink: { select: { id: true, tokenHash: true, expiresAt: true, revokedAt: true } },
  designLink: { select: { id: true, tokenHash: true, expiresAt: true, revokedAt: true } },
  tenant: { select: { nameAr: true, nameEn: true, isDemo: true, suspendedAt: true, trialStartsAt: true, trialEndsAt: true, paidUntil: true } },
} as const satisfies Prisma.OutboundMessageSelect;
type SendingRow = Prisma.OutboundMessageGetPayload<{ select: typeof SENDING_SELECT }>;

type Link = { id: string; tokenHash: string; expiresAt: Date; revokedAt: Date | null };

/** The link's token, made again, if the link still opens. */
function openToken(kind: 'order' | 'design', link: Link | null, now: Date): string | null {
  if (!link || link.revokedAt || link.expiresAt.getTime() <= now.getTime()) return null;
  const token = linkToken(kind, link.id);
  return linkHash(token) === link.tokenHash ? token : null;
}

/** Why a waiting message should no longer go, checked again as it goes; null when it should. */
function stopReason(m: SendingRow, now: Date): StopNote | null {
  if (m.tenant.suspendedAt) return 'shopPaused';
  if (isLocked(m.tenant, now)) return 'shopLocked';
  const route = messageChannel(m.kind, recipientOf(m.customer), { enabled: true });
  if (!route.ok) return route.reason === 'noConsent' ? 'optedOut' : route.reason;
  if (m.order?.cancelledAt) return 'outdated';
  switch (m.kind) {
    case 'ready':
      if (m.order?.stage !== 'ready') return 'outdated';
      break;
    case 'fitting_reminder':
      if (m.fitting?.status !== 'booked') return 'outdated';
      break;
    case 'confirmed':
    case 'delayed':
      if (m.order?.deliveredAt) return 'outdated';
      break;
  }
  if (m.orderLinkId && !openToken('order', m.orderLink, now)) return 'linkClosed';
  if (m.designLinkId && !openToken('design', m.designLink, now)) return 'linkClosed';
  return null;
}

/** The text as it goes: the shop's name, the message with its link, and for marketing the link that stops offers. */
function finalText(m: SendingRow, now: Date): string {
  const shop = m.language === 'en' ? (m.tenant.nameEn ?? m.tenant.nameAr) : m.tenant.nameAr;
  const token = m.orderLinkId ? openToken('order', m.orderLink, now) : m.designLinkId ? openToken('design', m.designLink, now) : null;
  const kind = m.orderLinkId ? 'order' : 'design';
  const body = token ? fillTemplate(m.body, { link: linkUrl(kind, token) }) : m.body;
  const text = messageText(shop, body);
  if (m.kind !== 'marketing') return text;
  return `${text}\n${smsTexts(m.language)('optOut', { link: linkUrl('optOut', linkToken('optOut', m.id)) })}`;
}

export type DispatchResult = 'sent' | 'retry' | 'failed' | 'cancelled' | 'skipped';

/** Thrown while another sender has the message, so the queue tries the job again later. */
export class MessageBusyError extends Error {
  override name = 'MessageBusyError';
}

/**
 * Sends one queued message (the worker's job): checks again that it should still go, claims it,
 * sends it through the shop's provider, and keeps the outcome. A passing failure waits and tries
 * again (retryDelay); a lasting one, or the last try, leaves it failed for the outbox. Tests give
 * a provider of their own, to see it fail.
 */
export async function dispatchMessage(tenantId: string, messageId: string, through?: MessageProvider): Promise<DispatchResult> {
  if (!isUuid(tenantId) || !isUuid(messageId)) return 'skipped';
  const claimed = await withTenant(tenantId, async (tx) => {
    const now = new Date();
    const m = await tx.outboundMessage.findUnique({ where: { id: messageId }, select: SENDING_SELECT });
    if (!m) return 'skipped' as const;
    if (m.status === 'sending') {
      if (now.getTime() - m.updatedAt.getTime() < SENDING_STUCK_SECONDS * 1000) throw new MessageBusyError(`Message ${messageId} is being sent`);
      await tx.outboundMessage.updateMany({ where: { id: messageId, status: 'sending' }, data: { status: 'failed', note: 'interrupted' satisfies StopNote } });
      return 'failed' as const;
    }
    if (m.status !== 'queued') return 'skipped' as const;
    const stop = stopReason(m, now);
    if (stop) {
      await tx.outboundMessage.updateMany({ where: { id: messageId, status: 'queued' }, data: { status: 'cancelled', note: stop } });
      return 'cancelled' as const;
    }
    const channel = m.customer.channel as MessageChannel;
    const to = m.customer.mobile as string;
    const claim = await tx.outboundMessage.updateMany({ where: { id: messageId, status: 'queued' }, data: { status: 'sending', attempts: { increment: 1 }, to, channel } });
    if (!claim.count) return 'skipped' as const;
    return { kind: m.kind, attempts: m.attempts + 1, to, channel, text: finalText(m, now), shop: m.tenant };
  });
  if (typeof claimed === 'string') return claimed;

  const provider = through ?? providerFor(claimed.shop);
  let outcome: SendOutcome;
  try {
    outcome = await provider.send({ to: claimed.to, channel: claimed.channel, body: claimed.text });
  } catch (err) {
    outcome = { ok: false, error: err instanceof Error ? err.message : String(err), retry: true };
  }

  return withTenant(tenantId, async (tx): Promise<DispatchResult> => {
    const now = new Date();
    if (outcome.ok) {
      await tx.outboundMessage.updateMany({ where: { id: messageId, status: 'sending' }, data: { status: 'sent', provider: provider.name, providerRef: outcome.ref, sentAt: now, note: null } });
      return 'sent';
    }
    const note = outcome.error.slice(0, 500);
    const wait = outcome.retry ? retryDelay(claimed.attempts) : null;
    if (wait === null) {
      await tx.outboundMessage.updateMany({ where: { id: messageId, status: 'sending' }, data: { status: 'failed', provider: provider.name, note } });
      return 'failed';
    }
    const later = new Date(now.getTime() + wait * 1000);
    const sendAt = claimed.kind === 'fitting_reminder' ? later : sendTime(claimed.kind, later);
    await tx.outboundMessage.updateMany({ where: { id: messageId, status: 'sending' }, data: { status: 'queued', sendAt, note } });
    await enqueue(tx, tenantId, [{ messageId, sendAt }]);
    return 'retry';
  });
}

/**
 * The provider's report on a message it took (delivered, or failed on the way). The report names
 * only the provider's id, so the message is found across shops (policy message_by_provider_ref).
 * False when no message matches or the report changes nothing.
 */
export async function recordReport(provider: string, ref: string, report: DeliveryReport): Promise<boolean> {
  if (!provider || !ref || ref.length > 200) return false;
  const found = await db().$transaction(async (tx) => {
    await tx.$executeRaw`SELECT set_config('app.provider_ref', ${`${provider}:${ref}`}, true)`;
    return tx.outboundMessage.findFirst({ where: { provider, providerRef: ref }, select: { tenantId: true, id: true } });
  });
  if (!found) return false;
  return withTenant(found.tenantId, async (tx) => {
    const m = await tx.outboundMessage.findUnique({ where: { id: found.id }, select: { status: true } });
    const next = m ? afterReport(m.status, report) : null;
    if (!m || !next) return false;
    const now = new Date();
    await tx.outboundMessage.updateMany({
      where: { id: found.id, status: m.status },
      data: next === 'delivered' ? { status: next, deliveredAt: now, note: null } : { status: next, note: 'notDelivered' },
    });
    return true;
  });
}
