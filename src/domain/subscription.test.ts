import { describe, expect, it } from 'vitest';
import {
  addedDays,
  checkSettings,
  addMonths,
  canAddDays,
  clockParts,
  extraDaysOf,
  hasBankAccount,
  ibanGroups,
  isLocked,
  isPeriod,
  NO_SETTINGS,
  normalizeIban,
  paidTime,
  periodPrice,
  planNotice,
  planPriceOf,
  shopAccess,
  timeLeft,
  trialEndsFrom,
  trialLength,
  trialProgress,
  TRIAL_DAYS,
  whatsappUrl,
  yearSaving,
  type ShopPlan,
} from './subscription';

const NOW = new Date('2026-12-21T12:00:00Z');
const HOUR = 60 * 60 * 1000;
const DAY = 24 * HOUR;
const at = (ms: number) => new Date(NOW.getTime() + ms);

/** A shop made `madeAgo` ms ago with its 3 free days, and no payment. */
const shop = (madeAgo: number, over: Partial<ShopPlan> = {}): ShopPlan => ({
  isDemo: false,
  trialStartsAt: at(-madeAgo),
  trialEndsAt: at(-madeAgo + TRIAL_DAYS * DAY),
  paidUntil: null,
  ...over,
});

describe('a shop’s state', () => {
  it('is a free trial for 3 days from the moment it is made, then locked', () => {
    expect(shopAccess(shop(0), NOW)).toEqual({ open: true, state: 'trial', startsAt: NOW, endsAt: at(3 * DAY) });
    expect(shopAccess(shop(3 * DAY - 1), NOW)).toMatchObject({ open: true, state: 'trial' });
    expect(shopAccess(shop(3 * DAY), NOW)).toEqual({ open: false, state: 'trialOver', since: NOW });
    expect(isLocked(shop(5 * DAY), NOW)).toBe(true);
    expect(isLocked(shop(DAY), NOW)).toBe(false);
  });

  it('is paid while a payment covers it, even during the free days, and locked after', () => {
    expect(shopAccess(shop(DAY, { paidUntil: at(40 * DAY) }), NOW)).toEqual({ open: true, state: 'paid', endsAt: at(40 * DAY) });
    expect(shopAccess(shop(60 * DAY, { paidUntil: at(-2 * DAY) }), NOW)).toEqual({ open: false, state: 'paidOver', since: at(-2 * DAY) });
  });

  it('counts free days added after a payment ended, and is locked since the later end', () => {
    const extended = shop(60 * DAY, { paidUntil: at(-10 * DAY), trialEndsAt: at(2 * DAY) });
    expect(shopAccess(extended, NOW)).toMatchObject({ open: true, state: 'trial', endsAt: at(2 * DAY) });
    expect(shopAccess({ ...extended, trialEndsAt: at(-DAY) }, NOW)).toEqual({ open: false, state: 'paidOver', since: at(-DAY) });
  });

  it('never locks Khayt’s demo shop', () => {
    expect(shopAccess(shop(400 * DAY, { isDemo: true }), NOW)).toEqual({ open: true, state: 'demo' });
  });
});

describe('a new shop’s free days', () => {
  it(`end ${TRIAL_DAYS} days after it was made, to the millisecond`, () => {
    expect(trialEndsFrom(NOW).getTime() - NOW.getTime()).toBe(TRIAL_DAYS * DAY);
    expect(trialLength(NOW, trialEndsFrom(NOW))).toBe(TRIAL_DAYS);
  });
});

describe('what the owner is told', () => {
  it('shows the free days left, urgent in the last day', () => {
    expect(planNotice(shopAccess(shop(0), NOW), NOW)).toEqual({ kind: 'trial', endsAt: at(3 * DAY), remaining: { unit: 'days', count: 3 }, urgent: false });
    expect(planNotice(shopAccess(shop(2 * DAY + 5 * HOUR), NOW), NOW)).toMatchObject({ remaining: { unit: 'hours', count: 19 }, urgent: true });
  });

  it('says when the paid time ends only in its last 7 days', () => {
    expect(planNotice(shopAccess(shop(90 * DAY, { paidUntil: at(8 * DAY) }), NOW), NOW)).toBeNull();
    expect(planNotice(shopAccess(shop(90 * DAY, { paidUntil: at(7 * DAY) }), NOW), NOW)).toEqual({
      kind: 'renew',
      endsAt: at(7 * DAY),
      remaining: { unit: 'days', count: 7 },
      urgent: false,
    });
  });

  it('says nothing for the demo shop or a locked one (its page says it)', () => {
    expect(planNotice(shopAccess(shop(0, { isDemo: true }), NOW), NOW)).toBeNull();
    expect(planNotice(shopAccess(shop(4 * DAY), NOW), NOW)).toBeNull();
  });

  it('reads time left in days, hours, then minutes, never 0 while some is left', () => {
    expect(timeLeft(2 * DAY + 23 * HOUR)).toEqual({ unit: 'days', count: 2 });
    expect(timeLeft(DAY - 1)).toEqual({ unit: 'hours', count: 23 });
    expect(timeLeft(59 * 60_000)).toEqual({ unit: 'minutes', count: 59 });
    expect(timeLeft(5_000)).toEqual({ unit: 'minutes', count: 1 });
    expect(timeLeft(0)).toEqual({ unit: 'minutes', count: 0 });
  });

  it('gives the ticket’s clock and how much of the free days has gone', () => {
    expect(clockParts(2 * DAY + 3 * HOUR + 4 * 60_000 + 5_999)).toEqual({ days: 2, hours: 3, minutes: 4, seconds: 5 });
    expect(clockParts(-1)).toEqual({ days: 0, hours: 0, minutes: 0, seconds: 0 });
    expect(trialProgress(at(-DAY), at(2 * DAY), NOW)).toBeCloseTo(1 / 3);
    expect(trialProgress(at(-4 * DAY), at(-DAY), NOW)).toBe(1);
    expect(trialProgress(at(DAY), at(2 * DAY), NOW)).toBe(0);
    expect(trialLength(at(0), at(3 * DAY))).toBe(TRIAL_DAYS);
    expect(trialLength(at(0), at(10 * DAY + HOUR))).toBe(10);
    expect(trialLength(at(0), at(HOUR))).toBe(1);
  });
});

describe('a confirmed payment', () => {
  it('follows on from the free days while they run', () => {
    expect(paidTime(shop(DAY), 'month', NOW)).toEqual({ from: at(2 * DAY), until: addMonths(at(2 * DAY), 1) });
  });

  it('follows on from a paid time that hasn’t ended, and starts now after one that has', () => {
    const paid = shop(90 * DAY, { paidUntil: at(5 * DAY) });
    expect(paidTime(paid, 'year', NOW)).toEqual({ from: at(5 * DAY), until: addMonths(at(5 * DAY), 12) });
    expect(paidTime({ ...paid, paidUntil: at(-5 * DAY) }, 'month', NOW)).toEqual({ from: NOW, until: addMonths(NOW, 1) });
  });

  it('counts calendar months in Riyadh, the 31st becoming the month’s last day', () => {
    // 31 January, 10 pm in Riyadh (19:00 UTC) → 28 February, 10 pm in Riyadh.
    expect(addMonths(new Date('2027-01-31T19:00:00Z'), 1)).toEqual(new Date('2027-02-28T19:00:00Z'));
    // 31 January, 11 pm UTC is 1 February, 2 am in Riyadh → 1 March, 2 am in Riyadh.
    expect(addMonths(new Date('2027-01-31T23:00:00Z'), 1)).toEqual(new Date('2027-02-28T23:00:00Z'));
    expect(addMonths(new Date('2028-02-29T09:00:00Z'), 12)).toEqual(new Date('2029-02-28T09:00:00Z'));
    expect(addMonths(new Date('2026-12-21T12:00:00Z'), 1)).toEqual(new Date('2027-01-21T12:00:00Z'));
  });

  it('knows its periods and their prices', () => {
    expect(isPeriod('month')).toBe(true);
    expect(isPeriod('week')).toBe(false);
    const prices = { ...NO_SETTINGS, monthPrice: 19_900, yearPrice: null };
    expect(periodPrice(prices, 'month')).toBe(19_900);
    expect(periodPrice(prices, 'year')).toBeNull();
  });

  it('says what a year saves only when it costs less than twelve months', () => {
    expect(yearSaving({ monthPrice: 9_900, yearPrice: 99_000 })).toBe(19_800);
    expect(yearSaving({ monthPrice: 9_900, yearPrice: 118_800 })).toBeNull();
    expect(yearSaving({ monthPrice: 9_900, yearPrice: 130_000 })).toBeNull();
    expect(yearSaving({ monthPrice: null, yearPrice: 99_000 })).toBeNull();
    expect(yearSaving({ monthPrice: 9_900, yearPrice: null })).toBeNull();
  });
});

describe('free days added by Khayt’s team', () => {
  it('count from the end of the free days, or from now when they have ended', () => {
    expect(addedDays(shop(DAY), 5, NOW)).toEqual(at(7 * DAY));
    expect(addedDays(shop(10 * DAY), 5, NOW)).toEqual(at(5 * DAY));
  });

  it('are refused for the demo shop and while a paid time runs', () => {
    expect(canAddDays(shop(10 * DAY), NOW)).toBe(true);
    expect(canAddDays(shop(10 * DAY, { isDemo: true }), NOW)).toBe(false);
    expect(canAddDays(shop(10 * DAY, { paidUntil: at(DAY) }), NOW)).toBe(false);
    expect(canAddDays(shop(40 * DAY, { paidUntil: at(-DAY) }), NOW)).toBe(true);
  });

  it('are a whole number of days from 1 to 30', () => {
    expect(extraDaysOf('7')).toBe(7);
    expect(extraDaysOf('٣٠')).toBe(30);
    expect(extraDaysOf(3)).toBe(3);
    for (const bad of ['0', '31', '2.5', '', 'x', null, -1]) expect(extraDaysOf(bad)).toBeNull();
  });
});

describe('the console’s settings', () => {
  it('reads a price in riyals; empty is no price', () => {
    expect(planPriceOf('199')).toEqual({ ok: true, value: 19_900 });
    expect(planPriceOf('١٩٩٫٥')).toEqual({ ok: true, value: 19_950 });
    expect(planPriceOf('  ')).toEqual({ ok: true, value: null });
    for (const bad of ['0', '-5', 'abc', '1,000', '100001']) expect(planPriceOf(bad)).toEqual({ ok: false });
  });

  it('keeps a Saudi IBAN whose check digits are right, however it was typed', () => {
    // The format's example (ISO 13616 registry): SA03 8000 0000 6080 1016 7519.
    expect(normalizeIban('SA03 8000 0000 6080 1016 7519')).toBe('SA0380000000608010167519');
    expect(normalizeIban('sa03-8000-0000-6080-1016-7519')).toBe('SA0380000000608010167519');
    expect(normalizeIban('SA٠٣٨٠٠٠٠٠٠٠٦٠٨٠١٠١٦٧٥١٩')).toBe('SA0380000000608010167519');
    expect(normalizeIban('SA04 8000 0000 6080 1016 7519')).toBeNull();
    expect(normalizeIban('GB82 WEST 1234 5698 7654 32')).toBeNull();
    expect(normalizeIban('SA03 8000')).toBeNull();
    expect(ibanGroups('SA0380000000608010167519')).toBe('SA03 8000 0000 6080 1016 7519');
  });

  it('needs the IBAN to pay into the account', () => {
    expect(hasBankAccount(NO_SETTINGS)).toBe(false);
    expect(hasBankAccount({ ...NO_SETTINGS, iban: 'SA0380000000608010167519' })).toBe(true);
  });

  it('checks the console’s form field by field; empty is nothing to show', () => {
    const empty = { monthPrice: '', yearPrice: ' ', bankName: '', accountName: '  ', iban: '', contactEmail: '', whatsapp: '' };
    expect(checkSettings(empty)).toEqual({ ok: true, settings: NO_SETTINGS });
    expect(
      checkSettings({
        monthPrice: '٩٩',
        yearPrice: '990.50',
        bankName: '  مصرف   الراجحي ',
        accountName: 'شركة خيط',
        iban: 'sa03 8000 0000 6080 1016 7519',
        contactEmail: ' Billing@Example.com ',
        whatsapp: '050 900 0001',
      }),
    ).toEqual({
      ok: true,
      settings: {
        monthPrice: 9_900,
        yearPrice: 99_050,
        bankName: 'مصرف الراجحي',
        accountName: 'شركة خيط',
        iban: 'SA0380000000608010167519',
        contactEmail: 'billing@example.com',
        whatsapp: '+966509000001',
      },
    });
    expect(
      checkSettings({ ...empty, monthPrice: '0', yearPrice: 'free', bankName: 'x'.repeat(121), iban: 'SA04 8000 0000 6080 1016 7519', contactEmail: 'no-at-sign', whatsapp: '011 234 5678' }),
    ).toEqual({ ok: false, problems: { monthPrice: 'price', yearPrice: 'price', bankName: 'tooLong', iban: 'iban', contactEmail: 'email', whatsapp: 'whatsapp' } });
  });

  it('opens WhatsApp on a Saudi mobile number', () => {
    expect(whatsappUrl('+966551234567')).toBe('https://wa.me/966551234567');
    expect(whatsappUrl('055 123 4567')).toBe('https://wa.me/966551234567');
    expect(whatsappUrl('011 234 5678')).toBeNull();
  });
});
