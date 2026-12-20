import 'server-only';
import { pinGate } from '@/domain/production';
import { hasDailyCapacity, keepsAnOwner, type Role, type TeamSeat } from '@/domain/roles';
import { audit } from './audit';
import { env } from './env';
import { smsTexts } from './i18n';
import { isUuid } from './ids';
import { smsProvider } from './sms';
import { withTenant, type TenantDb } from './tenant';
import { assertCanManageShop, type Viewer } from './permissions';

/** Wait before the same person can be invited again. */
const REINVITE_AFTER_MINUTES = 10;
/** Invitations a shop may send per day (each is an SMS). */
const INVITATIONS_PER_DAY = 30;

export type Access = 'joined' | 'invited' | 'none';

/** A workshop worker's PIN for the tablet: none, usable, waiting after 5 wrong ones, or stopped after 10. */
export type PinState = 'none' | 'set' | 'wait' | 'stopped';

export interface TeamRow {
  id: string;
  nameAr: string;
  nameEn: string | null;
  /** E.164 */
  mobile: string | null;
  role: Role;
  branchId: string;
  branchNameAr: string;
  branchNameEn: string | null;
  dailyCapacity: number | null;
  active: boolean;
  access: Access;
  invitedAt: Date | null;
  pin: PinState;
}

export async function listTeam(viewer: Viewer): Promise<TeamRow[]> {
  assertCanManageShop(viewer);
  return withTenant(viewer.tenantId, async (tx) => {
    const rows = await tx.staff.findMany({
      orderBy: [{ active: 'desc' }, { createdAt: 'asc' }],
      select: {
        id: true,
        nameAr: true,
        nameEn: true,
        mobile: true,
        role: true,
        branchId: true,
        dailyCapacity: true,
        active: true,
        userId: true,
        invitedAt: true,
        pinHash: true,
        pinFailures: true,
        pinLockedUntil: true,
        branch: { select: { nameAr: true, nameEn: true } },
      },
    });
    const now = new Date();
    return rows.map(({ branch, userId, pinHash, pinFailures, pinLockedUntil, ...r }) => ({
      ...r,
      branchNameAr: branch.nameAr,
      branchNameEn: branch.nameEn,
      access: userId ? 'joined' : r.invitedAt ? 'invited' : 'none',
      pin: pinHash ? (({ open: 'set', wait: 'wait', stopped: 'stopped' }) as const)[pinGate(pinFailures, pinLockedUntil, now).state] : 'none',
    }));
  });
}

export async function getTeamMember(viewer: Viewer, id: string): Promise<TeamRow | null> {
  if (!isUuid(id)) return null;
  return (await listTeam(viewer)).find((p) => p.id === id) ?? null;
}

export interface StaffInput {
  nameAr: string;
  nameEn: string | null;
  /** E.164 */
  mobile: string | null;
  role: Role;
  branchId: string;
  dailyCapacity: number | null;
  active: boolean;
}

export type SaveStaffResult =
  | { ok: true; id: string }
  | { ok: false; reason: 'notFound' | 'mobileTaken' | 'keepOwner' | 'branchInactive' };

/**
 * One change to a shop's team at a time: two owners changing each other's role at once can't
 * both see the other still an owner and leave none, and invitations can't pass the day's limit
 * together.
 */
async function lockTeam(tx: TenantDb, tenantId: string): Promise<void> {
  await tx.$executeRaw`SELECT pg_advisory_xact_lock(hashtext(${`team:${tenantId}`}))`;
}

/**
 * Adds a person (id null) or changes one. Changing the mobile number of someone who has
 * joined disconnects their account: the new number has to be invited.
 */
export async function saveStaff(viewer: Viewer, id: string | null, input: StaffInput): Promise<SaveStaffResult> {
  assertCanManageShop(viewer);
  if (id !== null && !isUuid(id)) return { ok: false, reason: 'notFound' };
  if (!isUuid(input.branchId)) return { ok: false, reason: 'branchInactive' };

  return withTenant(viewer.tenantId, async (tx): Promise<SaveStaffResult> => {
    await lockTeam(tx, viewer.tenantId);
    const existing = id
      ? await tx.staff.findUnique({
          where: { id },
          select: { nameAr: true, nameEn: true, mobile: true, role: true, branchId: true, dailyCapacity: true, active: true, userId: true },
        })
      : null;
    if (id && !existing) return { ok: false, reason: 'notFound' };

    const branch = await tx.branch.findUnique({ where: { id: input.branchId }, select: { active: true } });
    if (!branch || (input.active && !branch.active)) return { ok: false, reason: 'branchInactive' };

    if (input.mobile) {
      const holder = await tx.staff.findFirst({ where: { mobile: input.mobile, ...(id ? { id: { not: id } } : {}) }, select: { id: true } });
      if (holder) return { ok: false, reason: 'mobileTaken' };
    }

    const mobileChanged = !!existing && existing.mobile !== input.mobile;
    const team: TeamSeat[] = (await tx.staff.findMany({ select: { id: true, role: true, active: true, userId: true } })).map((s) => ({
      id: s.id,
      role: s.role,
      active: s.active,
      joined: s.userId !== null,
    }));
    const seat: TeamSeat = { id: id ?? 'new', role: input.role, active: input.active, joined: !!existing?.userId && !mobileChanged };
    if (!keepsAnOwner(team, seat)) return { ok: false, reason: 'keepOwner' };

    const data = {
      ...input,
      dailyCapacity: hasDailyCapacity(input.role) ? input.dailyCapacity : null,
      // The tablet PIN is for the workshop roles only.
      ...(hasDailyCapacity(input.role) ? {} : { pinHash: null, pinFailures: 0, pinFailedSince: null, pinLockedUntil: null }),
      ...(mobileChanged ? { userId: null, invitedAt: null } : {}),
      ...(!input.active ? { invitedAt: null } : {}),
    };

    if (!id || !existing) {
      const created = await tx.staff.create({ data, select: { id: true } });
      await audit(tx, { actorId: viewer.staffId, action: 'staff.created', entity: 'staff', entityId: created.id, after: { ...data } });
      return { ok: true, id: created.id };
    }
    await tx.staff.update({ where: { id }, data });
    const { userId: _userId, ...before } = existing;
    const action = existing.role !== input.role ? 'staff.role_changed' : existing.active && !input.active ? 'staff.deactivated' : 'staff.updated';
    await audit(tx, { actorId: viewer.staffId, action, entity: 'staff', entityId: id, before, after: { ...data } });
    return { ok: true, id };
  });
}

export type InviteResult =
  /** `mobile`: where the text message went (E.164) */
  | { ok: true; mobile: string }
  | { ok: false; reason: 'notFound' | 'inactive' | 'noMobile' | 'alreadyJoined' | 'dailyLimit' }
  | { ok: false; reason: 'tooSoon'; minutes: number };

/** Invites a person to sign in with their mobile number: an SMS in Arabic and English. */
export async function inviteStaff(viewer: Viewer, id: string): Promise<InviteResult> {
  assertCanManageShop(viewer);
  if (!isUuid(id)) return { ok: false, reason: 'notFound' };

  const result = await withTenant(viewer.tenantId, async (tx) => {
    await lockTeam(tx, viewer.tenantId);
    const person = await tx.staff.findUnique({ where: { id }, select: { mobile: true, userId: true, active: true, invitedAt: true } });
    if (!person) return { ok: false as const, reason: 'notFound' as const };
    if (!person.active) return { ok: false as const, reason: 'inactive' as const };
    if (!person.mobile) return { ok: false as const, reason: 'noMobile' as const };
    if (person.userId) return { ok: false as const, reason: 'alreadyJoined' as const };

    const now = Date.now();
    if (person.invitedAt) {
      const waitMs = person.invitedAt.getTime() + REINVITE_AFTER_MINUTES * 60_000 - now;
      if (waitMs > 0) return { ok: false as const, reason: 'tooSoon' as const, minutes: Math.ceil(waitMs / 60_000) };
    }
    const sentToday = await tx.auditLog.count({ where: { action: 'staff.invited', at: { gt: new Date(now - 24 * 60 * 60_000) } } });
    if (sentToday >= INVITATIONS_PER_DAY) return { ok: false as const, reason: 'dailyLimit' as const };

    await tx.staff.update({ where: { id }, data: { invitedAt: new Date(now) } });
    await audit(tx, { actorId: viewer.staffId, action: 'staff.invited', entity: 'staff', entityId: id });
    const shop = await tx.tenant.findUniqueOrThrow({ where: { id: viewer.tenantId }, select: { nameAr: true, nameEn: true } });
    return { ok: true as const, mobile: person.mobile, shop };
  });
  if (!result.ok) return result;

  const url = new URL('/sign-in', env().APP_URL).toString();
  const body = [
    smsTexts('ar')('invitation', { shop: result.shop.nameAr, url }),
    smsTexts('en')('invitation', { shop: result.shop.nameEn ?? result.shop.nameAr, url }),
  ].join('\n\n');
  await smsProvider().send({ to: result.mobile, body });
  return { ok: true, mobile: result.mobile };
}

export type RemoveAccessResult = { ok: true } | { ok: false; reason: 'notFound' | 'keepOwner' };

/** Disconnects a person's account (or cancels their invitation). They stay on the team. */
export async function removeAccess(viewer: Viewer, id: string): Promise<RemoveAccessResult> {
  assertCanManageShop(viewer);
  if (!isUuid(id)) return { ok: false, reason: 'notFound' };
  return withTenant(viewer.tenantId, async (tx): Promise<RemoveAccessResult> => {
    await lockTeam(tx, viewer.tenantId);
    const team = await tx.staff.findMany({ select: { id: true, role: true, active: true, userId: true } });
    const person = team.find((s) => s.id === id);
    if (!person) return { ok: false, reason: 'notFound' };
    const seats: TeamSeat[] = team.map((s) => ({ id: s.id, role: s.role, active: s.active, joined: s.userId !== null }));
    if (!keepsAnOwner(seats, { id, role: person.role, active: person.active, joined: false })) return { ok: false, reason: 'keepOwner' };
    await tx.staff.update({ where: { id }, data: { userId: null, invitedAt: null } });
    await audit(tx, { actorId: viewer.staffId, action: 'staff.access_removed', entity: 'staff', entityId: id });
    return { ok: true };
  });
}
