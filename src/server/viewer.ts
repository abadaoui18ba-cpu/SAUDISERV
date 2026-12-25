import 'server-only';
import { notFound, redirect } from 'next/navigation';
import { cache } from 'react';
import type { ModuleName } from '@/domain/modules';
import { canOpen, canTakeOnPhone, type Section } from '@/domain/roles';
import { shopAccess, type ShopPlan } from '@/domain/subscription';
import { confirmFirst } from './auth/confirm-first';
import { currentSession, type CurrentSession } from './auth/session';
import { moduleRunning } from './modules/gate';
import type { Viewer } from './permissions';
import { withTenant } from './tenant';

export { assertCanManageShop, PermissionError, type Viewer } from './permissions';

/** The person's place in the shop this browser works in, whatever the shop's state. */
export interface Seat {
  userId: string;
  tenantId: string;
  staffId: string;
  role: Viewer['role'];
  branchId: string;
  nameAr: string;
  nameEn: string | null;
  shopNameAr: string;
  shopNameEn: string | null;
  /** Its free days and paid time (decision 293) */
  plan: ShopPlan;
  /** Khayt's team paused it (decision 281) */
  paused: boolean;
}

/**
 * The person's active place in the shop this browser works in (the session's chosen shop), with the
 * shop's names, plan and pause; null when nobody is signed in, no shop is chosen, or the person no
 * longer has an active place in it (removed or deactivated by the owner).
 */
export const currentSeat = cache(async (): Promise<(Seat & { session: CurrentSession }) | null> => {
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
        tenant: { select: { nameAr: true, nameEn: true, isDemo: true, suspendedAt: true, trialStartsAt: true, trialEndsAt: true, paidUntil: true } },
      },
    }),
  );
  if (!seat) return null;
  const { tenant } = seat;
  return {
    session,
    userId: session.userId,
    tenantId,
    staffId: seat.id,
    role: seat.role,
    branchId: seat.branchId,
    nameAr: seat.nameAr,
    nameEn: seat.nameEn,
    shopNameAr: tenant.nameAr,
    shopNameEn: tenant.nameEn,
    plan: { isDemo: tenant.isDemo, trialStartsAt: tenant.trialStartsAt, trialEndsAt: tenant.trialEndsAt, paidUntil: tenant.paidUntil },
    paused: tenant.suspendedAt !== null,
  };
});

/**
 * The viewer of this request, or null when there is no seat (above), Khayt's team paused the shop
 * (decision 281: the shop choice then says so), or the shop is locked because its free days or paid
 * time ended (decision 294: its subscription page then says so).
 */
export const getViewer = cache(async (): Promise<Viewer | null> => {
  const seat = await currentSeat();
  if (!seat || seat.paused || !shopAccess(seat.plan, new Date()).open) return null;
  const { session } = seat;
  return {
    userId: session.userId,
    sessionId: session.id,
    mobile: session.mobile,
    email: session.email,
    tenantId: seat.tenantId,
    staffId: seat.staffId,
    role: seat.role,
    branchId: seat.branchId,
    nameAr: seat.nameAr,
    nameEn: seat.nameEn,
    shopNameAr: seat.shopNameAr,
    shopNameEn: seat.shopNameEn,
    isDemo: seat.plan.isDemo,
  };
});

/**
 * Pages of the back office start here: signed out goes to sign-in, an address to confirm to
 * /confirm (decision 267), a locked shop to its subscription page (decision 294), no shop (or a
 * paused one) to the shop choice.
 */
export async function requireViewer(): Promise<Viewer> {
  const viewer = await getViewer();
  if (viewer) return viewer;
  await confirmFirst();
  const seat = await currentSeat();
  if (seat && !seat.paused) redirect('/subscribe');
  redirect((await currentSession()) ? '/sign-in/shop' : '/sign-in');
}

/** The phone's four steps to an order: a role that doesn't take them goes to its first screen. */
export async function requireTaker(): Promise<Viewer> {
  const viewer = await requireViewer();
  if (!canTakeOnPhone(viewer.role)) redirect('/');
  return viewer;
}

/**
 * Every page of a module starts here, beside its permission check (decision 386): while the module
 * doesn't work in the shop (not built, not in its plan, or switched off) it gets a 404, as if the
 * page didn't exist. The module's services check it again in their transaction (assertModule()).
 */
export async function requireModule(module: ModuleName): Promise<Viewer> {
  const viewer = await requireViewer();
  if (!(await withTenant(viewer.tenantId, (tx) => moduleRunning(tx, module)))) notFound();
  return viewer;
}

/** A role that may not open the section gets a 404, as if the page didn't exist. */
export async function requireSection(section: Section): Promise<Viewer> {
  const viewer = await requireViewer();
  if (!canOpen(viewer.role, section)) notFound();
  return viewer;
}
