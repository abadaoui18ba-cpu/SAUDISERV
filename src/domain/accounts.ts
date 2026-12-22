/**
 * Accounts with an email address (the owner's request, December 2026: decisions 254 to 265): the
 * address, the password's rules, the limits on wrong passwords and new accounts, an invitation
 * link's life, where a sign-in may go next, and what Google's ID token must say. Pure rules;
 * src/server/auth applies them with the database's rows and the clock.
 */

import { formatSaudiMobile } from './phone';

/** How screens name an account: its email address, or else its number as people write it. */
export function accountName(account: { email: string | null; mobile: string | null }): string {
  return account.email ?? (account.mobile ? formatSaudiMobile(account.mobile) : '');
}

/** The longest address SMTP carries. */
export const EMAIL_MAX = 254;

/** The WHATWG form of an address (what `<input type=email>` accepts), with a dot in its domain. */
const EMAIL = /^[a-z0-9.!#$%&'*+/=?^_`{|}~-]{1,64}@[a-z0-9](?:[a-z0-9-]{0,61}[a-z0-9])?(?:\.[a-z0-9](?:[a-z0-9-]{0,61}[a-z0-9])?)+$/;

/** An email address as typed (spaces around it, any case), in the form kept: lowercase. Null when it isn't one. */
export function normalizeEmail(typed: unknown): string | null {
  if (typeof typed !== 'string') return null;
  const email = typed.trim().toLowerCase();
  if (email.length > EMAIL_MAX || !EMAIL.test(email)) return null;
  return email;
}

/** The mail services most people use, and the ways their names are most often mistyped. */
const MISSPELLED: Record<string, readonly string[]> = {
  'gmail.com': [
    'gmial.com', 'gmai.com', 'gmal.com', 'gmil.com', 'gamil.com', 'gmaill.com', 'gmaul.com', 'gmali.com', 'gnail.com', 'gemail.com', 'gimail.com', 'gmsil.com', 'gmqil.com', 'gmaik.com',
    'gmail.co', 'gmail.cm', 'gmail.om', 'gmail.cim', 'gmail.vom', 'gmail.coom', 'gmail.net',
  ],
  'hotmail.com': ['hotmial.com', 'hotmal.com', 'hotmai.com', 'hotmil.com', 'hotamil.com', 'hotmaill.com', 'homail.com', 'hotmali.com', 'hotnail.com', 'hormail.com', 'hotmail.co', 'hotmail.cm', 'hotmail.om', 'hotmail.net'],
  'outlook.com': ['outlok.com', 'outllok.com', 'outloo.com', 'outook.com', 'oulook.com', 'outlock.com', 'otlook.com', 'outlook.co', 'outlook.cm', 'outlook.om'],
  'yahoo.com': ['yaho.com', 'yahooo.com', 'yhaoo.com', 'yhoo.com', 'yahho.com', 'yaoo.com', 'yahoo.co', 'yahoo.cm', 'yahoo.om'],
  'icloud.com': ['iclod.com', 'icoud.com', 'iclould.com', 'iclud.com', 'icluod.com', 'icloude.com', 'icloud.co', 'icloud.cm', 'icloud.om'],
};
const RIGHT_DOMAIN = new Map(Object.entries(MISSPELLED).flatMap(([right, wrong]) => wrong.map((w) => [w, right] as const)));

/**
 * The address a person most likely meant, when its domain is a known misspelling of a big mail
 * service (`gmial.com`) or ends in one of ".com" (`.con`), where no one has a mailbox; or null. A
 * new account's code would never arrive there (decision 329).
 */
export function meantEmail(email: string): string | null {
  const at = email.lastIndexOf('@');
  const domain = email.slice(at + 1);
  const ending = domain.replace(/\.(con|cmo|ocm|comm|xom|vom|cpm)$/, '.com');
  const right = RIGHT_DOMAIN.get(ending) ?? (ending === domain ? null : ending);
  return right ? `${email.slice(0, at)}@${right}` : null;
}

export const PASSWORD = {
  /** Characters, after normalisation (NIST SP 800-63B: at least 8, and allow at least 64). */
  min: 8,
  max: 128,
} as const;

/**
 * The passwords people choose most, of 8 characters or more: lists of leaked passwords start with
 * these. Compared after normalisation and in lowercase.
 */
const COMMON = new Set([
  '12345678', '123456789', '1234567890', '0123456789', '87654321', '987654321', '9876543210', '11111111', '00000000', '12341234', '11223344',
  '12121212', '123123123', '147258369', '123654789', '741852963', '102030405', '1122334455', '1234512345', '159753159753', '20202020',
  'password', 'password1', 'password12', 'password123', 'passw0rd', 'p@ssw0rd', 'p@ssword', 'qwertyui', 'qwertyuiop', 'qwerty123', 'qwerty1234',
  '1q2w3e4r', '1q2w3e4r5t', 'q1w2e3r4', 'q1w2e3r4t5', '1qaz2wsx', 'qazwsxedc', 'zaq12wsx', 'asdfghjk', 'asdfghjkl', 'zxcvbnm1', 'abcd1234',
  'abc12345', 'abc123456', 'a1b2c3d4', '1234qwer', 'qwer1234', 'iloveyou', 'iloveyou1', 'princess', 'sunshine', 'football', 'baseball',
  'superman', 'trustno1', 'whatever', 'computer', 'starwars', 'letmein1', 'welcome1', 'welcome123', 'admin123', 'administrator', 'changeme',
  'khayt123', 'khayt1234', 'saudi123', 'saudiarabia', 'ksa12345', 'mohammed', 'muhammad', 'abdullah', 'alhamdulillah', 'bismillah',
]);

export type PasswordProblem = 'short' | 'long' | 'common' | 'email';

/**
 * What is wrong with a new password, if anything: too short or too long (counted in characters,
 * after Unicode normalisation), one of the most common, or the email address itself. Nothing else
 * is asked: no mix of letters and digits, no expiry (NIST SP 800-63B).
 */
export function passwordProblem(password: string, email: string | null): PasswordProblem | null {
  const normal = normalizePassword(password);
  const length = [...normal].length;
  if (length < PASSWORD.min) return 'short';
  if (length > PASSWORD.max) return 'long';
  const lower = normal.toLowerCase();
  if (COMMON.has(lower) || /^(.)\1*$/u.test(lower)) return 'common';
  if (email && (lower === email || lower === email.split('@')[0])) return 'email';
  return null;
}

/** The form a password is hashed in: the same characters typed on any keyboard give the same password. */
export function normalizePassword(password: string): string {
  return password.normalize('NFKC');
}

export const ACCOUNT_LIMITS = {
  /** Wrong passwords for one address in 15 minutes, then a wait. */
  passwordPerEmail: 5,
  passwordPerEmailMinutes: 15,
  /** Wrong passwords for one address in a day. */
  passwordPerEmailDay: 20,
  /**
   * Wrong passwords from one network address in an hour. One address can be a shop's Wi-Fi, or
   * hundreds of phones: mobile networks share theirs (decision 328).
   */
  passwordPerAddressHour: 60,
  /** New accounts from one network address in an hour. */
  signUpPerAddressHour: 30,
  /** New accounts across Khayt in an hour: bounds what a flood of made-up sign-ups can do, with room for an advertising campaign. */
  signUpPerHour: 300,
} as const;

const MINUTE_MS = 60_000;
const HOUR_MS = 60 * MINUTE_MS;
const DAY_MS = 24 * HOUR_MS;

/** The wait, in minutes, until the oldest of the latest `max` times leaves the window; 0 while fewer. */
function waitMinutes(times: readonly Date[], now: number, windowMs: number, max: number): number {
  const inWindow = times.map((t) => t.getTime()).filter((t) => now - t < windowMs).sort((a, b) => b - a);
  if (inWindow.length < max) return 0;
  const freesAt = inWindow[max - 1]! + windowMs;
  return Math.max(1, Math.ceil((freesAt - now) / MINUTE_MS));
}

export type TryDecision = { ok: true } | { ok: false; minutes: number };

/**
 * Whether a password may be tried now, given the wrong tries for this address (the last day's)
 * and from this network address (the last hour's). The longest wait wins.
 */
export function passwordTryDecision(input: { now: Date; emailTries: readonly Date[]; addressTries: readonly Date[] }): TryDecision {
  const now = input.now.getTime();
  const minutes = Math.max(
    waitMinutes(input.emailTries, now, ACCOUNT_LIMITS.passwordPerEmailMinutes * MINUTE_MS, ACCOUNT_LIMITS.passwordPerEmail),
    waitMinutes(input.emailTries, now, DAY_MS, ACCOUNT_LIMITS.passwordPerEmailDay),
    waitMinutes(input.addressTries, now, HOUR_MS, ACCOUNT_LIMITS.passwordPerAddressHour),
  );
  return minutes > 0 ? { ok: false, minutes } : { ok: true };
}

export type SignUpDecision = { ok: true } | { ok: false; reason: 'tooMany'; minutes: number } | { ok: false; reason: 'busy' };

/** Whether a new account may be made now, given this network address's in the last hour and how many Khayt had in it. */
export function signUpDecision(input: { now: Date; addressSignUps: readonly Date[]; signUpsInHour: number }): SignUpDecision {
  const minutes = waitMinutes(input.addressSignUps, input.now.getTime(), HOUR_MS, ACCOUNT_LIMITS.signUpPerAddressHour);
  if (minutes > 0) return { ok: false, reason: 'tooMany', minutes };
  if (input.signUpsInHour >= ACCOUNT_LIMITS.signUpPerHour) return { ok: false, reason: 'busy' };
  return { ok: true };
}

/** An invitation link works for this many days after it was made. */
export const INVITE_DAYS = 7;

/** Whether a link made then still works now. */
export function inviteOpen(madeAt: Date | null, now: Date): boolean {
  return madeAt !== null && now.getTime() - madeAt.getTime() < INVITE_DAYS * DAY_MS && madeAt.getTime() <= now.getTime() + MINUTE_MS;
}

/** When a link made then stops working. */
export function inviteEnds(madeAt: Date): Date {
  return new Date(madeAt.getTime() + INVITE_DAYS * DAY_MS);
}

/** An invitation link's address: /join/ and its token (43 base64url characters). */
const JOIN_PATH = /^\/join\/[A-Za-z0-9_-]{43}$/;

/** The page a new shop opens on (decision 300): the trial ticket, then the shop. */
export const WELCOME_PATH = '/welcome';

/**
 * Where a sign-in may go next, from the address or a form: only an invitation's page, which
 * sent the person to sign in, or the welcome page a new shop opens on once its owner's address is
 * confirmed. Anything else (another site, another page of the app) is ignored, so a link can't send
 * someone who signs in elsewhere.
 */
export function safeNext(value: unknown): string | null {
  return typeof value === 'string' && (JOIN_PATH.test(value) || value === WELCOME_PATH) ? value : null;
}

/** A password-reset link works for this long after Khayt's team made it. */
export const RESET_LINK_MINUTES = 60;

/** Who Google says signed in, once its ID token is checked. */
export interface GoogleIdentity {
  /** Google's own id for the person: it never changes, even when their address does */
  sub: string;
  /** Lowercase; only when Google says it is verified */
  email: string;
  name: string | null;
}

export type GoogleCheck = { ok: true; identity: GoogleIdentity } | { ok: false; reason: 'invalid' | 'unverified' };

/** Google's two ways of writing its own address in a token. */
const GOOGLE_ISSUERS = new Set(['https://accounts.google.com', 'accounts.google.com']);

/**
 * Checks the claims of an ID token received straight from Google's token endpoint over TLS
 * (OpenID Connect Core 3.1.3.7, which lets TLS stand for the signature then): issued by Google,
 * for this app, not expired, carrying the nonce this browser was given, and an email address
 * Google has verified.
 */
export function checkGoogleClaims(claims: unknown, expected: { clientId: string; nonce: string; now: Date }): GoogleCheck {
  if (typeof claims !== 'object' || claims === null) return { ok: false, reason: 'invalid' };
  const c = claims as Record<string, unknown>;
  const audience = Array.isArray(c.aud) ? c.aud : [c.aud];
  const now = Math.floor(expected.now.getTime() / 1000);
  if (typeof c.iss !== 'string' || !GOOGLE_ISSUERS.has(c.iss)) return { ok: false, reason: 'invalid' };
  if (!audience.includes(expected.clientId)) return { ok: false, reason: 'invalid' };
  if (Array.isArray(c.aud) && c.aud.length > 1 && c.azp !== expected.clientId) return { ok: false, reason: 'invalid' };
  // A minute's leeway for the clocks.
  if (typeof c.exp !== 'number' || c.exp + 60 < now) return { ok: false, reason: 'invalid' };
  if (typeof c.iat === 'number' && c.iat - 60 > now) return { ok: false, reason: 'invalid' };
  if (typeof c.nonce !== 'string' || c.nonce !== expected.nonce) return { ok: false, reason: 'invalid' };
  if (typeof c.sub !== 'string' || !/^[\w-]{1,255}$/.test(c.sub)) return { ok: false, reason: 'invalid' };
  const email = normalizeEmail(c.email);
  if (!email || c.email_verified !== true) return { ok: false, reason: 'unverified' };
  const name = typeof c.name === 'string' ? c.name.replace(/\s+/g, ' ').trim().slice(0, 80) || null : null;
  return { ok: true, identity: { sub: c.sub, email, name } };
}
