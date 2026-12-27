/**
 * The emails Khayt sends (decisions 266 to 276): a code that confirms an account's address, and a
 * link to choose a new password. Who must confirm, how long a code lives, and how often codes and
 * links may be sent. Pure rules; src/server/auth/emails.ts applies them with the database's rows.
 */

import { safeNext } from './accounts';
import { SIGN_IN_CODE, type CodeSent, type CodeTries } from './signin';

export const EMAIL_CODE = {
  /** Digits in a code, as in a sign-in code. */
  length: SIGN_IN_CODE.length,
  /** A code works for 15 minutes: an email can take longer than a text. */
  ttlMinutes: 15,
  /** Wrong tries before a code is locked. */
  maxAttempts: 5,
  /** Wait before another code can be sent to the same account or address. */
  resendAfterSeconds: 60,
  /** Codes an hour, per account and per address they go to. */
  perHour: 5,
  /** Codes a day, per account and per address. */
  perDay: 10,
  /**
   * Wrong codes typed for one account in 24 hours. Then it gets no more codes, and none of its
   * codes is checked, until they are a day old: at most about 5,500 guesses a year against a
   * million possible codes.
   */
  wrongPerDay: 15,
  /** Codes asked for from one network address in an hour: a mobile network's address is many people's (decision 328). */
  perNetworkPerHour: 60,
  /** Codes an hour across Khayt: bounds what a flood of made-up accounts costs in emails, with room for an advertising campaign. */
  perHourAcrossKhayt: 600,
} as const;

export const EMAIL_CODE_TRIES: CodeTries = { maxAttempts: EMAIL_CODE.maxAttempts, wrongPerDay: EMAIL_CODE.wrongPerDay };

export const RESET_EMAIL = {
  /** Links an hour, and a day, per address typed on the forgot-password page (whether or not an account has it). */
  perHour: 3,
  perDay: 10,
  /** Requests from one network address in an hour. */
  perNetworkPerHour: 30,
  /** Requests an hour across Khayt, counted apart from the codes. */
  perHourAcrossKhayt: 300,
} as const;

/** When Khayt itself couldn't email the code, the account isn't asked for it for this long (decision 327). */
export const CONFIRM_LATER_HOURS = 24;

/**
 * Whether an account must confirm its email address before it uses Khayt (decision 267): only
 * while Khayt sends emails, and only an account with an address nobody has confirmed (by a
 * code, an emailed link, or Google). `emailConfirmAfter`: Khayt couldn't send the code, so the
 * account goes on without it until then.
 */
export function mustConfirmEmail(account: { email: string | null; emailVerifiedAt: Date | null; emailConfirmAfter: Date | null }, emailsOn: boolean, now: Date): boolean {
  return emailsOn && account.email !== null && account.emailVerifiedAt === null && !(account.emailConfirmAfter && account.emailConfirmAfter > now);
}

/** The confirmation page, keeping the invitation page the person was on its way to. */
export function confirmPath(next?: unknown): string {
  const page = safeNext(next);
  return page ? `/confirm?${new URLSearchParams({ next: page }).toString()}` : '/confirm';
}

const MINUTE_MS = 60_000;
const HOUR_MS = 60 * MINUTE_MS;
const DAY_MS = 24 * HOUR_MS;

/** Minutes until the oldest of the latest `max` times leaves the window; 0 while there are fewer. */
function waitMinutes(times: readonly number[], now: number, windowMs: number, max: number): number {
  const inWindow = times.filter((t) => now - t < windowMs).sort((a, b) => b - a);
  if (inWindow.length < max) return 0;
  return Math.max(1, Math.ceil((inWindow[max - 1]! + windowMs - now) / MINUTE_MS));
}

/**
 * Hours until codes (and the wrong codes typed for them) are under the day's limits again, as the
 * oldest turn a day old; 0 when they are.
 */
function hoursUntilUnder(sends: readonly CodeSent[], now: number, maxCodes: number, maxWrong: number): number {
  const day = sends.filter((s) => now - s.at.getTime() < DAY_MS).sort((a, b) => a.at.getTime() - b.at.getTime());
  let codes = day.length;
  let wrong = day.reduce((n, s) => n + s.wrong, 0);
  const under = () => codes < maxCodes && wrong < maxWrong;
  if (under()) return 0;
  for (const s of day) {
    codes--;
    wrong -= s.wrong;
    if (under()) return Math.max(1, Math.ceil((s.at.getTime() + DAY_MS - now) / HOUR_MS));
  }
  return 24;
}

export type EmailCodeDecision =
  | { ok: true }
  | { ok: false; reason: 'wait'; seconds: number }
  | { ok: false; reason: 'tooMany'; minutes: number }
  | { ok: false; reason: 'tooManyToday'; hours: number }
  | { ok: false; reason: 'busy' };

/**
 * Whether a code may be emailed now, given the account's codes of the last day (with the wrong
 * codes typed for each), the codes that went to the address in the last day (whichever account
 * asked), the codes asked for from this network address, and how many Khayt sent in the last hour.
 * The longest wait wins.
 */
export function emailCodeDecision(input: {
  now: Date;
  accountSends: readonly CodeSent[];
  addressSends: readonly Date[];
  networkSends: readonly Date[];
  sendsInHour: number;
}): EmailCodeDecision {
  const now = input.now.getTime();
  const account = input.accountSends.map((s) => s.at.getTime());
  const address = input.addressSends.map((d) => d.getTime());
  const network = input.networkSends.map((d) => d.getTime());

  const hours = Math.max(
    hoursUntilUnder(input.accountSends, now, EMAIL_CODE.perDay, EMAIL_CODE.wrongPerDay),
    hoursUntilUnder(
      input.addressSends.map((at) => ({ at, wrong: 0 })),
      now,
      EMAIL_CODE.perDay,
      Infinity,
    ),
  );
  if (hours > 0) return { ok: false, reason: 'tooManyToday', hours };

  // A minute between codes to one inbox; a corrected address doesn't wait for the code that went to the mistyped one.
  const last = Math.max(...address.filter((t) => t <= now), -Infinity);
  const waitMs = last + EMAIL_CODE.resendAfterSeconds * 1000 - now;
  if (waitMs > 0) return { ok: false, reason: 'wait', seconds: Math.ceil(waitMs / 1000) };

  const minutes = Math.max(
    waitMinutes(account, now, HOUR_MS, EMAIL_CODE.perHour),
    waitMinutes(address, now, HOUR_MS, EMAIL_CODE.perHour),
    waitMinutes(network, now, HOUR_MS, EMAIL_CODE.perNetworkPerHour),
  );
  if (minutes > 0) return { ok: false, reason: 'tooMany', minutes };
  if (input.sendsInHour >= EMAIL_CODE.perHourAcrossKhayt) return { ok: false, reason: 'busy' };
  return { ok: true };
}

export type ResetEmailDecision = { ok: true } | { ok: false; reason: 'tooMany'; minutes: number } | { ok: false; reason: 'busy' };

/**
 * Whether a link to choose a new password may be asked for now, given the requests for this
 * address in the last day, those from this network address in the last hour, and how many Khayt
 * had in the last hour. Every request counts, whether or not an account has the address.
 */
export function resetEmailDecision(input: { now: Date; addressRequests: readonly Date[]; networkRequests: readonly Date[]; requestsInHour: number }): ResetEmailDecision {
  const now = input.now.getTime();
  const address = input.addressRequests.map((d) => d.getTime());
  const minutes = Math.max(
    waitMinutes(address, now, HOUR_MS, RESET_EMAIL.perHour),
    waitMinutes(address, now, DAY_MS, RESET_EMAIL.perDay),
    waitMinutes(
      input.networkRequests.map((d) => d.getTime()),
      now,
      HOUR_MS,
      RESET_EMAIL.perNetworkPerHour,
    ),
  );
  if (minutes > 0) return { ok: false, reason: 'tooMany', minutes };
  if (input.requestsInHour >= RESET_EMAIL.perHourAcrossKhayt) return { ok: false, reason: 'busy' };
  return { ok: true };
}
