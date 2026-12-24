/**
 * People and shops made through the real services, for one test file, with their clean-up.
 * Text messages and emails go to the development outbox, where the helpers read them. Email
 * addresses are made up at example.com, and network addresses in IPv6's documentation range.
 */
import { randomBytes, randomInt } from 'node:crypto';
import { createPasswordAccount } from '@/server/auth/accounts';
import { requestSignInCode, verifySignInCode } from '@/server/auth/codes';
import { keyedHash } from '@/server/auth/crypto';
import { db } from '@/server/db';
import { createShop } from '@/server/shops';
import { withTenant } from '@/server/tenant';
import type { Viewer } from '@/server/viewer';
import { asOwner, dropShops } from './helpers';

export type Account = { userId: string; mobile: string | null };
export type MobileAccount = { userId: string; mobile: string };
export type EmailAccount = { userId: string; mobile: null; email: string; password: string };

export const codeIn = (text: string) => /\b(\d{6})\b/.exec(text)?.[1] ?? '';

export function testPeople() {
  const mobiles: string[] = [];
  const emails: string[] = [];
  const addresses: string[] = [];
  const tenants: string[] = [];

  function newMobile(): string {
    const mobile = `+9665${String(randomInt(10_000_000, 99_999_999))}`;
    mobiles.push(mobile);
    return mobile;
  }

  function newEmail(): string {
    const email = `db-${randomBytes(6).toString('hex')}@example.com`;
    emails.push(email);
    return email;
  }

  /** A network address of its own, so the limits per address start empty. */
  function newAddress(): string {
    const address = `2001:db8::${randomBytes(2).toString('hex')}:${randomBytes(2).toString('hex')}`;
    addresses.push(address);
    return address;
  }

  async function lastText(to: string): Promise<string> {
    const row = await db().devOutboxMessage.findFirst({ where: { to }, orderBy: { createdAt: 'desc' } });
    if (!row) throw new Error(`No text message to ${to}`);
    return row.body;
  }

  /** The last email the development outbox kept for this address: its subject, and its text. */
  async function lastEmail(to: string): Promise<{ subject: string; body: string }> {
    const row = await db().devOutboxMessage.findFirst({ where: { to, channel: 'email' }, orderBy: { createdAt: 'desc' } });
    if (!row?.subject) throw new Error(`No email to ${to}`);
    return { subject: row.subject, body: row.body };
  }

  /** Signs a number in through the real code flow and returns the account. */
  async function signIn(mobile: string): Promise<MobileAccount> {
    const sent = await requestSignInCode({ mobile, address: null, locale: 'ar' });
    if (!sent.ok) throw new Error('code not sent');
    const verified = await verifySignInCode(sent.codeId, codeIn(await lastText(mobile)));
    if (!verified.ok) throw new Error(`sign-in failed: ${verified.reason}`);
    return { userId: verified.userId, mobile };
  }

  /** A new account with an email address and a password, made like the sign-up form makes it. */
  async function signUp(name = 'صاحب الحساب'): Promise<EmailAccount> {
    const email = newEmail();
    const password = `kh-${randomBytes(8).toString('hex')}`;
    const made = await createPasswordAccount({ name, email, password, address: newAddress() });
    if (!made.ok) throw new Error(`sign-up failed: ${made.reason}`);
    return { userId: made.userId, mobile: null, email, password };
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
      email: null,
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

  /** `ownerMobile`: the number typed on the form, the account's own unless a test says otherwise. */
  async function newShop(account: Account, name = 'محل الاختبار', ownerMobile = account.mobile ?? newMobile()): Promise<string> {
    const created = await createShop(account, { shopNameAr: name, shopNameEn: 'Test shop', ownerNameAr: 'المالك', ownerMobile });
    if (!created.ok) throw new Error(created.reason);
    tenants.push(created.tenantId);
    return created.tenantId;
  }

  /** For afterAll: the shops, the accounts, their codes, their texts and emails, and their counted tries. */
  async function cleanup(): Promise<void> {
    await dropShops(tenants);
    await asOwner(async (c) => {
      await c.query('DELETE FROM users WHERE mobile = ANY($1) OR email = ANY($2)', [mobiles, emails]);
      await c.query('DELETE FROM sign_in_codes WHERE mobile = ANY($1)', [mobiles]);
      await c.query('DELETE FROM dev_outbox WHERE to_number = ANY($1) OR to_number = ANY($2)', [mobiles, emails]);
      await c.query('DELETE FROM auth_attempts WHERE email_hash = ANY($1) OR address_hash = ANY($2)', [
        emails.map((e) => keyedHash('email', e)),
        addresses.map((a) => keyedHash('address', a)),
      ]);
    });
  }

  return { newMobile, newEmail, newAddress, lastText, lastEmail, signIn, signUp, viewerOf, newShop, cleanup };
}
