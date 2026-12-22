import 'server-only';
import type { Prisma } from '@/generated/prisma/client';
import { db } from './db';
import { refreshOrderMessages } from './messages';
import { sendsByHand } from './provider';
import type { StopNote } from './sending';
import { withTenant } from './tenant';

/**
 * The change to shops sending their messages themselves (decision 342), for the messages made
 * before it.
 */

export type Settled = {
  /** Said not to have been sent */
  unsent: number;
  /** Now waiting for their shop to send them */
  waiting: number;
};

/**
 * For a server whose shops send their messages themselves, as its worker starts (once there is
 * nothing left, it changes nothing). What the development adapter kept, in every shop but the demo
 * one, was marked as sent and reached nobody: what is still worth sending (an order is ready, a
 * design waits for its approval) waits for the shop to send it, and the rest is said not to have
 * been sent. What still waits in the queue waits for the shop too.
 */
export async function settleForHand(): Promise<Settled> {
  const done = { unsent: 0, waiting: 0 };
  if (!sendsByHand({ isDemo: false })) return done;
  const shops = await db().$queryRaw<{ id: string }[]>`SELECT app_shop_ids() AS id`;
  for (const { id } of shops) {
    const { unsent, waiting } = await settleShopForHand(id);
    done.unsent += unsent;
    done.waiting += waiting;
  }
  return done;
}

/** One shop's part of it. */
export async function settleShopForHand(tenantId: string): Promise<Settled> {
  const now = new Date();
  const kept = { provider: 'dev', status: { in: ['sent', 'delivered', 'failed'] } } satisfies Prisma.OutboundMessageWhereInput;
  const undone = { provider: null, providerRef: null, sentAt: null, deliveredAt: null };
  const noService = { status: 'cancelled', note: 'noService' satisfies StopNote } as const;
  return withTenant(tenantId, async (tx) => {
    const shop = await tx.tenant.findFirstOrThrow({ select: { isDemo: true } });
    if (!sendsByHand(shop)) return { unsent: 0, waiting: 0 };
    const holding = await tx.outboundMessage.findMany({
      where: {
        ...kept,
        OR: [
          { kind: 'ready', order: { stage: 'ready', cancelledAt: null } },
          { kind: 'approval', design: { status: 'sent' }, designLink: { revokedAt: null, expiresAt: { gt: now } } },
        ],
      },
      select: { id: true, orderId: true },
    });
    const again = await tx.outboundMessage.updateMany({
      where: { id: { in: holding.map((m) => m.id) } },
      data: { ...undone, status: 'queued', byHand: true, note: null, attempts: 0, sendAt: now },
    });
    const unsent = await tx.outboundMessage.updateMany({ where: kept, data: { ...undone, ...noService } });
    // Nobody sends an offer to hundreds of customers by hand.
    const offers = await tx.outboundMessage.updateMany({ where: { status: 'queued', byHand: false, kind: 'marketing' }, data: noService });
    const waiting = await tx.outboundMessage.updateMany({ where: { status: 'queued', byHand: false }, data: { byHand: true } });
    // The balance they ask for may be an old one.
    for (const orderId of new Set(holding.flatMap((m) => m.orderId ?? []))) await refreshOrderMessages(tx, tenantId, orderId, { actorId: null, now });
    return { unsent: unsent.count + offers.count, waiting: again.count + waiting.count };
  });
}
