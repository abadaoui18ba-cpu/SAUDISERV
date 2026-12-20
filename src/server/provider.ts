import 'server-only';
import { db } from './db';
import { env } from './env';

/**
 * Text messages and WhatsApp through a provider adapter (brief section 8). Until the owner
 * chooses a provider, the development adapter keeps each message in the dev_outbox table, shown
 * on /dev/outbox, where its delivery can be reported by hand.
 */
export type ProviderChannel = 'sms' | 'whatsapp';

export interface OutgoingText {
  /** E.164 */
  to: string;
  channel: ProviderChannel;
  body: string;
}

export type SendOutcome =
  /** ref: the provider's id for the message, which its delivery reports name */
  | { ok: true; ref: string }
  /** retry: a passing problem (the network, a rate limit) that may not happen again */
  | { ok: false; error: string; retry: boolean };

export interface MessageProvider {
  /** Kept with each message beside its ref */
  readonly name: string;
  send(text: OutgoingText): Promise<SendOutcome>;
}

const devProvider: MessageProvider = {
  name: 'dev',
  async send({ to, channel, body }) {
    const row = await db().devOutboxMessage.create({ data: { to, channel, body }, select: { id: true } });
    return { ok: true, ref: row.id };
  },
};

/** The provider this deployment is set up for (SMS_DRIVER). */
export function messageProvider(): MessageProvider {
  switch (env().SMS_DRIVER) {
    case 'dev':
      return devProvider;
  }
}

/** A shop's provider. The demo shop's customers are invented: its messages never leave the development outbox. */
export function providerFor(shop: { isDemo: boolean }): MessageProvider {
  return shop.isDemo ? devProvider : messageProvider();
}
