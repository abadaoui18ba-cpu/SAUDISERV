import { describe, expect, it } from 'vitest';
import {
  accountActions,
  accountFilterOf,
  accountInFilter,
  activationOf,
  ADMIN_ACTIONS,
  ADMIN_PAGE_SIZE,
  adminQuery,
  canPause,
  cleanText,
  goneQuiet,
  isAdminAction,
  isNewShop,
  isStarting,
  khaytNeeds,
  lastUsed,
  matchesQuery,
  needsHelp,
  pageOf,
  pageSlice,
  planState,
  shopFilterOf,
  shopInFilter,
  shopState,
  type ShopUse,
} from './admin';

const NOW = new Date('2026-12-21T12:00:00Z');
const daysAgo = (days: number) => new Date(NOW.getTime() - days * 24 * 60 * 60 * 1000);

const shop = (over: Partial<ShopUse> = {}): ShopUse => ({
  createdAt: daysAgo(60),
  suspendedAt: null,
  isDemo: false,
  trialStartsAt: daysAgo(60),
  trialEndsAt: daysAgo(57),
  paidUntil: daysAgo(-20),
  customers: 0,
  orders: 0,
  invoices: 0,
  lastActionAt: null,
  lastSeenAt: null,
  ...over,
});

const account = { email: 'owner@example.com', emailVerifiedAt: daysAgo(3), disabledAt: null, shops: 1, admin: false, sessions: 1 };

describe('the actions the activity record names', () => {
  it('fit the form the database checks', () => {
    for (const action of ADMIN_ACTIONS) expect(action).toMatch(/^[a-z]+\.[a-z_]+$/);
  });

  it('are known by name', () => {
    expect(isAdminAction('shop.pause')).toBe(true);
    expect(isAdminAction('shop.delete')).toBe(false);
    expect(isAdminAction(undefined)).toBe(false);
  });
});

describe('a list’s filters and pages', () => {
  it('read a filter from the address, and anything else as all', () => {
    expect(shopFilterOf('quiet')).toBe('quiet');
    expect(shopFilterOf('everything')).toBe('all');
    expect(shopFilterOf(['paused'])).toBe('all');
    expect(accountFilterOf('off')).toBe('off');
    expect(accountFilterOf(undefined)).toBe('all');
  });

  it('read a page number, and anything else as the first page', () => {
    expect(pageOf('3')).toBe(3);
    expect(pageOf('0')).toBe(1);
    expect(pageOf('-2')).toBe(1);
    expect(pageOf('2.7')).toBe(2);
    expect(pageOf('abc')).toBe(1);
    expect(pageOf(undefined)).toBe(1);
  });

  it('cut one page and say whether more follow', () => {
    const rows = Array.from({ length: ADMIN_PAGE_SIZE + 5 }, (_, i) => i);
    expect(pageSlice(rows, 1)).toMatchObject({ more: true, total: ADMIN_PAGE_SIZE + 5 });
    expect(pageSlice(rows, 1).rows).toHaveLength(ADMIN_PAGE_SIZE);
    expect(pageSlice(rows, 2)).toEqual({ rows: [50, 51, 52, 53, 54], more: false, total: 55 });
    expect(pageSlice(rows, 3).rows).toEqual([]);
    expect(pageSlice(rows.slice(0, ADMIN_PAGE_SIZE), 1).more).toBe(false);
  });
});

describe('when a shop was last used', () => {
  it('is the later of its last action and the last day its people opened it', () => {
    expect(lastUsed({ lastActionAt: daysAgo(5), lastSeenAt: daysAgo(2) })).toEqual(daysAgo(2));
    expect(lastUsed({ lastActionAt: daysAgo(1), lastSeenAt: daysAgo(9) })).toEqual(daysAgo(1));
    expect(lastUsed({ lastActionAt: null, lastSeenAt: daysAgo(9) })).toEqual(daysAgo(9));
    expect(lastUsed({ lastActionAt: null, lastSeenAt: null })).toBeNull();
  });
});

describe('a shop’s state', () => {
  it('is paused first of all', () => {
    expect(shopState(shop({ suspendedAt: daysAgo(1), lastActionAt: daysAgo(0) }), NOW)).toBe('paused');
  });

  it('is active when used in the last 7 days', () => {
    expect(shopState(shop({ lastActionAt: daysAgo(1) }), NOW)).toBe('active');
    expect(shopState(shop({ lastSeenAt: daysAgo(7) }), NOW)).toBe('active');
  });

  it('is quiet after 14 days without use, and idle in between', () => {
    expect(shopState(shop({ lastActionAt: daysAgo(8) }), NOW)).toBe('idle');
    expect(shopState(shop({ lastActionAt: daysAgo(14) }), NOW)).toBe('idle');
    expect(shopState(shop({ lastActionAt: daysAgo(15) }), NOW)).toBe('quiet');
  });

  it('counts a shop never used from the day it was made', () => {
    expect(shopState(shop({ createdAt: daysAgo(2) }), NOW)).toBe('active');
    expect(shopState(shop({ createdAt: daysAgo(40) }), NOW)).toBe('quiet');
  });
});

describe('the shops each filter shows', () => {
  it('new: made in the last 30 days', () => {
    expect(isNewShop(shop({ createdAt: daysAgo(30) }), NOW)).toBe(true);
    expect(isNewShop(shop({ createdAt: daysAgo(31) }), NOW)).toBe(false);
    expect(shopInFilter(shop({ createdAt: daysAgo(3) }), 'new', NOW)).toBe(true);
  });

  it('getting started: no order yet, and not paused', () => {
    expect(isStarting(shop())).toBe(true);
    expect(isStarting(shop({ orders: 1 }))).toBe(false);
    expect(isStarting(shop({ suspendedAt: daysAgo(1) }))).toBe(false);
  });

  it('active, quiet and paused, as the state says', () => {
    expect(shopInFilter(shop({ lastActionAt: daysAgo(1) }), 'active', NOW)).toBe(true);
    expect(shopInFilter(shop({ lastActionAt: daysAgo(1) }), 'quiet', NOW)).toBe(false);
    expect(shopInFilter(shop({ lastActionAt: daysAgo(20) }), 'quiet', NOW)).toBe(true);
    expect(shopInFilter(shop({ suspendedAt: daysAgo(20) }), 'paused', NOW)).toBe(true);
    expect(shopInFilter(shop({ suspendedAt: daysAgo(20) }), 'quiet', NOW)).toBe(false);
    expect(shopInFilter(shop(), 'all', NOW)).toBe(true);
    // The subscription: free days running, a paid time running, or neither (locked); never the demo shop.
    expect(shopInFilter(shop({ trialStartsAt: daysAgo(1), trialEndsAt: daysAgo(-2), paidUntil: null }), 'trial', NOW)).toBe(true);
    expect(shopInFilter(shop(), 'subscribed', NOW)).toBe(true);
    expect(shopInFilter(shop(), 'locked', NOW)).toBe(false);
    expect(shopInFilter(shop({ paidUntil: daysAgo(1) }), 'locked', NOW)).toBe(true);
    expect(shopInFilter(shop({ paidUntil: null }), 'locked', NOW)).toBe(true);
    expect(shopInFilter(shop({ isDemo: true, paidUntil: null }), 'locked', NOW)).toBe(false);
    expect(shopInFilter(shop({ isDemo: true, paidUntil: null }), 'trial', NOW)).toBe(false);
  });

  it('names each shop’s plan: in its free days, subscribed or locked; none for the demo shop', () => {
    expect(planState(shop({ trialStartsAt: daysAgo(1), trialEndsAt: daysAgo(-2), paidUntil: null }), NOW)).toBe('trial');
    expect(planState(shop(), NOW)).toBe('subscribed');
    expect(planState(shop({ paidUntil: daysAgo(1) }), NOW)).toBe('locked');
    expect(planState(shop({ paidUntil: null }), NOW)).toBe('locked');
    expect(planState(shop({ isDemo: true, paidUntil: null }), NOW)).toBeNull();
  });

  it('a new shop to help: getting started 3 days after it was made, never the demo', () => {
    expect(needsHelp(shop({ createdAt: daysAgo(3) }), NOW)).toBe(true);
    expect(needsHelp(shop({ createdAt: daysAgo(1) }), NOW)).toBe(false);
    expect(needsHelp(shop({ createdAt: daysAgo(10), orders: 2 }), NOW)).toBe(false);
    expect(needsHelp(shop({ createdAt: daysAgo(10), isDemo: true }), NOW)).toBe(false);
    expect(needsHelp(shop({ createdAt: daysAgo(31) }), NOW)).toBe(false);
  });

  it('a shop gone quiet: it made orders, then stopped being used', () => {
    expect(goneQuiet(shop({ orders: 3, lastActionAt: daysAgo(20) }), NOW)).toBe(true);
    expect(goneQuiet(shop({ orders: 0, lastActionAt: daysAgo(20) }), NOW)).toBe(false);
    expect(goneQuiet(shop({ orders: 3, lastActionAt: daysAgo(2) }), NOW)).toBe(false);
    expect(goneQuiet(shop({ orders: 3, lastActionAt: daysAgo(20), isDemo: true }), NOW)).toBe(false);
  });
});

describe('how far new shops got', () => {
  it('counts the shops made since a day, without the demo, that reached each step', () => {
    const shops = [
      shop({ createdAt: daysAgo(5), customers: 4, orders: 2, invoices: 1 }),
      shop({ createdAt: daysAgo(6), customers: 1 }),
      shop({ createdAt: daysAgo(7) }),
      shop({ createdAt: daysAgo(40), customers: 9, orders: 9, invoices: 9 }),
      shop({ createdAt: daysAgo(2), customers: 9, orders: 9, invoices: 9, isDemo: true }),
    ];
    expect(activationOf(shops, daysAgo(30))).toEqual({ shops: 3, customers: 2, orders: 1, invoices: 1 });
  });
});

describe('pausing a shop', () => {
  it('never the demo shop, nor one already paused', () => {
    expect(canPause({ isDemo: false, suspendedAt: null })).toBe(true);
    expect(canPause({ isDemo: true, suspendedAt: null })).toBe(false);
    expect(canPause({ isDemo: false, suspendedAt: daysAgo(1) })).toBe(false);
  });
});

describe('the accounts each filter shows', () => {
  it('an address to confirm, turned off, no shop, admins', () => {
    expect(accountInFilter({ ...account, emailVerifiedAt: null }, 'unconfirmed')).toBe(true);
    expect(accountInFilter({ ...account, email: null, emailVerifiedAt: null }, 'unconfirmed')).toBe(false);
    expect(accountInFilter(account, 'unconfirmed')).toBe(false);
    expect(accountInFilter({ ...account, disabledAt: daysAgo(1) }, 'off')).toBe(true);
    expect(accountInFilter({ ...account, shops: 0 }, 'noShop')).toBe(true);
    expect(accountInFilter({ ...account, admin: true }, 'admins')).toBe(true);
    expect(accountInFilter(account, 'admins')).toBe(false);
    expect(accountInFilter(account, 'all')).toBe(true);
  });
});

describe('what the console may do to an account', () => {
  it('nothing to an admin’s', () => {
    expect(accountActions({ ...account, admin: true }, true)).toEqual([]);
  });

  it('only turn on again one turned off', () => {
    expect(accountActions({ ...account, disabledAt: daysAgo(1), emailVerifiedAt: null }, true)).toEqual(['enable']);
  });

  it('sign out only an account signed in somewhere', () => {
    expect(accountActions(account, false)).toEqual(['disable', 'signOut']);
    expect(accountActions({ ...account, sessions: 0 }, false)).toEqual(['disable']);
  });

  it('confirm an address not yet confirmed; email a password link only with emails on', () => {
    expect(accountActions({ ...account, emailVerifiedAt: null }, false)).toEqual(['disable', 'signOut', 'confirm']);
    expect(accountActions({ ...account, emailVerifiedAt: null }, true)).toEqual(['disable', 'signOut', 'confirm', 'passwordEmail']);
    expect(accountActions({ ...account, email: null, emailVerifiedAt: null }, true)).toEqual(['disable', 'signOut']);
  });
});

describe('a search in a list', () => {
  it('is nothing when nothing is typed', () => {
    expect(adminQuery('')).toBeNull();
    expect(adminQuery('   ')).toBeNull();
    expect(adminQuery(undefined)).toBeNull();
  });

  it('finds a name however the Arabic was written', () => {
    const query = adminQuery('مؤسسه النور')!;
    expect(matchesQuery(query, ['مؤسسة النُّور للخياطة'])).toBe(true);
    expect(matchesQuery(adminQuery('احمد')!, ['أحمد العتيبي'])).toBe(true);
    expect(matchesQuery(query, ['خياط الأمل', null])).toBe(false);
  });

  it('finds part of an email address, in any case', () => {
    expect(matchesQuery(adminQuery('Owner@Exa')!, ['owner@example.com'])).toBe(true);
  });

  it('finds a mobile number written any way, whole or in part', () => {
    expect(matchesQuery(adminQuery('055 123 4821')!, ['+966551234821'])).toBe(true);
    expect(matchesQuery(adminQuery('٠٥٥١٢٣٤٨٢١')!, ['+966551234821'])).toBe(true);
    expect(matchesQuery(adminQuery('4821')!, ['+966551234821'])).toBe(true);
    expect(matchesQuery(adminQuery('0551')!, ['+966551234821'])).toBe(true);
    expect(matchesQuery(adminQuery('0551')!, ['+966561234821'])).toBe(false);
  });

  it('matches the digits only in numbers: a name must hold the text as typed', () => {
    expect(matchesQuery(adminQuery('12')!, ['خياط 12'])).toBe(true);
    expect(matchesQuery(adminQuery('0551')!, ['خياط 551'])).toBe(false);
  });
});

describe('a note or a reason', () => {
  it('is kept trimmed, with plain line ends', () => {
    expect(cleanText('  first\r\nsecond  ', 100)).toEqual({ ok: true, text: 'first\nsecond' });
  });

  it('is never empty', () => {
    expect(cleanText('   ', 100)).toEqual({ ok: false, problem: 'empty' });
    expect(cleanText(undefined, 100)).toEqual({ ok: false, problem: 'empty' });
  });

  it('is never longer than its limit, counted in letters', () => {
    expect(cleanText('ا'.repeat(10), 10)).toEqual({ ok: true, text: 'ا'.repeat(10) });
    expect(cleanText('ا'.repeat(11), 10)).toEqual({ ok: false, problem: 'long' });
  });
});

describe('what Khayt still needs before shops can pay', () => {
  const nothing = { contact: { email: null, whatsapp: null }, iban: null, shownPrices: [], emails: false, watched: false };
  const ready = { contact: { email: 'help@example.com', whatsapp: null }, iban: 'SA0380000000608010167519', shownPrices: [{ month: 19_900, year: null }], emails: true, watched: true };

  it('lists what is missing, in the order to do it, and nothing once it is all there', () => {
    expect(khaytNeeds(nothing)).toEqual(['contact', 'bank', 'plan', 'emails', 'watch']);
    expect(khaytNeeds(ready)).toEqual([]);
    expect(khaytNeeds({ ...ready, iban: null })).toEqual(['bank']);
    expect(khaytNeeds({ ...ready, emails: false })).toEqual(['emails']);
    expect(khaytNeeds({ ...ready, watched: false })).toEqual(['watch']);
  });

  it('takes a WhatsApp number as a contact, and only a shown plan with a price as a price', () => {
    expect(khaytNeeds({ ...ready, contact: { email: null, whatsapp: '+966509000001' } })).toEqual([]);
    expect(khaytNeeds({ ...ready, shownPrices: [{ month: null, year: null }] })).toEqual(['plan']);
    expect(khaytNeeds({ ...ready, shownPrices: [{ month: null, year: null }, { month: null, year: 199_000 }] })).toEqual([]);
  });
});
