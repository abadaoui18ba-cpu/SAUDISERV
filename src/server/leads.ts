import 'server-only';
import { Prisma } from '@/generated/prisma/client';
import { VISIT_GAP_MINUTES, type LeadFilter } from '@/domain/tracking';
import { db } from './db';

/**
 * What Khayt's admins see of the visits (src/domain/tracking.ts): how browsers come, which become
 * accounts and shops, and what each did. Only for src/app/admin, behind requireAdmin().
 *
 * The app's role sees one shop at a time: the names of the shops leads made or work in come from
 * two functions that give only those (app_lead_shops, app_shop_names, migration "visits").
 */

const DAY_MS = 86_400_000;

/** The start of a period of the last `days` days. */
export function periodStart(days: number, now: Date = new Date()): Date {
  return new Date(now.getTime() - days * DAY_MS);
}

/** A browser that first came by an invitation to a team is a shop's employee, not a lead: left out of the new visitors and what became of them. */
const NOT_INVITED = Prisma.sql`AND v.landing_page IS DISTINCT FROM '/join/[id]'`;

export type LeadSummary = {
  /** Browsers with a page opened in the period */
  visitors: number;
  /** Browsers first seen in the period, without the people invited to a team */
  newVisitors: number;
  /** Of those, the ones an account was made on after they were first seen */
  signedUp: number;
  /** Of those, the ones whose account then made a shop (not the demo shop) */
  madeShop: number;
  /** The landing page's median time on screen in the period, and of how many of its openings (those whose time came) */
  landingViews: number;
  landingMedian: number | null;
};

export async function leadSummary(since: Date): Promise<LeadSummary> {
  const [row] = await db().$queryRaw<
    { visitors: number; new_visitors: number; signed_up: number; made_shop: number; landing_views: number; landing_median: number | null }[]
  >`
    WITH fresh AS (
      SELECT v.id, v.user_id, v.first_seen_at, u.created_at AS account_at
        FROM visitors v LEFT JOIN users u ON u.id = v.user_id
       WHERE v.first_seen_at >= ${since} ${NOT_INVITED}
    ),
    shops AS (
      SELECT s.user_id, s.created_at
        FROM app_lead_shops(ARRAY(SELECT DISTINCT user_id FROM fresh WHERE user_id IS NOT NULL)) s
       WHERE s.role = 'owner' AND NOT s.is_demo
    )
    SELECT
      (SELECT count(*) FROM visitors WHERE last_seen_at >= ${since})::int AS visitors,
      (SELECT count(*) FROM fresh)::int AS new_visitors,
      (SELECT count(*) FROM fresh WHERE account_at >= first_seen_at)::int AS signed_up,
      (SELECT count(*) FROM fresh f WHERE f.account_at >= f.first_seen_at AND EXISTS (SELECT 1 FROM shops s WHERE s.user_id = f.user_id AND s.created_at >= f.first_seen_at))::int AS made_shop,
      (SELECT count(seconds) FROM page_views WHERE page = '/' AND started_at >= ${since})::int AS landing_views,
      (SELECT percentile_cont(0.5) WITHIN GROUP (ORDER BY seconds) FROM page_views WHERE page = '/' AND started_at >= ${since}) AS landing_median`;
  return {
    visitors: row?.visitors ?? 0,
    newVisitors: row?.new_visitors ?? 0,
    signedUp: row?.signed_up ?? 0,
    madeShop: row?.made_shop ?? 0,
    landingViews: row?.landing_views ?? 0,
    landingMedian: row?.landing_median ?? null,
  };
}

export type LeadSource = {
  /** The campaign's source, or else the other site; null when neither: typed in, a bookmark, an app that sends none */
  source: string | null;
  campaign: string | null;
  visitors: number;
  signedUp: number;
};

/** Where the period's new browsers first came from, the most first. */
export async function leadSources(since: Date, limit = 10): Promise<LeadSource[]> {
  const rows = await db().$queryRaw<{ source: string | null; campaign: string | null; visitors: number; signed_up: number }[]>`
    SELECT COALESCE(v.utm_source, v.referrer) AS source, v.utm_campaign AS campaign, count(*)::int AS visitors,
           count(*) FILTER (WHERE u.created_at >= v.first_seen_at)::int AS signed_up
      FROM visitors v LEFT JOIN users u ON u.id = v.user_id
     WHERE v.first_seen_at >= ${since} ${NOT_INVITED}
     GROUP BY 1, 2
     ORDER BY 3 DESC, 1 NULLS FIRST, 2 NULLS FIRST
     LIMIT ${limit}`;
  return rows.map((r) => ({ source: r.source, campaign: r.campaign, visitors: r.visitors, signedUp: r.signed_up }));
}

/** A page's figures; its median time is of the openings whose time came, none if none did. */
export type PageStat = { page: string; views: number; visitors: number; medianSeconds: number | null };

/** The pages opened most in the period, with the median time each stayed on screen. */
export async function pageStats(since: Date, limit = 15): Promise<PageStat[]> {
  const rows = await db().$queryRaw<{ page: string; views: number; visitors: number; median: number | null }[]>`
    SELECT page, count(*)::int AS views, count(DISTINCT visitor_id)::int AS visitors,
           percentile_cont(0.5) WITHIN GROUP (ORDER BY seconds) AS median
      FROM page_views WHERE started_at >= ${since}
     GROUP BY page ORDER BY 2 DESC, 1 LIMIT ${limit}`;
  return rows.map((r) => ({ page: r.page, views: r.views, visitors: r.visitors, medianSeconds: r.median === null ? null : Math.round(r.median) }));
}

export type LeadShop = { userId: string; shopId: string; role: string; active: boolean; nameAr: string; nameEn: string | null; createdAt: Date; isDemo: boolean };

/** The shops some accounts belong to, oldest first. */
export async function leadShops(userIds: readonly string[]): Promise<LeadShop[]> {
  if (!userIds.length) return [];
  const rows = await db().$queryRaw<
    { user_id: string; shop_id: string; role: string; active: boolean; name_ar: string; name_en: string | null; created_at: Date; is_demo: boolean }[]
  >`SELECT * FROM app_lead_shops(${[...new Set(userIds)]}::uuid[])`;
  return rows.map((r) => ({ userId: r.user_id, shopId: r.shop_id, role: r.role, active: r.active, nameAr: r.name_ar, nameEn: r.name_en, createdAt: r.created_at, isDemo: r.is_demo }));
}

export type ShopName = { nameAr: string; nameEn: string | null; isDemo: boolean };

/** Some shops' names, by id. */
export async function shopNames(shopIds: readonly (string | null)[]): Promise<Map<string, ShopName>> {
  const ids = [...new Set(shopIds.filter((id): id is string => !!id))];
  if (!ids.length) return new Map();
  const rows = await db().$queryRaw<{ shop_id: string; name_ar: string; name_en: string | null; is_demo: boolean }[]>`SELECT * FROM app_shop_names(${ids}::uuid[])`;
  return new Map(rows.map((r) => [r.shop_id, { nameAr: r.name_ar, nameEn: r.name_en, isDemo: r.is_demo }]));
}

export const LEADS_PAGE_SIZE = 50;

export type LeadRow = {
  id: string;
  firstSeenAt: Date;
  lastSeenAt: Date;
  referrer: string | null;
  utmSource: string | null;
  utmCampaign: string | null;
  landingPage: string | null;
  device: string | null;
  /** The account first signed in on this browser */
  account: { id: string; email: string | null; mobile: string | null; createdAt: Date } | null;
  shops: LeadShop[];
  /** Since it was first seen: pages opened, visits, and their time on screen */
  pages: number;
  visits: number;
  seconds: number;
};

const FILTERS: Record<LeadFilter, Prisma.Sql> = {
  all: Prisma.empty,
  account: Prisma.sql`AND v.user_id IS NOT NULL`,
  none: Prisma.sql`AND v.user_id IS NULL`,
};

/** The browsers with a page opened in the period, the latest first, a page of the list at a time (`page` from 1). */
export async function leadList(since: Date, filter: LeadFilter, page: number): Promise<{ rows: LeadRow[]; more: boolean }> {
  const offset = (Math.max(1, page) - 1) * LEADS_PAGE_SIZE;
  const rows = await db().$queryRaw<
    {
      id: string;
      first_seen_at: Date;
      last_seen_at: Date;
      referrer: string | null;
      utm_source: string | null;
      utm_campaign: string | null;
      landing_page: string | null;
      device: string | null;
      user_id: string | null;
      email: string | null;
      mobile: string | null;
      account_at: Date | null;
      pages: number;
      visits: number;
      seconds: number;
    }[]
  >`
    WITH listed AS (
      SELECT v.* FROM visitors v
       WHERE v.last_seen_at >= ${since} ${FILTERS[filter]}
       ORDER BY v.last_seen_at DESC, v.id DESC
       LIMIT ${LEADS_PAGE_SIZE + 1} OFFSET ${offset}
    )
    SELECT l.id, l.first_seen_at, l.last_seen_at, l.referrer, l.utm_source, l.utm_campaign, l.landing_page, l.device,
           l.user_id, u.email, u.mobile, u.created_at AS account_at, s.pages, s.visits, s.seconds
      FROM listed l
      LEFT JOIN users u ON u.id = l.user_id
      CROSS JOIN LATERAL (
        -- A visit starts with a page opened more than half an hour after every earlier page had ended (visitsOf).
        SELECT count(*)::int AS pages, COALESCE(sum(x.seconds), 0)::int AS seconds,
               count(*) FILTER (WHERE x.ended IS NULL OR x.started_at - x.ended > ${VISIT_GAP_MINUTES} * interval '1 minute')::int AS visits
          FROM (SELECT p.started_at, p.seconds,
                       max(p.started_at + COALESCE(p.seconds, 0) * interval '1 second') OVER (ORDER BY p.started_at, p.id ROWS BETWEEN UNBOUNDED PRECEDING AND 1 PRECEDING) AS ended
                  FROM page_views p WHERE p.visitor_id = l.id) x
      ) s
     ORDER BY l.last_seen_at DESC, l.id DESC`;
  const more = rows.length > LEADS_PAGE_SIZE;
  const kept = rows.slice(0, LEADS_PAGE_SIZE);
  const shops = await leadShops(kept.flatMap((r) => (r.user_id ? [r.user_id] : [])));
  return {
    more,
    rows: kept.map((r) => ({
      id: r.id,
      firstSeenAt: r.first_seen_at,
      lastSeenAt: r.last_seen_at,
      referrer: r.referrer,
      utmSource: r.utm_source,
      utmCampaign: r.utm_campaign,
      landingPage: r.landing_page,
      device: r.device,
      account: r.user_id && r.account_at ? { id: r.user_id, email: r.email, mobile: r.mobile, createdAt: r.account_at } : null,
      shops: r.user_id ? shops.filter((s) => s.userId === r.user_id) : [],
      pages: r.pages,
      visits: r.visits,
      seconds: r.seconds,
    })),
  };
}

/** The pages a browser's page shows: its latest ones, as many as this. */
export const LEAD_PAGE_VIEWS = 300;

export type LeadView = {
  id: string;
  page: string;
  language: string | null;
  startedAt: Date;
  /** None when the browser never said */
  seconds: number | null;
  scrolled: number | null;
  referrer: string | null;
  utmSource: string | null;
  utmCampaign: string | null;
  userId: string | null;
  shopId: string | null;
};

export type LeadDetail = {
  id: string;
  firstSeenAt: Date;
  lastSeenAt: Date;
  linkedAt: Date | null;
  referrer: string | null;
  campaign: { source: string | null; medium: string | null; campaign: string | null; term: string | null; content: string | null };
  landingPage: string | null;
  device: string | null;
  account: { id: string; email: string | null; mobile: string | null; createdAt: Date } | null;
  shops: LeadShop[];
  /** Every account signed in on this browser, by id */
  accounts: Map<string, { email: string | null; mobile: string | null }>;
  /** The latest pages, newest first (LEAD_PAGE_VIEWS at most), and how many there are in all */
  views: LeadView[];
  totalViews: number;
  totalSeconds: number;
  shopNames: Map<string, ShopName>;
  /** The account's other browsers, the latest first */
  otherBrowsers: { id: string; firstSeenAt: Date; lastSeenAt: Date; device: string | null }[];
};

/** Everything recorded about one browser. Null when there is no such browser (any more). */
export async function leadDetail(visitorId: string): Promise<LeadDetail | null> {
  const v = await db().visitor.findUnique({
    where: { id: visitorId },
    select: {
      id: true,
      firstSeenAt: true,
      lastSeenAt: true,
      linkedAt: true,
      referrer: true,
      utmSource: true,
      utmMedium: true,
      utmCampaign: true,
      utmTerm: true,
      utmContent: true,
      landingPage: true,
      device: true,
      user: { select: { id: true, email: true, mobile: true, createdAt: true } },
    },
  });
  if (!v) return null;
  const [views, totals, signedIn] = await Promise.all([
    db().pageView.findMany({
      where: { visitorId },
      orderBy: [{ startedAt: 'desc' }, { id: 'desc' }],
      take: LEAD_PAGE_VIEWS,
      select: { id: true, page: true, language: true, startedAt: true, seconds: true, scrolled: true, referrer: true, utmSource: true, utmCampaign: true, userId: true, shopId: true },
    }),
    db().pageView.aggregate({ where: { visitorId }, _count: true, _sum: { seconds: true } }),
    db().pageView.findMany({ where: { visitorId, userId: { not: null } }, distinct: ['userId'], select: { userId: true } }),
  ]);
  const accountIds = signedIn.flatMap((r) => (r.userId ? [r.userId] : []));
  const [users, shops, names, otherBrowsers] = await Promise.all([
    accountIds.length ? db().user.findMany({ where: { id: { in: accountIds } }, select: { id: true, email: true, mobile: true } }) : Promise.resolve([]),
    leadShops(v.user ? [v.user.id] : []),
    shopNames(views.map((view) => view.shopId)),
    v.user
      ? db().visitor.findMany({
          where: { userId: v.user.id, id: { not: v.id } },
          orderBy: [{ lastSeenAt: 'desc' }, { id: 'desc' }],
          take: 20,
          select: { id: true, firstSeenAt: true, lastSeenAt: true, device: true },
        })
      : Promise.resolve([]),
  ]);
  return {
    id: v.id,
    firstSeenAt: v.firstSeenAt,
    lastSeenAt: v.lastSeenAt,
    linkedAt: v.linkedAt,
    referrer: v.referrer,
    campaign: { source: v.utmSource, medium: v.utmMedium, campaign: v.utmCampaign, term: v.utmTerm, content: v.utmContent },
    landingPage: v.landingPage,
    device: v.device,
    account: v.user,
    shops,
    accounts: new Map(users.map((u) => [u.id, { email: u.email, mobile: u.mobile }])),
    views,
    totalViews: totals._count,
    totalSeconds: totals._sum.seconds ?? 0,
    shopNames: names,
    otherBrowsers,
  };
}

/** One page opened, for the CSV export. */
export type VisitExportRow = {
  startedAt: Date;
  visitorId: string;
  page: string;
  language: string | null;
  seconds: number | null;
  scrolled: number | null;
  referrer: string | null;
  utmSource: string | null;
  utmMedium: string | null;
  utmCampaign: string | null;
  device: string | null;
  email: string | null;
  mobile: string | null;
  shopId: string | null;
};

/** The most pages one export holds. */
export const EXPORT_LIMIT = 100_000;

/** Every page opened in the period, oldest first (EXPORT_LIMIT at most), with who had signed in. */
export async function visitExport(since: Date): Promise<{ rows: VisitExportRow[]; names: Map<string, ShopName> }> {
  const rows = await db().$queryRaw<
    {
      started_at: Date;
      visitor_id: string;
      page: string;
      language: string | null;
      seconds: number | null;
      scrolled: number | null;
      referrer: string | null;
      utm_source: string | null;
      utm_medium: string | null;
      utm_campaign: string | null;
      device: string | null;
      email: string | null;
      mobile: string | null;
      shop_id: string | null;
    }[]
  >`
    SELECT p.started_at, p.visitor_id, p.page, p.language, p.seconds, p.scrolled, p.referrer, p.utm_source, p.utm_medium, p.utm_campaign,
           v.device, u.email, u.mobile, p.shop_id
      FROM page_views p
      JOIN visitors v ON v.id = p.visitor_id
      LEFT JOIN users u ON u.id = p.user_id
     WHERE p.started_at >= ${since}
     ORDER BY p.started_at, p.id
     LIMIT ${EXPORT_LIMIT}`;
  return {
    names: await shopNames(rows.map((r) => r.shop_id)),
    rows: rows.map((r) => ({
      startedAt: r.started_at,
      visitorId: r.visitor_id,
      page: r.page,
      language: r.language,
      seconds: r.seconds,
      scrolled: r.scrolled,
      referrer: r.referrer,
      utmSource: r.utm_source,
      utmMedium: r.utm_medium,
      utmCampaign: r.utm_campaign,
      device: r.device,
      email: r.email,
      mobile: r.mobile,
      shopId: r.shop_id,
    })),
  };
}
