import { describe, expect, it } from 'vitest';
import { toLatinDigits } from './phone';
import { checkCode, cleanCode, codeRequestDecision, SIGN_IN_CODE } from './signin';

const now = new Date('2026-12-19T12:00:00Z');
const ago = (seconds: number) => new Date(now.getTime() - seconds * 1000);

describe('sending a sign-in code', () => {
  it('is allowed for a number with no recent code', () => {
    expect(codeRequestDecision({ now, mobileSends: [], addressSends: [] })).toEqual({ ok: true });
  });

  it('asks to wait a minute between codes to the same number', () => {
    expect(codeRequestDecision({ now, mobileSends: [ago(20)], addressSends: [ago(20)] })).toEqual({ ok: false, reason: 'wait', seconds: 40 });
    expect(codeRequestDecision({ now, mobileSends: [ago(60)], addressSends: [ago(60)] })).toEqual({ ok: true });
  });

  it('allows five codes per number per hour', () => {
    const five = [ago(3000), ago(2000), ago(1500), ago(1000), ago(500)];
    expect(codeRequestDecision({ now, mobileSends: five, addressSends: [] })).toEqual({ ok: false, reason: 'tooMany', minutes: 10 });
    expect(codeRequestDecision({ now, mobileSends: five.slice(1), addressSends: [] })).toEqual({ ok: true });
  });

  it('forgets codes older than an hour', () => {
    const old = [ago(3700), ago(3650), ago(3620), ago(3610), ago(3605)];
    expect(codeRequestDecision({ now, mobileSends: old, addressSends: old })).toEqual({ ok: true });
  });

  it('limits codes from one network address', () => {
    const many = Array.from({ length: SIGN_IN_CODE.perAddressPerHour }, (_, i) => ago(3590 - i * 10));
    expect(codeRequestDecision({ now, mobileSends: [], addressSends: many })).toEqual({ ok: false, reason: 'tooMany', minutes: 1 });
  });
});

describe('checking a sign-in code', () => {
  const sent = { now, expiresAt: new Date(now.getTime() + 60_000), attempts: 0, consumed: false };

  it('accepts the right code once', () => {
    expect(checkCode({ ...sent, matches: true })).toEqual({ ok: true });
    expect(checkCode({ ...sent, consumed: true, matches: true })).toEqual({ ok: false, reason: 'used' });
  });

  it('counts down the tries left, then locks the code', () => {
    expect(checkCode({ ...sent, matches: false })).toEqual({ ok: false, reason: 'wrong', triesLeft: 4 });
    expect(checkCode({ ...sent, attempts: 3, matches: false })).toEqual({ ok: false, reason: 'wrong', triesLeft: 1 });
    expect(checkCode({ ...sent, attempts: 4, matches: false })).toEqual({ ok: false, reason: 'locked' });
    expect(checkCode({ ...sent, attempts: 5, matches: true })).toEqual({ ok: false, reason: 'locked' });
  });

  it('refuses an expired code, even the right one', () => {
    expect(checkCode({ ...sent, expiresAt: now, matches: true })).toEqual({ ok: false, reason: 'expired' });
  });

  it('reads Arabic digits and ignores spaces', () => {
    expect(cleanCode('١٢٣ ٤٥٦', toLatinDigits)).toBe('123456');
    expect(cleanCode('12345', toLatinDigits)).toBeNull();
    expect(cleanCode('12345a', toLatinDigits)).toBeNull();
  });
});
