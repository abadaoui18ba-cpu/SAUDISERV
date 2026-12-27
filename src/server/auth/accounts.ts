import 'server-only';
import { createHmac, timingSafeEqual } from 'node:crypto';
import { passwordTryDecision, RESET_LINK_MINUTES, signUpDecision, type GoogleIdentity, type SignUpDecision } from '@/domain/accounts';
import { Prisma } from '@/generated/prisma/client';
import { db } from '../db';
import { env } from '../env';
import { isUuid } from '../ids';
import { LOCK } from '../locks';
import { keyedHash } from './crypto';
import { hashPassword, verifyNothing, verifyPassword } from './passwords';

/*
 * Accounts with an email address (decisions 254 to 265, 267 to 269, 275): making one with a
 * password, signing in with it under the limits of src/domain/accounts.ts, changing or adding a
 * password, correcting an address not yet confirmed, Google's accounts, and the links that set a
 * new password (made by Khayt's team, or emailed). The users table is global: only the auth
 * module reads it.
 */

const HOUR_MS = 60 * 60 * 1000;
const DAY_MS = 24 * HOUR_MS;

export const emailHashOf = (email: string) => keyedHash('email', email);
export const addressHashOf = (address: string | null) => (address ? keyedHash('address', address) : null);

function isUniqueViolation(err: unknown): boolean {
  return err instanceof Prisma.PrismaClientKnownRequestError && err.code === 'P2002';
}

/** The person's own account, for My account. */
export interface AccountDetails {
  name: string | null;
  email: string | null;
  mobile: string | null;
  hasPassword: boolean;
  google: boolean;
}

export async function accountDetails(userId: string): Promise<AccountDetails> {
  const user = await db().user.findUniqueOrThrow({ where: { id: userId }, select: { name: true, email: true, mobile: true, passwordHash: true, googleSub: true } });
  return { name: user.name, email: user.email, mobile: user.mobile, hasPassword: user.passwordHash !== null, google: user.googleSub !== null };
}

/**
 * Whether Khayt's team turned the account off (decision 282). Asked once the person has proved who
 * they are, so that only they learn it: such an account can't sign in by any way.
 */
export async function accountIsOff(userId: string): Promise<boolean> {
  const user = await db().user.findUnique({ where: { id: userId }, select: { disabledAt: true } });
  return Boolean(user?.disabledAt);
}

/** How the team page names a person's account: its email address, or its number. */
export async function accountLabels(userIds: readonly string[]): Promise<Map<string, { email: string | null; mobile: string | null }>> {
  const ids = userIds.filter(isUuid);
  if (!ids.length) return new Map();
  const users = await db().user.findMany({ where: { id: { in: ids } }, select: { id: true, email: true, mobile: true } });
  return new Map(users.map((u) => [u.id, { email: u.email, mobile: u.mobile }]));
}

export type NewAccountResult =
  | { ok: true; userId: string }
  | { ok: false; reason: 'emailTaken' | 'busy' }
  | { ok: false; reason: 'tooMany'; minutes: number };

/** Whether a new account may be made from this network address now, by the counted ones. */
async function signUpAllowance(tx: Pick<Prisma.TransactionClient, 'authAttempt'>, addressHash: string | null, now: Date): Promise<SignUpDecision> {
  const since = new Date(now.getTime() - HOUR_MS);
  const addressSignUps = addressHash
    ? await tx.authAttempt.findMany({ where: { kind: 'sign_up', addressHash, createdAt: { gt: since } }, select: { createdAt: true } })
    : [];
  const signUpsInHour = await tx.authAttempt.count({ where: { kind: 'sign_up', createdAt: { gt: since } } });
  const decision = signUpDecision({ now, addressSignUps: addressSignUps.map((r) => r.createdAt), signUpsInHour });
  if (!decision.ok && decision.reason === 'busy') console.warn(`[sign-up] ${signUpsInHour} new accounts in the last hour: no more until it slows down`);
  return decision;
}

/**
 * Counts a new account, or a new address for one, within the limits (src/domain/accounts.ts). One
 * at a time across Khayt, so every one counts; also when the address turns out to be taken: asking
 * which addresses have an account is limited like signing up.
 */
async function countSignUp(tx: Prisma.TransactionClient, addressHash: string | null): Promise<SignUpDecision> {
  await tx.$executeRaw`SELECT pg_advisory_xact_lock(${LOCK.newAccount}::int, 0)`;
  const decision = await signUpAllowance(tx, addressHash, new Date());
  if (decision.ok) await tx.authAttempt.create({ data: { kind: 'sign_up', addressHash } });
  return decision;
}

/** A new account with an email address and a password, within the limits on new accounts. */
export async function createPasswordAccount(input: { name: string; email: string; password: string; address: string | null }): Promise<NewAccountResult> {
  const addressHash = addressHashOf(input.address);
  // Refused before the slow work on the password, then counted under a lock once that is done.
  const early = await signUpAllowance(db(), addressHash, new Date());
  if (!early.ok) return early;
  const passwordHash = await hashPassword(input.password);
  try {
    return await db().$transaction(async (tx): Promise<NewAccountResult> => {
      const decision = await countSignUp(tx, addressHash);
      if (!decision.ok) return decision;
      const now = new Date();
      if (await tx.user.findUnique({ where: { email: input.email }, select: { id: true } })) return { ok: false, reason: 'emailTaken' };
      const user = await tx.user.create({ data: { email: input.email, name: input.name, passwordHash, lastSignInAt: now }, select: { id: true } });
      return { ok: true, userId: user.id };
    });
  } catch (err) {
    if (isUniqueViolation(err)) return { ok: false, reason: 'emailTaken' };
    throw err;
  }
}

type TryStart = { ok: true; id: string } | { ok: false; minutes: number };

/**
 * Counts a password try against the email address and the network address before the password
 * is checked: tries sent at once can't pass the limits together, and the slow check runs
 * outside the locks. A right password then removes it (with the address's other wrong ones).
 */
async function startTry(emailHash: string, addressHash: string | null): Promise<TryStart> {
  return db().$transaction(async (tx): Promise<TryStart> => {
    if (addressHash) await tx.$executeRaw`SELECT pg_advisory_xact_lock(${LOCK.passwordAddress}::int, hashtext(${addressHash}))`;
    await tx.$executeRaw`SELECT pg_advisory_xact_lock(${LOCK.passwordEmail}::int, hashtext(${emailHash}))`;
    const now = new Date();
    const emailTries = await tx.authAttempt.findMany({
      where: { kind: 'password', emailHash, createdAt: { gt: new Date(now.getTime() - DAY_MS) } },
      select: { createdAt: true },
    });
    const addressTries = addressHash
      ? await tx.authAttempt.findMany({ where: { kind: 'password', addressHash, createdAt: { gt: new Date(now.getTime() - HOUR_MS) } }, select: { createdAt: true } })
      : [];
    const decision = passwordTryDecision({ now, emailTries: emailTries.map((r) => r.createdAt), addressTries: addressTries.map((r) => r.createdAt) });
    if (!decision.ok) return decision;
    const attempt = await tx.authAttempt.create({ data: { kind: 'password', emailHash, addressHash }, select: { id: true } });
    return { ok: true, id: attempt.id };
  });
}

/** The address's password was right: its wrong tries are forgotten. */
async function clearTries(emailHash: string): Promise<void> {
  await db().authAttempt.deleteMany({ where: { kind: 'password', emailHash } });
}

export type PasswordSignIn = { ok: true; userId: string } | { ok: false; reason: 'wrong' } | { ok: false; reason: 'tooMany'; minutes: number };

/**
 * Signs in with an email address and a password. An address without an account, or an account
 * without a password, is refused like a wrong password, after the same work.
 */
export async function signInWithPassword(input: { email: string; password: string; address: string | null }): Promise<PasswordSignIn> {
  const emailHash = emailHashOf(input.email);
  const tried = await startTry(emailHash, addressHashOf(input.address));
  if (!tried.ok) return { ok: false, reason: 'tooMany', minutes: tried.minutes };

  const user = await db().user.findUnique({ where: { email: input.email }, select: { id: true, passwordHash: true } });
  const right = user?.passwordHash ? await verifyPassword(input.password, user.passwordHash) : await verifyNothing(input.password);
  if (!user || !right) return { ok: false, reason: 'wrong' };

  await clearTries(emailHash);
  await db().user.update({ where: { id: user.id }, data: { lastSignInAt: new Date() } });
  return { ok: true, userId: user.id };
}

/** A first password or a new email address needs a sign-in this recent. */
export const FRESH_MINUTES = 15;

export function isFresh(signedInAt: Date, now: Date = new Date()): boolean {
  return now.getTime() - signedInAt.getTime() < FRESH_MINUTES * 60_000;
}

interface SignedIn {
  /** The session that stays signed in */
  id: string;
  userId: string;
  signedInAt: Date;
}

export type PasswordChange =
  | { ok: true; signedOut: number }
  | { ok: false; reason: 'wrong' | 'notFresh' | 'emailTaken' | 'hasPassword' | 'hasEmail' | 'noPassword' }
  | { ok: false; reason: 'tooMany'; minutes: number };

/** Sets the account's password and signs out every other browser and device. */
async function setPassword(session: SignedIn, passwordHash: string, data: { email?: string } = {}): Promise<number> {
  return db().$transaction(async (tx) => {
    await tx.user.update({ where: { id: session.userId }, data: { passwordHash, ...data } });
    return (await tx.session.deleteMany({ where: { userId: session.userId, id: { not: session.id } } })).count;
  });
}

/** A new password, given the current one (counted as a try, like a sign-in). */
export async function changePassword(session: SignedIn, input: { current: string; next: string; address: string | null }): Promise<PasswordChange> {
  const user = await db().user.findUniqueOrThrow({ where: { id: session.userId }, select: { email: true, passwordHash: true } });
  if (!user.passwordHash || !user.email) return { ok: false, reason: 'noPassword' };
  const emailHash = emailHashOf(user.email);
  const tried = await startTry(emailHash, addressHashOf(input.address));
  if (!tried.ok) return { ok: false, reason: 'tooMany', minutes: tried.minutes };
  if (!(await verifyPassword(input.current, user.passwordHash))) return { ok: false, reason: 'wrong' };
  await clearTries(emailHash);
  return { ok: true, signedOut: await setPassword(session, await hashPassword(input.next)) };
}

/** A first password, for an account with an email address and none yet (made with Google, or by Khayt's team). */
export async function choosePassword(session: SignedIn, next: string): Promise<PasswordChange> {
  if (!isFresh(session.signedInAt)) return { ok: false, reason: 'notFresh' };
  const user = await db().user.findUniqueOrThrow({ where: { id: session.userId }, select: { email: true, passwordHash: true } });
  if (user.passwordHash) return { ok: false, reason: 'hasPassword' };
  if (!user.email) return { ok: false, reason: 'noPassword' };
  return { ok: true, signedOut: await setPassword(session, await hashPassword(next)) };
}

/** An email address and a password for an account made with a mobile number, so it can sign in without a code. */
export async function addEmailAndPassword(session: SignedIn, input: { email: string; password: string }): Promise<PasswordChange> {
  if (!isFresh(session.signedInAt)) return { ok: false, reason: 'notFresh' };
  const user = await db().user.findUniqueOrThrow({ where: { id: session.userId }, select: { email: true } });
  if (user.email) return { ok: false, reason: 'hasEmail' };
  if (await db().user.findUnique({ where: { email: input.email }, select: { id: true } })) return { ok: false, reason: 'emailTaken' };
  try {
    return { ok: true, signedOut: await setPassword(session, await hashPassword(input.password), { email: input.email }) };
  } catch (err) {
    if (isUniqueViolation(err)) return { ok: false, reason: 'emailTaken' };
    throw err;
  }
}

export type AddressChange =
  | { ok: true }
  | { ok: false; reason: 'wrong' | 'same' | 'emailTaken' | 'confirmed' | 'noPassword' }
  /** Wrong passwords, or addresses tried, from this network address or for this account */
  | { ok: false; reason: 'tooMany' | 'tooManyAddresses'; minutes: number };

/**
 * Corrects the address of an account that hasn't confirmed it yet (decision 267), given the
 * account's password (counted as a try, like a sign-in), so a browser left signed in can't move
 * the account to another inbox. The codes sent to the old address stop working.
 */
export async function changeAddressToConfirm(userId: string, input: { email: string; password: string; address: string | null }): Promise<AddressChange> {
  const user = await db().user.findUniqueOrThrow({ where: { id: userId }, select: { email: true, passwordHash: true, emailVerifiedAt: true } });
  if (!user.email || user.emailVerifiedAt) return { ok: false, reason: 'confirmed' };
  if (input.email === user.email) return { ok: false, reason: 'same' };
  if (!user.passwordHash) return { ok: false, reason: 'noPassword' };
  const emailHash = emailHashOf(user.email);
  const tried = await startTry(emailHash, addressHashOf(input.address));
  if (!tried.ok) return { ok: false, reason: 'tooMany', minutes: tried.minutes };
  if (!(await verifyPassword(input.password, user.passwordHash))) return { ok: false, reason: 'wrong' };
  await clearTries(emailHash);
  try {
    return await db().$transaction(async (tx): Promise<AddressChange> => {
      const counted = await countSignUp(tx, addressHashOf(input.address));
      if (!counted.ok) return { ok: false, reason: 'tooManyAddresses', minutes: counted.reason === 'tooMany' ? counted.minutes : 60 };
      if (await tx.user.findUnique({ where: { email: input.email }, select: { id: true } })) return { ok: false, reason: 'emailTaken' };
      const changed = await tx.user.updateMany({ where: { id: userId, email: user.email, emailVerifiedAt: null }, data: { email: input.email } });
      if (changed.count !== 1) return { ok: false, reason: 'confirmed' };
      await tx.emailCode.updateMany({ where: { userId, consumedAt: null, expiresAt: { gt: new Date() } }, data: { expiresAt: new Date() } });
      return { ok: true };
    });
  } catch (err) {
    if (isUniqueViolation(err)) return { ok: false, reason: 'emailTaken' };
    throw err;
  }
}

export type GoogleSignIn = { ok: true; userId: string; created: boolean } | { ok: false; reason: 'emailTaken' };

/**
 * Signs in with what Google said (its claims checked by src/domain/accounts.ts): the account with
 * Google's id for the person, the account whose confirmed address it is (linked to Google from
 * then on, decision 269), or a new one with the address Google verified. An address used by an
 * account that hasn't confirmed it, or that is linked to another Google account, is refused
 * (decision 258): that account signs in with its password.
 */
export async function signInWithGoogle(identity: GoogleIdentity): Promise<GoogleSignIn> {
  try {
    return await db().$transaction(async (tx): Promise<GoogleSignIn> => {
      await tx.$executeRaw`SELECT pg_advisory_xact_lock(${LOCK.passwordEmail}::int, hashtext(${emailHashOf(identity.email)}))`;
      const now = new Date();
      const known = await tx.user.findUnique({ where: { googleSub: identity.sub }, select: { id: true, name: true } });
      if (known) {
        await tx.user.update({ where: { id: known.id }, data: { lastSignInAt: now, ...(known.name ? {} : { name: identity.name }) } });
        return { ok: true, userId: known.id, created: false };
      }
      const holder = await tx.user.findUnique({ where: { email: identity.email }, select: { id: true, name: true, googleSub: true, emailVerifiedAt: true } });
      if (holder) {
        if (holder.googleSub || !holder.emailVerifiedAt) return { ok: false, reason: 'emailTaken' };
        await tx.user.update({ where: { id: holder.id }, data: { googleSub: identity.sub, lastSignInAt: now, ...(holder.name ? {} : { name: identity.name }) } });
        return { ok: true, userId: holder.id, created: false };
      }
      const user = await tx.user.create({
        data: { email: identity.email, name: identity.name, googleSub: identity.sub, emailVerifiedAt: now, lastSignInAt: now },
        select: { id: true },
      });
      return { ok: true, userId: user.id, created: true };
    });
  } catch (err) {
    if (isUniqueViolation(err)) return { ok: false, reason: 'emailTaken' };
    throw err;
  }
}

/*
 * Links to set a new password (decisions 265 and 275), made by Khayt's team (`pnpm account
 * reset-link`, `pnpm admin add <email>`) or emailed by Khayt from the forgot-password page: the
 * account's id, when the link ends, who made it, and an HMAC over these and the account's current
 * password hash and address, in one base64url word. Setting a password changes the hash, which
 * spends the link; changing the address voids it too. Only an emailed link confirms the address:
 * only its inbox had the link.
 */

/** Who made a link: Khayt's team, or Khayt by email. */
export type ResetKind = 'team' | 'email';
const KIND_BYTE: Record<ResetKind, number> = { team: 0, email: 1 };
const RESET_BYTES = 16 + 4 + 1 + 32;

interface ResetFor {
  id: string;
  passwordHash: string | null;
  email: string | null;
}

function resetMac(user: ResetFor, endsAt: number, kind: ResetKind): Buffer {
  return createHmac('sha256', env().AUTH_SECRET)
    .update(`password-reset\u0000${kind}\u0000${user.id}\u0000${endsAt}\u0000${user.passwordHash ?? ''}\u0000${user.email ?? ''}`)
    .digest();
}

/** The token of a link that works until `endsAt` (whole seconds). */
export function resetToken(user: ResetFor, endsAt: Date, kind: ResetKind = 'team'): string {
  const seconds = Math.floor(endsAt.getTime() / 1000);
  const ends = Buffer.alloc(4);
  ends.writeUInt32BE(seconds);
  return Buffer.concat([Buffer.from(user.id.replace(/-/g, ''), 'hex'), ends, Buffer.from([KIND_BYTE[kind]]), resetMac(user, seconds, kind)]).toString('base64url');
}

/** A link's address, for an account read with its id, password hash and address. */
export function resetUrl(user: ResetFor, kind: ResetKind, now: Date = new Date()): { url: string; endsAt: Date } {
  const endsAt = new Date(now.getTime() + RESET_LINK_MINUTES * 60_000);
  return { url: new URL(`/password/${resetToken(user, endsAt, kind)}`, env().APP_URL).toString(), endsAt };
}

/** The address of a new link from Khayt's team for the account with this email address, or null when there is none. */
export async function resetLinkFor(email: string, now: Date = new Date()): Promise<{ url: string; endsAt: Date } | null> {
  const user = await db().user.findUnique({ where: { email }, select: { id: true, passwordHash: true, email: true } });
  return user ? resetUrl(user, 'team', now) : null;
}

export type GivenEmail = { ok: true; url: string; endsAt: Date } | { ok: false; reason: 'none' | 'hasEmail' | 'emailTaken' };

/**
 * An email address for an account made with a mobile number, given by Khayt's team (decision 345),
 * and a link to choose its password: it can't sign in with a texted code while no provider sends texts.
 */
export async function giveEmail(mobile: string, email: string, now: Date = new Date()): Promise<GivenEmail> {
  const user = await db().user.findUnique({ where: { mobile }, select: { id: true, passwordHash: true, email: true } });
  if (!user) return { ok: false, reason: 'none' };
  if (user.email) return { ok: false, reason: 'hasEmail' };
  try {
    const given = await db().user.updateMany({ where: { id: user.id, email: null }, data: { email } });
    if (given.count !== 1) return { ok: false, reason: 'hasEmail' };
  } catch (err) {
    if (isUniqueViolation(err)) return { ok: false, reason: 'emailTaken' };
    throw err;
  }
  return { ok: true, ...resetUrl({ ...user, email }, 'team', now) };
}

function readResetToken(token: string): { userId: string; endsAt: number; kind: ResetKind; mac: Buffer } | null {
  if (!/^[A-Za-z0-9_-]{60,80}$/.test(token)) return null;
  const bytes = Buffer.from(token, 'base64url');
  if (bytes.length !== RESET_BYTES) return null;
  const hex = bytes.subarray(0, 16).toString('hex');
  const userId = `${hex.slice(0, 8)}-${hex.slice(8, 12)}-${hex.slice(12, 16)}-${hex.slice(16, 20)}-${hex.slice(20)}`;
  const kind = bytes[20] === KIND_BYTE.email ? 'email' : bytes[20] === KIND_BYTE.team ? 'team' : null;
  if (!kind) return null;
  return { userId, endsAt: bytes.readUInt32BE(16), kind, mac: bytes.subarray(21) };
}

/** Whether a read token's HMAC matches the account as it is now. */
function resetMatches(read: { endsAt: number; kind: ResetKind; mac: Buffer }, user: ResetFor): boolean {
  return timingSafeEqual(resetMac(user, read.endsAt, read.kind), read.mac);
}

/** The account a link sets a password for, while it works. `emailed`: Khayt emailed the link to the account's address. */
export async function resetAccount(token: string, now: Date = new Date()): Promise<{ userId: string; email: string | null; hasPassword: boolean; emailed: boolean } | null> {
  const read = readResetToken(token);
  if (!read || read.endsAt * 1000 <= now.getTime() || !isUuid(read.userId)) return null;
  const user = await db().user.findUnique({ where: { id: read.userId }, select: { id: true, email: true, passwordHash: true } });
  if (!user || !resetMatches(read, user)) return null;
  return { userId: user.id, email: user.email, hasPassword: user.passwordHash !== null, emailed: read.kind === 'email' };
}

/**
 * Sets the password a link was made for: the link is spent, every browser and device is signed
 * out, and the account's wrong tries are forgotten. A link Khayt emailed also confirms the
 * address (decision 268). Null when the link no longer works.
 */
export async function resetPassword(token: string, password: string): Promise<{ userId: string } | null> {
  const account = await resetAccount(token);
  if (!account) return null;
  const passwordHash = await hashPassword(password);
  const done = await db().$transaction(async (tx) => {
    // Checked again under the row's lock, so a link can't be used twice at once.
    const rows = await tx.$queryRaw<{ password_hash: string | null; email: string | null; email_verified_at: Date | null }[]>`
      SELECT password_hash, email, email_verified_at FROM users WHERE id = ${account.userId}::uuid FOR UPDATE`;
    const row = rows[0];
    const read = readResetToken(token);
    if (!row || !read || !resetMatches(read, { id: account.userId, passwordHash: row.password_hash, email: row.email })) return false;
    const now = new Date();
    const confirms = read.kind === 'email' && row.email !== null && row.email_verified_at === null;
    await tx.user.update({ where: { id: account.userId }, data: { passwordHash, lastSignInAt: now, ...(confirms ? { emailVerifiedAt: now } : {}) } });
    await tx.session.deleteMany({ where: { userId: account.userId } });
    return true;
  });
  if (!done) return null;
  if (account.email) await clearTries(emailHashOf(account.email));
  return { userId: account.userId };
}
