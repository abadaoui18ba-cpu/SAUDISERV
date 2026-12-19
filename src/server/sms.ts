import 'server-only';
import { db } from './db';
import { env } from './env';

/**
 * SMS through a provider adapter (brief section 8). Until the owner chooses a provider, the
 * development adapter keeps each message in the dev_outbox table, shown on /dev/outbox.
 */
export interface SmsMessage {
  /** E.164 */
  to: string;
  body: string;
}

export interface SmsProvider {
  send(message: SmsMessage): Promise<void>;
}

const devProvider: SmsProvider = {
  async send({ to, body }) {
    await db().devOutboxMessage.create({ data: { to, body } });
  },
};

export function smsProvider(): SmsProvider {
  switch (env().SMS_DRIVER) {
    case 'dev':
      return devProvider;
  }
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
