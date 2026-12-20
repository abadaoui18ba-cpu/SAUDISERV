import { describe, expect, it } from 'vitest';
import { toLatinDigits } from './phone';
import { checkCode, cleanCode, codeRequestDecision, SIGN_IN_CODE, wrongToday } from './signin';

const now = new Date('2026-12-19T12:00:00Z');
const ago = (seconds: number) => new Date(now.getTime() - seconds * 1000);
/** Codes sent this many seconds ago, with no wrong code typed. */
const sent = (...seconds: number[]) => seconds.map((s) => ({ at: ago(s), wrong: 0 }));
const decide = (input: { mobileSends?: { at: Date; wrong: number }[]; addressSends?: Date[]; newNumberSends?: number | null }) =>
  codeRequestDecision({ now, mobileSends: [], addressSends: [], newNumberSends: null, ...input });
const HOUR = 3600;

describe('sending a sign-in code', () => {
  it('is allowed for a number with no recent code', () => {
    expect(decide({})).toEqual({ ok: true });
  });

  it('asks to wait a minute between codes to the same number', () => {
    expect(decide({ mobileSends: sent(20), addressSends: [ago(20)] })).toEqual({ ok: false, reason: 'wait', seconds: 40 });
    expect(decide({ mobileSends: sent(60), addressSends: [ago(60)] })).toEqual({ ok: true });
  });

  it('allows five codes per number per hour', () => {
    const five = sent(3000, 2000, 1500, 1000, 500);
    expect(decide({ mobileSends: five })).toEqual({ ok: false, reason: 'tooMany', minutes: 10 });
    expect(decide({ mobileSends: five.slice(1) })).toEqual({ ok: true });
  });

  it('forgets codes older than an hour for the hourly limits', () => {
    const old = sent(3700, 3650, 3620, 3610, 3605);
    expect(decide({ mobileSends: old, addressSends: old.map((s) => s.at) })).toEqual({ ok: true });
  });

  it('limits codes from one network address', () => {
    const many = Array.from({ length: SIGN_IN_CODE.perAddressPerHour }, (_, i) => ago(3590 - i * 10));
    expect(decide({ addressSends: many })).toEqual({ ok: false, reason: 'tooMany', minutes: 1 });
  });

  it('allows ten codes per number a day, then says in how many hours the oldest is a day old', () => {
    const ten = sent(23 * HOUR, 20 * HOUR, 18 * HOUR, 15 * HOUR, 12 * HOUR, 10 * HOUR, 8 * HOUR, 6 * HOUR, 4 * HOUR, 2 * HOUR);
    expect(decide({ mobileSends: ten })).toEqual({ ok: false, reason: 'tooManyToday', hours: 1 });
    expect(decide({ mobileSends: ten.slice(1) })).toEqual({ ok: true });
    expect(decide({ mobileSends: sent(25 * HOUR, ...ten.slice(1).map((s) => (now.getTime() - s.at.getTime()) / 1000)) })).toEqual({ ok: true });
  });

  it('sends no code to a number with fifteen wrong codes in a day, until they are a day old', () => {
    const wrong = [
      { at: ago(22 * HOUR), wrong: 5 },
      { at: ago(10 * HOUR), wrong: 5 },
      { at: ago(5 * HOUR), wrong: 5 },
    ];
    expect(decide({ mobileSends: wrong })).toEqual({ ok: false, reason: 'tooManyToday', hours: 2 });
    expect(decide({ mobileSends: wrong.slice(1) })).toEqual({ ok: true });
    expect(wrongToday(wrong, now)).toBe(15);
    expect(wrongToday([{ at: ago(25 * HOUR), wrong: 5 }, ...wrong.slice(1)], now)).toBe(10);
  });

  it('stops codes to numbers that never signed in once 200 went to such numbers in the hour, never others', () => {
    expect(decide({ newNumberSends: SIGN_IN_CODE.newNumbersPerHour - 1 })).toEqual({ ok: true });
    expect(decide({ newNumberSends: SIGN_IN_CODE.newNumbersPerHour })).toEqual({ ok: false, reason: 'busy' });
    expect(decide({ newNumberSends: null })).toEqual({ ok: true });
  });
});

describe('checking a sign-in code', () => {
  const code = { now, expiresAt: new Date(now.getTime() + 60_000), attempts: 0, consumed: false, wrongToday: 0 };

  it('accepts the right code once', () => {
    expect(checkCode({ ...code, matches: true })).toEqual({ ok: true });
    expect(checkCode({ ...code, consumed: true, matches: true })).toEqual({ ok: false, reason: 'used', wrongTry: false });
  });

  it('counts down the tries left, then locks the code', () => {
    expect(checkCode({ ...code, matches: false })).toEqual({ ok: false, reason: 'wrong', triesLeft: 4, wrongTry: true });
    expect(checkCode({ ...code, attempts: 3, matches: false })).toEqual({ ok: false, reason: 'wrong', triesLeft: 1, wrongTry: true });
    expect(checkCode({ ...code, attempts: 4, matches: false })).toEqual({ ok: false, reason: 'locked', wrongTry: true });
    expect(checkCode({ ...code, attempts: 5, matches: true })).toEqual({ ok: false, reason: 'locked', wrongTry: false });
  });

  it('counts the tries left for the number today, and checks no code of it once they are used up', () => {
    expect(checkCode({ ...code, wrongToday: 13, matches: false })).toEqual({ ok: false, reason: 'wrong', triesLeft: 1, wrongTry: true });
    expect(checkCode({ ...code, wrongToday: 14, matches: false })).toEqual({ ok: false, reason: 'locked', wrongTry: true });
    expect(checkCode({ ...code, wrongToday: 15, matches: true })).toEqual({ ok: false, reason: 'locked', wrongTry: false });
  });

  it('refuses an expired code, even the right one', () => {
    expect(checkCode({ ...code, expiresAt: now, matches: true })).toEqual({ ok: false, reason: 'expired', wrongTry: false });
  });

  it('reads Arabic digits and ignores spaces', () => {
    expect(cleanCode('١٢٣ ٤٥٦', toLatinDigits)).toBe('123456');
    expect(cleanCode('12345', toLatinDigits)).toBeNull();
    expect(cleanCode('12345a', toLatinDigits)).toBeNull();
  });
});
