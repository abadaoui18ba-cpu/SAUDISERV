import 'server-only';
import { CONFIRM_LATER_HOURS, EMAIL_CODE, EMAIL_CODE_TRIES, emailCodeDecision, mustConfirmEmail, resetEmailDecision, type EmailCodeDecision, type ResetEmailDecision } from '@/domain/email';
import { checkCode, wrongToday } from '@/domain/signin';
import type { Prisma } from '@/generated/prisma/client';
import type { Locale } from '@/i18n/config';
import { db } from '../db';
import { emailDriver, emailsOn, sendEmail } from '../email';
import { confirmationEmail, resetEmail } from '../email-templates';
import { env } from '../env';
import { isUuid } from '../ids';
import { LOCK } from '../locks';
import { contactOf, subscriptionSettings } from '../subscription';
import { addressHashOf, emailHashOf, resetUrl } from './accounts';
import { keyedHash, newNumericCode, sameHash } from './crypto';

/*
 * What Khayt emails (decisions 266 to 268, 272): codes that confirm an account's address, under
 * the limits of src/domain/email.ts, and links to choose a new password. The email_codes table is
 * global, like sign_in_codes: only the auth module reads it.
 */

const HOUR_MS = 60 * 60 * 1000;
const DAY_MS = 24 * HOUR_MS;

/** A code is bound to the account and the address it went to: a changed address voids it. */
const codeHash = (userId: string, email: string, code: string) => keyedHash('email-code', `${userId}:${email}:${code}`);

/*
 * The link beside the code (decision 301): the code's row id and a keyed hash of the row, the account
 * and the address. It lives and dies with its code: used once, within the code's time, voided by a
 * new code or a changed address. It never signs anyone in, and confirms the address only for the
 * account's own person (decision 325): in a browser signed in to the account, or with its password.
 */
const LINK_TOKEN = /^([0-9a-f]{32})([A-Za-z0-9_-]{43})$/;
const linkMac = (id: string, userId: string, email: string) => keyedHash('email-link', `${id}:${userId}:${email}`);

function linkToken(row: { id: string; userId: string; email: string }): string {
  return `${row.id.replace(/-/g, '')}${linkMac(row.id, row.userId, row.email)}`;
}

/** The address of the link that confirms the address a code went to. */
function confirmLinkUrl(row: { id: string; userId: string; email: string }): string {
  return new URL(`/confirm/link/${linkToken(row)}`, env().APP_URL).toString();
}

/** The address people know Khayt by, which the emails name. */
const site = () => new URL(env().APP_URL).host;

/** Where an answer to one of Khayt's emails goes: to Khayt's team, whose address the console has (decision 364). */
const replyTo = async () => contactOf(await subscriptionSettings()).email;

/** Whether the account must confirm its address before it uses Khayt (decision 267). */
export async function accountMustConfirm(userId: string): Promise<boolean> {
  if (!emailsOn() || !isUuid(userId)) return false;
  const user = await db().user.findUnique({ where: { id: userId }, select: { email: true, emailVerifiedAt: true, emailConfirmAfter: true } });
  return user ? mustConfirmEmail(user, true, new Date()) : false;
}

/**
 * Whether a code didn't go for a reason that is Khayt's own (its email provider refused or didn't
 * answer, or too many emails this hour), and not the person's (their limits, their address).
 */
export function isKhaytsTrouble(result: SendCodeResult): boolean {
  return !result.ok && (result.reason === 'failed' || result.reason === 'busy');
}

/** Lets an account go on without the code Khayt couldn't send: it is asked for it again a day later (decision 327). */
export async function confirmLater(userId: string, now: Date = new Date()): Promise<void> {
  await db().user.updateMany({ where: { id: userId, emailVerifiedAt: null }, data: { emailConfirmAfter: new Date(now.getTime() + CONFIRM_LATER_HOURS * HOUR_MS) } });
}

/** The account's codes of the last 24 hours, with the wrong codes typed for each. */
async function codesOfDay(tx: Prisma.TransactionClient, userId: string, now: Date) {
  const rows = await tx.emailCode.findMany({ where: { userId, createdAt: { gt: new Date(now.getTime() - DAY_MS) } }, select: { createdAt: true, attempts: true } });
  return rows.map((r) => ({ at: r.createdAt, wrong: r.attempts }));
}

/** What /confirm shows: the address, and the code that works now, if one was sent. */
export interface ConfirmState {
  email: string;
  /** When the code that works now stops working; null when none does */
  codeEndsAt: Date | null;
  /** Correcting the address takes the account's password, so an account without one can't */
  hasPassword: boolean;
}

export async function confirmState(userId: string, now: Date = new Date()): Promise<ConfirmState | null> {
  const user = await db().user.findUnique({ where: { id: userId }, select: { email: true, emailVerifiedAt: true, passwordHash: true } });
  if (!user?.email || user.emailVerifiedAt) return null;
  const live = await db().emailCode.findFirst({
    where: { userId, email: user.email, consumedAt: null, expiresAt: { gt: now }, attempts: { lt: EMAIL_CODE.maxAttempts } },
    orderBy: { createdAt: 'desc' },
    select: { expiresAt: true },
  });
  return { email: user.email, codeEndsAt: live?.expiresAt ?? null, hasPassword: user.passwordHash !== null };
}

export type SendCodeResult = { ok: true; sent: boolean } | Exclude<EmailCodeDecision, { ok: true }> | { ok: false; reason: 'failed' | 'badAddress' | 'confirmed' };

/**
 * Emails a code to the account's address, within the limits. `unlessLive`: send nothing when a
 * code that still works was sent already (signing in again soon after signing up keeps the code
 * in the inbox valid). A code that couldn't be sent is voided, so the page offers a new one; a
 * code that went replaces the ones before it.
 */
export async function sendConfirmationCode(input: { userId: string; address: string | null; locale: Locale; unlessLive?: boolean }): Promise<SendCodeResult> {
  const driver = emailDriver();
  if (!driver) return { ok: false, reason: 'confirmed' };
  const { userId } = input;
  const addressHash = addressHashOf(input.address);
  const code = newNumericCode(EMAIL_CODE.length);

  type Made = { ok: true; id: string; email: string; name: string | null } | { ok: true; sent: false } | Exclude<SendCodeResult, { ok: true }>;
  const made = await db().$transaction(async (tx): Promise<Made> => {
    // One request at a time per network address and per account, so quick requests can't pass the limits together.
    if (addressHash) await tx.$executeRaw`SELECT pg_advisory_xact_lock(${LOCK.emailCodeAddress}::int, hashtext(${addressHash}))`;
    await tx.$executeRaw`SELECT pg_advisory_xact_lock(${LOCK.emailCodeAccount}::int, hashtext(${userId}))`;
    const user = await tx.user.findUnique({ where: { id: userId }, select: { email: true, name: true, emailVerifiedAt: true } });
    if (!user?.email || user.emailVerifiedAt) return { ok: false, reason: 'confirmed' };
    const now = new Date();
    if (input.unlessLive) {
      const live = await tx.emailCode.count({ where: { userId, email: user.email, consumedAt: null, expiresAt: { gt: now }, attempts: { lt: EMAIL_CODE.maxAttempts } } });
      if (live) return { ok: true, sent: false };
    }
    const hourAgo = new Date(now.getTime() - HOUR_MS);
    // A transaction is one connection: its queries run one after another.
    const accountSends = await codesOfDay(tx, userId, now);
    const addressSends = await tx.emailCode.findMany({ where: { email: user.email, createdAt: { gt: new Date(now.getTime() - DAY_MS) } }, select: { createdAt: true } });
    const networkSends = addressHash ? await tx.emailCode.findMany({ where: { addressHash, createdAt: { gt: hourAgo } }, select: { createdAt: true } }) : [];
    const sendsInHour = await tx.emailCode.count({ where: { createdAt: { gt: hourAgo } } });
    const decision = emailCodeDecision({
      now,
      accountSends,
      addressSends: addressSends.map((r) => r.createdAt),
      networkSends: networkSends.map((r) => r.createdAt),
      sendsInHour,
    });
    if (!decision.ok) {
      if (decision.reason === 'busy') console.warn(`[email] ${sendsInHour} codes emailed in the last hour: no more until it slows down`);
      return decision;
    }
    const row = await tx.emailCode.create({
      data: { userId, email: user.email, codeHash: codeHash(userId, user.email, code), addressHash, expiresAt: new Date(now.getTime() + EMAIL_CODE.ttlMinutes * 60_000) },
      select: { id: true },
    });
    return { ok: true, id: row.id, email: user.email, name: user.name };
  });
  if (!made.ok || !('id' in made)) return made;

  const url = confirmLinkUrl({ id: made.id, userId, email: made.email });
  const sent = await sendEmail(
    { to: made.email, replyTo: await replyTo(), ...confirmationEmail({ locale: input.locale, code, url, name: made.name, site: site() }) },
    `email-code-${made.id}`,
    driver,
  );
  const now = new Date();
  if (!sent.ok) {
    await db().emailCode.update({ where: { id: made.id }, data: { expiresAt: now } });
    return { ok: false, reason: sent.badAddress ? 'badAddress' : 'failed' };
  }
  // The code that went replaces the ones before it.
  await db().emailCode.updateMany({ where: { userId, id: { not: made.id }, consumedAt: null, expiresAt: { gt: now } }, data: { expiresAt: now } });
  return { ok: true, sent: true };
}

export type ConfirmResult = { ok: true } | { ok: false; reason: 'used' | 'expired' | 'locked' | 'missing' } | { ok: false; reason: 'wrong'; triesLeft: number };

/**
 * Checks a typed code against the account's latest code that still works (or else its latest),
 * and confirms the address it went to. A wrong code counts against the code and, for a day,
 * against the account.
 */
export async function confirmEmailCode(userId: string, typed: string): Promise<ConfirmResult> {
  if (!isUuid(userId)) return { ok: false, reason: 'missing' };
  return db().$transaction(async (tx): Promise<ConfirmResult> => {
    await tx.$executeRaw`SELECT pg_advisory_xact_lock(${LOCK.emailCodeAccount}::int, hashtext(${userId}))`;
    const user = await tx.user.findUnique({ where: { id: userId }, select: { email: true, emailVerifiedAt: true } });
    if (!user?.email) return { ok: false, reason: 'missing' };
    if (user.emailVerifiedAt) return { ok: true };
    const now = new Date();
    const rows = await tx.$queryRaw<{ id: string; code_hash: string; attempts: number; expires_at: Date; consumed_at: Date | null }[]>`
      SELECT id, code_hash, attempts, expires_at, consumed_at FROM email_codes
       WHERE user_id = ${userId}::uuid AND email = ${user.email}
       ORDER BY (consumed_at IS NULL AND expires_at > ${now}) DESC, created_at DESC
       LIMIT 1 FOR UPDATE`;
    const row = rows[0];
    if (!row) return { ok: false, reason: 'missing' };

    const check = checkCode(
      {
        now,
        expiresAt: row.expires_at,
        attempts: row.attempts,
        consumed: row.consumed_at !== null,
        matches: sameHash(row.code_hash, codeHash(userId, user.email, typed)),
        wrongToday: wrongToday(await codesOfDay(tx, userId, now), now),
      },
      EMAIL_CODE_TRIES,
    );
    if (!check.ok) {
      if (check.wrongTry) await tx.emailCode.update({ where: { id: row.id }, data: { attempts: { increment: 1 } } });
      return check.reason === 'wrong' ? { ok: false, reason: 'wrong', triesLeft: check.triesLeft } : { ok: false, reason: check.reason };
    }
    await tx.emailCode.update({ where: { id: row.id }, data: { consumedAt: now } });
    await tx.user.update({ where: { id: userId }, data: { emailVerifiedAt: now } });
    return { ok: true };
  });
}

/** The code row a link names, when its keyed hash is right: whose code it is, and the address it went to. */
async function linkRow(token: string): Promise<{ id: string; userId: string; email: string } | null> {
  const match = LINK_TOKEN.exec(token);
  if (!match) return null;
  const hex = match[1]!;
  const id = `${hex.slice(0, 8)}-${hex.slice(8, 12)}-${hex.slice(12, 16)}-${hex.slice(16, 20)}-${hex.slice(20)}`;
  const row = await db().emailCode.findUnique({ where: { id }, select: { userId: true, email: true } });
  return row && sameHash(match[2]!, linkMac(id, row.userId, row.email)) ? { id, ...row } : null;
}

export type ConfirmLinkState = { state: 'open' | 'confirmed'; userId: string; email: string } | { state: 'closed' };

/** What a confirmation link finds, before anything is confirmed: the account it is for, still to confirm or done already; or nothing. */
export async function confirmLinkState(token: string, now: Date = new Date()): Promise<ConfirmLinkState> {
  const row = await linkRow(token);
  if (!row) return { state: 'closed' };
  const [user, code] = await Promise.all([
    db().user.findUnique({ where: { id: row.userId }, select: { email: true, emailVerifiedAt: true } }),
    db().emailCode.findUnique({ where: { id: row.id }, select: { consumedAt: true, expiresAt: true, attempts: true } }),
  ]);
  if (user?.email !== row.email) return { state: 'closed' };
  if (user.emailVerifiedAt) return { state: 'confirmed', userId: row.userId, email: row.email };
  const works = code && !code.consumedAt && code.expiresAt > now && code.attempts < EMAIL_CODE.maxAttempts;
  return works ? { state: 'open', userId: row.userId, email: row.email } : { state: 'closed' };
}

/**
 * The link in a confirmation email (decisions 301 and 325): confirms the address the code went to,
 * if the code still works and the account still has that address. `userId`: the account the person
 * showed they are, signed in or with its password; the link confirms no other. Whoever only holds
 * the email confirms nothing: it may have gone to an address typed by mistake, or by someone else.
 */
export async function confirmEmailLink(token: string, userId: string, now: Date = new Date()): Promise<boolean> {
  const row = await linkRow(token);
  if (!row || row.userId !== userId) return false;
  return db().$transaction(async (tx): Promise<boolean> => {
    await tx.$executeRaw`SELECT pg_advisory_xact_lock(${LOCK.emailCodeAccount}::int, hashtext(${userId}))`;
    const user = await tx.user.findUnique({ where: { id: userId }, select: { email: true, emailVerifiedAt: true } });
    if (!user || user.email !== row.email) return false;
    // Already confirmed (by this link, its code or another): the same answer again.
    if (user.emailVerifiedAt) return true;
    const code = await tx.emailCode.findUniqueOrThrow({ where: { id: row.id }, select: { consumedAt: true, expiresAt: true, attempts: true } });
    if (code.consumedAt || code.expiresAt <= now || code.attempts >= EMAIL_CODE.maxAttempts) return false;
    await tx.emailCode.update({ where: { id: row.id }, data: { consumedAt: now } });
    await tx.user.update({ where: { id: userId }, data: { emailVerifiedAt: now } });
    return true;
  });
}

/**
 * Khayt's team confirms an address by hand (`pnpm account confirm`, decision 277): for an address
 * it knows is the owner's but whose inbox can't receive the code yet. Changes nothing else.
 */
export async function confirmAddressByHand(email: string, now: Date = new Date()): Promise<'confirmed' | 'already' | 'none'> {
  const confirmed = await db().user.updateMany({ where: { email, emailVerifiedAt: null }, data: { emailVerifiedAt: now } });
  if (confirmed.count) return 'confirmed';
  return (await db().user.count({ where: { email } })) ? 'already' : 'none';
}

export type ResetEmailResult = { ok: true } | Exclude<ResetEmailDecision, { ok: true }> | { ok: false; reason: 'failed' | 'off' };

/**
 * The forgot-password page (decision 268): counts the request, then, if an account has the
 * address, emails it a link to choose a new password. The answer is the same whether or not an
 * account has it (only a provider's failure says more).
 */
export async function requestPasswordEmail(input: { email: string; address: string | null; locale: Locale }): Promise<ResetEmailResult> {
  const driver = emailDriver();
  if (!driver) return { ok: false, reason: 'off' };
  const emailHash = emailHashOf(input.email);
  const addressHash = addressHashOf(input.address);

  const counted = await db().$transaction(async (tx): Promise<{ ok: true; id: string } | Exclude<ResetEmailDecision, { ok: true }>> => {
    if (addressHash) await tx.$executeRaw`SELECT pg_advisory_xact_lock(${LOCK.resetEmailAddress}::int, hashtext(${addressHash}))`;
    await tx.$executeRaw`SELECT pg_advisory_xact_lock(${LOCK.resetEmail}::int, hashtext(${emailHash}))`;
    const now = new Date();
    const hourAgo = new Date(now.getTime() - HOUR_MS);
    const addressRequests = await tx.authAttempt.findMany({ where: { kind: 'reset_email', emailHash, createdAt: { gt: new Date(now.getTime() - DAY_MS) } }, select: { createdAt: true } });
    const networkRequests = addressHash
      ? await tx.authAttempt.findMany({ where: { kind: 'reset_email', addressHash, createdAt: { gt: hourAgo } }, select: { createdAt: true } })
      : [];
    const requestsInHour = await tx.authAttempt.count({ where: { kind: 'reset_email', createdAt: { gt: hourAgo } } });
    const decision = resetEmailDecision({
      now,
      addressRequests: addressRequests.map((r) => r.createdAt),
      networkRequests: networkRequests.map((r) => r.createdAt),
      requestsInHour,
    });
    if (!decision.ok) {
      if (decision.reason === 'busy') console.warn(`[email] ${requestsInHour} password links asked for in the last hour: no more until it slows down`);
      return decision;
    }
    const attempt = await tx.authAttempt.create({ data: { kind: 'reset_email', emailHash, addressHash }, select: { id: true } });
    return { ok: true, id: attempt.id };
  });
  if (!counted.ok) return counted;

  const user = await db().user.findUnique({ where: { email: input.email }, select: { id: true, name: true, email: true, passwordHash: true, disabledAt: true } });
  // A turned-off account (decision 282) gets none: it couldn't sign in with it. The answer stays the same.
  if (!user?.email || user.disabledAt) return { ok: true };
  const { url } = resetUrl(user, 'email');
  const sent = await sendEmail(
    { to: user.email, replyTo: await replyTo(), ...resetEmail({ locale: input.locale, url, email: user.email, name: user.name, site: site() }) },
    `password-${counted.id}`,
    driver,
  );
  return sent.ok ? { ok: true } : { ok: false, reason: 'failed' };
}
