import 'server-only';
import { notFound } from 'next/navigation';
import { cache } from 'react';
import { currentSession } from './auth/session';
import { db } from './db';

/** One of Khayt's own team, signed in. */
export type Admin = { userId: string };

/**
 * The account signed in on this browser, if it is one of Khayt's admins: the account itself is on
 * the admins list, or its number is (signed in with a code). Only `pnpm admin` changes the list, as
 * the database owner (the app can only read it).
 */
export const currentAdmin = cache(async (): Promise<Admin | null> => {
  const session = await currentSession();
  if (!session) return null;
  const listed = await db().admin.findFirst({
    where: { OR: [{ userId: session.userId }, ...(session.mobile ? [{ mobile: session.mobile }] : [])] },
    select: { id: true },
  });
  return listed ? { userId: session.userId } : null;
});

/** Khayt's admin screens (src/app/admin): anyone else, signed in or not, gets a 404, as if they didn't exist. */
export async function requireAdmin(): Promise<Admin> {
  const admin = await currentAdmin();
  if (!admin) notFound();
  return admin;
}

export interface AdminListed {
  id: string;
  since: Date;
  /** The account on the list, or the number on it (signing in with a code) */
  userId: string | null;
  /** The account the admin signs in to: the one on the list, or the one with the number on it */
  accountId: string | null;
  name: string | null;
  email: string | null;
  mobile: string | null;
  /** When the account last signed in; null for a number that never has */
  lastSignInAt: Date | null;
}

/**
 * Khayt's admins, for the console's Admins page (decision 286): read only. The list changes on the
 * server, with `pnpm admin add`, `list` and `remove`.
 */
export async function listAdmins(): Promise<AdminListed[]> {
  const rows = await db().admin.findMany({
    select: { id: true, mobile: true, userId: true, createdAt: true, user: { select: { name: true, email: true, mobile: true, lastSignInAt: true } } },
    orderBy: [{ createdAt: 'asc' }, { id: 'asc' }],
  });
  // An admin listed by number signs in with a code, to the account that has that number.
  const byNumber = rows.flatMap((r) => (r.mobile && !r.user ? [r.mobile] : []));
  const numbered = byNumber.length
    ? await db().user.findMany({ where: { mobile: { in: byNumber } }, select: { id: true, mobile: true, name: true, email: true, lastSignInAt: true } })
    : [];
  return rows.map((r) => {
    const account = r.user && r.userId ? { id: r.userId, ...r.user } : (numbered.find((u) => u.mobile === r.mobile) ?? null);
    return {
      id: r.id,
      since: r.createdAt,
      userId: r.userId,
      accountId: account?.id ?? null,
      name: account?.name ?? null,
      email: account?.email ?? null,
      mobile: account?.mobile ?? r.mobile,
      lastSignInAt: account?.lastSignInAt ?? null,
    };
  });
}
