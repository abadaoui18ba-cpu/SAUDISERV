import 'server-only';
import type { Role } from '@/domain/roles';
import { isLocked } from '@/domain/subscription';
import { db } from '../db';

/** A shop the person has joined, before one is chosen. */
export interface Membership {
  tenantId: string;
  staffId: string;
  role: Role;
  /** The person's contact number in that shop (its Team page), checked by nobody */
  mobile: string | null;
  shopNameAr: string;
  shopNameEn: string | null;
  isDemo: boolean;
  /** Paused by Khayt's team (decision 281): shown, but it doesn't open */
  paused: boolean;
  /** Its free days or paid time ended (decision 294): it opens on its subscription page */
  locked: boolean;
}

/**
 * The shops a person belongs to, before a shop is chosen. Row-level security limits this
 * transaction to their own places (staff_own_seat) and those places' shops (tenants_of_member);
 * the query asks for nothing more anyway. Invitations are links (src/server/team.ts).
 */
export async function listMemberships(account: { userId: string }, now: Date = new Date()): Promise<Membership[]> {
  const rows = await db().$transaction(async (tx) => {
    await tx.$executeRaw`SELECT set_config('app.user_id', ${account.userId}, true)`;
    return tx.staff.findMany({
      where: { active: true, userId: account.userId },
      select: {
        id: true,
        tenantId: true,
        role: true,
        mobile: true,
        tenant: { select: { nameAr: true, nameEn: true, isDemo: true, suspendedAt: true, trialStartsAt: true, trialEndsAt: true, paidUntil: true } },
      },
      orderBy: { createdAt: 'asc' },
    });
  });
  return rows.map((r) => ({
    tenantId: r.tenantId,
    staffId: r.id,
    role: r.role,
    mobile: r.mobile,
    shopNameAr: r.tenant.nameAr,
    shopNameEn: r.tenant.nameEn,
    isDemo: r.tenant.isDemo,
    paused: r.tenant.suspendedAt !== null,
    locked: isLocked(r.tenant, now),
  }));
}
