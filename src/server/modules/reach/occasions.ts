import 'server-only';
import { addDays, daysBetween, isDay, riyadhDay, type Day } from '@/domain/calendar';
import { CHILD_UNDER_YEARS } from '@/domain/measurements';
import { handUrl, messageText, type MessageChannel } from '@/domain/messages';
import { isOccasion, kidsDueBefore, OCCASION_AHEAD_DAYS, OCCASION_NOTE_MAX, OCCASION_PIECES_MAX, type OccasionKind } from '@/domain/modules/reach/groups';
import { orderBy } from '@/domain/modules/reach/season';
import { fillName, firstName, REMINDER } from '@/domain/modules/reach/texts';
import { suggestedWorkDays } from '@/domain/order';
import { formatDay } from '@/i18n/format';
import { audit } from '../../audit';
import { isUuid } from '../../ids';
import { saveOnce, type SavedBefore, type Send } from '../../once';
import { loadWorkload } from '../../orders';
import type { Viewer } from '../../permissions';
import { loadSettings } from '../../settings';
import { withTenant, type TenantDb } from '../../tenant';
import { assertModule } from '../gate';
import type { CustomerReach, OccasionKept } from '../registry';
import { assertSendsReach } from './access';
import { cardOf } from './offers';
import { SEWN } from './people';

/** The families and their occasions (decision 478): boys who grow, and days a whole family needs thobes by. */

const dateOf = (day: Day) => new Date(`${day}T00:00:00Z`);
const dayOf = (date: Date): Day => date.toISOString().slice(0, 10);

export interface OccasionRow {
  id: string;
  customer: { id: string; name: string };
  kind: OccasionKind;
  day: Day;
  pieces: number;
  note: string | null;
  /** The last day to order for it without hurry */
  before: Day;
  /** An order of thobes of theirs taken since it was written down, due by then */
  order: number | null;
  remindedAt: Date | null;
  /** They asked to be reminded, and there is a way to write to them: the message, opened in the shop's own WhatsApp */
  href: string | null;
}

/** The occasions ahead, the soonest first; `only`: one of them, or one customer's. */
async function ahead(tx: TenantDb, now: Date, only: { id?: string; customerId?: string } = {}): Promise<OccasionRow[]> {
  const today = riyadhDay(now);
  const rows = await tx.reachOccasion.findMany({
    where: { ...only, closedAt: null, day: { gt: dateOf(today) }, customer: { deletedAt: null } },
    orderBy: [{ day: 'asc' }, { id: 'asc' }],
    take: 100,
    select: { id: true, kind: true, day: true, pieces: true, note: true, remind: true, remindedAt: true, createdAt: true, customer: { select: { id: true, name: true, isCompany: true, mobile: true, channel: true, language: true } } },
  });
  if (!rows.length) return [];
  const [load, settings, thobe, shop] = [await loadWorkload(tx), (await loadSettings(tx)).orders, await tx.garmentType.findFirst({ where: { code: 'thobe' }, select: { workDays: true } }), await tx.tenant.findFirstOrThrow({ select: { nameAr: true, nameEn: true } })];
  const orders = await tx.order.findMany({ where: { customerId: { in: rows.map((r) => r.customer.id) }, cancelledAt: null, reworkOfId: null, ...SEWN }, orderBy: { createdAt: 'desc' }, select: { number: true, customerId: true, createdAt: true, promisedOn: true } });
  return rows.flatMap((r) => {
    if (!isOccasion(r.kind)) return [];
    const day = dayOf(r.day), c = r.customer, english = c.language === 'en';
    const before = orderBy(day, suggestedWorkDays({ garmentDays: thobe?.workDays ?? 5, pieces: r.pieces, rush: false, load, settings }), settings.workDays);
    const words = fillName(english ? REMINDER.en : REMINDER.ar, firstName(c.name, c.isCompany)).replace('{day}', formatDay(day, c.language, true)).replace('{before}', formatDay(before < today ? addDays(today, 1) : before, c.language));
    return [
      {
        id: r.id,
        customer: { id: c.id, name: c.name },
        kind: r.kind,
        day,
        pieces: r.pieces,
        note: r.note,
        before,
        order: orders.find((o) => o.customerId === c.id && o.createdAt >= r.createdAt && dayOf(o.promisedOn) <= day)?.number ?? null,
        remindedAt: r.remindedAt,
        href: r.remind && c.mobile && c.channel !== 'receipt' ? handUrl(c.channel as MessageChannel, c.mobile, messageText(english ? (shop.nameEn ?? shop.nameAr) : shop.nameAr, words)) : null,
      },
    ];
  });
}

export interface BoyRow {
  id: string;
  name: string;
  age: number;
  customer: { id: string; name: string };
  measured: Day;
  /** Whole months since then */
  months: number;
}

export interface FamilyView {
  today: Day;
  /** Customers with more than one person measured here */
  families: number;
  /** Thobes a year, of a family and of a customer alone, on average; null while nobody of them ordered */
  perFamily: number | null;
  perSingle: number | null;
  /** Boys whose measurements are out of date, the oldest first */
  boys: BoyRow[];
  boysDue: number;
  occasions: OccasionRow[];
}

const BOYS_LIST = 30;

export async function familyView(viewer: Viewer, now: Date = new Date()): Promise<FamilyView> {
  assertSendsReach(viewer);
  const today = riyadhDay(now), year = Number(today.slice(0, 4)), yearAgo = new Date(now.getTime() - 365 * 86_400_000);
  return withTenant(viewer.tenantId, async (tx) => {
    await assertModule(tx, 'reach', now);
    const [sizes] = await tx.$queryRaw<{ families: number; familyPieces: number; familyWho: number; singlePieces: number; singleWho: number }[]>`
      WITH named AS (
        SELECT customer_id, count(*) > 1 AS family FROM customer_profiles WHERE relation <> 'size' GROUP BY customer_id
      ), sewn AS (
        SELECT o.customer_id, sum(i.quantity) AS pieces
        FROM orders o JOIN order_items i ON i.tenant_id = o.tenant_id AND i.order_id = o.id JOIN garment_types g ON g.tenant_id = i.tenant_id AND g.id = i.garment_type_id
        WHERE o.cancelled_at IS NULL AND o.rework_of_id IS NULL AND NOT o.counter AND o.created_at >= ${yearAgo} AND g.kind <> 'alteration' GROUP BY o.customer_id
      ), c AS (
        SELECT coalesce(n.family, false) AS family, coalesce(s.pieces, 0) AS pieces
        FROM customers c LEFT JOIN named n ON n.customer_id = c.id LEFT JOIN sewn s ON s.customer_id = c.id WHERE c.deleted_at IS NULL AND NOT c.is_company
      )
      SELECT count(*) FILTER (WHERE family)::int AS families, coalesce(sum(pieces) FILTER (WHERE family), 0)::int AS "familyPieces", count(*) FILTER (WHERE family AND pieces > 0)::int AS "familyWho",
        coalesce(sum(pieces) FILTER (WHERE NOT family), 0)::int AS "singlePieces", count(*) FILTER (WHERE NOT family AND pieces > 0)::int AS "singleWho" FROM c`;
    const boys = await tx.$queryRaw<{ id: string; name: string; birthYear: number; customerId: string; customer: string; measured: Date }[]>`
      SELECT p.id, p.name, p.birth_year AS "birthYear", c.id AS "customerId", c.name AS customer, m.at AS measured
      FROM customer_profiles p JOIN customers c ON c.tenant_id = p.tenant_id AND c.id = p.customer_id AND c.deleted_at IS NULL
        CROSS JOIN LATERAL (SELECT max(s.taken_at) AS at FROM measurement_sets s WHERE s.tenant_id = p.tenant_id AND s.profile_id = p.id) m
      WHERE p.birth_year IS NOT NULL AND ${year} - p.birth_year < ${CHILD_UNDER_YEARS} AND m.at IS NOT NULL ORDER BY m.at`;
    const due = boys.filter((b) => riyadhDay(b.measured) < kidsDueBefore(today)), each = (pieces: number, who: number) => (who > 0 ? Math.round((pieces / who) * 10) / 10 : null);
    return {
      today,
      families: sizes?.families ?? 0,
      perFamily: each(sizes?.familyPieces ?? 0, sizes?.familyWho ?? 0),
      perSingle: each(sizes?.singlePieces ?? 0, sizes?.singleWho ?? 0),
      boys: due.slice(0, BOYS_LIST).map((b) => ({ id: b.id, name: b.name, age: year - b.birthYear, customer: { id: b.customerId, name: b.customer }, measured: riyadhDay(b.measured), months: Math.floor(daysBetween(riyadhDay(b.measured), today) / 30.44) })),
      boysDue: due.length,
      occasions: await ahead(tx, now),
    };
  });
}

/** For the form: the customer it is written for. */
export async function occasionFor(viewer: Viewer, customerId: string, now: Date = new Date()): Promise<{ id: string; name: string; reachable: boolean } | null> {
  assertSendsReach(viewer);
  if (!isUuid(customerId)) return null;
  return withTenant(viewer.tenantId, async (tx) => {
    await assertModule(tx, 'reach', now);
    const c = await tx.customer.findFirst({ where: { id: customerId, deletedAt: null }, select: { id: true, name: true, mobile: true, channel: true } });
    return c ? { id: c.id, name: c.name, reachable: c.mobile !== null && c.channel !== 'receipt' } : null;
  });
}

export interface OccasionInput {
  kind: string;
  day: string;
  pieces: number | null;
  note: string;
  remind: boolean;
}
export type OccasionField = 'kind' | 'day' | 'pieces' | 'note';
export type OccasionProblem = 'required' | 'invalid' | 'past' | 'far' | 'tooLong';
type Written = { ok: true; id: string };
export type AddOccasionResult = Written | { ok: false; reason: 'gone' } | { ok: false; reason: 'invalid'; problems: Partial<Record<OccasionField, OccasionProblem>> } | SavedBefore<Written>;

/** Writes down a day a customer's family needs thobes by. */
export async function addOccasion(viewer: Viewer, customerId: string, input: OccasionInput, send: Send | null = null, now: Date = new Date()): Promise<AddOccasionResult> {
  assertSendsReach(viewer);
  if (!isUuid(customerId)) return { ok: false, reason: 'gone' };
  const today = riyadhDay(now), problems: Partial<Record<OccasionField, OccasionProblem>> = {}, note = input.note.trim() || null, { kind, day, pieces } = input;
  if (!isOccasion(kind)) problems.kind = 'required';
  if (!isDay(day)) problems.day = day ? 'invalid' : 'required';
  else if (day <= today) problems.day = 'past';
  else if (daysBetween(today, day) > OCCASION_AHEAD_DAYS) problems.day = 'far';
  if (pieces === null || !Number.isInteger(pieces) || pieces < 1 || pieces > OCCASION_PIECES_MAX) problems.pieces = 'invalid';
  if (note && note.length > OCCASION_NOTE_MAX) problems.note = 'tooLong';
  return saveOnce(viewer.tenantId, send, 'reach.occasion', async (tx): Promise<Exclude<AddOccasionResult, SavedBefore<Written>>> => {
    await assertModule(tx, 'reach', now);
    if (!(await tx.customer.findFirst({ where: { id: customerId, deletedAt: null }, select: { id: true } }))) return { ok: false, reason: 'gone' };
    if (Object.keys(problems).length) return { ok: false, reason: 'invalid', problems };
    const { id } = await tx.reachOccasion.create({ data: { customerId, kind, day: dateOf(day), pieces: pieces as number, note, remind: input.remind, createdById: viewer.staffId, createdAt: now }, select: { id: true } });
    // Nothing of what it is: the log can't be changed, and this goes when the customer is deleted.
    await audit(tx, { actorId: viewer.staffId, action: 'reach.occasion_added', entity: 'customer', entityId: customerId });
    return { ok: true, id };
  });
}

/** Someone at the shop reminded them of it, from its own WhatsApp; or it is put aside: they won't need thobes for it. */
export async function setOccasion(viewer: Viewer, id: string, what: 'reminded' | 'closed', now: Date = new Date()): Promise<boolean> {
  assertSendsReach(viewer);
  if (!isUuid(id)) return false;
  return withTenant(viewer.tenantId, async (tx) => {
    await assertModule(tx, 'reach', now);
    const o = await tx.reachOccasion.findUnique({ where: { id }, select: { customerId: true, remindedAt: true, closedAt: true } });
    if (!o) return false;
    if (what === 'reminded' ? o.remindedAt : o.closedAt) return true;
    await tx.reachOccasion.update({ where: { id }, data: what === 'reminded' ? { remindedAt: now } : { closedAt: now } });
    if (what === 'closed') await audit(tx, { actorId: viewer.staffId, action: 'reach.occasion_closed', entity: 'customer', entityId: o.customerId });
    return true;
  });
}

/** For the customer's page: their card, and the days they need thobes by. */
export async function ofCustomer(tx: TenantDb, customerId: string, now: Date): Promise<CustomerReach> {
  const card = await cardOf(tx, customerId, riyadhDay(now));
  const occasions = await tx.reachOccasion.findMany({ where: { customerId, closedAt: null, day: { gt: dateOf(riyadhDay(now)) } }, orderBy: { day: 'asc' }, take: 5, select: { id: true, kind: true, day: true, pieces: true } });
  return { card, occasions: occasions.flatMap((o) => (isOccasion(o.kind) ? [{ id: o.id, kind: o.kind, day: dayOf(o.day), pieces: o.pieces }] : [])) };
}

/** Everything written about their occasions, for the copy of their data. */
export async function occasionsOf(tx: TenantDb, customerId: string): Promise<OccasionKept[]> {
  const rows = await tx.reachOccasion.findMany({ where: { customerId }, orderBy: { day: 'asc' } });
  return rows.map((r) => ({ kind: r.kind, day: dayOf(r.day), thobes: r.pieces, note: r.note, writtenAt: r.createdAt.toISOString(), remindedAt: r.remindedAt?.toISOString() ?? null }));
}

/** Occasions whose last easy day to order comes within a week, with no order yet, and nobody reminded. */
export async function pressing(tx: TenantDb, now: Date): Promise<number> {
  const soon = addDays(riyadhDay(now), 7);
  return (await ahead(tx, now)).filter((o) => o.order === null && !o.remindedAt && o.before <= soon).length;
}
