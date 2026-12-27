import 'server-only';
import { accountActions, accountInFilter, adminQuery, ACCOUNT_FILTERS, matchesQuery, pageSlice, type AccountAction, type AccountFilter } from '@/domain/admin';
import { isRole, type Role } from '@/domain/roles';
import { deviceOf, type Device } from '@/domain/tracking';
import { isLocale } from '@/i18n/config';
import type { Admin } from '../admins';
import { requestPasswordEmail } from '../auth/emails';
import { db } from '../db';
import { emailsOn } from '../email';
import { isUuid } from '../ids';
import { recordAdmin } from './record';

/**
 * The accounts in Khayt's admin console (decisions 282 and 283): who can sign in, where they work,
 * and what Khayt's team can do for them: turn an account off or on again, sign it out everywhere,
 * confirm its address, email it a link to choose a new password. Only for src/app/admin, behind
 * requireAdmin(). The shops each account works in come from app_lead_shops() (migration "visits"),
 * and the number an owner gave for theirs from app_owner_mobiles() (migration "owner_mobiles").
 */

/** A place in a shop, as the console names it. */
export interface AccountPlace {
  shopId: string;
  nameAr: string;
  nameEn: string | null;
  role: Role;
  active: boolean;
  isDemo: boolean;
}

export interface AdminAccount {
  id: string;
  name: string | null;
  email: string | null;
  /** The number it signs in with */
  mobile: string | null;
  /** The number they gave for the shop they own, the newest first (decision 377): how to reach them, never how they sign in */
  shopMobile: string | null;
  emailVerifiedAt: Date | null;
  disabledAt: Date | null;
  createdAt: Date;
  lastSignInAt: Date | null;
  /** Browsers and devices signed in now, and the last time one was used */
  sessions: number;
  lastSeenAt: Date | null;
  admin: boolean;
  hasPassword: boolean;
  google: boolean;
  /** Active places in shops */
  shops: number;
  places: AccountPlace[];
}

type AccountRow = {
  id: string;
  name: string | null;
  email: string | null;
  mobile: string | null;
  shop_mobile: string | null;
  email_verified_at: Date | null;
  disabled_at: Date | null;
  created_at: Date;
  last_sign_in_at: Date | null;
  sessions: number;
  last_seen: Date | null;
  admin: boolean;
  has_password: boolean;
  google: boolean;
};

type PlaceRow = { user_id: string; shop_id: string; role: string; active: boolean; name_ar: string; name_en: string | null; is_demo: boolean };

/** Every account, or one, newest first, with its sessions and its places in shops. */
async function accounts(only: string | null): Promise<AdminAccount[]> {
  const rows = await db().$queryRaw<AccountRow[]>`
    SELECT u.id, u.name, u.email, u.mobile, m.mobile AS shop_mobile, u.email_verified_at, u.disabled_at, u.created_at, u.last_sign_in_at,
           (SELECT count(*)::int FROM sessions s WHERE s.user_id = u.id AND s.expires_at > now()) AS sessions,
           (SELECT max(s.last_seen_at) FROM sessions s WHERE s.user_id = u.id) AS last_seen,
           EXISTS (SELECT 1 FROM admins a WHERE a.user_id = u.id OR (u.mobile IS NOT NULL AND a.mobile = u.mobile)) AS admin,
           (u.password_hash IS NOT NULL) AS has_password,
           (u.google_sub IS NOT NULL) AS google
      FROM users u
      LEFT JOIN (SELECT DISTINCT ON (o.user_id) o.user_id, o.mobile FROM app_owner_mobiles(NULL) o ORDER BY o.user_id, o.shop_id DESC) m ON m.user_id = u.id
     WHERE ${only}::uuid IS NULL OR u.id = ${only}::uuid
     ORDER BY u.created_at DESC, u.id`;
  if (!rows.length) return [];
  const places = await db().$queryRaw<PlaceRow[]>`SELECT user_id, shop_id, role, active, name_ar, name_en, is_demo FROM app_lead_shops(${rows.map((r) => r.id)}::uuid[])`;
  const byUser = new Map<string, AccountPlace[]>();
  for (const p of places) {
    if (!isRole(p.role)) continue;
    const list = byUser.get(p.user_id) ?? [];
    list.push({ shopId: p.shop_id, nameAr: p.name_ar, nameEn: p.name_en, role: p.role, active: p.active, isDemo: p.is_demo });
    byUser.set(p.user_id, list);
  }
  return rows.map((r) => {
    const own = byUser.get(r.id) ?? [];
    return {
      id: r.id,
      name: r.name,
      email: r.email,
      mobile: r.mobile,
      shopMobile: r.shop_mobile,
      emailVerifiedAt: r.email_verified_at,
      disabledAt: r.disabled_at,
      createdAt: r.created_at,
      lastSignInAt: r.last_sign_in_at,
      sessions: r.sessions,
      lastSeenAt: r.last_seen,
      admin: r.admin,
      hasPassword: r.has_password,
      google: r.google,
      shops: own.filter((p) => p.active).length,
      places: own,
    };
  });
}

export interface AccountList {
  rows: AdminAccount[];
  more: boolean;
  total: number;
  counts: Record<AccountFilter, number>;
}

/** One page of the accounts list: a filter, then a search on the name, address, number and shops. */
export async function listAccounts(input: { filter: AccountFilter; search: string | undefined; page: number }): Promise<AccountList> {
  const all = await accounts(null);
  const counts = Object.fromEntries(ACCOUNT_FILTERS.map((f) => [f, all.filter((a) => accountInFilter(a, f)).length])) as Record<AccountFilter, number>;
  const query = adminQuery(input.search);
  const rows = all.filter(
    (a) => accountInFilter(a, input.filter) && (!query || matchesQuery(query, [a.name, a.email, a.mobile, a.shopMobile, ...a.places.flatMap((p) => [p.nameAr, p.nameEn])])),
  );
  return { ...pageSlice(rows, input.page), counts };
}

export interface AccountSession {
  id: string;
  device: Device | null;
  signedInAt: Date;
  lastSeenAt: Date;
}

export interface AccountDetail {
  account: AdminAccount;
  sessions: AccountSession[];
  /** What the console may do to it now */
  actions: AccountAction[];
}

/** One account's page. */
export async function accountDetail(userId: string): Promise<AccountDetail | null> {
  if (!isUuid(userId)) return null;
  const [account] = await accounts(userId);
  if (!account) return null;
  const sessions = await db().session.findMany({
    where: { userId, expiresAt: { gt: new Date() } },
    select: { id: true, userAgent: true, createdAt: true, lastSeenAt: true },
    orderBy: [{ lastSeenAt: 'desc' }, { id: 'desc' }],
  });
  return {
    account,
    sessions: sessions.map((s) => ({ id: s.id, device: s.userAgent ? deviceOf(s.userAgent) : null, signedInAt: s.createdAt, lastSeenAt: s.lastSeenAt })),
    actions: accountActions(account, emailsOn()),
  };
}

export type AccountChange =
  | { ok: true; sessions?: number }
  /** notAllowed: the action isn't one the console may do to this account now (an admin's, or done already) */
  | { ok: false; reason: 'notFound' | 'self' | 'notAllowed' | 'failed' | 'busy' }
  | { ok: false; reason: 'tooMany'; minutes: number };

/** The account, if the console may do this to it now; never the admin's own. */
async function allowed(admin: Admin, userId: string, action: AccountAction): Promise<{ ok: true; account: AdminAccount } | Extract<AccountChange, { ok: false }>> {
  if (!isUuid(userId)) return { ok: false, reason: 'notFound' };
  if (userId === admin.userId) return { ok: false, reason: 'self' };
  const [account] = await accounts(userId);
  if (!account) return { ok: false, reason: 'notFound' };
  return accountActions(account, emailsOn()).includes(action) ? { ok: true, account } : { ok: false, reason: 'notAllowed' };
}

/**
 * Turns an account off (decision 282): signed out everywhere at once, and refused at every way in
 * (src/app/(auth)/actions.ts and the Google callback), until it is turned on again. Its places in
 * shops stay: the shops' owners decide those.
 */
export async function disableAccount(admin: Admin, userId: string): Promise<AccountChange> {
  const check = await allowed(admin, userId, 'disable');
  if (!check.ok) return check;
  return db().$transaction(async (tx) => {
    const changed = await tx.user.updateMany({ where: { id: userId, disabledAt: null }, data: { disabledAt: new Date() } });
    if (!changed.count) return { ok: false, reason: 'notAllowed' } as const;
    const ended = await tx.session.deleteMany({ where: { userId } });
    await recordAdmin(tx, admin, 'account.disable', { userId, details: { sessions: ended.count } });
    return { ok: true, sessions: ended.count } as const;
  });
}

/** Turns an account on again: it signs in as before. */
export async function enableAccount(admin: Admin, userId: string): Promise<AccountChange> {
  const check = await allowed(admin, userId, 'enable');
  if (!check.ok) return check;
  return db().$transaction(async (tx) => {
    const changed = await tx.user.updateMany({ where: { id: userId, disabledAt: { not: null } }, data: { disabledAt: null } });
    if (!changed.count) return { ok: false, reason: 'notAllowed' } as const;
    await recordAdmin(tx, admin, 'account.enable', { userId });
    return { ok: true } as const;
  });
}

/** Signs an account out on every browser and device (a lost phone, a shared computer); it can sign in again. */
export async function signOutEverywhere(admin: Admin, userId: string): Promise<AccountChange> {
  const check = await allowed(admin, userId, 'signOut');
  if (!check.ok) return check;
  return db().$transaction(async (tx) => {
    const ended = await tx.session.deleteMany({ where: { userId } });
    await recordAdmin(tx, admin, 'account.sign_out', { userId, details: { sessions: ended.count } });
    return { ok: true, sessions: ended.count } as const;
  });
}

/** Confirms an account's address by hand, for an inbox that can't receive the code (as `pnpm account confirm` does). */
export async function confirmAccountAddress(admin: Admin, userId: string): Promise<AccountChange> {
  const check = await allowed(admin, userId, 'confirm');
  if (!check.ok) return check;
  return db().$transaction(async (tx) => {
    const changed = await tx.user.updateMany({ where: { id: userId, email: { not: null }, emailVerifiedAt: null }, data: { emailVerifiedAt: new Date() } });
    if (!changed.count) return { ok: false, reason: 'notAllowed' } as const;
    await recordAdmin(tx, admin, 'account.confirm', { userId });
    return { ok: true } as const;
  });
}

/**
 * Emails the account a link to choose a new password, as its forgot page does (with emails on
 * only), in the account's language. The console never shows the link itself (decision 283).
 */
export async function emailPasswordLink(admin: Admin, userId: string): Promise<AccountChange> {
  const check = await allowed(admin, userId, 'passwordEmail');
  if (!check.ok) return check;
  const { email } = check.account;
  if (!email) return { ok: false, reason: 'notAllowed' };
  const user = await db().user.findUnique({ where: { id: userId }, select: { locale: true } });
  const sent = await requestPasswordEmail({ email, address: null, locale: isLocale(user?.locale) ? user.locale : 'ar' });
  if (!sent.ok) {
    if (sent.reason === 'tooMany') return { ok: false, reason: 'tooMany', minutes: sent.minutes };
    return { ok: false, reason: sent.reason === 'busy' ? 'busy' : sent.reason === 'off' ? 'notAllowed' : 'failed' };
  }
  await db().$transaction((tx) => recordAdmin(tx, admin, 'account.password_email', { userId }));
  return { ok: true };
}
