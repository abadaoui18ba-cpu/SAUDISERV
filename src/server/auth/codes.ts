import 'server-only';
import type { Locale } from '@/i18n/config';
import { checkCode, codeRequestDecision, SIGN_IN_CODE, type CodeCheck, type CodeRequestDecision } from '@/domain/signin';
import { db } from '../db';
import { smsTexts } from '../i18n';
import { isUuid } from '../ids';
import { smsProvider } from '../sms';
import { keyedHash, newNumericCode, sameHash } from './crypto';

const HOUR_MS = 60 * 60 * 1000;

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
    // One request at a time per number, so two quick taps can't both pass the limits.
    await tx.$executeRaw`SELECT pg_advisory_xact_lock(hashtext(${`sign-in:${mobile}`}))`;
    const now = new Date();
    const since = new Date(now.getTime() - HOUR_MS);
    // A transaction is one connection: its queries run one after another.
    const mobileSends = await tx.signInCode.findMany({ where: { mobile, createdAt: { gt: since } }, select: { createdAt: true } });
    const addressSends = addressHash ? await tx.signInCode.findMany({ where: { addressHash, createdAt: { gt: since } }, select: { createdAt: true } }) : [];
    const decision = codeRequestDecision({
      now,
      mobileSends: mobileSends.map((r) => r.createdAt),
      addressSends: addressSends.map((r) => r.createdAt),
    });
    if (!decision.ok) return decision;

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

/** The number a pending code was sent to, for the "we sent a code to ..." line. */
export async function pendingCodeMobile(codeId: string): Promise<string | null> {
  if (!isUuid(codeId)) return null;
  const row = await db().signInCode.findUnique({ where: { id: codeId }, select: { mobile: true, consumedAt: true } });
  return row && !row.consumedAt ? row.mobile : null;
}

export type VerifyCodeResult = { ok: true; userId: string; mobile: string } | Exclude<CodeCheck, { ok: true }> | { ok: false; reason: 'missing' };

/**
 * Checks a typed code. On success the code is used up and the account for the number is
 * created if it didn't exist yet.
 */
export async function verifySignInCode(codeId: string, typed: string): Promise<VerifyCodeResult> {
  if (!isUuid(codeId)) return { ok: false, reason: 'missing' };
  return db().$transaction(async (tx): Promise<VerifyCodeResult> => {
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
    });
    if (!check.ok) {
      if (check.reason === 'wrong' || (check.reason === 'locked' && row.attempts < SIGN_IN_CODE.maxAttempts)) {
        await tx.signInCode.update({ where: { id: codeId }, data: { attempts: { increment: 1 } } });
      }
      return check;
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
