import 'server-only';
import { inviteEnds, inviteOpen } from '@/domain/accounts';
import { pinGate } from '@/domain/production';
import { hasDailyCapacity, keepsAnOwner, type Role, type TeamSeat } from '@/domain/roles';
import { audit } from './audit';
import { accountLabels } from './auth/accounts';
import { newToken, tokenHash } from './auth/crypto';
import { db } from './db';
import { env } from './env';
import { isUuid } from './ids';
import { overLimit, type PlanLimit } from './limits';
import { builtPort } from './modules/gate';
import { saveOnce, type SavedBefore, type Send } from './once';
import { releaseStages } from './production';
import { withTenant, type TenantDb } from './tenant';
import { assertCanManageShop, type Viewer } from './permissions';

/** Invitation links a shop may make per day. */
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
  /** When the invitation link stops working, while it works */
  inviteEndsAt: Date | null;
  /** The account a person who joined signs in with: its email address, or its number */
  account: { email: string | null; mobile: string | null } | null;
  pin: PinState;
}

export async function listTeam(viewer: Viewer): Promise<TeamRow[]> {
  assertCanManageShop(viewer);
  const rows = await withTenant(viewer.tenantId, (tx) =>
    tx.staff.findMany({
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
        inviteTokenHash: true,
        pinHash: true,
        pinFailures: true,
        pinLockedUntil: true,
        branch: { select: { nameAr: true, nameEn: true } },
      },
    }),
  );
  const now = new Date();
  // The addresses of the accounts that joined: global rows, read by the auth module.
  const accounts = await accountLabels(rows.flatMap((r) => (r.userId ? [r.userId] : [])));
  return rows.map(({ branch, userId, invitedAt, inviteTokenHash, pinHash, pinFailures, pinLockedUntil, ...r }): TeamRow => {
    const invited = !userId && inviteTokenHash !== null && inviteOpen(invitedAt, now);
    return {
      ...r,
      branchNameAr: branch.nameAr,
      branchNameEn: branch.nameEn,
      access: userId ? 'joined' : invited ? 'invited' : 'none',
      inviteEndsAt: invited && invitedAt ? inviteEnds(invitedAt) : null,
      account: userId ? (accounts.get(userId) ?? null) : null,
      pin: pinHash ? (({ open: 'set', wait: 'wait', stopped: 'stopped' }) as const)[pinGate(pinFailures, pinLockedUntil, now).state] : 'none',
    };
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
  /** released: pieces at their stage now that went back to everyone of it (decision 355), when they left or changed jobs */
  | { ok: true; id: string; released?: number }
  | { ok: false; reason: 'notFound' | 'mobileTaken' | 'keepOwner' | 'branchInactive' }
  /** The shop's plan covers no more people (decision 317). */
  | ({ ok: false } & PlanLimit)
  | SavedBefore<{ ok: true; id: string; released?: number }>;

/**
 * One change to a shop's team at a time: two owners changing each other's role at once can't
 * both see the other still an owner and leave none, and invitations can't pass the day's limit
 * together.
 */
async function lockTeam(tx: TenantDb, tenantId: string): Promise<void> {
  await tx.$executeRaw`SELECT pg_advisory_xact_lock(hashtext(${`team:${tenantId}`}))`;
}

/**
 * Adds a person (id null) or changes one. The number is the person's contact: changing it leaves
 * their account joined (decision 257). Deactivating them cancels their invitation link, and the
 * pieces waiting for them go back to everyone of that stage. Adding an active person, or making one
 * active again, is refused beyond what the shop's plan covers.
 */
export async function saveStaff(viewer: Viewer, id: string | null, input: StaffInput, send: Send | null = null): Promise<SaveStaffResult> {
  assertCanManageShop(viewer);
  if (id !== null && !isUuid(id)) return { ok: false, reason: 'notFound' };
  if (!isUuid(input.branchId)) return { ok: false, reason: 'branchInactive' };

  return saveOnce(viewer.tenantId, send, `staff:${id ?? 'new'}`, async (tx): Promise<SaveStaffResult> => {
    await lockTeam(tx, viewer.tenantId);
    const existing = id
      ? await tx.staff.findUnique({
          where: { id },
          select: { nameAr: true, nameEn: true, mobile: true, role: true, branchId: true, dailyCapacity: true, active: true, userId: true },
        })
      : null;
    if (id && !existing) return { ok: false, reason: 'notFound' };
    if (input.active && !existing?.active) {
      const over = await overLimit(tx, viewer.tenantId, 'team');
      if (over) return { ok: false, ...over };
    }

    const branch = await tx.branch.findUnique({ where: { id: input.branchId }, select: { active: true } });
    if (!branch || (input.active && !branch.active)) return { ok: false, reason: 'branchInactive' };

    if (input.mobile) {
      const holder = await tx.staff.findFirst({ where: { mobile: input.mobile, ...(id ? { id: { not: id } } : {}) }, select: { id: true } });
      if (holder) return { ok: false, reason: 'mobileTaken' };
    }

    const team: TeamSeat[] = (await tx.staff.findMany({ select: { id: true, role: true, active: true, userId: true } })).map((s) => ({
      id: s.id,
      role: s.role,
      active: s.active,
      joined: s.userId !== null,
    }));
    const seat: TeamSeat = { id: id ?? 'new', role: input.role, active: input.active, joined: !!existing?.userId };
    if (!keepsAnOwner(team, seat)) return { ok: false, reason: 'keepOwner' };

    const data = {
      ...input,
      dailyCapacity: hasDailyCapacity(input.role) ? input.dailyCapacity : null,
      // The tablet PIN is for the workshop roles only.
      ...(hasDailyCapacity(input.role) ? {} : { pinHash: null, pinFailures: 0, pinFailedSince: null, pinLockedUntil: null }),
      ...(!input.active ? { invitedAt: null, inviteTokenHash: null } : {}),
    };

    if (!id || !existing) {
      const created = await tx.staff.create({ data, select: { id: true } });
      await audit(tx, { actorId: viewer.staffId, action: 'staff.created', entity: 'staff', entityId: created.id, after: { ...data } });
      return { ok: true, id: created.id };
    }
    if (existing.active !== input.active) await builtPort('team')?.personChanged?.(tx, id, input.active, viewer.staffId, new Date());
    await tx.staff.update({ where: { id }, data });
    const { userId: _userId, ...before } = existing;
    const action = existing.role !== input.role ? 'staff.role_changed' : existing.active && !input.active ? 'staff.deactivated' : 'staff.updated';
    await audit(tx, { actorId: viewer.staffId, action, entity: 'staff', entityId: id, before, after: { ...data } });
    const leaves = existing.role !== input.role || (existing.active && !input.active);
    const released = leaves ? await releaseStages(tx, { id, role: input.role, active: input.active }, viewer.staffId) : 0;
    return { ok: true, id, ...(released ? { released } : {}) };
  });
}

export type InviteResult =
  /** `url`: the link to send, shown once (only its hash is kept); `endsAt`: when it stops working */
  | { ok: true; url: string; endsAt: Date }
  | { ok: false; reason: 'notFound' | 'inactive' | 'alreadyJoined' | 'dailyLimit' };

/**
 * Makes a person's invitation link (decision 257): it works once, for 7 days, and replaces the
 * one made before. The owner sends it; Khayt sends nothing.
 */
export async function inviteStaff(viewer: Viewer, id: string): Promise<InviteResult> {
  assertCanManageShop(viewer);
  if (!isUuid(id)) return { ok: false, reason: 'notFound' };
  const token = newToken();

  return withTenant(viewer.tenantId, async (tx): Promise<InviteResult> => {
    await lockTeam(tx, viewer.tenantId);
    const person = await tx.staff.findUnique({ where: { id }, select: { userId: true, active: true } });
    if (!person) return { ok: false, reason: 'notFound' };
    if (!person.active) return { ok: false, reason: 'inactive' };
    if (person.userId) return { ok: false, reason: 'alreadyJoined' };

    const now = new Date();
    const madeToday = await tx.auditLog.count({ where: { action: 'staff.invited', at: { gt: new Date(now.getTime() - 24 * 60 * 60_000) } } });
    if (madeToday >= INVITATIONS_PER_DAY) return { ok: false, reason: 'dailyLimit' };

    await tx.staff.update({ where: { id }, data: { invitedAt: now, inviteTokenHash: tokenHash(token) } });
    await audit(tx, { actorId: viewer.staffId, action: 'staff.invited', entity: 'staff', entityId: id });
    return { ok: true, url: new URL(`/join/${token}`, env().APP_URL).toString(), endsAt: inviteEnds(now) };
  });
}

/** What an invitation link's page shows: the shop, the name it was made for, and the role. */
export interface Invitation {
  tenantId: string;
  staffId: string;
  role: Role;
  nameAr: string;
  nameEn: string | null;
  shopNameAr: string;
  shopNameEn: string | null;
}

/**
 * The invitation a link's token opens, while it works. The page knows only the token: this reads
 * that one staff row through the staff_by_invite_token policy (and its shop through
 * tenants_of_member), in a transaction of its own.
 */
export async function invitationByToken(token: string): Promise<Invitation | null> {
  if (!/^[A-Za-z0-9_-]{43}$/.test(token)) return null;
  const row = await db().$transaction(async (tx) => {
    await tx.$executeRaw`SELECT set_config('app.invite_token_hash', ${tokenHash(token)}, true)`;
    return tx.staff.findFirst({
      where: { inviteTokenHash: tokenHash(token) },
      select: { id: true, tenantId: true, role: true, nameAr: true, nameEn: true, invitedAt: true, tenant: { select: { nameAr: true, nameEn: true } } },
    });
  });
  if (!row || !inviteOpen(row.invitedAt, new Date())) return null;
  return { tenantId: row.tenantId, staffId: row.id, role: row.role, nameAr: row.nameAr, nameEn: row.nameEn, shopNameAr: row.tenant.nameAr, shopNameEn: row.tenant.nameEn };
}

export type JoinResult = { ok: true; tenantId: string } | { ok: false; reason: 'invalid' | 'alreadyMember' };

/**
 * Joins the shop a link invites to, with the account signed in: the person's place gets the
 * account, and the link is spent. Checked again in the shop, under the team's lock.
 */
export async function joinWithInvitation(token: string, userId: string): Promise<JoinResult> {
  const invitation = await invitationByToken(token);
  if (!invitation) return { ok: false, reason: 'invalid' };
  return withTenant(invitation.tenantId, async (tx): Promise<JoinResult> => {
    await lockTeam(tx, invitation.tenantId);
    if (await tx.staff.findFirst({ where: { userId }, select: { id: true } })) return { ok: false, reason: 'alreadyMember' };
    const seat = await tx.staff.findUnique({ where: { id: invitation.staffId }, select: { userId: true, active: true, invitedAt: true, inviteTokenHash: true } });
    if (!seat || seat.userId || !seat.active || seat.inviteTokenHash !== tokenHash(token) || !inviteOpen(seat.invitedAt, new Date())) {
      return { ok: false, reason: 'invalid' };
    }
    await tx.staff.update({ where: { id: invitation.staffId }, data: { userId, invitedAt: null, inviteTokenHash: null } });
    await audit(tx, { actorId: invitation.staffId, action: 'staff.joined', entity: 'staff', entityId: invitation.staffId });
    return { ok: true, tenantId: invitation.tenantId };
  });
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
    await tx.staff.update({ where: { id }, data: { userId: null, invitedAt: null, inviteTokenHash: null } });
    await audit(tx, { actorId: viewer.staffId, action: 'staff.access_removed', entity: 'staff', entityId: id });
    return { ok: true };
  });
}
