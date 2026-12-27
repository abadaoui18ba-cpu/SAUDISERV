import 'server-only';
import { type Day, type Month, monthOf, riyadhDay, riyadhMoment } from '@/domain/calendar';
import { zoneCheck, isSpot, type DayRecord, type MarkKind } from '@/domain/modules/team/attendance';
import { isWorkerLanguage, type WorkerLanguage } from '@/domain/modules/team/file';
import type { Stretch } from '@/domain/modules/team/hours';
import { paperState, type PaperKind } from '@/domain/modules/team/papers';
import type { WorkerWords } from '@/domain/modules/team/words';
import { readAmount } from '@/domain/payout';
import { isLocked } from '@/domain/subscription';
import { audit } from '../../audit';
import { db } from '../../db';
import { isUuid, uuidv7 } from '../../ids';
import { LINK_TOKEN, linkHash, linkHashFor, linkToken, linkUrl } from '../../link-tokens';
import type { Viewer } from '../../permissions';
import { getFile, type StoredFile } from '../../storage';
import { withTenant, type TenantDb } from '../../tenant';
import { checkPin, type PinRefusal } from '../../workshop';
import { assertModule, moduleRunning } from '../gate';
import { assertRunsPeople } from './access';
import { ADVANCE_MAX } from './advances';
import { addMark } from './attendance';
import { clockOf } from './desk';
import { addLeave } from './leave';
import { advancesLeft, attendanceOf, dayOf, isFiled, leaveLeftOf, loadLeaves, loadPeople, loadPlaces, lockPerson, piecesBetween, plansOf, worksOn, type FiledPerson } from './load';
import { ALGORITHMS, CHALLENGE_MS, checkSigned, newChallenge, readNewKey, relyingParty, type NewKey, type Signed } from './passkey';
import { draftLines } from './pay';

/*
 * A worker's own page (decisions 448 to 451 and 456): opened by a private link that the owner sends them, in their
 * language, with no app and no password. It shows them their own attendance, pieces and pay, and takes their
 * requests. The page knows only its token: the database lets this file read the one row whose hash it
 * names (policy worker_by_token), which says which shop to work in.
 */

/* ------------------------------------------------------------------ The link, made by the owner */

export type LinkResult = { ok: true; url: string; language: WorkerLanguage; mobile: string | null; shop: { nameAr: string; nameEn: string | null } } | { ok: false; reason: 'notFound' | 'left' };

/** The person's link, to send to them: the one that works, or a new one. `renew`: the one before stops, with the phone tied to it. */
export async function workerLink(viewer: Viewer, staffId: string, renew: boolean, now: Date = new Date()): Promise<LinkResult> {
  assertRunsPeople(viewer);
  if (!isUuid(staffId)) return { ok: false, reason: 'notFound' };
  return withTenant(viewer.tenantId, async (tx): Promise<LinkResult> => {
    await assertModule(tx, 'team', now);
    if (!(await lockPerson(tx, staffId))) return { ok: false, reason: 'notFound' };
    const [person] = (await loadPeople(tx, null, [staffId])).filter(isFiled);
    if (!person) return { ok: false, reason: 'notFound' };
    if (!person.active || !worksOn(person, riyadhDay(now))) return { ok: false, reason: 'left' };
    const live = await tx.teamPhone.findFirst({ where: { staffId, revokedAt: null }, select: { id: true, tokenHash: true } });
    // Made with an AUTH_SECRET that was changed since, its address can't be made again.
    const usable = live && !renew && live.tokenHash === linkHashFor('worker', live.id) ? live : null;
    if (live && !usable) await tx.teamPhone.update({ where: { id: live.id }, data: { revokedAt: now } });
    const id = usable?.id ?? uuidv7();
    if (!usable) {
      await tx.teamPhone.create({ data: { id, staffId, tokenHash: linkHashFor('worker', id), createdAt: now } });
      await audit(tx, { actorId: viewer.staffId, action: 'team.link_made', entity: 'staff', entityId: staffId, after: { again: live !== null } });
    }
    const shop = await tx.tenant.findFirstOrThrow({ select: { nameAr: true, nameEn: true } });
    return { ok: true, url: linkUrl('worker', linkToken('worker', id)), language: person.file.language, mobile: person.mobile, shop };
  });
}

/** Stops the person's page at once: a phone that was lost, or somebody who left. */
export async function stopLink(viewer: Viewer, staffId: string, now: Date = new Date()): Promise<boolean> {
  assertRunsPeople(viewer);
  if (!isUuid(staffId)) return false;
  return withTenant(viewer.tenantId, async (tx) => {
    await assertModule(tx, 'team', now);
    const { count } = await tx.teamPhone.updateMany({ where: { staffId, revokedAt: null }, data: { revokedAt: now } });
    if (count) await audit(tx, { actorId: viewer.staffId, action: 'team.link_stopped', entity: 'staff', entityId: staffId });
    return count > 0;
  });
}

/* ------------------------------------------------------------------ The page */

async function findPhone(token: string): Promise<{ id: string; tenantId: string } | null> {
  if (!LINK_TOKEN.test(token)) return null;
  const hash = linkHash(token);
  return db().$transaction(async (tx) => {
    await tx.$executeRaw`SELECT set_config('app.worker_token_hash', ${hash}, true)`;
    return tx.teamPhone.findUnique({ where: { tokenHash: hash }, select: { id: true, tenantId: true } });
  });
}

interface Phone {
  id: string;
  staffId: string;
  accepted: boolean;
  key: { credentialId: string; publicKey: string; counter: bigint } | null;
  challenge: string | null;
  person: FiledPerson;
}

export type Closed = { state: 'stopped'; language: WorkerLanguage };

/** Works in the shop as the worker whose link it is; null when the link, the person, the section or the shop no longer works. */
async function asWorker<T>(token: string, now: Date, work: (tx: TenantDb, phone: Phone) => Promise<T>, hold = false): Promise<T | null> {
  const found = await findPhone(token);
  if (!found) return null;
  return withTenant(found.tenantId, async (tx) => {
    const shop = await tx.tenant.findFirstOrThrow({ select: { suspendedAt: true, isDemo: true, trialStartsAt: true, trialEndsAt: true, paidUntil: true } });
    if (shop.suspendedAt || isLocked(shop, now) || !(await moduleRunning(tx, 'team', now))) return null;
    const row = await tx.teamPhone.findUnique({ where: { id: found.id } });
    if (!row || row.revokedAt || (hold && !(await lockPerson(tx, row.staffId)))) return null;
    // Read again once it is held: a challenge is used once, whoever comes second.
    const held = hold ? await tx.teamPhone.findUniqueOrThrow({ where: { id: found.id } }) : row;
    const [person] = (await loadPeople(tx, monthOf(riyadhDay(now)), [row.staffId])).filter(isFiled);
    if (held.revokedAt || !person?.active || !worksOn(person, riyadhDay(now))) return null;
    const fresh = held.challengeAt !== null && now.getTime() - held.challengeAt.getTime() < CHALLENGE_MS;
    return work(tx, {
      id: held.id, staffId: held.staffId, accepted: held.acceptedAt !== null, challenge: fresh ? held.challenge : null, person,
      key: held.credentialId && held.publicKey ? { credentialId: held.credentialId, publicKey: held.publicKey, counter: held.counter } : null,
    });
  });
}

export interface WorkerPage {
  state: 'notice' | 'open';
  language: WorkerLanguage;
  nameAr: string;
  nameEn: string | null;
  shop: { nameAr: string; nameEn: string | null; hasLogo: boolean };
  today: Day;
  /** Their hours today; null when the shop hasn't said them */
  hours: { off: boolean; stretches: Stretch[] } | null;
  attends: boolean;
  record: DayRecord | null;
  /** Whether they are in now, and since when; who came in yesterday evening is in until they go home. Null when nobody follows it */
  clock: { inNow: boolean; at: Date | null } | null;
  /** The shop said where it is */
  placed: boolean;
  /** They may check in with their PIN: their role has one, and the owner set it */
  pin: boolean;
  bound: boolean;
  pieces: { today: number; month: number } | null;
  /** What their pay comes to today, halalas; null once the month is agreed to */
  pay: number | null;
  slips: WorkerSlip[];
  leaveLeft: number | null;
  advanceLeft: number;
  asks: { id: string; what: 'leave' | 'advance'; kind: string | null; fromDay: Day | null; toDay: Day | null; amount: number | null; state: 'asked' | 'agreed' | 'refused' }[];
  papers: { kind: PaperKind; endsOn: Day; ended: boolean }[];
}

export interface WorkerSlip {
  id: string;
  month: Month;
  paidOn: Day | null;
  /** The lines that aren't nothing, in the order of a payslip; what is taken off is less than nothing */
  lines: { key: keyof WorkerWords; amount: number; detail: string | null }[];
  net: number;
}

/** What the page shows. Until they have read what is kept about them, only that. */
export async function openWorkerPage(token: string, byPerson = true, now: Date = new Date()): Promise<WorkerPage | Closed> {
  const page = await asWorker(token, now, async (tx, phone): Promise<WorkerPage> => {
    const { person } = phone, today = riyadhDay(now), month = monthOf(today);
    if (byPerson) await tx.teamPhone.update({ where: { id: phone.id }, data: { lastSeenAt: now } });
    const shop = await tx.tenant.findFirstOrThrow({ select: { nameAr: true, nameEn: true, logoKey: true } });
    const base = {
      language: person.file.language, nameAr: person.nameAr, nameEn: person.nameEn, shop: { nameAr: shop.nameAr, nameEn: shop.nameEn, hasLogo: shop.logoKey !== null }, today, attends: person.file.attends, bound: phone.key !== null,
      pin: (await tx.staff.count({ where: { id: person.id, pinHash: { not: null } } })) > 0,
    };
    if (!phone.accepted) return { ...base, state: 'notice', hours: null, record: null, clock: null, placed: false, pieces: null, pay: null, slips: [], leaveLeft: null, advanceLeft: 0, asks: [], papers: [] };
    const place = (await loadPlaces(tx)).get(person.branchId) ?? null, { plan } = (await plansOf(tx, today, today))(person.branchId, today);
    const record = (await attendanceOf(tx, [person], today, today, now)).get(person.id)?.records[0] ?? null;
    const leaves = await loadLeaves(tx, { staffId: person.id });
    const roll = await tx.teamPayroll.count({ where: { month, undoneAt: null } }), [draft] = roll ? [] : await draftLines(tx, month, now, [person.id]);
    const spans = [{ staffId: person.id, from: riyadhMoment(today), to: now }], done = await piecesBetween(tx, spans);
    const slips = await tx.teamPayslip.findMany({ where: { staffId: person.id, payroll: { undoneAt: null } }, orderBy: { payroll: { month: 'desc' } }, take: 12, include: { payroll: { select: { month: true } } } });
    const asks = await tx.teamAsk.findMany({ where: { staffId: person.id }, orderBy: { createdAt: 'desc' }, take: 3 });
    const papers = await tx.teamPaper.findMany({ where: { staffId: person.id }, orderBy: { endsOn: 'asc' }, select: { kind: true, endsOn: true } });
    return {
      ...base, state: 'open', hours: plan && { off: plan.off, stretches: plan.stretches }, record, clock: await clockOf(tx, person.id, now), placed: Boolean(place?.spot),
      pieces: person.file.pay === 'piece' ? { today: Math.max(0, done.get(person.id) ?? 0), month: draft?.pieces ?? slips.find((s) => s.payroll.month === month)?.pieces ?? 0 } : null, pay: draft?.net ?? null,
      slips: slips.map((s) => ({
        id: s.id, month: s.payroll.month, paidOn: s.paidOn && dayOf(s.paidOn), net: s.net,
        lines: ([
          ['basic', s.basic, null], ['housing', s.housing, null], ['other', s.other, null], ['pieces', s.piecePay, s.pieces ? `${s.pieces} × ${s.rate / 100}` : null], ['overtime', s.overtime, null], ['added', s.added, s.addedWhy],
          ['absence', -s.absence, s.absentDays ? String(s.absentDays) : null], [s.unpaidDays < 0 ? 'unpaidBack' : 'unpaid', -s.unpaid, s.unpaidDays ? String(Math.abs(s.unpaidDays)) : null], ['insurance', -s.insurance, null], ['instalment', -s.instalment, null], ['taken', -s.taken, s.takenWhy],
        ] as const).filter(([, amount]) => amount !== 0).map(([key, amount, detail]) => ({ key, amount, detail })),
      })),
      leaveLeft: leaveLeftOf(person, leaves, today), advanceLeft: (await advancesLeft(tx)).get(person.id) ?? 0,
      asks: [
        ...leaves.filter((l) => l.byWorker && l.state !== 'cancelled').sort((a, b) => b.createdAt.getTime() - a.createdAt.getTime()).slice(0, 3).map((l) => ({ id: l.id, what: 'leave' as const, kind: l.kind, fromDay: l.fromDay, toDay: l.toDay, amount: null, state: l.state as 'asked' | 'agreed' | 'refused' })),
        ...asks.map((a) => ({ id: a.id, what: 'advance' as const, kind: null, fromDay: null, toDay: null, amount: a.amount, state: a.state as 'asked' | 'agreed' | 'refused' })),
      ],
      papers: papers.map((p) => ({ kind: p.kind as PaperKind, endsOn: dayOf(p.endsOn), ended: paperState(dayOf(p.endsOn), today) === 'ended' })),
    };
  });
  return page ?? { state: 'stopped', language: 'ar' };
}

/** They read what is kept about them. */
export async function acceptNotice(token: string, now: Date = new Date()): Promise<boolean> {
  return (await asWorker(token, now, async (tx, phone) => {
    if (!phone.accepted) await tx.teamPhone.update({ where: { id: phone.id }, data: { acceptedAt: now } });
    return true;
  })) ?? false;
}

/** The language of their page, changed by them. */
export async function setWorkerLanguage(token: string, language: string, now: Date = new Date()): Promise<boolean> {
  if (!isWorkerLanguage(language)) return false;
  return (await asWorker(token, now, async (tx, phone) => {
    await tx.teamFile.updateMany({ where: { staffId: phone.staffId }, data: { language } });
    return true;
  })) ?? false;
}

/* ------------------------------------------------------------------ Tying the phone, and checking in */

export interface AskPhone {
  challenge: string;
  rpId: string;
  /** The key to sign with; null while the phone isn't tied */
  credentialId: string | null;
  /** For a new key: who it is of, as the phone keeps it */
  user: { id: string; name: string };
  algorithms: readonly number[];
}

/** Asks the phone to prove who holds it: what it must sign, once, within five minutes. */
export async function askPhone(token: string, now: Date = new Date()): Promise<AskPhone | null> {
  return asWorker(token, now, async (tx, phone) => {
    if (!phone.accepted) return null;
    const challenge = newChallenge();
    await tx.teamPhone.update({ where: { id: phone.id }, data: { challenge, challengeAt: now } });
    return { challenge, rpId: relyingParty().id, credentialId: phone.key?.credentialId ?? null, user: { id: Buffer.from(phone.staffId.replaceAll('-', ''), 'hex').toString('base64url'), name: phone.person.nameEn ?? phone.person.nameAr }, algorithms: ALGORITHMS };
  }, true);
}

/** Ties the phone: the first to open the link and pass its lock. Another phone needs a new link from the owner. */
export async function bindPhone(token: string, key: NewKey, now: Date = new Date()): Promise<boolean> {
  return (await asWorker(token, now, async (tx, phone) => {
    if (!phone.accepted || phone.key || !phone.challenge) return false;
    const made = readNewKey(key, phone.challenge);
    await tx.teamPhone.update({ where: { id: phone.id }, data: { challenge: null, challengeAt: null, ...(made && { credentialId: made.credentialId, publicKey: made.publicKey, counter: BigInt(made.counter), boundAt: now }) } });
    if (made) await audit(tx, { actorId: null, action: 'team.phone_bound', entity: 'staff', entityId: phone.staffId });
    return made !== null;
  }, true)) ?? false;
}

export type Proof = { signed: Signed } | { pin: string };
export type CheckResult =
  | { ok: true; kind: MarkKind; at: Date }
  | { ok: false; reason: 'stopped' | 'lock' | 'noPlace' | 'unsure' | 'already' }
  | { ok: false; reason: 'far'; distance: number }
  | { ok: false; reason: 'pin'; pin: PinRefusal };

/**
 * They came in, or went out: the phone's own lock (or the worker's PIN) says who, and its place at this moment
 * says where. The place is compared with the shop's and forgotten: only how far it was is kept.
 */
export async function checkFromPhone(token: string, kind: string, spot: { lat: number; lng: number; accuracy: number }, proof: Proof, now: Date = new Date()): Promise<CheckResult> {
  if (kind !== 'in' && kind !== 'out') return { ok: false, reason: 'lock' };
  const done = await asWorker(token, now, async (tx, phone): Promise<CheckResult> => {
    if (!phone.accepted || !phone.person.file.attends) return { ok: false, reason: 'stopped' };
    if ('signed' in proof) {
      const right = phone.key && phone.challenge ? checkSigned(proof.signed, phone.key, phone.challenge) : null;
      await tx.teamPhone.update({ where: { id: phone.id }, data: { challenge: null, challengeAt: null, ...(right && { counter: right.counter }) } });
      if (!right) return { ok: false, reason: 'lock' };
    } else {
      // A tied phone is asked for its own lock: a PIN can be told to a friend.
      if (phone.key) return { ok: false, reason: 'lock' };
      const right = await checkPin(tx, phone.staffId, proof.pin, { page: true }, now);
      if (!right.ok) return { ok: false, reason: 'pin', pin: right };
    }
    const place = (await loadPlaces(tx)).get(phone.person.branchId);
    if (!place?.spot) return { ok: false, reason: 'noPlace' };
    if (!isSpot(spot)) return { ok: false, reason: 'unsure' };
    const zone = zoneCheck(place.spot, place.radius, spot);
    if (!zone.ok) return zone.reason === 'far' ? { ok: false, reason: 'far', distance: zone.distance } : { ok: false, reason: 'unsure' };
    const mark = await addMark(tx, { staffId: phone.staffId, branchId: phone.person.branchId, kind, at: now, via: 'signed' in proof ? 'phone' : 'pin', distance: zone.distance, accuracy: Math.round(spot.accuracy) });
    return mark ? { ok: true, kind, at: now } : { ok: false, reason: 'already' };
  }, true);
  return done ?? { ok: false, reason: 'stopped' };
}

/* ------------------------------------------------------------------ Asking */

/** Waiting requests a person may have of each kind: one. */
export type AskResult = { ok: true } | { ok: false; reason: 'stopped' | 'invalid' | 'hasOne' };

export async function askLeave(token: string, input: { kind: string; from: string; to: string }, now: Date = new Date()): Promise<AskResult> {
  return (await asWorker(token, now, async (tx, phone): Promise<AskResult> => {
    if (!phone.accepted) return { ok: false, reason: 'stopped' };
    if (await tx.teamLeave.count({ where: { staffId: phone.staffId, state: 'asked' } })) return { ok: false, reason: 'hasOne' };
    const added = await addLeave(tx, phone.staffId, input, true, now);
    return added.ok ? { ok: true } : { ok: false, reason: 'invalid' };
  }, true)) ?? { ok: false, reason: 'stopped' };
}

export async function askAdvance(token: string, typed: string, now: Date = new Date()): Promise<AskResult> {
  const { amount, problem } = readAmount(typed, ADVANCE_MAX);
  return (await asWorker(token, now, async (tx, phone): Promise<AskResult> => {
    if (!phone.accepted) return { ok: false, reason: 'stopped' };
    if (problem) return { ok: false, reason: 'invalid' };
    if (await tx.teamAsk.count({ where: { staffId: phone.staffId, state: 'asked' } })) return { ok: false, reason: 'hasOne' };
    await tx.teamAsk.create({ data: { staffId: phone.staffId, amount, state: 'asked', createdAt: now } });
    return { ok: true };
  }, true)) ?? { ok: false, reason: 'stopped' };
}

/** The shop's logo at the top of the page, while the link works. */
export async function workerLogo(token: string, now: Date = new Date()): Promise<StoredFile | null> {
  const key = await asWorker(token, now, async (tx) => (await tx.tenant.findFirstOrThrow({ select: { logoKey: true } })).logoKey);
  return key ? getFile(key) : null;
}
