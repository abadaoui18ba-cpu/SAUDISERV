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
  /** Codes per network address per hour (shared shop Wi-Fi counts once). */
  perAddressPerHour: 30,
} as const;

const HOUR_MS = 60 * 60 * 1000;

export type CodeRequestDecision =
  | { ok: true }
  | { ok: false; reason: 'wait'; seconds: number }
  | { ok: false; reason: 'tooMany'; minutes: number };

/**
 * Whether a code may be sent now, given when codes were sent in the last hour to this number
 * and from this network address.
 */
export function codeRequestDecision(input: { now: Date; mobileSends: readonly Date[]; addressSends: readonly Date[] }): CodeRequestDecision {
  const now = input.now.getTime();
  const inHour = (sends: readonly Date[]) => sends.map((d) => d.getTime()).filter((t) => now - t < HOUR_MS);
  const mobile = inHour(input.mobileSends);
  const address = inHour(input.addressSends);

  const last = Math.max(...mobile, -Infinity);
  const waitMs = last + SIGN_IN_CODE.resendAfterSeconds * 1000 - now;
  if (waitMs > 0) return { ok: false, reason: 'wait', seconds: Math.ceil(waitMs / 1000) };

  const minutesUntilSlot = (sends: number[]) => Math.max(1, Math.ceil((Math.min(...sends) + HOUR_MS - now) / 60_000));
  if (mobile.length >= SIGN_IN_CODE.perMobilePerHour) return { ok: false, reason: 'tooMany', minutes: minutesUntilSlot(mobile) };
  if (address.length >= SIGN_IN_CODE.perAddressPerHour) return { ok: false, reason: 'tooMany', minutes: minutesUntilSlot(address) };
  return { ok: true };
}

export type CodeCheck =
  | { ok: true }
  | { ok: false; reason: 'used' | 'expired' | 'locked' }
  | { ok: false; reason: 'wrong'; triesLeft: number };

/** The outcome of typing a code against a sent one. `matches` is the constant-time comparison's result. */
export function checkCode(input: {
  now: Date;
  expiresAt: Date;
  attempts: number;
  consumed: boolean;
  matches: boolean;
}): CodeCheck {
  if (input.consumed) return { ok: false, reason: 'used' };
  if (input.attempts >= SIGN_IN_CODE.maxAttempts) return { ok: false, reason: 'locked' };
  if (input.now.getTime() >= input.expiresAt.getTime()) return { ok: false, reason: 'expired' };
  if (input.matches) return { ok: true };
  const triesLeft = SIGN_IN_CODE.maxAttempts - input.attempts - 1;
  return triesLeft > 0 ? { ok: false, reason: 'wrong', triesLeft } : { ok: false, reason: 'locked' };
}

/** What the person typed, reduced to the code's digits (Arabic digits and spaces allowed). */
export function cleanCode(typed: string, toLatin: (s: string) => string): string | null {
  const digits = toLatin(typed).replace(/\s/g, '');
  return new RegExp(`^\\d{${SIGN_IN_CODE.length}}$`).test(digits) ? digits : null;
}
