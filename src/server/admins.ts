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
