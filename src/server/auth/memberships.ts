import 'server-only';
import type { Role } from '@/domain/roles';
import { audit } from '../audit';
import { db } from '../db';
import { isUuid } from '../ids';
import { withTenant } from '../tenant';

export interface Membership {
  tenantId: string;
  staffId: string;
  role: Role;
  /** member: has joined; invited: the owner invited this number and it hasn't answered yet */
  status: 'member' | 'invited';
  shopNameAr: string;
  shopNameEn: string | null;
  isDemo: boolean;
}

interface Account {
  userId: string;
  /** E.164, verified */
  mobile: string;
}

/**
 * The shops a person belongs to and the invitations sent to their number, before a shop is
 * chosen. Row-level security limits this transaction to those rows (staff_own_seat,
 * staff_invitation, tenants_of_member); the query asks for nothing more anyway.
 */
export async function listMemberships(account: Account): Promise<Membership[]> {
  const rows = await db().$transaction(async (tx) => {
    await tx.$executeRaw`SELECT set_config('app.user_id', ${account.userId}, true), set_config('app.mobile', ${account.mobile}, true)`;
    return tx.staff.findMany({
      where: {
        active: true,
        OR: [{ userId: account.userId }, { userId: null, invitedAt: { not: null }, mobile: account.mobile }],
      },
      select: {
        id: true,
        tenantId: true,
        role: true,
        userId: true,
        tenant: { select: { nameAr: true, nameEn: true, isDemo: true } },
      },
      orderBy: { createdAt: 'asc' },
    });
  });
  return rows.map((r) => ({
    tenantId: r.tenantId,
    staffId: r.id,
    role: r.role,
    status: r.userId ? 'member' : 'invited',
    shopNameAr: r.tenant.nameAr,
    shopNameEn: r.tenant.nameEn,
    isDemo: r.tenant.isDemo,
  }));
}

/** Joins a shop that invited this number. False if the invitation is no longer open. */
export async function acceptInvitation(account: Account, tenantId: string, staffId: string): Promise<boolean> {
  if (!isUuid(tenantId) || !isUuid(staffId)) return false;
  return withTenant(tenantId, async (tx) => {
    const seat = await tx.staff.findFirst({ where: { userId: account.userId }, select: { id: true } });
    if (seat) return false; // already has a place in this shop
    const joined = await tx.staff.updateMany({
      where: { id: staffId, userId: null, invitedAt: { not: null }, active: true, mobile: account.mobile },
      data: { userId: account.userId, invitedAt: null },
    });
    if (joined.count !== 1) return false;
    await audit(tx, { actorId: staffId, action: 'staff.joined', entity: 'staff', entityId: staffId });
    return true;
  });
}

/** Turns down an invitation; the owner can send it again. */
export async function declineInvitation(account: Account, tenantId: string, staffId: string): Promise<boolean> {
  if (!isUuid(tenantId) || !isUuid(staffId)) return false;
  return withTenant(tenantId, async (tx) => {
    const declined = await tx.staff.updateMany({
      where: { id: staffId, userId: null, invitedAt: { not: null }, mobile: account.mobile },
      data: { invitedAt: null },
    });
    if (declined.count !== 1) return false;
    await audit(tx, { actorId: staffId, action: 'staff.declined', entity: 'staff', entityId: staffId });
    return true;
  });
}
