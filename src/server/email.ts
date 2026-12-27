import 'server-only';
import { db } from './db';
import { env, type Env } from './env';
import { beat } from './health';

/*
 * Khayt's own emails (decision 266): a code that confirms an account's address, and a link to
 * choose a new password. They go at once, while the person waits, through the driver that
 * EMAIL_DRIVER names: the development outbox, or Resend. A shop's messages to its customers never
 * go by email. What each email says is in src/server/email-templates.ts.
 */

export interface OutgoingEmail {
  /** Lowercase */
  to: string;
  subject: string;
  html: string;
  text: string;
  /** Where an answer to it goes: the contact typed in the console, when there is one */
  replyTo?: string | null;
}

export type EmailOutcome =
  /** ref: the provider's id for the email */
  | { ok: true; ref: string }
  /**
   * retry: a passing problem (the network, a rate limit, the provider's own) that may not happen
   * again. badAddress: the provider refuses this address, whatever Khayt does.
   */
  | { ok: false; error: string; retry: boolean; badAddress?: true };

export interface EmailDriver {
  readonly name: string;
  /** `key` names this email: the same key twice sends it once (a request tried again). */
  send(email: OutgoingEmail, key: string): Promise<EmailOutcome>;
}

/** Whether Khayt sends emails at all. Then an address must be confirmed before its account is used (decision 267). */
export function emailsOn(e: Pick<Env, 'EMAIL_DRIVER'> = env()): boolean {
  return e.EMAIL_DRIVER !== undefined;
}

/** Keeps each email in the development outbox (/dev/outbox), with its text version. */
const devDriver: EmailDriver = {
  name: 'dev',
  async send({ to, subject, text }) {
    const row = await db().devOutboxMessage.create({ data: { to, channel: 'email', subject, body: text }, select: { id: true } });
    return { ok: true, ref: row.id };
  },
};

export const RESEND_URL = 'https://api.resend.com/emails';
/** The longest a person waits for the provider. */
const TIMEOUT_MS = 10_000;

/**
 * Resend's HTTP API (decision 274): one POST per email, with an idempotency key, which Resend
 * remembers for a day. `fetcher` stands in for the network in tests.
 */
export function resendDriver(settings: { apiKey: string; from: string; replyTo?: string }, fetcher: typeof fetch = fetch): EmailDriver {
  return {
    name: 'resend',
    async send(email, key) {
      const replyTo = email.replyTo ?? settings.replyTo;
      let response: Response;
      try {
        response = await fetcher(RESEND_URL, {
          method: 'POST',
          headers: {
            Authorization: `Bearer ${settings.apiKey}`,
            'Content-Type': 'application/json',
            'Idempotency-Key': key,
            'User-Agent': 'khayt',
          },
          body: JSON.stringify({
            from: settings.from,
            to: [email.to],
            subject: email.subject,
            html: email.html,
            text: email.text,
            ...(replyTo ? { reply_to: replyTo } : {}),
          }),
          signal: AbortSignal.timeout(TIMEOUT_MS),
        });
      } catch (err) {
        return { ok: false, error: `no answer (${err instanceof Error ? err.name : 'error'})`, retry: true };
      }
      const body = (await response.json().catch(() => null)) as { id?: unknown; name?: unknown; message?: unknown } | null;
      if (response.ok && typeof body?.id === 'string') return { ok: true, ref: body.id };
      const name = typeof body?.name === 'string' ? body.name : 'error';
      const message = typeof body?.message === 'string' ? `: ${body.message.slice(0, 200)}` : '';
      // 429: a rate limit or a quota; 5xx: Resend's own trouble. Anything else needs a change of settings.
      const error = `${response.status} ${name}${message}`;
      // 422 with nothing wrong in what Khayt's own settings fill in: the address people typed.
      if (response.status === 422 && /`?\bto\b`? field|recipient/i.test(message)) return { ok: false, error, retry: false, badAddress: true };
      return { ok: false, error, retry: response.status === 429 || response.status >= 500 };
    },
  };
}

/** The driver this deployment sends with; null when Khayt sends no emails. */
export function emailDriver(e: Env = env()): EmailDriver | null {
  switch (e.EMAIL_DRIVER) {
    case 'dev':
      return devDriver;
    case 'resend':
      // The settings' own check makes sure both are set with this driver.
      return resendDriver({ apiKey: e.RESEND_API_KEY ?? '', from: e.EMAIL_FROM ?? '', replyTo: e.SUPPORT_EMAIL });
    case undefined:
      return null;
  }
}

/** The company that delivers Khayt's emails, for the privacy notice; none while they stay in the outbox. */
export function emailProviderName(e: Pick<Env, 'EMAIL_DRIVER'> = env()): 'Resend' | null {
  return e.EMAIL_DRIVER === 'resend' ? 'Resend' : null;
}

const RETRY_AFTER_MS = 1000;

/**
 * Sends one email, trying once more a second later when the provider's answer says it may help
 * (the same key, so it can't arrive twice). For Khayt's team, logs a failure, without the email, and
 * notes how it went, so that the console says when emails stop going out (decision 375).
 */
export async function sendEmail(email: OutgoingEmail, key: string, driver: EmailDriver | null = emailDriver()): Promise<EmailOutcome> {
  if (!driver) return { ok: false, error: 'emails are off (EMAIL_DRIVER is unset)', retry: false };
  let outcome = await driver.send(email, key);
  if (!outcome.ok && outcome.retry) {
    await new Promise((resolve) => setTimeout(resolve, RETRY_AFTER_MS));
    outcome = await driver.send(email, key);
  }
  if (!outcome.ok) console.error(`[email] not sent through ${driver.name} (${key}): ${outcome.error}`);
  // An address that nobody could write to says nothing about Khayt's emails.
  if (outcome.ok || !outcome.badAddress) {
    await beat(outcome.ok ? 'emailSent' : 'emailFailed').catch((err: unknown) => console.error('[email] how it went could not be noted:', err));
  }
  return outcome;
}

