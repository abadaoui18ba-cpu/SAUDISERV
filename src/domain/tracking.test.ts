import { describe, expect, it } from 'vitest';
import {
  asksNotToBeFollowed,
  campaignFrom,
  campaignOf,
  cleanTag,
  clockTime,
  deviceOf,
  isAutomated,
  isRobot,
  mayRecord,
  NO_VISITS_VALUE,
  PAGE_NAMES,
  pageName,
  pageOf,
  RateWindow,
  referrerHost,
  saidNo,
  visitsOf,
} from './tracking';

const IPHONE = 'Mozilla/5.0 (iPhone; CPU iPhone OS 18_1 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/18.1 Mobile/15E148 Safari/604.1';
const ANDROID_PHONE = 'Mozilla/5.0 (Linux; Android 15; SM-S921B) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/141.0.0.0 Mobile Safari/537.36';
const ANDROID_TABLET = 'Mozilla/5.0 (Linux; Android 14; SM-X710) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/141.0.0.0 Safari/537.36';
const MAC = 'Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/18.1 Safari/605.1.15';
const WINDOWS = 'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/141.0.0.0 Safari/537.36';

const view = (iso: string, seconds: number, page = '/') => ({ startedAt: new Date(iso), seconds, page });

describe('the page an address shows', () => {
  it('keeps the words and replaces every id', () => {
    expect(pageOf('/')).toBe('/');
    expect(pageOf('/sign-in/code')).toBe('/sign-in/code');
    expect(pageOf('/customers/0193a1b2-c3d4-7e5f-8a9b-0c1d2e3f4a5b/edit')).toBe('/customers/[id]/edit');
    expect(pageOf('/orders/1049')).toBe('/orders/[id]');
    expect(pageOf('/take/0193a1b2-c3d4-7e5f-8a9b-0c1d2e3f4a5b/0193a1b2-c3d4-7e5f-8a9b-0c1d2e3f4a5c/measure')).toBe('/take/[id]/[id]/measure');
    expect(pageOf('/settings/team/')).toBe('/settings/team');
  });

  it('never keeps a name or anything else typed into an address', () => {
    expect(pageOf('/customers/Ahmed')).toBe('/customers/[id]');
    expect(pageOf('/customers/%D8%A3%D8%AD%D9%85%D8%AF')).toBe('/customers/[id]');
    expect(pageOf(`/${'a'.repeat(41)}`)).toBe('/[id]');
  });

  it('never records a customer’s private link, the admin screens or the development pages', () => {
    for (const path of ['/l/abc', '/o/abc', '/r/abc', '/r/abc/receipt', '/w/abc', '/admin', '/admin/leads', '/dev/outbox', '/api/track', '/_next/static/x.js']) expect(pageOf(path), path).toBeNull();
    // Words that only start like them are pages.
    expect(pageOf('/orders')).toBe('/orders');
    expect(pageOf('/rules')).toBe('/rules');
  });

  it('refuses what isn’t an address of the app', () => {
    for (const path of [undefined, null, 42, '', 'orders', '//evil.example/x', `/${'x/'.repeat(9)}`, `/${'a'.repeat(400)}`]) expect(pageOf(path), String(path)).toBeNull();
  });

  it('names the pages the leads screens know', () => {
    expect(pageName('/')).toBe('landing');
    expect(pageName('/customers/[id]/edit')).toBe('editCustomer');
    expect(pageName('/somewhere/new')).toBeNull();
    expect(pageName('constructor')).toBeNull();
    // Every name is for a page the rule can record.
    for (const page of Object.keys(PAGE_NAMES)) expect(pageOf(page.replaceAll('[id]', '0193a1b2-c3d4-7e5f-8a9b-0c1d2e3f4a5b'))).toBe(page);
  });
});

describe('where a visit came from', () => {
  it('keeps another site’s name, without www', () => {
    expect(referrerHost('https://www.google.com/search?q=khayt', 'khayt.sa')).toBe('google.com');
    expect(referrerHost('https://l.instagram.com/?u=https%3A%2F%2Fkhayt.sa', 'khayt.sa')).toBe('l.instagram.com');
    expect(referrerHost('android-app://com.google.android.gm/', 'khayt.sa')).toBe('com.google.android.gm');
  });

  it('is nothing for Khayt itself, with or without its port, or for no site', () => {
    expect(referrerHost('https://khayt.sa/sign-in', 'khayt.sa')).toBeNull();
    expect(referrerHost('https://www.khayt.sa/', 'khayt.sa')).toBeNull();
    expect(referrerHost('http://localhost:3000/', 'localhost:3100')).toBeNull();
    for (const referrer of ['', null, undefined, 'not a url', 'javascript:alert(1)', 'file:///etc/passwd']) expect(referrerHost(referrer, 'khayt.sa')).toBeNull();
  });

  it('takes a campaign’s tags and nothing else from the query', () => {
    expect(campaignFrom('?utm_source=instagram&utm_medium=social&utm_campaign=ramadan&q=Ahmed&code=1234')).toEqual({ source: 'instagram', medium: 'social', campaign: 'ramadan' });
    expect(campaignFrom('?utm_term=%D8%AE%D9%8A%D8%A7%D8%B7&utm_content=video')).toEqual({ term: 'خياط', content: 'video' });
    expect(campaignFrom('')).toEqual({});
    expect(campaignFrom('?utm_source=%20%20')).toEqual({});
  });

  it('knows an advertising site’s click by the mark it adds, without keeping the mark', () => {
    expect(campaignFrom('?ttclid=E.C.P.abc123')).toEqual({ source: 'tiktok', medium: 'paid' });
    expect(campaignFrom('?ScCid=1f0c2b')).toEqual({ source: 'snapchat', medium: 'paid' });
    expect(campaignFrom('?gclid=Cj0KCQ&utm_campaign=ramadan')).toEqual({ source: 'google', medium: 'paid', campaign: 'ramadan' });
    expect(campaignFrom('?fbclid=IwAR0x')).toEqual({ source: 'facebook or instagram' });
    // The link's own tags say more than the mark.
    expect(campaignFrom('?utm_source=snap-story&ScCid=1f0c2b')).toEqual({ source: 'snap-story' });
  });

  it('cleans a tag: no control characters, trimmed, at most 100 characters', () => {
    expect(cleanTag(' snap\u0000chat\n ')).toBe('snapchat');
    expect(cleanTag('x'.repeat(150))).toHaveLength(100);
    expect(cleanTag(42)).toBeNull();
    expect(campaignOf({ source: 'tiktok', medium: 7, other: 'x', campaign: '' })).toEqual({ source: 'tiktok' });
    expect(campaignOf('source=x')).toEqual({});
  });
});

describe('who is followed', () => {
  it('leaves out robots and automated browsers, and a browser that gives no description', () => {
    for (const ua of [
      'Mozilla/5.0 (compatible; Googlebot/2.1; +http://www.google.com/bot.html)',
      'Mozilla/5.0 (compatible; bingbot/2.0; +http://www.bing.com/bingbot.htm)',
      'facebookexternalhit/1.1',
      'Mozilla/5.0 (X11; Linux x86_64) AppleWebKit/537.36 (KHTML, like Gecko) HeadlessChrome/141.0.0.0 Safari/537.36',
      `${WINDOWS} Playwright`,
      'curl/8.5.0',
      'python-requests/2.32',
      '',
      null,
    ]) {
      expect(isAutomated(ua), String(ua)).toBe(true);
    }
    for (const ua of [IPHONE, ANDROID_PHONE, MAC, WINDOWS]) expect(isAutomated(ua), ua).toBe(false);
  });

  it('a link’s preview in a chat isn’t the customer opening it, nor is a search engine', () => {
    for (const ua of [
      'WhatsApp/2.24.20.89 A',
      'WhatsApp/2.2450.6 W',
      'facebookexternalhit/1.1 (+http://www.facebook.com/externalhit_uatext.php)',
      'Mozilla/5.0 (Macintosh; Intel Mac OS X 10_11_1) AppleWebKit/601.2.4 (KHTML, like Gecko) Version/9.0.1 Safari/601.2.4 facebookexternalhit/1.1 Facebot Twitterbot/1.0',
      'TelegramBot (like TwitterBot)',
      'Slackbot-LinkExpanding 1.0 (+https://api.slack.com/robots)',
      'Mozilla/5.0 (compatible; Googlebot/2.1; +http://www.google.com/bot.html)',
      null,
      '',
    ]) {
      expect(isRobot(ua), String(ua)).toBe(true);
    }
    // A person's browser, the ones inside WhatsApp's neighbours, a phone made by Cubot, and the browser tests'.
    for (const ua of [
      IPHONE,
      ANDROID_PHONE,
      MAC,
      WINDOWS,
      `${IPHONE} Instagram 361.0.0.35.82 (iPhone15,2; iOS 18_1; ar_SA)`,
      'Mozilla/5.0 (Linux; Android 13; CUBOT NOTE 40) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/141.0.0.0 Mobile Safari/537.36',
      `${WINDOWS} Playwright`,
    ]) {
      expect(isRobot(ua), ua).toBe(false);
    }
  });

  it('respects a browser asking not to be followed', () => {
    const headers = (h: Record<string, string>) => new Headers(h);
    expect(asksNotToBeFollowed(headers({ 'Sec-GPC': '1' }))).toBe(true);
    expect(asksNotToBeFollowed(headers({ DNT: '1' }))).toBe(true);
    expect(asksNotToBeFollowed(headers({ DNT: '0' }))).toBe(false);
    expect(asksNotToBeFollowed(headers({}))).toBe(false);
  });

  it('records a person’s browser only, unless it asks not to be followed or said no', () => {
    const headers = (h: Record<string, string>) => new Headers({ 'User-Agent': WINDOWS, ...h });
    expect(mayRecord(headers({}), false)).toBe(true);
    expect(mayRecord(headers({}), true)).toBe(false);
    expect(mayRecord(headers({ 'Sec-GPC': '1' }), false)).toBe(false);
    expect(mayRecord(headers({ DNT: '1' }), false)).toBe(false);
    expect(mayRecord(headers({ 'User-Agent': `${WINDOWS} Playwright` }), false)).toBe(false);
    expect(mayRecord(new Headers(), false)).toBe(false);
    // The privacy notice's no is the cookie's value: a cookie being deleted is still there, empty.
    expect(saidNo(NO_VISITS_VALUE)).toBe(true);
    expect(saidNo('')).toBe(false);
    expect(saidNo(undefined)).toBe(false);
  });

  it('tells a phone, a tablet and a computer apart', () => {
    expect(deviceOf(IPHONE)).toBe('phone');
    expect(deviceOf(ANDROID_PHONE)).toBe('phone');
    expect(deviceOf(ANDROID_TABLET)).toBe('tablet');
    expect(deviceOf('Mozilla/5.0 (iPad; CPU OS 17_0 like Mac OS X)')).toBe('tablet');
    // An iPad says it is a Mac; it has touch.
    expect(deviceOf(MAC, true)).toBe('tablet');
    expect(deviceOf(MAC)).toBe('computer');
    expect(deviceOf(WINDOWS, true)).toBe('computer');
  });
});

describe('a flood', () => {
  it('is cut off after the limit, for that key only, until its window ends', () => {
    const limit = new RateWindow(3, 60_000);
    const at = 1_000_000;
    expect([1, 2, 3, 4].map(() => limit.take('a', at))).toEqual([true, true, true, false]);
    expect(limit.take('b', at)).toBe(true);
    expect(limit.take('a', at + 59_999)).toBe(false);
    expect(limit.take('a', at + 60_000)).toBe(true);
  });
});

describe('visits and time', () => {
  it('starts a new visit after half an hour with no page in front of the person', () => {
    const views = [
      view('2026-12-20T10:00:00Z', 60),
      view('2026-12-20T10:01:00Z', 30 * 60),
      // 10:31 ends the second page; 10:50 is within half an hour of it.
      view('2026-12-20T10:50:00Z', 10),
      view('2026-12-20T11:30:00Z', 5),
    ];
    expect(visitsOf(views).map((v) => v.length)).toEqual([3, 1]);
    // In any order, oldest first.
    expect(visitsOf([...views].reverse()).map((v) => v.map((x) => x.startedAt.toISOString()))).toEqual(visitsOf(views).map((v) => v.map((x) => x.startedAt.toISOString())));
    expect(visitsOf([])).toEqual([]);
  });

  it('shows a time as a clock does', () => {
    expect(clockTime(0)).toBe('0:00');
    expect(clockTime(42)).toBe('0:42');
    expect(clockTime(725)).toBe('12:05');
    expect(clockTime(3723)).toBe('1:02:03');
    expect(clockTime(-5)).toBe('0:00');
  });
});
