import 'server-only';
import { notFound, redirect } from 'next/navigation';
import { cache } from 'react';
import { canManageShop, canOpen, canTakeOnPhone, type Role, type Section } from '@/domain/roles';
import { currentSession } from './auth/session';
import { withTenant } from './tenant';

/** The signed-in person, in the shop they are working in. */
export interface Viewer {
  userId: string;
  sessionId: string;
  /** E.164 */
  mobile: string;
  tenantId: string;
  staffId: string;
  role: Role;
  branchId: string;
  nameAr: string;
  nameEn: string | null;
  shopNameAr: string;
  shopNameEn: string | null;
  isDemo: boolean;
}

export class PermissionError extends Error {
  override name = 'PermissionError';
}

/**
 * The viewer of this request, or null when nobody is signed in, no shop is chosen, or the
 * person no longer has an active place in that shop (removed or deactivated by the owner).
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
        tenant: { select: { nameAr: true, nameEn: true, isDemo: true } },
      },
    }),
  );
  if (!seat) return null;
  return {
    userId: session.userId,
    sessionId: session.id,
    mobile: session.mobile,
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

/** Pages of the back office start here: signed out goes to sign-in, no shop to the shop choice. */
export async function requireViewer(): Promise<Viewer> {
  const viewer = await getViewer();
  if (viewer) return viewer;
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

/** Server actions that change the shop's setup check this, whatever the page showed. */
export function assertCanManageShop(viewer: Viewer): void {
  if (!canManageShop(viewer.role)) throw new PermissionError('Only the owner can change the shop setup');
}
