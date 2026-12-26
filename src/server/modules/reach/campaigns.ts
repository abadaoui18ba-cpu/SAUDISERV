import 'server-only';
import { riyadhDay, type Day } from '@/domain/calendar';
import { HAND_OFFER_WAIT_DAYS, HAND_OFFERS_A_DAY, sendTime } from '@/domain/messages';
import { inGroup, isGroup, type Group } from '@/domain/modules/reach/groups';
import { CAMPAIGN_NAME_MAX, checkText, COUNT_DAYS, fillName, firstName, READY_TEXTS, type TextProblem, type Words } from '@/domain/modules/reach/texts';
import { retentionCutoffs } from '@/domain/retention';
import { formatDay } from '@/i18n/format';
import { audit } from '../../audit';
import { isUuid } from '../../ids';
import { addOffers, lockOffers, MARKETING_MAX, offersByHandToday, offersToSend, shopSendsByHand, stopOffers, type HandMessage } from '../../messages';
import { saveOnce, type SavedBefore, type Send } from '../../once';
import type { Viewer } from '../../permissions';
import { withTenant, type TenantDb } from '../../tenant';
import { assertModule } from '../gate';
import { assertRunsReach, assertSendsReach } from './access';
import { runningOffers } from './offers';
import { canGet, loadPeople, type Person } from './people';
import { eidOrders } from './season';

/**
 * Campaigns (decisions 474 and 475): the owner's words to one of the groups. Khayt makes each customer's
 * message (src/server/messages.ts), under the rules of every offer; with no provider connected, the shop
 * sends them from its own WhatsApp, so many a day.
 */

/** The most customers one campaign goes to: as many as the shop can send by hand while they wait, or as many as an offer goes to. */
const most = (byHand: boolean) => (byHand ? HAND_OFFERS_A_DAY * HAND_OFFER_WAIT_DAYS : MARKETING_MAX);

export interface CampaignStart {
  group: Group;
  /** Who would get it now, and how many of them read English */
  people: number;
  english: number;
  /** Agreed, but got an offer lately */
  resting: number;
  /** Their names come first where {name} stands: the first of them, for the example */
  first: { ar: string | null; en: string | null };
  /** Words to begin with */
  name: Words;
  body: Words;
  byHand: boolean;
  /** The offers that are on, which apply by themselves when an order is taken */
  offers: { nameAr: string; nameEn: string | null }[];
  shop: { nameAr: string; nameEn: string | null };
}

const chosen = (people: readonly Person[], group: Group, today: Day) => people.filter((p) => inGroup(group, p.facts, today) && canGet(p));

export async function campaignStart(viewer: Viewer, group: string, now: Date = new Date()): Promise<CampaignStart | null> {
  assertRunsReach(viewer);
  if (!isGroup(group)) return null;
  return withTenant(viewer.tenantId, async (tx) => {
    await assertModule(tx, 'reach', now);
    const today = riyadhDay(now), all = await loadPeople(tx, now), byHand = await shopSendsByHand(tx), people = chosen(all, group, today).slice(0, most(byHand));
    const eid = group === 'eid' ? await eidOrders(tx, today) : null, ready = READY_TEXTS[group];
    // The last day the owner chose belongs in the season's reminder.
    const last = eid && today <= eid.lastDay ? eid.lastDay : null;
    const firstOf = (english: boolean) => { const p = people.find((x) => x.english === english); return p ? firstName(p.name, p.company) : null; };
    return {
      group,
      people: people.length,
      english: people.filter((p) => p.english).length,
      resting: all.filter((p) => inGroup(group, p.facts, today) && p.agreed && p.reachable && p.resting).length,
      first: { ar: firstOf(false), en: firstOf(true) },
      name: ready.name,
      body: last ? { ar: `${ready.body.ar} آخر يوم لطلبات العيد ${formatDay(last, 'ar')}.`, en: `${ready.body.en} The last day for Eid orders is ${formatDay(last, 'en')}.` } : ready.body,
      byHand,
      offers: await runningOffers(tx, today),
      shop: await tx.tenant.findFirstOrThrow({ select: { nameAr: true, nameEn: true } }),
    };
  });
}

export interface CampaignInput {
  group: string;
  name: string;
  bodyAr: string;
  /** Empty when nobody of the group reads English */
  bodyEn: string;
}
export type CampaignField = 'name' | 'bodyAr' | 'bodyEn';
type Written = { ok: true; id: string; people: number };
export type WriteCampaignResult = Written | { ok: false; reason: 'nobody' | 'group' } | { ok: false; reason: 'invalid'; problems: Partial<Record<CampaignField, TextProblem>> } | SavedBefore<Written>;

/** Writes to everybody of the group who may get an offer now: in their language, by their name. */
export async function writeCampaign(viewer: Viewer, input: CampaignInput, send: Send | null = null, now: Date = new Date()): Promise<WriteCampaignResult> {
  assertRunsReach(viewer);
  const { group } = input;
  if (!isGroup(group)) return { ok: false, reason: 'group' };
  return saveOnce(viewer.tenantId, send, 'reach.campaign', async (tx): Promise<Exclude<WriteCampaignResult, SavedBefore<Written>>> => {
    await assertModule(tx, 'reach', now);
    // Before looking at who rests: another campaign written at this moment is either seen, or waits.
    await lockOffers(tx, viewer.tenantId);
    const people = chosen(await loadPeople(tx, now), group, riyadhDay(now)).slice(0, most(await shopSendsByHand(tx)));
    const problems: Partial<Record<CampaignField, TextProblem>> = {};
    const name = input.name.replace(/\s+/g, ' ').trim(), ar = checkText(input.bodyAr), en = checkText(input.bodyEn), english = people.some((p) => p.english);
    if (!name) problems.name = 'empty';
    else if (name.length > CAMPAIGN_NAME_MAX) problems.name = 'tooLong';
    if (!ar.ok) problems.bodyAr = ar.problem;
    if (english && !en.ok) problems.bodyEn = en.problem;
    if (Object.keys(problems).length || !ar.ok) return { ok: false, reason: 'invalid', problems };
    if (!people.length) return { ok: false, reason: 'nobody' };
    const { id } = await tx.reachCampaign.create({
      data: { group, name, bodyAr: ar.body, bodyEn: english && en.ok ? en.body : null, people: people.length, createdById: viewer.staffId, createdAt: now },
      select: { id: true },
    });
    const words = (p: Person) => fillName(p.english && en.ok ? en.body : ar.body, firstName(p.name, p.company));
    const made = await addOffers(tx, viewer, id, people.map((p) => ({ customerId: p.id, body: words(p) })), now);
    await tx.reachCampaign.update({ where: { id }, data: { people: made } });
    await audit(tx, { actorId: viewer.staffId, action: 'reach.campaign_written', entity: 'reach_campaign', entityId: id, after: { group, people: made } });
    return { ok: true, id, people: made };
  });
}

/** Stops it for those it hasn't gone to. */
export async function stopCampaign(viewer: Viewer, id: string, now: Date = new Date()): Promise<{ ok: true; stopped: number } | { ok: false }> {
  assertRunsReach(viewer);
  if (!isUuid(id)) return { ok: false };
  return withTenant(viewer.tenantId, async (tx): Promise<{ ok: true; stopped: number } | { ok: false }> => {
    await assertModule(tx, 'reach', now);
    const c = await tx.reachCampaign.findUnique({ where: { id }, select: { group: true, stoppedAt: true } });
    if (!c) return { ok: false };
    const stopped = await stopOffers(tx, viewer, id);
    if (!stopped) return { ok: true, stopped };
    await tx.reachCampaign.update({ where: { id }, data: { stoppedAt: now } });
    await audit(tx, { actorId: viewer.staffId, action: 'reach.campaign_stopped', entity: 'reach_campaign', entityId: id, after: { group: c.group, people: stopped } });
    return { ok: true, stopped };
  });
}

export interface CampaignRow {
  id: string;
  group: Group;
  name: string;
  createdAt: Date;
  people: number;
  /** Went, or is said to have gone */
  sent: number;
  /** Still to go: by hand, or in its hours */
  waiting: number;
  failed: number;
  /** Stopped offers since they got it */
  stopped: number;
  /** Orders these customers made within COUNT_DAYS days of their message: an estimate */
  brought: { orders: number; pieces: number; amount: number };
  /** Its COUNT_DAYS days aren't over for somebody */
  counting: boolean;
}

interface Counts {
  id: string;
  sent: number;
  waiting: number;
  failed: number;
  stopped: number;
  last: Date | null;
}

async function rowsOf(tx: TenantDb, ids: string[] | null, now: Date): Promise<CampaignRow[]> {
  // For as long as its messages are kept: what an older one brought is no longer known.
  const campaigns = await tx.reachCampaign.findMany({ where: { createdAt: { gte: retentionCutoffs(now).messages }, ...(ids ? { id: { in: ids } } : {}) }, orderBy: { createdAt: 'desc' }, take: 40, select: { id: true, group: true, name: true, createdAt: true, people: true } });
  if (!campaigns.length) return [];
  const these = campaigns.map((c) => c.id);
  const counts = await tx.$queryRaw<Counts[]>`
    SELECT m.batch_id AS id, count(*) FILTER (WHERE m.status IN ('sent', 'delivered'))::int AS sent, count(*) FILTER (WHERE m.status IN ('queued', 'sending'))::int AS waiting,
      count(*) FILTER (WHERE m.status = 'failed')::int AS failed, max(m.sent_at) AS last,
      count(*) FILTER (WHERE m.sent_at IS NOT NULL AND NOT c.marketing_consent AND c.marketing_consent_at >= m.sent_at)::int AS stopped
    FROM outbound_messages m JOIN customers c ON c.tenant_id = m.tenant_id AND c.id = m.customer_id WHERE m.batch_id = ANY(${these}::uuid[]) GROUP BY m.batch_id`;
  const brought = await tx.$queryRaw<{ id: string; orders: number; pieces: number; amount: number }[]>`
    SELECT m.batch_id AS id, count(*)::int AS orders, coalesce(sum(i.pieces), 0)::int AS pieces, coalesce(sum(o.total), 0)::int AS amount
    FROM outbound_messages m
      JOIN orders o ON o.tenant_id = m.tenant_id AND o.customer_id = m.customer_id AND o.created_at >= m.sent_at AND o.created_at < m.sent_at + ${COUNT_DAYS} * interval '1 day' AND o.cancelled_at IS NULL AND o.rework_of_id IS NULL AND NOT o.counter
      CROSS JOIN LATERAL (SELECT sum(quantity) AS pieces FROM order_items x WHERE x.tenant_id = o.tenant_id AND x.order_id = o.id) i
    WHERE m.batch_id = ANY(${these}::uuid[]) AND m.status IN ('sent', 'delivered') GROUP BY m.batch_id`;
  return campaigns.map((c) => {
    const n = counts.find((x) => x.id === c.id), b = brought.find((x) => x.id === c.id), waiting = n?.waiting ?? 0;
    const counting = waiting > 0 || (n?.last ? now.getTime() - n.last.getTime() < COUNT_DAYS * 86_400_000 : false);
    return { ...c, group: isGroup(c.group) ? c.group : 'all', sent: n?.sent ?? 0, waiting, failed: n?.failed ?? 0, stopped: n?.stopped ?? 0, brought: { orders: b?.orders ?? 0, pieces: b?.pieces ?? 0, amount: b?.amount ?? 0 }, counting };
  });
}

/** What the front desk sees of a campaign: how many wait for it, never what it brought. */
export type CampaignsView = { byHand: boolean; rows: (Omit<CampaignRow, 'brought'> & { brought: CampaignRow['brought'] | null })[] };

export async function campaignsView(viewer: Viewer, now: Date = new Date()): Promise<CampaignsView> {
  assertSendsReach(viewer);
  const owner = viewer.role === 'owner';
  return withTenant(viewer.tenantId, async (tx) => {
    await assertModule(tx, 'reach', now);
    const rows = await rowsOf(tx, null, now);
    return { byHand: await shopSendsByHand(tx), rows: rows.filter((r) => owner || r.waiting > 0).map((r) => ({ ...r, brought: owner ? r.brought : null })) };
  });
}

export interface CampaignView {
  row: CampaignsView['rows'][number];
  bodyAr: string;
  bodyEn: string | null;
  byHand: boolean;
  /** Those to send now, by hand, with those just sent */
  toSend: HandMessage[];
  /** Sent by hand today, of the day's most */
  today: { sent: number; most: number };
  /** Outside the hours of offers: when they begin again */
  opensAt: Date | null;
}

export async function campaignView(viewer: Viewer, id: string, now: Date = new Date()): Promise<CampaignView | null> {
  assertSendsReach(viewer);
  if (!isUuid(id)) return null;
  const owner = viewer.role === 'owner';
  return withTenant(viewer.tenantId, async (tx) => {
    await assertModule(tx, 'reach', now);
    const [row] = await rowsOf(tx, [id], now), c = row ? await tx.reachCampaign.findUniqueOrThrow({ where: { id }, select: { bodyAr: true, bodyEn: true } }) : null;
    if (!row || !c) return null;
    const byHand = await shopSendsByHand(tx), opens = sendTime('marketing', now);
    return {
      row: { ...row, brought: owner ? row.brought : null },
      ...c,
      byHand,
      toSend: byHand ? await offersToSend(tx, id, now) : [],
      today: { sent: byHand ? await offersByHandToday(tx, now) : 0, most: HAND_OFFERS_A_DAY },
      opensAt: opens > now ? opens : null,
    };
  });
}
