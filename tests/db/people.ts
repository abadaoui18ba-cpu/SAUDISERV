/**
 * People and shops made through the real services, for one test file, with their clean-up.
 * Text messages go to the development outbox, where the helpers read the codes.
 */
import { randomInt } from 'node:crypto';
import { requestSignInCode, verifySignInCode } from '@/server/auth/codes';
import { db } from '@/server/db';
import { createShop } from '@/server/shops';
import { withTenant } from '@/server/tenant';
import type { Viewer } from '@/server/viewer';
import { asOwner, dropShops } from './helpers';

export type Account = { userId: string; mobile: string };

export const codeIn = (text: string) => /\b(\d{6})\b/.exec(text)?.[1] ?? '';

export function testPeople() {
  const mobiles: string[] = [];
  const tenants: string[] = [];

  function newMobile(): string {
    const mobile = `+9665${String(randomInt(10_000_000, 99_999_999))}`;
    mobiles.push(mobile);
    return mobile;
  }

  async function lastText(to: string): Promise<string> {
    const row = await db().devOutboxMessage.findFirst({ where: { to }, orderBy: { createdAt: 'desc' } });
    if (!row) throw new Error(`No text message to ${to}`);
    return row.body;
  }

  /** Signs a number in through the real code flow and returns the account. */
  async function signIn(mobile: string): Promise<Account> {
    const sent = await requestSignInCode({ mobile, address: null, locale: 'ar' });
    if (!sent.ok) throw new Error('code not sent');
    const verified = await verifySignInCode(sent.codeId, codeIn(await lastText(mobile)));
    if (!verified.ok) throw new Error(`sign-in failed: ${verified.reason}`);
    return { userId: verified.userId, mobile };
  }

  /** The viewer the app would build for this person in this shop (normally from the session). */
  async function viewerOf(account: Account, tenantId: string): Promise<Viewer> {
    const seat = await withTenant(tenantId, (tx) =>
      tx.staff.findFirstOrThrow({
        where: { userId: account.userId, active: true },
        include: { tenant: { select: { nameAr: true, nameEn: true, isDemo: true } } },
      }),
    );
    return {
      userId: account.userId,
      sessionId: 'test',
      mobile: account.mobile,
      tenantId,
      staffId: seat.id,
      role: seat.role,
      branchId: seat.branchId,
      nameAr: seat.nameAr,
      nameEn: seat.nameEn,
      shopNameAr: seat.tenant.nameAr,
      shopNameEn: seat.tenant.nameEn,
      isDemo: seat.tenant.isDemo,
    };
  }

  async function newShop(account: Account, name = 'محل الاختبار'): Promise<string> {
    const created = await createShop(account, { shopNameAr: name, shopNameEn: 'Test shop', ownerNameAr: 'المالك' });
    if (!created.ok) throw new Error(created.reason);
    tenants.push(created.tenantId);
    return created.tenantId;
  }

  /** For afterAll: the shops, the accounts, their codes and their texts. */
  async function cleanup(): Promise<void> {
    await dropShops(tenants);
    await asOwner(async (c) => {
      await c.query('DELETE FROM users WHERE mobile = ANY($1)', [mobiles]);
      await c.query('DELETE FROM sign_in_codes WHERE mobile = ANY($1)', [mobiles]);
      await c.query('DELETE FROM dev_outbox WHERE to_number = ANY($1)', [mobiles]);
    });
  }

  return { newMobile, lastText, signIn, viewerOf, newShop, cleanup };
}
