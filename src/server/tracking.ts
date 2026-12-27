import 'server-only';
import type { NextRequest } from 'next/server';
import { z } from 'zod';
import { appOfBrowser } from '@/domain/browsers';
import { monthsBefore, RETENTION } from '@/domain/retention';
import {
  campaignOf,
  deviceOf,
  MAX_VIEW_SECONDS,
  mayRecord,
  NO_VISITS_COOKIE,
  pageOf,
  RateWindow,
  referrerHost,
  saidNo,
  VISITOR_COOKIE,
  type Campaign,
  type Device,
  type HeaderReader,
} from '@/domain/tracking';
import { isLocale, LOCALES, type Locale } from '@/i18n/config';
import { currentSession } from './auth/session';
import { db } from './db';
import { env } from './env';
import { isUuid } from './ids';
import { addressFrom } from './request';
import { currentDevice } from './workshop';

/**
 * Recording the visits (src/domain/tracking.ts). The browser sends two events for each page it
 * shows (src/components/tracking/PageTracker.tsx): `view` when the page opens, and `time` with how
 * long it has been in front of the person, and how far down they scrolled, each time it is hidden
 * or left. Both go to POST /api/track (src/app/api/track/route.ts), which always answers 204 and
 * records only what passes every check here.
 */

/** A page opened. */
export type ViewInput = {
  visitorId: string;
  /** Made by the browser, so that its `time` events can name the page without an answer */
  viewId: string;
  page: string;
  language: Locale | null;
  /** The account signed in, if any */
  userId: string | null;
  /** The shop it works in: the session's shop, or the workshop tablet's */
  shopId: string | null;
  /** The other site the person came from (referrerHost) */
  referrer: string | null;
  /** The site of the app whose own browser this is (appOfBrowser): where a new browser came from when nothing else says */
  app?: string | null;
  campaign: Campaign;
  device: Device;
};

/**
 * Records a page opened, and the browser if it is new: where it first came from, its first page
 * and its kind of device. The first time an account is signed in on it, the browser is linked to
 * that account (it became a lead who signed up); each page also keeps who was signed in when it
 * was opened. All in one statement, with the database's clock: a `time` event is checked against it.
 */
export async function recordView(v: ViewInput): Promise<void> {
  const c = v.campaign;
  await db().$executeRaw`
    WITH visitor AS (
      INSERT INTO visitors (id, user_id, linked_at, referrer, utm_source, utm_medium, utm_campaign, utm_term, utm_content, landing_page, device)
      VALUES (${v.visitorId}::uuid, ${v.userId}::uuid, CASE WHEN ${v.userId}::uuid IS NULL THEN NULL ELSE now() END, ${v.referrer ?? v.app ?? null},
              ${c.source ?? null}, ${c.medium ?? null}, ${c.campaign ?? null}, ${c.term ?? null}, ${c.content ?? null}, ${v.page}, ${v.device})
      ON CONFLICT (id) DO UPDATE SET
        last_seen_at = now(),
        user_id = COALESCE(visitors.user_id, EXCLUDED.user_id),
        linked_at = CASE WHEN visitors.user_id IS NULL THEN EXCLUDED.linked_at ELSE visitors.linked_at END
      RETURNING id
    )
    INSERT INTO page_views (id, visitor_id, user_id, shop_id, page, language, referrer, utm_source, utm_medium, utm_campaign)
    SELECT ${v.viewId}::uuid, visitor.id, ${v.userId}::uuid, ${v.shopId}::uuid, ${v.page}, ${v.language}, ${v.referrer}, ${c.source ?? null}, ${c.medium ?? null}, ${c.campaign ?? null}
      FROM visitor
    ON CONFLICT (id) DO NOTHING`;
}

/** How long a page has been in front of the person, and how far down they scrolled, as the browser counted them. */
export type TimeInput = { visitorId: string; viewId: string; seconds: number; scrolled: number };

/**
 * Records the time on a page. Only the browser that opened the page can, within a day of opening it.
 * The browser sends its total so far, so times only grow (an event sent twice or late changes
 * nothing), and never past the time since the page opened: a browser can't claim more.
 */
export async function recordTime(t: TimeInput): Promise<void> {
  const seconds = Math.max(0, Math.min(MAX_VIEW_SECONDS, Math.round(t.seconds)));
  const scrolled = Math.max(0, Math.min(100, Math.round(t.scrolled)));
  await db().$executeRaw`
    UPDATE page_views
       SET seconds = GREATEST(seconds, LEAST(${seconds}::int, ${MAX_VIEW_SECONDS}::int, CEIL(EXTRACT(EPOCH FROM now() - started_at))::int + 5)),
           scrolled = GREATEST(scrolled, ${scrolled}::int)
     WHERE id = ${t.viewId}::uuid AND visitor_id = ${t.visitorId}::uuid AND started_at > now() - interval '1 day'`;
}

/** Deletes everything recorded about a browser (it said no on the privacy notice). */
export async function forgetVisitor(visitorId: string): Promise<void> {
  // Its pages go with it (ON DELETE CASCADE).
  await db().visitor.deleteMany({ where: { id: visitorId } });
}

/**
 * The retention rule for visits (RETENTION.visitMonths): each page goes 13 months after it was
 * opened, and a browser 13 months after its last page. Run every night by the worker.
 */
export async function forgetOldVisits(now: Date = new Date()): Promise<{ pageViews: number; visitors: number }> {
  const cutoff = monthsBefore(now, RETENTION.visitMonths);
  const pageViews = await db().pageView.deleteMany({ where: { startedAt: { lt: cutoff } } });
  const visitors = await db().visitor.deleteMany({ where: { lastSeenAt: { lt: cutoff }, views: { none: {} } } });
  return { pageViews: pageViews.count, visitors: visitors.count };
}

/* ---------- the endpoint ---------- */

/** What the browser sends; anything else is ignored. */
const EVENT = z.discriminatedUnion('type', [
  z.object({
    type: z.literal('view'),
    id: z.uuid(),
    path: z.string().max(400),
    lang: z.enum(LOCALES).nullish(),
    referrer: z.string().max(1000).nullish(),
    campaign: z.record(z.string(), z.unknown()).nullish(),
    touch: z.boolean().nullish(),
  }),
  z.object({
    type: z.literal('time'),
    id: z.uuid(),
    seconds: z.number().int().min(0).max(MAX_VIEW_SECONDS),
    scrolled: z.number().int().min(0).max(100),
  }),
]);

export type TrackEvent = z.infer<typeof EVENT>;

/** An event as the browser sent it, checked. Null for anything else. */
export function parseEvent(text: string | null): TrackEvent | null {
  if (!text) return null;
  let json: unknown;
  try {
    json = JSON.parse(text);
  } catch {
    return null;
  }
  const parsed = EVENT.safeParse(json);
  return parsed.success ? parsed.data : null;
}

/** An event is small: a page's name, another site's address and a campaign's few tags. */
export const MAX_EVENT_BYTES = 4096;

/** The body, unless it is longer than an event can be: then nothing is read past the limit. */
async function readEvent(request: Request): Promise<string | null> {
  if (Number(request.headers.get('content-length') ?? 0) > MAX_EVENT_BYTES) return null;
  const reader = request.body?.getReader();
  if (!reader) return null;
  const chunks: Uint8Array[] = [];
  let size = 0;
  for (;;) {
    const { done, value } = await reader.read();
    if (done) break;
    size += value.byteLength;
    if (size > MAX_EVENT_BYTES) {
      await reader.cancel();
      return null;
    }
    chunks.push(value);
  }
  return Buffer.concat(chunks).toString('utf8');
}

/** The address the browser asked for (the host, with its port if any), as the proxy in front passes it on. */
function askedHost(headers: HeaderReader): string {
  return (headers.get('x-forwarded-host') ?? headers.get('host') ?? '').split(',')[0]?.trim() ?? '';
}

/**
 * Sent by the app's own pages: the browser says so (Sec-Fetch-Site), or, in a browser too old to,
 * the page's origin is the address it was sent to. Another site can't add to a browser's visits.
 */
export function fromOwnPage(headers: HeaderReader): boolean {
  const site = headers.get('sec-fetch-site');
  if (site) return site === 'same-origin';
  const origin = headers.get('origin');
  const host = askedHost(headers);
  if (!origin || !host) return false;
  try {
    return new URL(origin).host === host;
  } catch {
    return false;
  }
}

/** Events taken in a minute, from one browser and from one network address (a shop's devices share one). Kept in memory only. */
const perBrowser = new RateWindow(60);
const perAddress = new RateWindow(240);

/** Records what a request to POST /api/track carries, if it may. Never says why not. */
export async function track(request: NextRequest): Promise<void> {
  const headers = request.headers;
  if (!fromOwnPage(headers) || !mayRecord(headers, saidNo(request.cookies.get(NO_VISITS_COOKIE)?.value))) return;
  const visitorId = request.cookies.get(VISITOR_COOKIE)?.value;
  if (!isUuid(visitorId)) return;

  const now = Date.now();
  const address = addressFrom(headers.get('x-forwarded-for'), env().TRUSTED_PROXY_HOPS);
  if (!perBrowser.take(visitorId, now) || (address && !perAddress.take(address, now))) return;

  const event = parseEvent(await readEvent(request));
  if (!event) return;
  if (event.type === 'time') {
    await recordTime({ visitorId, viewId: event.id, seconds: event.seconds, scrolled: event.scrolled });
    return;
  }

  const page = pageOf(event.path);
  if (!page) return;
  const session = await currentSession();
  // The workshop tablet has no account signed in; its pages are its shop's.
  const device = session ? null : await currentDevice();
  await recordView({
    visitorId,
    viewId: event.id,
    page,
    language: isLocale(event.lang) ? event.lang : null,
    userId: session?.userId ?? null,
    shopId: session?.activeTenantId ?? device?.tenantId ?? null,
    referrer: referrerHost(event.referrer, askedHost(headers)),
    app: appOfBrowser(headers.get('user-agent'))?.host ?? null,
    campaign: campaignOf(event.campaign),
    device: deviceOf(headers.get('user-agent') ?? '', event.touch === true),
  });
}
