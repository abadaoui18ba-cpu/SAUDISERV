import 'server-only';
import type { Prisma } from '@/generated/prisma/client';
import { addDays, isDay, riyadhDay, riyadhMoment, type Day } from '@/domain/calendar';
import { cardState, EVERY_LIMITS, FAMILY_DAYS, isOfferKind, NEEDS, OFFER_NAME_MAX, offerHolds, type CardState, type OfferKind } from '@/domain/modules/reach/card';
import type { Offer } from '@/domain/offer';
import { audit } from '../../audit';
import { isUuid } from '../../ids';
import { saveOnce, type SavedBefore, type Send } from '../../once';
import type { Viewer } from '../../permissions';
import { withTenant, type TenantDb } from '../../tenant';
import { assertModule } from '../gate';
import { assertRunsReach } from './access';
import { SEWN } from './people';

/** The shop's offers and its loyalty card (decisions 476 and 477): the order form asks which hold, and an order takes one. */

const dateOf = (day: Day) => new Date(`${day}T00:00:00Z`);
const dayOf = (date: Date): Day => date.toISOString().slice(0, 10);

const OFFER = { id: true, kind: true, nameAr: true, nameEn: true, percent: true, every: true, until: true, since: true, active: true } as const satisfies Prisma.ReachOfferSelect;
type OfferData = Prisma.ReachOfferGetPayload<{ select: typeof OFFER }>;

/** What each customer's card holds: the pieces handed over since it began, less those it gave. */
async function cardsOf(tx: TenantDb, card: Pick<OfferData, 'id' | 'every' | 'since'>, customerId: string | null): Promise<Map<string, CardState>> {
  const from = riyadhMoment(dayOf(card.since)), size = card.every ?? EVERY_LIMITS.max;
  const rows = await tx.$queryRaw<{ id: string; delivered: number; givenDelivered: number; used: number }[]>`
    SELECT o.customer_id AS id, coalesce(sum(p.pieces) FILTER (WHERE o.delivered_at >= ${from}), 0)::int AS delivered,
      coalesce(sum(u.pieces) FILTER (WHERE o.delivered_at >= ${from}), 0)::int AS "givenDelivered", coalesce(sum(u.pieces * coalesce(u.every, ${size})), 0)::int AS used
    FROM orders o
      CROSS JOIN LATERAL (SELECT coalesce(sum(i.quantity), 0) AS pieces FROM order_items i JOIN garment_types g ON g.tenant_id = i.tenant_id AND g.id = i.garment_type_id
        WHERE i.tenant_id = o.tenant_id AND i.order_id = o.id AND g.kind <> 'alteration') p
      JOIN customers c ON c.tenant_id = o.tenant_id AND c.id = o.customer_id AND c.deleted_at IS NULL AND NOT c.is_company
      LEFT JOIN reach_uses u ON u.tenant_id = o.tenant_id AND u.order_id = o.id AND u.offer_id = ${card.id}::uuid
    WHERE o.cancelled_at IS NULL AND o.rework_of_id IS NULL AND NOT o.counter AND (${customerId}::uuid IS NULL OR o.customer_id = ${customerId}::uuid)
    GROUP BY o.customer_id`;
  return new Map(rows.map((r) => [r.id, cardState(size, r.delivered, { delivered: r.givenDelivered, used: r.used })]));
}

/** On, and its last day hasn't passed. */
const running = (today: Day) => ({ active: true, OR: [{ until: null }, { until: { gte: dateOf(today) } }] }) satisfies Prisma.ReachOfferWhereInput;

const theCard = (tx: TenantDb, today: Day) => tx.reachOffer.findFirst({ where: { kind: 'card', ...running(today) }, select: OFFER });

/** Another card than this one runs: the shop has one at a time. */
const hasCard = async (tx: TenantDb, today: Day, id: string | null) => (await tx.reachOffer.count({ where: { kind: 'card', ...running(today), ...(id ? { id: { not: id } } : {}) } })) > 0;

/** A card whose last day has passed gives its place to the one that starts. */
const putAside = (tx: TenantDb, today: Day, id: string | null) => tx.reachOffer.updateMany({ where: { kind: 'card', active: true, until: { lt: dateOf(today) }, ...(id ? { id: { not: id } } : {}) }, data: { active: false } });

/** A customer's loyalty card as it stands; null while the shop has none, and for a company. */
export async function cardOf(tx: TenantDb, customerId: string, today: Day): Promise<CardState | null> {
  const card = await theCard(tx, today);
  if (!card) return null;
  const c = await tx.customer.findUnique({ where: { id: customerId }, select: { isCompany: true, deletedAt: true } });
  if (!c || c.isCompany || c.deletedAt) return null;
  return (await cardsOf(tx, card, customerId)).get(customerId) ?? cardState(card.every ?? EVERY_LIMITS.max, 0, { delivered: 0, used: 0 });
}

/** The offers that hold for an order of this customer's person now. */
export async function offersFor(tx: TenantDb, order: { customerId: string; profileId: string }, now: Date, hold = false): Promise<Offer[]> {
  // One order of theirs at a time, so that a card's thobe isn't given twice.
  if (hold) await tx.$queryRaw`SELECT id FROM customers WHERE id = ${order.customerId}::uuid FOR UPDATE`;
  const today = riyadhDay(now), offers = await tx.reachOffer.findMany({ where: { active: true }, orderBy: [{ createdAt: 'asc' }, { id: 'asc' }], select: OFFER });
  if (!offers.length) return [];
  const { isCompany: company } = await tx.customer.findUniqueOrThrow({ where: { id: order.customerId }, select: { isCompany: true } });
  if (company) return [];
  // Orders of thobes: a hem doesn't bring back who was away, nor count as the family's order.
  const mine = { customerId: order.customerId, cancelledAt: null, reworkOfId: null, ...SEWN } satisfies Prisma.OrderWhereInput;
  const last = await tx.order.findFirst({ where: mine, orderBy: { createdAt: 'desc' }, select: { createdAt: true } });
  const family = await tx.order.count({ where: { ...mine, profileId: { not: order.profileId }, createdAt: { gte: riyadhMoment(addDays(today, -FAMILY_DAYS)) } } });
  const card = offers.some((o) => o.kind === 'card') ? await cardOf(tx, order.customerId, today) : null;
  const facts = { company, today, lastOrder: last ? riyadhDay(last.createdAt) : null, familyLately: family > 0, earned: card?.earned ?? 0 };
  return offers.flatMap((o) => {
    if (!isOfferKind(o.kind) || !offerHolds({ kind: o.kind, until: o.until ? dayOf(o.until) : null }, facts)) return [];
    return [{ id: o.id, nameAr: o.nameAr, nameEn: o.nameEn, percent: o.percent, every: o.kind === 'every' ? o.every : null, most: o.kind === 'card' ? facts.earned : null }];
  });
}

export async function tookOffer(tx: TenantDb, taken: { offerId: string; orderId: string; pieces: number; amount: number }, now: Date): Promise<void> {
  const o = await tx.reachOffer.findUniqueOrThrow({ where: { id: taken.offerId }, select: { kind: true, every: true } });
  await tx.reachUse.create({ data: { ...taken, every: o.kind === 'card' ? o.every : null, createdAt: now } });
}

/** The names of those that are on, for whoever writes a campaign. */
export const runningOffers = (tx: TenantDb, today: Day) =>
  tx.reachOffer.findMany({ where: running(today), orderBy: { createdAt: 'asc' }, select: { nameAr: true, nameEn: true } });

export interface OfferRow {
  id: string;
  kind: OfferKind;
  nameAr: string;
  nameEn: string | null;
  percent: number;
  every: number | null;
  until: Day | null;
  since: Day;
  active: boolean;
  /** Its last day has passed */
  over: boolean;
  /** The orders that took it, the cancelled ones left out, and what it took off them */
  orders: number;
  amount: number;
}

export interface OffersView {
  offers: OfferRow[];
  card: OfferRow | null;
  /** Customers with a thobe on the card, and thobes earned that wait for their next order */
  members: number;
  waiting: number;
}

const rowOf = (o: OfferData, uses: { id: string; orders: number; amount: number } | undefined, today: Day): OfferRow | null => {
  if (!isOfferKind(o.kind)) return null;
  const until = o.until ? dayOf(o.until) : null;
  return { ...o, kind: o.kind, until, since: dayOf(o.since), over: until !== null && until < today, orders: uses?.orders ?? 0, amount: uses?.amount ?? 0 };
};

async function rows(tx: TenantDb, today: Day): Promise<OfferRow[]> {
  const offers = await tx.reachOffer.findMany({ orderBy: [{ active: 'desc' }, { createdAt: 'asc' }], select: OFFER });
  const uses = await tx.$queryRaw<{ id: string; orders: number; amount: number }[]>`
    SELECT u.offer_id AS id, count(*)::int AS orders, coalesce(sum(u.amount), 0)::int AS amount FROM reach_uses u JOIN orders o ON o.tenant_id = u.tenant_id AND o.id = u.order_id WHERE o.cancelled_at IS NULL GROUP BY u.offer_id`;
  return offers.flatMap((o) => rowOf(o, uses.find((u) => u.id === o.id), today) ?? []);
}

export async function offersView(viewer: Viewer, now: Date = new Date()): Promise<OffersView> {
  assertRunsReach(viewer);
  return withTenant(viewer.tenantId, async (tx) => {
    await assertModule(tx, 'reach', now);
    const today = riyadhDay(now), all = await rows(tx, today), card = all.find((o) => o.kind === 'card' && o.active) ?? null;
    // Of one whose last day has passed too: it goes on from there if it is given a later one.
    const cards = card ? [...(await cardsOf(tx, await tx.reachOffer.findUniqueOrThrow({ where: { id: card.id }, select: OFFER }), null)).values()] : [];
    return { offers: all.filter((o) => o.id !== card?.id), card, members: cards.filter((c) => c.filled > 0 || c.earned > 0).length, waiting: cards.reduce((sum, c) => sum + c.earned, 0) };
  });
}

/** One of them, for its form. */
export async function offerOf(viewer: Viewer, id: string, now: Date = new Date()): Promise<OfferRow | null> {
  assertRunsReach(viewer);
  if (!isUuid(id)) return null;
  return withTenant(viewer.tenantId, async (tx) => {
    await assertModule(tx, 'reach', now);
    return (await rows(tx, riyadhDay(now))).find((o) => o.id === id) ?? null;
  });
}

export interface OfferInput {
  kind: string;
  nameAr: string;
  nameEn: string;
  percent: number | null;
  every: number | null;
  until: string;
}
export type OfferField = 'kind' | 'nameAr' | 'nameEn' | 'percent' | 'every' | 'until';
export type OfferProblem = 'required' | 'invalid' | 'tooLong' | 'past' | 'hasCard';
type Saved = { ok: true; id: string };
export type SaveOfferResult = Saved | { ok: false; reason: 'gone' } | { ok: false; reason: 'invalid'; problems: Partial<Record<OfferField, OfferProblem>> } | SavedBefore<Saved>;

/** Adds an offer, or changes one (id): its kind stays, and what earlier orders took stays as they took it. */
export async function saveOffer(viewer: Viewer, id: string | null, input: OfferInput, send: Send | null = null, now: Date = new Date()): Promise<SaveOfferResult> {
  assertRunsReach(viewer);
  if (id !== null && !isUuid(id)) return { ok: false, reason: 'gone' };
  const today = riyadhDay(now), name = (typed: string) => typed.replace(/\s+/g, ' ').trim(), nameAr = name(input.nameAr), nameEn = name(input.nameEn) || null;
  return saveOnce(viewer.tenantId, send, 'reach.offer', async (tx): Promise<Exclude<SaveOfferResult, SavedBefore<Saved>>> => {
    await assertModule(tx, 'reach', now);
    const before = id ? await tx.reachOffer.findUnique({ where: { id }, select: OFFER }) : null;
    if (id && !before) return { ok: false, reason: 'gone' };
    const kind = before?.kind ?? input.kind, problems: Partial<Record<OfferField, OfferProblem>> = {};
    if (!isOfferKind(kind)) return { ok: false, reason: 'invalid', problems: { kind: 'required' } };
    const { every: counts, until: ends } = NEEDS[kind];
    if (!nameAr) problems.nameAr = 'required';
    else if (nameAr.length > OFFER_NAME_MAX) problems.nameAr = 'tooLong';
    if (nameEn && nameEn.length > OFFER_NAME_MAX) problems.nameEn = 'tooLong';
    if (input.percent === null || !Number.isInteger(input.percent) || input.percent < 1 || input.percent > 100) problems.percent = 'invalid';
    const every = counts ? input.every : null;
    if (counts && (every === null || !Number.isInteger(every) || every < EVERY_LIMITS.min || every > EVERY_LIMITS.max)) problems.every = 'invalid';
    if (!input.until ? ends === 'required' : !isDay(input.until)) problems.until = input.until ? 'invalid' : 'required';
    else if (input.until && input.until < today && !(before?.until && dayOf(before.until) === input.until)) problems.until = 'past';
    if (kind === 'card' && (!before || before.active) && (await hasCard(tx, today, id))) problems.kind = 'hasCard';
    if (Object.keys(problems).length) return { ok: false, reason: 'invalid', problems };
    if (kind === 'card' && !before) await putAside(tx, today, null);
    const data = { nameAr, nameEn, percent: input.percent as number, every, until: input.until ? dateOf(input.until) : null };
    const saved = id ? await tx.reachOffer.update({ where: { id }, data, select: { id: true } }) : await tx.reachOffer.create({ data: { ...data, kind, since: dateOf(today), createdAt: now }, select: { id: true } });
    await audit(tx, { actorId: viewer.staffId, action: id ? 'reach.offer_changed' : 'reach.offer_added', entity: 'reach_offer', entityId: saved.id, after: { kind, nameAr, nameEn, percent: data.percent, every } });
    return { ok: true, id: saved.id };
  });
}

/** Switches it on or off: off, no new order takes it. The card goes on from where it was. */
export async function switchOffer(viewer: Viewer, id: string, active: boolean, now: Date = new Date()): Promise<{ ok: true } | { ok: false; reason: 'gone' | 'hasCard' | 'over' }> {
  assertRunsReach(viewer);
  if (!isUuid(id)) return { ok: false, reason: 'gone' };
  return withTenant(viewer.tenantId, async (tx): Promise<{ ok: true } | { ok: false; reason: 'gone' | 'hasCard' | 'over' }> => {
    await assertModule(tx, 'reach', now);
    const o = await tx.reachOffer.findUnique({ where: { id }, select: OFFER });
    if (!o) return { ok: false, reason: 'gone' };
    if (o.active === active) return { ok: true };
    const today = riyadhDay(now);
    if (active && o.until && dayOf(o.until) < today) return { ok: false, reason: 'over' };
    if (active && o.kind === 'card') {
      if (await hasCard(tx, today, id)) return { ok: false, reason: 'hasCard' };
      await putAside(tx, today, id);
    }
    await tx.reachOffer.update({ where: { id }, data: { active } });
    await audit(tx, { actorId: viewer.staffId, action: active ? 'reach.offer_on' : 'reach.offer_off', entity: 'reach_offer', entityId: id, after: { kind: o.kind, nameAr: o.nameAr, nameEn: o.nameEn } });
    return { ok: true };
  });
}
