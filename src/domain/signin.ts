/**
 * Sign-in by SMS code: how long a code lives, how often one may be sent, how many tries it
 * allows. Pure rules; src/server/auth applies them with the database's clock and rows.
 */

export const SIGN_IN_CODE = {
  /** Digits in a code. */
  length: 6,
  /** A code expires 5 minutes after it is sent. */
  ttlSeconds: 5 * 60,
  /** Wrong tries before a code is locked. */
  maxAttempts: 5,
  /** Wait before another code can be sent to the same number. */
  resendAfterSeconds: 60,
  /** Codes per number per hour. */
  perMobilePerHour: 5,
  /** Codes per number per 24 hours. */
  perMobilePerDay: 10,
  /**
   * Wrong codes typed for one number in 24 hours. Then the number gets no more codes, and no
   * code of it is checked, until they are a day old: at most about 5,500 guesses a year
   * against a million possible codes.
   */
  wrongPerMobilePerDay: 15,
  /** Codes per network address per hour (shared shop Wi-Fi counts once). */
  perAddressPerHour: 30,
  /**
   * Codes per hour, across Khayt, to numbers that have never signed in: bounds what a flood of
   * made-up numbers costs in text messages. Numbers that have signed in before don't count and
   * are never stopped by it.
   */
  newNumbersPerHour: 200,
} as const;

const HOUR_MS = 60 * 60 * 1000;
const DAY_MS = 24 * HOUR_MS;

/** A code sent to a number, and the wrong codes typed against it. */
export interface CodeSent {
  at: Date;
  wrong: number;
}

export type CodeRequestDecision =
  | { ok: true }
  | { ok: false; reason: 'wait'; seconds: number }
  | { ok: false; reason: 'tooMany'; minutes: number }
  | { ok: false; reason: 'tooManyToday'; hours: number }
  | { ok: false; reason: 'busy' };

/** Wrong codes typed for a number in its codes of the last 24 hours. */
export function wrongToday(sends: readonly CodeSent[], now: Date): number {
  return sends.filter((s) => now.getTime() - s.at.getTime() < DAY_MS).reduce((n, s) => n + s.wrong, 0);
}

/** Hours until the number is under both daily limits again, as its oldest codes turn a day old; 0 when it is. */
function hoursUntilUnderDailyLimits(sends: readonly CodeSent[], now: number): number {
  const day = sends.filter((s) => now - s.at.getTime() < DAY_MS).sort((a, b) => a.at.getTime() - b.at.getTime());
  let codes = day.length;
  let wrong = day.reduce((n, s) => n + s.wrong, 0);
  const under = () => codes < SIGN_IN_CODE.perMobilePerDay && wrong < SIGN_IN_CODE.wrongPerMobilePerDay;
  if (under()) return 0;
  for (const s of day) {
    codes--;
    wrong -= s.wrong;
    if (under()) return Math.max(1, Math.ceil((s.at.getTime() + DAY_MS - now) / HOUR_MS));
  }
  return 24;
}

/**
 * Whether a code may be sent now, given the codes sent to this number in the last day (with
 * the wrong codes typed for each), when codes were sent from this network address, and, for a
 * number that has never signed in, how many codes went to such numbers in the last hour.
 */
export function codeRequestDecision(input: {
  now: Date;
  mobileSends: readonly CodeSent[];
  addressSends: readonly Date[];
  /** null for a number that has signed in before */
  newNumberSends: number | null;
}): CodeRequestDecision {
  const now = input.now.getTime();
  const inHour = (times: readonly number[]) => times.filter((t) => now - t < HOUR_MS);
  const mobile = inHour(input.mobileSends.map((s) => s.at.getTime()));
  const address = inHour(input.addressSends.map((d) => d.getTime()));

  // The longest wait first: a number stopped for the day isn't told to wait a minute.
  const hours = hoursUntilUnderDailyLimits(input.mobileSends, now);
  if (hours > 0) return { ok: false, reason: 'tooManyToday', hours };

  const last = Math.max(...mobile, -Infinity);
  const waitMs = last + SIGN_IN_CODE.resendAfterSeconds * 1000 - now;
  if (waitMs > 0) return { ok: false, reason: 'wait', seconds: Math.ceil(waitMs / 1000) };

  const minutesUntilSlot = (sends: number[]) => Math.max(1, Math.ceil((Math.min(...sends) + HOUR_MS - now) / 60_000));
  if (mobile.length >= SIGN_IN_CODE.perMobilePerHour) return { ok: false, reason: 'tooMany', minutes: minutesUntilSlot(mobile) };
  if (address.length >= SIGN_IN_CODE.perAddressPerHour) return { ok: false, reason: 'tooMany', minutes: minutesUntilSlot(address) };
  if (input.newNumberSends !== null && input.newNumberSends >= SIGN_IN_CODE.newNumbersPerHour) return { ok: false, reason: 'busy' };
  return { ok: true };
}

/** wrongTry: this try compared a wrong code, and counts against the code and the number. */
export type CodeCheck =
  | { ok: true }
  | { ok: false; reason: 'used' | 'expired' | 'locked'; wrongTry: boolean }
  | { ok: false; reason: 'wrong'; triesLeft: number; wrongTry: true };

/** Tries a code allows, and wrong codes a day for whoever it was sent to. */
export interface CodeTries {
  maxAttempts: number;
  wrongPerDay: number;
}

const SIGN_IN_TRIES: CodeTries = { maxAttempts: SIGN_IN_CODE.maxAttempts, wrongPerDay: SIGN_IN_CODE.wrongPerMobilePerDay };

/**
 * The outcome of typing a code against a sent one. `matches` is the constant-time comparison's
 * result; `wrongToday` counts the wrong codes typed for the number (or the account, for an
 * email's code: src/domain/email.ts) in the last 24 hours.
 */
export function checkCode(
  input: {
    now: Date;
    expiresAt: Date;
    attempts: number;
    consumed: boolean;
    matches: boolean;
    wrongToday: number;
  },
  tries: CodeTries = SIGN_IN_TRIES,
): CodeCheck {
  if (input.consumed) return { ok: false, reason: 'used', wrongTry: false };
  const leftToday = tries.wrongPerDay - input.wrongToday;
  if (input.attempts >= tries.maxAttempts || leftToday <= 0) return { ok: false, reason: 'locked', wrongTry: false };
  if (input.now.getTime() >= input.expiresAt.getTime()) return { ok: false, reason: 'expired', wrongTry: false };
  if (input.matches) return { ok: true };
  const triesLeft = Math.min(tries.maxAttempts - input.attempts, leftToday) - 1;
  return triesLeft > 0 ? { ok: false, reason: 'wrong', triesLeft, wrongTry: true } : { ok: false, reason: 'locked', wrongTry: true };
}

/** What the person typed, reduced to the code's digits (Arabic digits and spaces allowed). */
export function cleanCode(typed: string, toLatin: (s: string) => string): string | null {
  const digits = toLatin(typed).replace(/\s/g, '');
  return new RegExp(`^\\d{${SIGN_IN_CODE.length}}$`).test(digits) ? digits : null;
}
