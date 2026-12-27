import { describe, expect, it } from 'vitest';
import { checkCode } from './signin';
import { CONFIRM_LATER_HOURS, confirmPath, EMAIL_CODE, EMAIL_CODE_TRIES, emailCodeDecision, mustConfirmEmail, RESET_EMAIL, resetEmailDecision } from './email';

const now = new Date('2026-12-21T12:00:00Z');
const ago = (seconds: number) => new Date(now.getTime() - seconds * 1000);
/** Codes sent this many seconds ago, with no wrong code typed. */
const sent = (...seconds: number[]) => seconds.map((s) => ({ at: ago(s), wrong: 0 }));
const decide = (input: { accountSends?: { at: Date; wrong: number }[]; addressSends?: Date[]; networkSends?: Date[]; sendsInHour?: number }) =>
  emailCodeDecision({ now, accountSends: [], addressSends: [], networkSends: [], sendsInHour: 0, ...input });
const HOUR = 3600;
const TOKEN = 'a'.repeat(43);

describe('who must confirm an email address', () => {
  const confirmed = new Date('2026-12-20T10:00:00Z');
  const unconfirmed = { email: 'owner@example.com', emailVerifiedAt: null, emailConfirmAfter: null };

  it('is an account with an address nobody confirmed, while Khayt sends emails', () => {
    expect(mustConfirmEmail(unconfirmed, true, now)).toBe(true);
  });

  it('is nobody while Khayt sends no emails: there would be no way to confirm', () => {
    expect(mustConfirmEmail(unconfirmed, false, now)).toBe(false);
  });

  it('is not an account whose address was confirmed, or one with a mobile number only', () => {
    expect(mustConfirmEmail({ ...unconfirmed, emailVerifiedAt: confirmed }, true, now)).toBe(false);
    expect(mustConfirmEmail({ ...unconfirmed, email: null }, true, now)).toBe(false);
  });

  it('waits a day when Khayt couldn’t email the code', () => {
    const later = new Date(now.getTime() + CONFIRM_LATER_HOURS * HOUR * 1000);
    expect(mustConfirmEmail({ ...unconfirmed, emailConfirmAfter: later }, true, now)).toBe(false);
    expect(mustConfirmEmail({ ...unconfirmed, emailConfirmAfter: later }, true, later)).toBe(true);
  });
});

describe('the confirmation page', () => {
  it('keeps the invitation page the person was on its way to, and nothing else', () => {
    expect(confirmPath(null)).toBe('/confirm');
    expect(confirmPath(`/join/${TOKEN}`)).toBe(`/confirm?next=%2Fjoin%2F${TOKEN}`);
    expect(confirmPath('https://elsewhere.example/join')).toBe('/confirm');
    expect(confirmPath('/settings')).toBe('/confirm');
  });
});

describe('emailing a code', () => {
  it('is allowed with no recent code', () => {
    expect(decide({})).toEqual({ ok: true });
  });

  it('asks to wait a minute between codes to the same address, whichever account asked', () => {
    expect(decide({ accountSends: sent(20), addressSends: [ago(20)] })).toEqual({ ok: false, reason: 'wait', seconds: 40 });
    expect(decide({ addressSends: [ago(45)] })).toEqual({ ok: false, reason: 'wait', seconds: 15 });
    expect(decide({ accountSends: sent(60), addressSends: [ago(60)] })).toEqual({ ok: true });
  });

  it('sends at once to a corrected address: the account’s last code went to the mistyped one', () => {
    expect(decide({ accountSends: sent(20) })).toEqual({ ok: true });
  });

  it('allows five codes an hour per account', () => {
    const five = sent(3000, 2000, 1500, 1000, 500);
    expect(decide({ accountSends: five })).toEqual({ ok: false, reason: 'tooMany', minutes: 10 });
    expect(decide({ accountSends: five.slice(1) })).toEqual({ ok: true });
  });

  it('allows five codes an hour to one address, whichever account asked', () => {
    const five = [3000, 2000, 1500, 1000, 500].map(ago);
    expect(decide({ addressSends: five })).toEqual({ ok: false, reason: 'tooMany', minutes: 10 });
  });

  it('limits codes asked for from one network address', () => {
    const many = Array.from({ length: EMAIL_CODE.perNetworkPerHour }, (_, i) => ago(3590 - i * 10));
    expect(decide({ networkSends: many })).toEqual({ ok: false, reason: 'tooMany', minutes: 1 });
    expect(decide({ networkSends: many.slice(1) })).toEqual({ ok: true });
  });

  it('allows ten codes a day per account, then says in how many hours the oldest is a day old', () => {
    const ten = sent(23 * HOUR, 20 * HOUR, 18 * HOUR, 15 * HOUR, 12 * HOUR, 10 * HOUR, 8 * HOUR, 6 * HOUR, 4 * HOUR, 2 * HOUR);
    expect(decide({ accountSends: ten })).toEqual({ ok: false, reason: 'tooManyToday', hours: 1 });
    expect(decide({ accountSends: ten.slice(1) })).toEqual({ ok: true });
  });

  it('allows ten codes a day to one address', () => {
    const ten = [23, 20, 18, 15, 12, 10, 8, 6, 4, 2].map((h) => ago(h * HOUR));
    expect(decide({ addressSends: ten })).toEqual({ ok: false, reason: 'tooManyToday', hours: 1 });
  });

  it('stops an account after fifteen wrong codes in a day, before the minute between codes', () => {
    const tried = [
      { at: ago(5 * HOUR), wrong: 5 },
      { at: ago(3 * HOUR), wrong: 5 },
      { at: ago(30), wrong: 5 },
    ];
    expect(decide({ accountSends: tried })).toEqual({ ok: false, reason: 'tooManyToday', hours: 19 });
  });

  it('stops when Khayt sent its hourly ceiling', () => {
    expect(decide({ sendsInHour: EMAIL_CODE.perHourAcrossKhayt })).toEqual({ ok: false, reason: 'busy' });
    expect(decide({ sendsInHour: EMAIL_CODE.perHourAcrossKhayt - 1 })).toEqual({ ok: true });
  });
});

describe('typing an emailed code', () => {
  const base = { now, expiresAt: new Date(now.getTime() + 60_000), attempts: 0, consumed: false, matches: false, wrongToday: 0 };

  it('allows five tries per code', () => {
    expect(checkCode({ ...base, attempts: 3 }, EMAIL_CODE_TRIES)).toEqual({ ok: false, reason: 'wrong', triesLeft: 1, wrongTry: true });
    expect(checkCode({ ...base, attempts: 4 }, EMAIL_CODE_TRIES)).toEqual({ ok: false, reason: 'locked', wrongTry: true });
    expect(checkCode({ ...base, attempts: EMAIL_CODE.maxAttempts, matches: true }, EMAIL_CODE_TRIES)).toEqual({ ok: false, reason: 'locked', wrongTry: false });
  });

  it('checks no code once the account had fifteen wrong ones today', () => {
    expect(checkCode({ ...base, matches: true, wrongToday: EMAIL_CODE.wrongPerDay }, EMAIL_CODE_TRIES)).toEqual({ ok: false, reason: 'locked', wrongTry: false });
  });

  it('takes the right code within its fifteen minutes only', () => {
    expect(checkCode({ ...base, matches: true }, EMAIL_CODE_TRIES)).toEqual({ ok: true });
    expect(checkCode({ ...base, matches: true, expiresAt: now }, EMAIL_CODE_TRIES)).toEqual({ ok: false, reason: 'expired', wrongTry: false });
    expect(EMAIL_CODE.ttlMinutes).toBe(15);
  });
});

describe('asking for a link to choose a new password', () => {
  const ask = (input: { addressRequests?: Date[]; networkRequests?: Date[]; requestsInHour?: number }) =>
    resetEmailDecision({ now, addressRequests: [], networkRequests: [], requestsInHour: 0, ...input });

  it('allows three an hour per address', () => {
    expect(ask({ addressRequests: [ago(1000), ago(500)] })).toEqual({ ok: true });
    expect(ask({ addressRequests: [ago(3000), ago(1000), ago(500)] })).toEqual({ ok: false, reason: 'tooMany', minutes: 10 });
  });

  it('allows ten a day per address', () => {
    const ten = [23, 21, 19, 17, 15, 13, 11, 9, 7, 5].map((h) => ago(h * HOUR));
    expect(ask({ addressRequests: ten })).toEqual({ ok: false, reason: 'tooMany', minutes: 60 });
    expect(ask({ addressRequests: ten.slice(1) })).toEqual({ ok: true });
  });

  it('allows ten an hour from one network address', () => {
    const many = Array.from({ length: RESET_EMAIL.perNetworkPerHour }, (_, i) => ago(3000 - i * 60));
    expect(ask({ networkRequests: many })).toEqual({ ok: false, reason: 'tooMany', minutes: 10 });
  });

  it('stops when Khayt had its hourly ceiling of requests', () => {
    expect(ask({ requestsInHour: RESET_EMAIL.perHourAcrossKhayt })).toEqual({ ok: false, reason: 'busy' });
  });
});
