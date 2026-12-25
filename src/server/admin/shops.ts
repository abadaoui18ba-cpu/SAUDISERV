import 'server-only';
import {
  adminQuery,
  canPause,
  cleanText,
  matchesQuery,
  NOTE_MAX,
  pageSlice,
  REASON_MAX,
  SHOP_FILTERS,
  shopInFilter,
  type ShopFilter,
  type ShopUse,
} from '@/domain/admin';
import type { PackCounts, PackLimits } from '@/domain/packs';
import type { Role } from '@/domain/roles';
import type { Admin } from '../admins';
import { audit } from '../audit';
import { db } from '../db';
import { isUuid } from '../ids';
import type { PlanUse } from '../limits';
import { shopSections } from '../modules/gate';
import { withTenant } from '../tenant';
import { recordAdmin } from './record';

/**
 * The shops in Khayt's admin console (decisions 279 to 281 and 284): what each is and how much it
 * is used, never its customers or its money; pausing and resuming one; notes about it. Only for
 * src/app/admin, behind requireAdmin().
 *
 * The app's role sees one shop at a time: the figures of every shop come from app_admin_shops()
 * (migration "admin_console"), which gives names, dates and counts, and nothing else; the number
 * its owner gave for it, from app_owner_mobiles() (migration "owner_mobiles", decision 377).
 */

/** A shop as the console lists it. */
export interface AdminShop extends ShopUse {
  id: string;
  nameAr: string;
  nameEn: string | null;
  /** The shop's owner: their name in the shop, their account's address, and the number they gave for the shop, or else their account's */
  ownerId: string | null;
  ownerName: string | null;
  ownerEmail: string | null;
  ownerMobile: string | null;
  branches: number;
  /** Active people on the team, and how many of them have joined with an account */
  team: number;
  joined: number;
  designs: number;
  orders30: number;
  messages30: number;
  /** Its plan (decision 319) and what it paid for; none before its first payment */
  packId: string | null;
  paid: PackLimits;
  /** What it has open of what a plan covers */
  counts: PackCounts;
}

type FigureRow = {
  shop_id: string;
  name_ar: string;
  name_en: string | null;
  is_demo: boolean;
  created_at: Date;
  suspended_at: Date | null;
  trial_starts_at: Date;
  trial_ends_at: Date;
  paid_until: Date | null;
  pack_id: string | null;
  pack_points_of_sale: number | null;
  pack_workshops: number | null;
  pack_team: number | null;
  pack_tablets: number | null;
  owner_id: string | null;
  owner_name: string | null;
  owner_email: string | null;
  owner_mobile: string | null;
  branches: number;
  points_of_sale: number;
  workshops: number;
  team: number;
  joined: number;
  tablets: number;
  customers: number;
  designs: number;
  orders: number;
  orders_30: number;
  invoices: number;
  messages_30: number;
  last_action: Date | null;
  last_seen: Date | null;
};

/** Every shop, or one, newest first. */
async function figures(only: string | null): Promise<AdminShop[]> {
  const rows = await db().$queryRaw<FigureRow[]>`
    SELECT s.*, u.email AS owner_email, COALESCE(m.mobile, u.mobile) AS owner_mobile
      FROM app_admin_shops(${only}::uuid) s
      LEFT JOIN users u ON u.id = s.owner_id
      LEFT JOIN app_owner_mobiles(${only}::uuid) m ON m.shop_id = s.shop_id
     ORDER BY s.created_at DESC, s.shop_id`;
  return rows.map((r) => ({
    id: r.shop_id,
    nameAr: r.name_ar,
    nameEn: r.name_en,
    isDemo: r.is_demo,
    createdAt: r.created_at,
    suspendedAt: r.suspended_at,
    trialStartsAt: r.trial_starts_at,
    trialEndsAt: r.trial_ends_at,
    paidUntil: r.paid_until,
    ownerId: r.owner_id,
    ownerName: r.owner_name,
    ownerEmail: r.owner_email,
    ownerMobile: r.owner_mobile,
    branches: r.branches,
    team: r.team,
    joined: r.joined,
    customers: r.customers,
    designs: r.designs,
    orders: r.orders,
    orders30: r.orders_30,
    invoices: r.invoices,
    messages30: r.messages_30,
    lastActionAt: r.last_action,
    lastSeenAt: r.last_seen,
    packId: r.pack_id,
    paid: { pointsOfSale: r.pack_points_of_sale, workshops: r.pack_workshops, team: r.pack_team, tablets: r.pack_tablets },
    counts: { pointsOfSale: r.points_of_sale, workshops: r.workshops, team: r.team, tablets: r.tablets },
  }));
}

/** What a shop has open of what a plan covers (a refusal names how many); null when there is no such shop. */
export async function shopOpen(shopId: string): Promise<PackCounts | null> {
  if (!isUuid(shopId)) return null;
  const [shop] = await figures(shopId);
  return shop?.counts ?? null;
}

/** Every shop, newest first: the overview and the export. */
export function allShops(): Promise<AdminShop[]> {
  return figures(null);
}

export interface ShopList {
  rows: AdminShop[];
  more: boolean;
  /** Shops that match the filter and the search */
  total: number;
  /** How many shops each filter shows, without the search */
  counts: Record<ShopFilter, number>;
}

/** A filter, a search, and a plan (the shops on it, from the plans' list: decision 319). */
type ShopSearch = { filter: ShopFilter; search: string | undefined; pack?: string | null };

/** The shops a filter shows, then those a search finds by the shop's and its owner's names, address and number. */
function matching(all: AdminShop[], input: ShopSearch, now: Date): AdminShop[] {
  const query = adminQuery(input.search);
  return all.filter(
    (s) =>
      shopInFilter(s, input.filter, now) &&
      (!input.pack || s.packId === input.pack) &&
      (!query || matchesQuery(query, [s.nameAr, s.nameEn, s.ownerName, s.ownerEmail, s.ownerMobile])),
  );
}

/** One page of the shops list, with how many shops each filter shows (on the plan, when one is chosen). */
export async function listShops(input: ShopSearch & { page: number }, now: Date = new Date()): Promise<ShopList> {
  const all = (await figures(null)).filter((s) => !input.pack || s.packId === input.pack);
  const counts = Object.fromEntries(SHOP_FILTERS.map((f) => [f, all.filter((s) => shopInFilter(s, f, now)).length])) as Record<ShopFilter, number>;
  return { ...pageSlice(matching(all, input, now), input.page), counts };
}

/** How many shops each plan has, and how many of those are open on it now (paid time running). */
export async function shopsPerPack(now: Date = new Date()): Promise<Map<string, { all: number; paying: number }>> {
  const per = new Map<string, { all: number; paying: number }>();
  for (const s of await figures(null)) {
    if (!s.packId) continue;
    const n = per.get(s.packId) ?? { all: 0, paying: 0 };
    n.all += 1;
    if (!s.isDemo && s.paidUntil && s.paidUntil > now) n.paying += 1;
    per.set(s.packId, n);
  }
  return per;
}

/** Every shop the list shows for a filter and a search, for its spreadsheet file. */
export async function exportShops(input: ShopSearch, now: Date = new Date()): Promise<AdminShop[]> {
  return matching(await figures(null), input, now);
}

export interface ShopMember {
  id: string;
  nameAr: string;
  nameEn: string | null;
  role: Role;
  active: boolean;
  /** Their account, once they joined: its address or number, and whether Khayt's team turned it off */
  userId: string | null;
  email: string | null;
  mobile: string | null;
  accountOff: boolean;
  /** Invited, and not joined yet */
  invited: boolean;
}

export interface ShopNote {
  id: string;
  body: string;
  at: Date;
  author: { name: string | null; email: string | null; mobile: string | null } | null;
}

export interface ShopDetail {
  shop: AdminShop;
  crNumber: string | null;
  vatNumber: string | null;
  /** The shop said it isn't registered for VAT (decision 350) */
  noVat: boolean;
  /** Why Khayt's team paused it, while it is paused (only the console shows it) */
  pausedReason: string | null;
  branchNames: { nameAr: string; nameEn: string | null; active: boolean }[];
  /** The sections it paid for, and those its owner has switched on, beside those of every plan (decision 420) */
  sections: PlanUse['sections'];
  team: ShopMember[];
  notes: ShopNote[];
}

/** One shop's page: its figures, its official numbers, its branches and team, and the notes about it. */
export async function shopDetail(shopId: string): Promise<ShopDetail | null> {
  if (!isUuid(shopId)) return null;
  const [shop] = await figures(shopId);
  if (!shop) return null;
  const inside = await withTenant(shopId, async (tx) => {
    const facts = await tx.tenant.findUnique({ where: { id: shopId }, select: { crNumber: true, vatNumber: true, noVat: true, suspendedReason: true, packModules: true } });
    const sections = await shopSections(tx, facts?.packModules ?? []);
    const branches = await tx.branch.findMany({ select: { nameAr: true, nameEn: true, active: true }, orderBy: [{ active: 'desc' }, { createdAt: 'asc' }] });
    const team = await tx.staff.findMany({
      select: {
        id: true,
        nameAr: true,
        nameEn: true,
        role: true,
        active: true,
        userId: true,
        invitedAt: true,
        user: { select: { email: true, mobile: true, disabledAt: true } },
      },
      orderBy: [{ active: 'desc' }, { createdAt: 'asc' }],
    });
    return { facts, sections, branches, team };
  });
  const notes = await db().adminNote.findMany({
    where: { shopId },
    select: { id: true, body: true, createdAt: true, author: { select: { name: true, email: true, mobile: true } } },
    orderBy: [{ createdAt: 'desc' }, { id: 'desc' }],
  });
  return {
    shop,
    crNumber: inside.facts?.crNumber ?? null,
    vatNumber: inside.facts?.vatNumber ?? null,
    noVat: inside.facts?.noVat ?? false,
    pausedReason: shop.suspendedAt ? (inside.facts?.suspendedReason ?? null) : null,
    branchNames: inside.branches,
    sections: inside.sections,
    team: inside.team.map((m) => ({
      id: m.id,
      nameAr: m.nameAr,
      nameEn: m.nameEn,
      role: m.role,
      active: m.active,
      userId: m.userId,
      email: m.user?.email ?? null,
      mobile: m.user?.mobile ?? null,
      accountOff: Boolean(m.user?.disabledAt),
      invited: !m.userId && m.invitedAt !== null,
    })),
    notes: notes.map((n) => ({ id: n.id, body: n.body, at: n.createdAt, author: n.author })),
  };
}

export type ShopChange =
  | { ok: true }
  | { ok: false; reason: 'notFound' | 'demo' | 'paused' | 'running' }
  | { ok: false; reason: 'text'; problem: 'empty' | 'long' };

/**
 * Pauses a shop (decision 281), with the reason only the console shows. In the shop's own
 * transaction: its activity says Khayt paused it, and Khayt's record says who did and why.
 */
export async function pauseShop(admin: Admin, shopId: string, typedReason: unknown): Promise<ShopChange> {
  const reason = cleanText(typedReason, REASON_MAX);
  if (!reason.ok) return { ok: false, reason: 'text', problem: reason.problem };
  if (!isUuid(shopId)) return { ok: false, reason: 'notFound' };
  return withTenant(shopId, async (tx) => {
    await tx.$queryRaw`SELECT id FROM tenants WHERE id = ${shopId}::uuid FOR UPDATE`;
    const shop = await tx.tenant.findUnique({ where: { id: shopId }, select: { isDemo: true, suspendedAt: true } });
    if (!shop) return { ok: false, reason: 'notFound' };
    if (!canPause(shop)) return { ok: false, reason: shop.isDemo ? 'demo' : 'paused' };
    await tx.tenant.update({ where: { id: shopId }, data: { suspendedAt: new Date(), suspendedReason: reason.text } });
    await audit(tx, { actorId: null, action: 'shop.paused', entity: 'tenant', entityId: shopId });
    await recordAdmin(tx, admin, 'shop.pause', { shopId, details: { reason: reason.text } });
    return { ok: true };
  });
}

/** Resumes a paused shop: its team opens it again. Its messages stopped while it was paused stay stopped. */
export async function resumeShop(admin: Admin, shopId: string): Promise<ShopChange> {
  if (!isUuid(shopId)) return { ok: false, reason: 'notFound' };
  return withTenant(shopId, async (tx) => {
    await tx.$queryRaw`SELECT id FROM tenants WHERE id = ${shopId}::uuid FOR UPDATE`;
    const shop = await tx.tenant.findUnique({ where: { id: shopId }, select: { suspendedAt: true } });
    if (!shop) return { ok: false, reason: 'notFound' };
    if (!shop.suspendedAt) return { ok: false, reason: 'running' };
    await tx.tenant.update({ where: { id: shopId }, data: { suspendedAt: null, suspendedReason: null } });
    await audit(tx, { actorId: null, action: 'shop.resumed', entity: 'tenant', entityId: shopId });
    await recordAdmin(tx, admin, 'shop.resume', { shopId });
    return { ok: true };
  });
}

/** A note about a shop, for Khayt's team only (decision 284): kept as written, never changed. */
export async function addShopNote(admin: Admin, shopId: string, typed: unknown): Promise<ShopChange> {
  const body = cleanText(typed, NOTE_MAX);
  if (!body.ok) return { ok: false, reason: 'text', problem: body.problem };
  if (!isUuid(shopId)) return { ok: false, reason: 'notFound' };
  const exists = await withTenant(shopId, (tx) => tx.tenant.findUnique({ where: { id: shopId }, select: { id: true } }));
  if (!exists) return { ok: false, reason: 'notFound' };
  await db().$transaction(async (tx) => {
    await tx.adminNote.create({ data: { shopId, authorId: admin.userId, body: body.text } });
    await recordAdmin(tx, admin, 'shop.note', { shopId });
  });
  return { ok: true };
}
