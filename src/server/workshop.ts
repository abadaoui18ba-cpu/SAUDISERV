import 'server-only';
import { cookies } from 'next/headers';
import { cache } from 'react';
import {
  afterWrongPin,
  DEVICE_IDLE_DAYS,
  DEVICE_MAX_DAYS,
  DEVICE_NAME_MAX,
  isObviousPin,
  parsePin,
  pinFailuresNow,
  pinGate,
  pinTriesLeft,
  stageOfRole,
  WORK_STAGES,
  WORKER_IDLE_MINUTES,
  type WorkStage,
} from '@/domain/production';
import { WORKSHOP_ROLES, hasDailyCapacity, type Role } from '@/domain/roles';
import { isLocked } from '@/domain/subscription';
import type { Prisma } from '@/generated/prisma/client';
import { audit } from './audit';
import { newToken, sameHash, tokenHash } from './auth/crypto';
import { pinHash } from './auth/pin-hash';
import { db } from './db';
import { env, secureCookies } from './env';
import { isUuid } from './ids';
import { overLimit, type PlanLimit } from './limits';
import { askModule } from './modules/gate';
import type { ProductionActor, StaffName } from './production';
import { withTenant, type TenantDb } from './tenant';
import { assertCanManageShop, type Viewer } from './permissions';

/**
 * The workshop tablet (brief section 4): the owner signs a tablet in once; it then opens only the
 * workshop screen, where each worker taps their name and types their 4-digit PIN to take and
 * finish pieces. One worker at a time is signed in on it, until they lock it or stop using it.
 *
 * The tablet's cookie holds a random token; the database keeps its hash. A request knows only the
 * token, not the shop: this module sets app.device_token_hash and reads that one row (policy
 * device_by_token), which says which shop to work in.
 */

export const DEVICE_COOKIE = 'khayt_device';

const DAY_MS = 24 * 60 * 60 * 1000;
const HOUR_MS = 60 * 60 * 1000;
const TOKEN = /^[A-Za-z0-9_-]{43}$/;

/** A PIN is kept as a keyed hash bound to the person, so the database alone can't tell it. */
const pinHashOf = (staffId: string, pin: string) => pinHash(env().AUTH_SECRET, staffId, pin);

/* ---------- setting a tablet up ---------- */

export type CreateDeviceResult = { ok: true; token: string } | { ok: false; reason: 'name' } | ({ ok: false } & PlanLimit);

/** Registers a workshop tablet for the shop; the token is what its cookie holds. The owner only. */
export async function createDevice(viewer: Viewer, typedName: string): Promise<CreateDeviceResult> {
  assertCanManageShop(viewer);
  const name = typedName.trim().replace(/\s+/g, ' ');
  if (!name || name.length > DEVICE_NAME_MAX) return { ok: false, reason: 'name' };
  const token = newToken();
  // The shop's plan may cover no more tablets (decision 317).
  const over = await withTenant(viewer.tenantId, async (tx) => {
    const refused = await overLimit(tx, viewer.tenantId, 'tablets');
    if (refused) return refused;
    const device = await tx.workshopDevice.create({
      data: { name, tokenHash: tokenHash(token), setUpById: viewer.staffId, expiresAt: new Date(Date.now() + DEVICE_IDLE_DAYS * DAY_MS) },
      select: { id: true },
    });
    await audit(tx, { actorId: viewer.staffId, action: 'device.set_up', entity: 'workshop_device', entityId: device.id, after: { name } });
    return null;
  });
  return over ? { ok: false, ...over } : { ok: true, token };
}

/**
 * Makes this browser the shop's workshop tablet. Only the owner does it; the caller then ends the
 * owner's own session on this device, so the shared tablet keeps none of the owner's powers.
 */
export async function setUpDevice(viewer: Viewer, typedName: string): Promise<{ ok: true } | Exclude<CreateDeviceResult, { ok: true }>> {
  const created = await createDevice(viewer, typedName);
  if (!created.ok) return created;
  (await cookies()).set(DEVICE_COOKIE, created.token, {
    httpOnly: true,
    sameSite: 'lax',
    secure: secureCookies(),
    path: '/',
    maxAge: DEVICE_MAX_DAYS * 24 * 60 * 60,
  });
  return { ok: true };
}

export interface DeviceRow {
  id: string;
  name: string;
  createdAt: Date;
  lastSeenAt: Date;
  setUpByAr: string;
  setUpByEn: string | null;
  /** This browser is the tablet */
  current: boolean;
}

/** The shop's tablets, for the owner; currentId is this browser's tablet, if it is one. */
export async function listDevices(viewer: Viewer, currentId: string | null): Promise<DeviceRow[]> {
  assertCanManageShop(viewer);
  const now = new Date();
  return withTenant(viewer.tenantId, async (tx) => {
    const rows = await tx.workshopDevice.findMany({
      where: { expiresAt: { gt: now } },
      orderBy: [{ createdAt: 'asc' }, { id: 'asc' }],
      select: { id: true, name: true, createdAt: true, lastSeenAt: true, setUpBy: { select: { nameAr: true, nameEn: true } } },
    });
    return rows.map((r) => ({
      id: r.id,
      name: r.name,
      createdAt: r.createdAt,
      lastSeenAt: r.lastSeenAt,
      setUpByAr: r.setUpBy.nameAr,
      setUpByEn: r.setUpBy.nameEn,
      current: currentId === r.id,
    }));
  });
}

/** Signs a tablet out for good; it shows the sign-in page from its next request. */
export async function signOutDevice(viewer: Viewer, id: string): Promise<boolean> {
  assertCanManageShop(viewer);
  if (!isUuid(id)) return false;
  return withTenant(viewer.tenantId, async (tx) => {
    const device = await tx.workshopDevice.findUnique({ where: { id }, select: { name: true } });
    if (!device) return false;
    await tx.workshopDevice.delete({ where: { id } });
    await audit(tx, { actorId: viewer.staffId, action: 'device.signed_out', entity: 'workshop_device', entityId: id, before: { name: device.name } });
    return true;
  });
}

/* ---------- the tablet of this request ---------- */

export interface DeviceWorker extends StaffName {
  role: Role;
  stage: WorkStage;
  /** When their time on the tablet ends unless they do something on it */
  until: Date;
}

export interface CurrentDevice {
  id: string;
  tenantId: string;
  name: string;
  shopNameAr: string;
  shopNameEn: string | null;
  isDemo: boolean;
  /** Khayt's team paused the shop (decision 281): the tablet says so, and nobody works on it */
  paused: boolean;
  /** The shop's free days or paid time ended (decision 294): the same */
  locked: boolean;
  /** The worker signed in with their PIN, while their time lasts; never while the shop is paused or locked */
  worker: DeviceWorker | null;
}

async function findDeviceId(token: string): Promise<{ id: string; tenantId: string } | null> {
  const hash = tokenHash(token);
  return db().$transaction(async (tx) => {
    await tx.$executeRaw`SELECT set_config('app.device_token_hash', ${hash}, true)`;
    return tx.workshopDevice.findUnique({ where: { tokenHash: hash }, select: { id: true, tenantId: true } });
  });
}

/** The workshop tablet a token names, if it is live. Extends it, at most once an hour, while in use. */
export async function deviceByToken(token: string | undefined): Promise<CurrentDevice | null> {
  if (!token || !TOKEN.test(token)) return null;
  const found = await findDeviceId(token);
  if (!found) return null;
  const now = new Date();
  return withTenant(found.tenantId, async (tx) => {
    const d = await tx.workshopDevice.findUnique({
      where: { id: found.id },
      select: {
        id: true,
        name: true,
        createdAt: true,
        lastSeenAt: true,
        expiresAt: true,
        workerUntil: true,
        worker: { select: { id: true, nameAr: true, nameEn: true, role: true, active: true } },
        tenant: { select: { nameAr: true, nameEn: true, isDemo: true, suspendedAt: true, trialStartsAt: true, trialEndsAt: true, paidUntil: true } },
      },
    });
    if (!d || d.expiresAt <= now) return null;
    if (now.getTime() - d.lastSeenAt.getTime() > HOUR_MS) {
      const latest = d.createdAt.getTime() + DEVICE_MAX_DAYS * DAY_MS;
      await tx.workshopDevice.update({
        where: { id: d.id },
        data: { lastSeenAt: now, expiresAt: new Date(Math.min(now.getTime() + DEVICE_IDLE_DAYS * DAY_MS, latest)) },
      });
    }
    const paused = d.tenant.suspendedAt !== null;
    const locked = isLocked(d.tenant, now);
    const w = paused || locked ? null : d.worker;
    const stage = w ? stageOfRole(w.role) : null;
    const signedIn = w && stage && w.active && d.workerUntil && d.workerUntil > now;
    return {
      id: d.id,
      tenantId: found.tenantId,
      name: d.name,
      shopNameAr: d.tenant.nameAr,
      shopNameEn: d.tenant.nameEn,
      isDemo: d.tenant.isDemo,
      paused,
      locked,
      worker: signedIn && d.workerUntil ? { id: w.id, nameAr: w.nameAr, nameEn: w.nameEn, role: w.role, stage, until: d.workerUntil } : null,
    };
  });
}

/** The workshop tablet this request comes from, by its cookie. */
export const currentDevice = cache(async (): Promise<CurrentDevice | null> => deviceByToken((await cookies()).get(DEVICE_COOKIE)?.value));

/**
 * The worker on the tablet, as the one looking at their pieces. Looking doesn't start their time
 * again: only what they do keeps the tablet theirs (deviceActor). Null when nobody is signed in.
 */
export function tabletViewer(device: CurrentDevice | null): ProductionActor | null {
  if (!device?.worker) return null;
  return { tenantId: device.tenantId, staffId: device.worker.id, role: device.worker.role };
}

/** The worker on the tablet, as the one acting; their time on it starts again. Null when nobody is signed in. */
export async function deviceActor(device: CurrentDevice | null): Promise<ProductionActor | null> {
  if (!device?.worker) return null;
  const worker = device.worker;
  await withTenant(device.tenantId, (tx) =>
    tx.workshopDevice.update({ where: { id: device.id }, data: { workerUntil: new Date(Date.now() + WORKER_IDLE_MINUTES * 60_000) } }),
  );
  return { tenantId: device.tenantId, staffId: worker.id, role: worker.role };
}

/* ---------- workers and their PINs ---------- */

export interface TabletWorker extends StaffName {
  role: Role;
  stage: WorkStage;
  hasPin: boolean;
  /** Too many wrong PINs: waiting, or stopped until the owner sets a new PIN */
  gate: 'open' | 'wait' | 'stopped';
}

/** The names on the tablet's first screen: the shop's active workshop workers, by stage. */
export async function tabletWorkers(device: CurrentDevice): Promise<TabletWorker[]> {
  const now = new Date();
  return withTenant(device.tenantId, async (tx) => {
    const rows = await tx.staff.findMany({
      where: { active: true, role: { in: [...WORKSHOP_ROLES] } },
      orderBy: [{ createdAt: 'asc' }, { id: 'asc' }],
      select: { id: true, nameAr: true, nameEn: true, role: true, pinHash: true, pinFailures: true, pinLockedUntil: true },
    });
    return rows
      .map((r) => ({
        id: r.id,
        nameAr: r.nameAr,
        nameEn: r.nameEn,
        role: r.role,
        stage: stageOfRole(r.role) as WorkStage,
        hasPin: r.pinHash !== null,
        gate: pinGate(r.pinFailures, r.pinLockedUntil, now).state,
      }))
      .sort((a, b) => WORK_STAGES.indexOf(a.stage) - WORK_STAGES.indexOf(b.stage));
  });
}

/** What is wrong with a PIN typed for somebody. */
export type PinRefusal =
  | { ok: false; reason: 'notFound' | 'noPin' | 'stopped' }
  | { ok: false; reason: 'invalid' }
  | { ok: false; reason: 'wrong'; triesLeft: number; stopped: boolean }
  | { ok: false; reason: 'wait'; until: Date };

export type UnlockResult = { ok: true } | PinRefusal;

/**
 * Checks a worker's PIN, wherever it is typed (`where`: the tablet, or their own page), with their row held. Every
 * fifth wrong one within a day makes them wait 15 minutes; ten stop the PIN until the owner sets a new one. Each
 * wrong one is in the activity log, so the owner sees someone trying another worker's PIN.
 */
export async function checkPin(tx: TenantDb, staffId: string, typedPin: string, where: Prisma.InputJsonObject, now: Date): Promise<UnlockResult> {
  await tx.$queryRaw`SELECT id FROM staff WHERE id = ${staffId}::uuid FOR UPDATE`;
  const s = await tx.staff.findUnique({
    where: { id: staffId },
    select: { role: true, active: true, pinHash: true, pinFailures: true, pinFailedSince: true, pinLockedUntil: true },
  });
  if (!s || !s.active || !stageOfRole(s.role)) return { ok: false, reason: 'notFound' };
  if (!s.pinHash) return { ok: false, reason: 'noPin' };
  const failures = pinFailuresNow(s.pinFailures, s.pinFailedSince, now);
  const gate = pinGate(failures, s.pinLockedUntil, now);
  if (gate.state === 'stopped') return { ok: false, reason: 'stopped' };
  if (gate.state === 'wait') return { ok: false, reason: 'wait', until: gate.until };
  const pin = parsePin(typedPin);
  if (!pin) return { ok: false, reason: 'invalid' };

  if (!sameHash(pinHashOf(staffId, pin), s.pinHash)) {
    const next = afterWrongPin(failures, now);
    await tx.staff.update({
      where: { id: staffId },
      data: { pinFailures: next.failures, pinFailedSince: failures === 0 ? now : s.pinFailedSince, pinLockedUntil: next.lockedUntil },
    });
    const after = pinGate(next.failures, next.lockedUntil, now);
    const action = after.state === 'stopped' ? 'staff.pin_stopped' : after.state === 'wait' ? 'staff.pin_locked' : 'staff.pin_wrong';
    await audit(tx, { actorId: null, action, entity: 'staff', entityId: staffId, after: { ...where, failures: next.failures } });
    if (after.state === 'wait') return { ok: false, reason: 'wait', until: after.until };
    return { ok: false, reason: 'wrong', triesLeft: pinTriesLeft(next.failures), stopped: after.state === 'stopped' };
  }
  // A right PIN leaves the day's wrong ones counting; once they no longer count, they go.
  if (failures === 0 && (s.pinFailures > 0 || s.pinLockedUntil)) {
    await tx.staff.update({ where: { id: staffId }, data: { pinFailures: 0, pinFailedSince: null, pinLockedUntil: null } });
  }
  return { ok: true };
}

/** A worker signs in on the tablet with their PIN. */
export async function unlockWorker(device: CurrentDevice, staffId: string, typedPin: string): Promise<UnlockResult> {
  // Nobody works on the tablet of a paused or locked shop (decisions 281 and 294); its page says so.
  if (device.paused || device.locked || !isUuid(staffId)) return { ok: false, reason: 'notFound' };
  const now = new Date();
  return withTenant(device.tenantId, async (tx) => {
    const right = await checkPin(tx, staffId, typedPin, { device: device.id }, now);
    if (right.ok) await tx.workshopDevice.update({ where: { id: device.id }, data: { workerId: staffId, workerUntil: new Date(now.getTime() + WORKER_IDLE_MINUTES * 60_000) } });
    return right;
  });
}

/** The worker is done with the tablet: it goes back to the names. */
export async function lockDevice(device: CurrentDevice): Promise<void> {
  await withTenant(device.tenantId, (tx) => tx.workshopDevice.update({ where: { id: device.id }, data: { workerId: null, workerUntil: null } }));
}

export type SetPinResult = { ok: true } | { ok: false; reason: 'notFound' | 'notWorkshop' | 'invalid' | 'obvious' };

/** The owner sets a worker's PIN (or a new one after it stopped), or removes it. */
export async function setWorkerPin(viewer: Viewer, staffId: string, typedPin: string | null): Promise<SetPinResult> {
  assertCanManageShop(viewer);
  if (!isUuid(staffId)) return { ok: false, reason: 'notFound' };
  const pin = typedPin === null ? null : parsePin(typedPin);
  if (typedPin !== null && !pin) return { ok: false, reason: 'invalid' };
  if (pin && isObviousPin(pin)) return { ok: false, reason: 'obvious' };
  return withTenant(viewer.tenantId, async (tx) => {
    const s = await tx.staff.findUnique({ where: { id: staffId }, select: { role: true, pinHash: true } });
    if (!s) return { ok: false, reason: 'notFound' };
    if (!hasDailyCapacity(s.role)) return { ok: false, reason: 'notWorkshop' };
    await tx.staff.update({ where: { id: staffId }, data: { pinHash: pin ? pinHashOf(staffId, pin) : null, pinFailures: 0, pinFailedSince: null, pinLockedUntil: null } });
    if (!pin) {
      // Nobody stays signed in on a tablet with a PIN that no longer exists.
      await tx.workshopDevice.updateMany({ where: { workerId: staffId }, data: { workerId: null, workerUntil: null } });
    }
    await audit(tx, { actorId: viewer.staffId, action: pin ? 'staff.pin_set' : 'staff.pin_removed', entity: 'staff', entityId: staffId });
    return { ok: true };
  });
}

/** Whether the worker signed in on the tablet is at work, where the shop follows attendance (the People section); null where it doesn't. */
export async function tabletClock(actor: { tenantId: string; staffId: string }, now: Date = new Date()): Promise<{ inNow: boolean; at: Date | null } | null> {
  return withTenant(actor.tenantId, (tx) => askModule(tx, 'team', (p) => p.clockOf?.(tx, actor.staffId, now), now));
}

/** They come in, or go home. False when it wasn't recorded: it was already, or the section doesn't work now. */
export async function clockWorker(actor: { tenantId: string; staffId: string }, kind: 'in' | 'out', now: Date = new Date()): Promise<boolean> {
  return (await withTenant(actor.tenantId, (tx) => askModule(tx, 'team', (p) => p.clock?.(tx, actor.staffId, kind, now), now))) ?? false;
}
