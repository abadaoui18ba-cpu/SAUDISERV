import 'server-only';
import { db } from './db';
import { env } from './env';

/**
 * Text messages and WhatsApp through a provider adapter (brief section 8). Until the owner
 * chooses a provider, real shops send their messages themselves, from their own WhatsApp
 * (SMS_DRIVER=hand, decision 342). In development and in the demo shop, the development adapter
 * keeps each message in the dev_outbox table, shown on /dev/outbox, where its delivery can be
 * reported by hand.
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

/** The provider this deployment is set up for (SMS_DRIVER); none while shops send their messages themselves. */
export function messageProvider(): MessageProvider | null {
  switch (env().SMS_DRIVER) {
    case 'dev':
      return devProvider;
    case 'hand':
      return null;
  }
}

/** A shop's provider, or none. The demo shop's customers are invented: its messages never leave the development outbox. */
export function providerFor(shop: { isDemo: boolean }): MessageProvider | null {
  return shop.isDemo ? devProvider : messageProvider();
}

/** Whether the shop sends its messages itself, there being no provider to send them (decision 342). */
export const sendsByHand = (shop: { isDemo: boolean }) => providerFor(shop) === null;

/** Whether a text can reach a phone on its own: without a provider, nobody signs in with a texted code. */
export const textsOn = () => messageProvider() !== null;
