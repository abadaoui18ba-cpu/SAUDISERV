import 'server-only';
import { notFound, redirect } from 'next/navigation';
import { cache } from 'react';
import { canOpen, canTakeOnPhone, type Section } from '@/domain/roles';
import { confirmFirst } from './auth/confirm-first';
import { currentSession } from './auth/session';
import type { Viewer } from './permissions';
import { withTenant } from './tenant';

export { assertCanManageShop, PermissionError, type Viewer } from './permissions';

/**
 * The viewer of this request, or null when nobody is signed in, no shop is chosen, the person no
 * longer has an active place in that shop (removed or deactivated by the owner), or Khayt's team
 * paused the shop (decision 281: the shop choice then says so).
 */
export const getViewer = cache(async (): Promise<Viewer | null> => {
  const session = await currentSession();
  if (!session?.activeTenantId) return null;
  const tenantId = session.activeTenantId;
  const seat = await withTenant(tenantId, (tx) =>
    tx.staff.findFirst({
      where: { userId: session.userId, active: true },
      select: {
        id: true,
        role: true,
        branchId: true,
        nameAr: true,
        nameEn: true,
        tenant: { select: { nameAr: true, nameEn: true, isDemo: true, suspendedAt: true } },
      },
    }),
  );
  if (!seat || seat.tenant.suspendedAt) return null;
  return {
    userId: session.userId,
    sessionId: session.id,
    mobile: session.mobile,
    email: session.email,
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
});

/**
 * Pages of the back office start here: signed out goes to sign-in, an address to confirm to
 * /confirm (decision 267), no shop to the shop choice.
 */
export async function requireViewer(): Promise<Viewer> {
  const viewer = await getViewer();
  if (viewer) return viewer;
  await confirmFirst();
  redirect((await currentSession()) ? '/sign-in/shop' : '/sign-in');
}

/** The phone's four steps to an order: a role that doesn't take them goes to its first screen. */
export async function requireTaker(): Promise<Viewer> {
  const viewer = await requireViewer();
  if (!canTakeOnPhone(viewer.role)) redirect('/');
  return viewer;
}

/** A role that may not open the section gets a 404, as if the page didn't exist. */
export async function requireSection(section: Section): Promise<Viewer> {
  const viewer = await requireViewer();
  if (!canOpen(viewer.role, section)) notFound();
  return viewer;
}
