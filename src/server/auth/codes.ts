import 'server-only';
import type { Locale } from '@/i18n/config';
import { checkCode, codeRequestDecision, SIGN_IN_CODE, wrongToday, type CodeRequestDecision } from '@/domain/signin';
import type { Prisma } from '@/generated/prisma/client';
import { db } from '../db';
import { smsTexts } from '../i18n';
import { isUuid } from '../ids';
import { smsProvider } from '../sms';
import { keyedHash, newNumericCode, sameHash } from './crypto';

const HOUR_MS = 60 * 60 * 1000;
const DAY_MS = 24 * HOUR_MS;

/**
 * Advisory locks of sign-in, in their own key space (two keys: a class, then the hash): one
 * request at a time per network address and per number, always taken in that order.
 */
const ADDRESS_LOCK = 1;
const NUMBER_LOCK = 2;

async function lockNumber(tx: Prisma.TransactionClient, mobile: string): Promise<void> {
  await tx.$executeRaw`SELECT pg_advisory_xact_lock(${NUMBER_LOCK}::int, hashtext(${mobile}))`;
}

/** The codes sent to a number in the last 24 hours, with the wrong codes typed for each. */
async function codesOfDay(tx: Prisma.TransactionClient, mobile: string, now: Date) {
  const rows = await tx.signInCode.findMany({ where: { mobile, createdAt: { gt: new Date(now.getTime() - DAY_MS) } }, select: { createdAt: true, attempts: true } });
  return rows.map((r) => ({ at: r.createdAt, wrong: r.attempts }));
}

const codeHash = (mobile: string, code: string) => keyedHash('sign-in-code', `${mobile}:${code}`);

export type RequestCodeResult = { ok: true; codeId: string } | Exclude<CodeRequestDecision, { ok: true }>;

/**
 * Sends a sign-in code to a mobile number (E.164), within the limits of src/domain/signin.ts.
 * `address` is the caller's network address; only its keyed hash is kept.
 */
export async function requestSignInCode(input: { mobile: string; address: string | null; locale: Locale }): Promise<RequestCodeResult> {
  const { mobile, locale } = input;
  const addressHash = input.address ? keyedHash('address', input.address) : null;
  const code = newNumericCode(SIGN_IN_CODE.length);

  const result = await db().$transaction(async (tx): Promise<RequestCodeResult> => {
    // One request at a time per address and per number, so quick requests can't pass the limits together.
    if (addressHash) await tx.$executeRaw`SELECT pg_advisory_xact_lock(${ADDRESS_LOCK}::int, hashtext(${addressHash}))`;
    await lockNumber(tx, mobile);
    const now = new Date();
    const since = new Date(now.getTime() - HOUR_MS);
    // A transaction is one connection: its queries run one after another.
    const mobileSends = await codesOfDay(tx, mobile, now);
    const addressSends = addressHash ? await tx.signInCode.findMany({ where: { addressHash, createdAt: { gt: since } }, select: { createdAt: true } }) : [];
    const known = await tx.user.findUnique({ where: { mobile }, select: { id: true } });
    const newNumberSends = known ? null : await codesToNewNumbers(tx, since);
    const decision = codeRequestDecision({ now, mobileSends, addressSends: addressSends.map((r) => r.createdAt), newNumberSends });
    if (!decision.ok) {
      if (decision.reason === 'busy') console.warn(`[sign-in] ${newNumberSends} codes to new numbers in the last hour: no more until it slows down`);
      return decision;
    }

    // A new code replaces any earlier one still waiting.
    await tx.signInCode.updateMany({ where: { mobile, consumedAt: null, expiresAt: { gt: now } }, data: { expiresAt: now } });
    const row = await tx.signInCode.create({
      data: { mobile, codeHash: codeHash(mobile, code), addressHash, expiresAt: new Date(now.getTime() + SIGN_IN_CODE.ttlSeconds * 1000) },
      select: { id: true },
    });
    return { ok: true, codeId: row.id };
  });

  if (result.ok) {
    await smsProvider().send({ to: mobile, body: smsTexts(locale)('signInCode', { code }) });
  }
  return result;
}

/** Codes sent since then to numbers that have never signed in, across Khayt. */
async function codesToNewNumbers(tx: Prisma.TransactionClient, since: Date): Promise<number> {
  const rows = await tx.$queryRaw<{ n: number }[]>`
    SELECT count(*)::int AS n FROM sign_in_codes c
     WHERE c.created_at > ${since} AND NOT EXISTS (SELECT 1 FROM users u WHERE u.mobile = c.mobile)`;
  return rows[0]?.n ?? 0;
}

/** The number a pending code was sent to, for the "we sent a code to ..." line. */
export async function pendingCodeMobile(codeId: string): Promise<string | null> {
  if (!isUuid(codeId)) return null;
  const row = await db().signInCode.findUnique({ where: { id: codeId }, select: { mobile: true, consumedAt: true } });
  return row && !row.consumedAt ? row.mobile : null;
}

export type VerifyCodeResult =
  | { ok: true; userId: string; mobile: string }
  | { ok: false; reason: 'used' | 'expired' | 'locked' | 'missing' }
  | { ok: false; reason: 'wrong'; triesLeft: number };

/**
 * Checks a typed code. On success the code is used up and the account for the number is
 * created if it didn't exist yet. A wrong code counts against the code and, for a day,
 * against the number (src/domain/signin.ts).
 */
export async function verifySignInCode(codeId: string, typed: string): Promise<VerifyCodeResult> {
  if (!isUuid(codeId)) return { ok: false, reason: 'missing' };
  const sentTo = await db().signInCode.findUnique({ where: { id: codeId }, select: { mobile: true } });
  if (!sentTo) return { ok: false, reason: 'missing' };
  return db().$transaction(async (tx): Promise<VerifyCodeResult> => {
    // The number's lock first, as when a code is sent: tries on its codes are counted one at a time.
    await lockNumber(tx, sentTo.mobile);
    const rows = await tx.$queryRaw<{ mobile: string; code_hash: string; attempts: number; expires_at: Date; consumed_at: Date | null }[]>`
      SELECT mobile, code_hash, attempts, expires_at, consumed_at FROM sign_in_codes WHERE id = ${codeId}::uuid FOR UPDATE`;
    const row = rows[0];
    if (!row) return { ok: false, reason: 'missing' };

    const now = new Date();
    const check = checkCode({
      now,
      expiresAt: row.expires_at,
      attempts: row.attempts,
      consumed: row.consumed_at !== null,
      matches: sameHash(row.code_hash, codeHash(row.mobile, typed)),
      wrongToday: wrongToday(await codesOfDay(tx, row.mobile, now), now),
    });
    if (!check.ok) {
      if (check.wrongTry) await tx.signInCode.update({ where: { id: codeId }, data: { attempts: { increment: 1 } } });
      return check.reason === 'wrong' ? { ok: false, reason: 'wrong', triesLeft: check.triesLeft } : { ok: false, reason: check.reason };
    }

    await tx.signInCode.update({ where: { id: codeId }, data: { consumedAt: now } });
    const user = await tx.user.upsert({
      where: { mobile: row.mobile },
      create: { mobile: row.mobile, lastSignInAt: now },
      update: { lastSignInAt: now },
      select: { id: true },
    });
    return { ok: true, userId: user.id, mobile: row.mobile };
  });
}
