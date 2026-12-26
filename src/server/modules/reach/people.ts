import 'server-only';
import type { Prisma } from '@/generated/prisma/client';
import { addDays, riyadhDay, riyadhMoment, type Day } from '@/domain/calendar';
import { CHILD_UNDER_YEARS } from '@/domain/measurements';
import { EID_WINDOW_DAYS, GROUPS, inGroup, winterStart, type Facts, type Group } from '@/domain/modules/reach/groups';
import { REST_DAYS } from '@/domain/modules/reach/texts';
import type { Viewer } from '../../permissions';
import { eidDays } from '../../seasons';
import { withTenant, type TenantDb } from '../../tenant';
import { assertModule } from '../gate';
import { assertRunsReach } from './access';

/** The groups of the shop's customers (decision 472), read from its orders and measurements each time they are asked for: nothing about them is kept. */

export interface Person {
  id: string;
  name: string;
  company: boolean;
  english: boolean;
  /** Agreed to offers (rule 12) */
  agreed: boolean;
  /** Has a number, and takes messages */
  reachable: boolean;
  /** Got an offer in the last REST_DAYS days */
  resting: boolean;
  facts: Facts;
}

/** Whether an offer may go to them now. */
export const canGet = (p: Person) => p.agreed && p.reachable && !p.resting;

interface Row {
  id: string;
  name: string;
  isCompany: boolean;
  language: string;
  agreed: boolean;
  reachable: boolean;
  offered: Date | null;
  lastOrder: Date | null;
  open: number | null;
  yearPieces: number | null;
  beforeEid: boolean | null;
  winterBefore: boolean | null;
  winterNow: boolean | null;
  kidMeasured: Date | null;
}

const day = (at: Date | null): Day | null => (at ? riyadhDay(at) : null);

/** An order with something sewn for the customer in it: neither an alteration alone nor what is sold at the counter is one. */
export const SEWN = { counter: false, items: { some: { garmentType: { kind: { not: 'alteration' } } } } } satisfies Prisma.OrderWhereInput;

/** Every customer of the shop with what its orders say of them; those with the most thobes this year first. */
export async function loadPeople(tx: TenantDb, now: Date): Promise<Person[]> {
  const today = riyadhDay(now), winter = riyadhMoment(winterStart(today)), year = Number(today.slice(0, 4));
  const last = (await eidDays(addDays(today, -400), today)).filter((e) => e.eid === 'fitr' && e.day <= today).at(-1);
  const eidTo = riyadhMoment(last?.day ?? '1970-01-02'), eidFrom = riyadhMoment(last ? addDays(last.day, -EID_WINDOW_DAYS) : '1970-01-01'), yearAgo = riyadhMoment(addDays(today, -365));
  const rows = await tx.$queryRaw<Row[]>`
    WITH pieces AS (
      SELECT o.customer_id, o.id, o.created_at, o.delivered_at, i.quantity, coalesce(i.snapshot->'spec'->>'cloth' = 'wl', false) AS winter
      FROM orders o JOIN order_items i ON i.tenant_id = o.tenant_id AND i.order_id = o.id JOIN garment_types g ON g.tenant_id = i.tenant_id AND g.id = i.garment_type_id
      WHERE o.cancelled_at IS NULL AND o.rework_of_id IS NULL AND NOT o.counter AND g.kind <> 'alteration'
    ), orders_of AS (
      SELECT customer_id, max(created_at) AS last_order, count(DISTINCT id) FILTER (WHERE delivered_at IS NULL)::int AS open,
        coalesce(sum(quantity) FILTER (WHERE created_at >= ${yearAgo}), 0)::int AS year_pieces,
        bool_or(created_at >= ${eidFrom} AND created_at < ${eidTo}) AS before_eid,
        bool_or(winter AND created_at < ${winter}) AS winter_before, bool_or(winter AND created_at >= ${winter}) AS winter_now
      FROM pieces GROUP BY customer_id
    ), kids AS (
      SELECT p.customer_id, min(m.at) AS measured
      FROM customer_profiles p CROSS JOIN LATERAL (SELECT max(s.taken_at) AS at FROM measurement_sets s WHERE s.tenant_id = p.tenant_id AND s.profile_id = p.id) m
      WHERE p.birth_year IS NOT NULL AND ${year} - p.birth_year < ${CHILD_UNDER_YEARS} AND m.at IS NOT NULL GROUP BY p.customer_id
    ), offers AS (
      SELECT customer_id, max(coalesce(sent_at, created_at)) AS at FROM outbound_messages WHERE kind = 'marketing' AND status NOT IN ('cancelled', 'failed') GROUP BY customer_id
    )
    SELECT c.id, c.name, c.is_company AS "isCompany", c.language::text AS language, c.marketing_consent AS agreed, (c.mobile IS NOT NULL AND c.channel <> 'receipt') AS reachable, f.at AS offered,
      o.last_order AS "lastOrder", o.open, o.year_pieces AS "yearPieces", o.before_eid AS "beforeEid", o.winter_before AS "winterBefore", o.winter_now AS "winterNow", k.measured AS "kidMeasured"
    FROM customers c LEFT JOIN orders_of o ON o.customer_id = c.id LEFT JOIN kids k ON k.customer_id = c.id LEFT JOIN offers f ON f.customer_id = c.id
    WHERE c.deleted_at IS NULL
    ORDER BY coalesce(o.year_pieces, 0) DESC, o.last_order DESC NULLS LAST, c.id`;
  const rested = now.getTime() - REST_DAYS * 86_400_000;
  return rows.map((r) => ({
    id: r.id,
    name: r.name,
    company: r.isCompany,
    english: r.language === 'en',
    agreed: r.agreed,
    reachable: r.reachable,
    resting: r.offered !== null && r.offered.getTime() > rested,
    facts: {
      company: r.isCompany,
      lastOrder: day(r.lastOrder),
      open: r.open ?? 0,
      yearPieces: r.yearPieces ?? 0,
      beforeEid: r.beforeEid ?? false,
      winterBefore: r.winterBefore ?? false,
      winterNow: r.winterNow ?? false,
      kidMeasured: day(r.kidMeasured),
    },
  }));
}

export interface GroupCount {
  group: Group;
  people: number;
  /** Those an offer may go to now */
  can: number;
  /** Agreed, and got an offer lately */
  resting: number;
}

export interface GroupsView {
  customers: number;
  agreed: number;
  /** An offer may go to them today */
  reachable: number;
  groups: GroupCount[];
}

const countOf = (group: Group, people: readonly Person[], today: Day): GroupCount => {
  const members = people.filter((p) => inGroup(group, p.facts, today));
  return { group, people: members.length, can: members.filter(canGet).length, resting: members.filter((p) => p.agreed && p.reachable && p.resting).length };
};

export async function groupsView(viewer: Viewer, now: Date = new Date()): Promise<GroupsView> {
  assertRunsReach(viewer);
  return withTenant(viewer.tenantId, async (tx) => {
    await assertModule(tx, 'reach', now);
    const people = await loadPeople(tx, now), today = riyadhDay(now);
    return { customers: people.length, agreed: people.filter((p) => p.agreed).length, reachable: people.filter(canGet).length, groups: GROUPS.map((g) => countOf(g, people, today)) };
  });
}

/** The most names a group's page lists. */
export const GROUP_LIST = 60;

export interface GroupView extends GroupCount {
  /** Those who haven't agreed: the front desk asks them when they come */
  unasked: number;
  rows: { id: string; name: string; state: 'can' | 'resting' | 'unasked' | 'unreachable'; lastOrder: Day | null; yearPieces: number; kidMeasured: Day | null }[];
}

/** A group's people: first those an offer may go to. */
export async function groupView(viewer: Viewer, group: Group, now: Date = new Date()): Promise<GroupView> {
  assertRunsReach(viewer);
  return withTenant(viewer.tenantId, async (tx) => {
    await assertModule(tx, 'reach', now);
    const people = await loadPeople(tx, now), today = riyadhDay(now), members = people.filter((p) => inGroup(group, p.facts, today));
    const rows = members.map((p): GroupView['rows'][number] => ({
      id: p.id,
      name: p.name,
      state: !p.reachable ? 'unreachable' : !p.agreed ? 'unasked' : p.resting ? 'resting' : 'can',
      lastOrder: p.facts.lastOrder,
      yearPieces: p.facts.yearPieces,
      kidMeasured: p.facts.kidMeasured,
    }));
    const order = ['can', 'resting', 'unasked', 'unreachable'];
    rows.sort((a, b) => order.indexOf(a.state) - order.indexOf(b.state));
    return { ...countOf(group, people, today), unasked: members.filter((p) => !p.agreed).length, rows: rows.slice(0, GROUP_LIST) };
  });
}
