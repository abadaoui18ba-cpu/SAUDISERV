import 'server-only';
import type { MessageStatus } from '@/domain/messages';
import { db } from './db';
import { env } from './env';
import { messageProvider } from './provider';

/**
 * Text messages that aren't a shop's customer messages: sign-in codes and team invitations. They
 * go at once, through the provider adapter (src/server/provider.ts), and never appear in a shop's
 * outbox. Customer messages go through the queue (src/server/messages.ts).
 */
export interface SmsMessage {
  /** E.164 */
  to: string;
  body: string;
}

export interface SmsProvider {
  send(message: SmsMessage): Promise<void>;
}

/** Throws when the message could not be sent. */
export function smsProvider(): SmsProvider {
  const provider = messageProvider();
  return {
    async send({ to, body }) {
      const sent = await provider.send({ to, channel: 'sms', body });
      if (!sent.ok) throw new Error(`SMS not sent (${provider.name}): ${sent.error}`);
    },
  };
}

/**
 * Whether /dev/outbox may be shown: only with the development adapter, and on a production
 * build only with the DEV_OUTBOX_KEY (a test deployment before a provider is chosen).
 */
export function devOutboxOpen(key: string | null | undefined): boolean {
  const e = env();
  if (e.SMS_DRIVER !== 'dev') return false;
  if (e.NODE_ENV !== 'production') return true;
  return !!e.DEV_OUTBOX_KEY && key === e.DEV_OUTBOX_KEY;
}

/** The latest messages of the development outbox, newest first. */
export async function devOutbox(limit = 50) {
  return db().devOutboxMessage.findMany({ orderBy: { createdAt: 'desc' }, take: limit });
}

/**
 * Where the shop's message behind each development outbox row stands (none for sign-in codes and
 * invitations), so the page can report it delivered or not, as a provider would. Read across
 * shops by the provider's id (policy message_by_provider_ref), one row at a time.
 */
export async function devOutboxStatuses(ids: string[]): Promise<Map<string, MessageStatus>> {
  return db().$transaction(async (tx) => {
    const found = new Map<string, MessageStatus>();
    for (const id of ids) {
      await tx.$executeRaw`SELECT set_config('app.provider_ref', ${`dev:${id}`}, true)`;
      const m = await tx.outboundMessage.findFirst({ where: { provider: 'dev', providerRef: id }, select: { status: true } });
      if (m) found.set(id, m.status);
    }
    return found;
  });
}
