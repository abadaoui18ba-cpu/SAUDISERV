/**
 * Visits to Khayt (the owner's request, December 2026): the pages each browser opens, before and
 * after signing in, and how long each stays in front of the person, so that Khayt's team can see
 * how shops find Khayt and what they do once in (the leads). Pure rules, shared by the browser's
 * tracker (src/components/tracking), the server that records (src/server/tracking.ts) and the leads
 * screens (src/app/admin).
 *
 * Never recorded: a customer's private link (approval, order, receipt: the shop's customers are the
 * shop's, not Khayt's leads), Khayt's own admin screens, anything typed in a page (only the page's
 * name is kept, its ids replaced, without the address's query), and the network address.
 */

/** The browser's random id, set by the server (src/proxy.ts) on the first page it may record. */
export const VISITOR_COOKIE = 'khayt_visitor';
/** Set from the privacy notice, with NO_VISITS_VALUE: this browser's visits are not recorded. */
export const NO_VISITS_COOKIE = 'khayt_no_visits';
export const NO_VISITS_VALUE = '1';
/** The choice lasts as long as browsers keep a cookie: 400 days. */
export const NO_VISITS_COOKIE_SECONDS = 400 * 24 * 60 * 60;
/** The visitor cookie lasts 13 months from when it was set, as long as a visit is kept (RETENTION.visitMonths), and is never extended. */
export const VISITOR_COOKIE_SECONDS = 396 * 24 * 60 * 60;
/** Where the browser sends what it records. */
export const TRACK_ENDPOINT = '/api/track';

/** Addresses never recorded: customers' and workers' private links, the admin screens, development pages, the API and the framework's files. */
const UNTRACKED = /^\/(?:l|o|r|w|admin|dev|api|_next)(?:\/|$)/;

/** A part of an address kept as it is: a word of lowercase letters, with hyphens (orders, sign-in, new). Anything else is an id. */
const WORD = /^[a-z]+(?:-[a-z]+)*$/;

/** What an id in an address becomes. */
export const ID_PART = '[id]';

/** The page an address shows, its ids replaced: `/customers/0193…/edit` is `/customers/[id]/edit`. Null for a page never recorded. */
export function pageOf(pathname: unknown): string | null {
  if (typeof pathname !== 'string' || !pathname.startsWith('/') || pathname.startsWith('//') || pathname.length > 400) return null;
  if (UNTRACKED.test(pathname)) return null;
  const parts = pathname.split('/').filter(Boolean);
  if (parts.length > 8) return null;
  return `/${parts.map((p) => (p.length <= 40 && WORD.test(p) ? p : ID_PART)).join('/')}`;
}

/** Schemes a visit can come from: web pages, and Android apps (android-app://com.whatsapp). */
const REFERRER_SCHEMES = new Set(['http:', 'https:', 'android-app:']);

/**
 * The other site or app a visit came from: its host without "www.". Null when there is none, or
 * when it is Khayt itself (`ownHost`, the address the page was asked for, with or without its port).
 */
export function referrerHost(referrer: unknown, ownHost: string): string | null {
  if (typeof referrer !== 'string' || !referrer) return null;
  let url: URL;
  try {
    url = new URL(referrer);
  } catch {
    return null;
  }
  if (!REFERRER_SCHEMES.has(url.protocol)) return null;
  const host = url.hostname.toLowerCase().replace(/^www\./, '');
  const own = ownHost.toLowerCase().replace(/:\d+$/, '').replace(/^www\./, '');
  if (!host || host === own) return null;
  return host.slice(0, 100);
}

/** A campaign's tags, as links carry them: utm_source=instagram&utm_campaign=ramadan. */
export const CAMPAIGN_TAGS = ['source', 'medium', 'campaign', 'term', 'content'] as const;
export type CampaignTag = (typeof CAMPAIGN_TAGS)[number];
export type Campaign = Partial<Record<CampaignTag, string>>;

/** A tag as kept: without control characters, trimmed, at most 100 characters. Null when nothing is left. */
export function cleanTag(value: unknown): string | null {
  if (typeof value !== 'string') return null;
  const clean = value.replace(/[\u0000-\u001f\u007f]/g, '').trim().slice(0, 100);
  return clean || null;
}

/**
 * The mark an advertising site adds to the address when its ad or its link is pressed. It says where
 * the visit came from when the link has no tags of its own; the mark itself is never kept.
 * Facebook and Instagram add theirs to every link, paid for or not.
 */
const CLICK_MARKS: readonly { mark: string; source: string; medium?: string }[] = [
  { mark: 'ttclid', source: 'tiktok', medium: 'paid' },
  { mark: 'sccid', source: 'snapchat', medium: 'paid' },
  { mark: 'gclid', source: 'google', medium: 'paid' },
  { mark: 'gbraid', source: 'google', medium: 'paid' },
  { mark: 'wbraid', source: 'google', medium: 'paid' },
  { mark: 'twclid', source: 'x', medium: 'paid' },
  { mark: 'msclkid', source: 'bing', medium: 'paid' },
  { mark: 'igshid', source: 'instagram' },
  { mark: 'igsh', source: 'instagram' },
  { mark: 'fbclid', source: 'facebook or instagram' },
];

/**
 * The campaign's tags in an address's query (`?utm_source=…`): only those, never the rest of the
 * query. Without a source of its own, the one an advertising site's click mark names.
 */
export function campaignFrom(search: string): Campaign {
  const params = new URLSearchParams(search);
  const out: Campaign = {};
  for (const tag of CAMPAIGN_TAGS) {
    const value = cleanTag(params.get(`utm_${tag}`));
    if (value) out[tag] = value;
  }
  if (out.source) return out;
  const names = new Set([...params.keys()].map((name) => name.toLowerCase()));
  const click = CLICK_MARKS.find((c) => names.has(c.mark));
  if (!click) return out;
  return { ...out, source: click.source, ...(click.medium && !out.medium ? { medium: click.medium } : {}) };
}

/** The tags sent by a browser, checked again: the known ones, cleaned. */
export function campaignOf(sent: unknown): Campaign {
  const out: Campaign = {};
  if (!sent || typeof sent !== 'object') return out;
  for (const tag of CAMPAIGN_TAGS) {
    const value = cleanTag((sent as Record<string, unknown>)[tag]);
    if (value) out[tag] = value;
  }
  return out;
}

/** Programs that say what they are: search engines, scripts, and the ones that draw a link's preview in a chat. (Cubot makes phones.) */
const ROBOT = /(?<!cu)bot\b|crawl|spider|slurp|preview|pagerenderer|facebookexternalhit|^whatsapp\/|^curl|^wget|^python|^go-http|okhttp|^java|node-fetch|axios/i;
/** Browsers a program drives, the browser tests' own among them ("Playwright"). */
const DRIVEN = /headless|playwright|puppeteer|selenium|webdriver|phantomjs|lighthouse/i;

/**
 * Not a person looking: WhatsApp opens a link by itself to show its preview, on the sender's own
 * phone, before the customer has the message. A program that gives no description counts as one.
 */
export function isRobot(userAgent: string | null | undefined): boolean {
  return !userAgent || ROBOT.test(userAgent);
}

/** Robots, and automated browsers that say what they are: their pages aren't a person's visit. */
export function isAutomated(userAgent: string | null | undefined): boolean {
  return isRobot(userAgent) || DRIVEN.test(userAgent ?? '');
}

export const DEVICES = ['phone', 'tablet', 'computer'] as const;
export type Device = (typeof DEVICES)[number];

/** Phone, tablet or computer, from the browser's description. An iPad describes itself as a Mac: one with touch is a tablet. */
export function deviceOf(userAgent: string, touch = false): Device {
  if (/ipad|tablet|kindle|silk|playbook/i.test(userAgent) || (/android/i.test(userAgent) && !/mobile/i.test(userAgent))) return 'tablet';
  if (/mobi|iphone|ipod|android|windows phone/i.test(userAgent)) return 'phone';
  if (touch && /macintosh/i.test(userAgent)) return 'tablet';
  return 'computer';
}

/** A request's headers, as a proxy, a route or next/headers gives them. */
export type HeaderReader = { get(name: string): string | null };

/**
 * A browser that asks not to be followed: Global Privacy Control (the Sec-GPC header) or Do Not
 * Track (DNT). Its visits are not recorded and it gets no visitor cookie.
 */
export function asksNotToBeFollowed(headers: HeaderReader): boolean {
  return headers.get('sec-gpc') === '1' || headers.get('dnt') === '1';
}

/**
 * The browser said no on the privacy notice: its NO_VISITS_COOKIE holds the value. Read by value:
 * a cookie the server is deleting is still there, empty, while the page that deleted it is drawn.
 */
export function saidNo(cookieValue: string | undefined): boolean {
  return cookieValue === NO_VISITS_VALUE;
}

/**
 * Whether a browser's visits may be recorded: a person's browser that doesn't ask not to be
 * followed, and hasn't said no on the privacy notice (`refused`, from saidNo).
 * The proxy, the page and the recording endpoint each check it.
 */
export function mayRecord(headers: HeaderReader, refused: boolean): boolean {
  return !refused && !asksNotToBeFollowed(headers) && !isAutomated(headers.get('user-agent'));
}

/**
 * At most `limit` events per window for one key (a browser, a network address): what the server
 * accepts before it ignores the rest, so a flood can't fill the database. Kept in memory: each
 * server counts its own.
 */
export class RateWindow {
  private readonly counts = new Map<string, { start: number; n: number }>();

  constructor(
    private readonly limit: number,
    private readonly windowMs = 60_000,
  ) {}

  take(key: string, now: number): boolean {
    const entry = this.counts.get(key);
    if (!entry || now - entry.start >= this.windowMs) {
      if (this.counts.size >= 50_000) this.forgetOld(now);
      this.counts.set(key, { start: now, n: 1 });
      return true;
    }
    entry.n += 1;
    return entry.n <= this.limit;
  }

  private forgetOld(now: number): void {
    for (const [key, entry] of this.counts) if (now - entry.start >= this.windowMs) this.counts.delete(key);
    // Still full: a flood of new keys. Start again rather than grow.
    if (this.counts.size >= 50_000) this.counts.clear();
  }
}

/** Longest a page can count as in front of someone: a day. */
export const MAX_VIEW_SECONDS = 24 * 60 * 60;

/** Pages opened with less than this between one page's end and the next one's start make one visit. */
export const VISIT_GAP_MINUTES = 30;

/** A page opened, and its time on screen: none when its browser never said. */
export type TimedView = { startedAt: Date; seconds: number | null };

/** A browser's pages grouped into visits, oldest first: a new visit starts after half an hour with no page in front of the person. */
export function visitsOf<T extends TimedView>(views: readonly T[]): T[][] {
  const sorted = [...views].sort((a, b) => a.startedAt.getTime() - b.startedAt.getTime());
  const visits: T[][] = [];
  let end = -Infinity;
  for (const view of sorted) {
    const start = view.startedAt.getTime();
    const current = visits.at(-1);
    if (!current || start - end > VISIT_GAP_MINUTES * 60_000) visits.push([view]);
    else current.push(view);
    end = Math.max(end, start + (view.seconds ?? 0) * 1000);
  }
  return visits;
}

/** A time on a page, as a clock shows it: 0:42, 12:05, 1:02:03. */
export function clockTime(seconds: number): string {
  const s = Math.max(0, Math.round(seconds));
  const h = Math.floor(s / 3600);
  const m = Math.floor((s % 3600) / 60);
  const rest = String(s % 60).padStart(2, '0');
  return h ? `${h}:${String(m).padStart(2, '0')}:${rest}` : `${m}:${rest}`;
}

/** The periods the leads screens show: the last 7, 30, 90 or 365 days. */
export const LEAD_PERIODS = [7, 30, 90, 365] as const;
export type LeadPeriod = (typeof LEAD_PERIODS)[number];
export const DEFAULT_LEAD_PERIOD: LeadPeriod = 30;

/** A period asked for in an address (?days=90); the default for anything else. */
export function leadPeriodOf(value: unknown): LeadPeriod {
  const n = Number(value);
  return (LEAD_PERIODS as readonly number[]).includes(n) ? (n as LeadPeriod) : DEFAULT_LEAD_PERIOD;
}

/** Which browsers the leads list shows: all, those an account was signed in on, or those still without one. */
export const LEAD_FILTERS = ['all', 'account', 'none'] as const;
export type LeadFilter = (typeof LEAD_FILTERS)[number];

export function leadFilterOf(value: unknown): LeadFilter {
  return (LEAD_FILTERS as readonly unknown[]).includes(value) ? (value as LeadFilter) : 'all';
}

/** The pages the leads screens name, by the page they record; any other shows as recorded. */
export const PAGE_NAMES = {
  '/': 'landing',
  '/en': 'landingEnglish',
  '/knowledge': 'knowledge',
  '/en/knowledge': 'knowledgeEnglish',
  '/privacy': 'privacy',
  '/sign-in': 'signIn',
  '/sign-in/code': 'signInCode',
  '/sign-in/shop': 'chooseShop',
  '/sign-up': 'signUp',
  '/confirm': 'confirm',
  '/confirm/link/[id]': 'confirmLink',
  '/welcome': 'welcome',
  '/subscribe': 'subscribe',
  '/join/[id]': 'join',
  '/sign-in/mobile': 'signInMobile',
  '/sign-in/forgot': 'forgot',
  '/password/[id]': 'newPassword',
  '/dashboard': 'dashboard',
  '/dashboard/messages': 'messagesToSend',
  '/orders': 'orders',
  '/orders/new': 'newOrder',
  '/orders/[id]': 'order',
  '/customers': 'customers',
  '/customers/new': 'newCustomer',
  '/customers/[id]': 'customer',
  '/customers/[id]/edit': 'editCustomer',
  '/customers/[id]/delete': 'deleteCustomer',
  '/customers/[id]/profiles/new': 'newPerson',
  '/customers/[id]/profiles/[id]': 'person',
  '/studio': 'studio',
  '/studio/new': 'newDesign',
  '/studio/[id]': 'design',
  '/fittings': 'fittings',
  '/board': 'board',
  '/station': 'station',
  '/workshop': 'workshop',
  '/finance': 'finance',
  '/more': 'more',
  '/account': 'account',
  '/settings': 'settings',
  '/settings/shop': 'settingsShop',
  '/settings/branches': 'branches',
  '/settings/branches/new': 'newBranch',
  '/settings/branches/[id]': 'branch',
  '/settings/team': 'team',
  '/settings/team/new': 'newMember',
  '/settings/team/[id]': 'member',
  '/settings/catalog': 'catalog',
  '/settings/messages': 'messages',
  '/settings/messages/outbox': 'outbox',
  '/settings/activity': 'activity',
  '/take': 'take',
  '/take/[id]/[id]/measure': 'takeMeasure',
  '/take/[id]/[id]/design': 'takeDesign',
  '/take/[id]/[id]/order': 'takeOrder',
  '/take/done/[id]': 'takeDone',
} as const;

export type PageName = (typeof PAGE_NAMES)[keyof typeof PAGE_NAMES];

/** The name of a recorded page, if the leads screens know it. */
export function pageName(page: string): PageName | null {
  return Object.hasOwn(PAGE_NAMES, page) ? PAGE_NAMES[page as keyof typeof PAGE_NAMES] : null;
}
