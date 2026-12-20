import 'server-only';
import { notFound } from 'next/navigation';
import { cache } from 'react';
import { currentSession } from './auth/session';
import { db } from './db';

/** One of Khayt's own team, signed in with their number. */
export type Admin = { userId: string; mobile: string };

/**
 * The account signed in on this browser, if it is one of Khayt's admins: its number is on the
 * admins list, which only `pnpm admin` changes, as the database owner (the app can only read it).
 */
export const currentAdmin = cache(async (): Promise<Admin | null> => {
  const session = await currentSession();
  if (!session) return null;
  const listed = await db().admin.findUnique({ where: { mobile: session.mobile }, select: { mobile: true } });
  return listed ? { userId: session.userId, mobile: session.mobile } : null;
});

/** Khayt's admin screens (src/app/admin): anyone else, signed in or not, gets a 404, as if they didn't exist. */
export async function requireAdmin(): Promise<Admin> {
  const admin = await currentAdmin();
  if (!admin) notFound();
  return admin;
}
