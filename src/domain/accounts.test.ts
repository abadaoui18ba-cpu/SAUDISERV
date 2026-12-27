import { describe, expect, it } from 'vitest';
import {
  ACCOUNT_LIMITS,
  checkGoogleClaims,
  INVITE_DAYS,
  inviteEnds,
  inviteOpen,
  meantEmail,
  normalizeEmail,
  normalizePassword,
  passwordProblem,
  passwordTryDecision,
  safeNext,
  signUpDecision,
} from './accounts';

const now = new Date('2026-12-20T12:00:00Z');
const ago = (minutes: number) => new Date(now.getTime() - minutes * 60_000);
const times = (count: number, everyMinutes: number, startMinutesAgo = 0) => Array.from({ length: count }, (_, i) => ago(startMinutesAgo + i * everyMinutes));

describe('email addresses', () => {
  it('keeps one form: trimmed and lowercase', () => {
    expect(normalizeEmail('  Salem.Ali@Example.COM ')).toBe('salem.ali@example.com');
    expect(normalizeEmail('first+shop@mail.example.sa')).toBe('first+shop@mail.example.sa');
  });

  it('refuses what is not an address', () => {
    for (const typed of ['', 'salem', 'salem@', '@example.com', 'salem@example', 'salem@@example.com', 'سالم@example.com', 'salem @example.com', 'salem@-example.com', 42, null]) {
      expect(normalizeEmail(typed), String(typed)).toBeNull();
    }
    expect(normalizeEmail(`${'a'.repeat(65)}@example.com`)).toBeNull();
    expect(normalizeEmail(`a@${'b'.repeat(250)}.com`)).toBeNull();
  });
});

describe('a new password', () => {
  it('needs 8 characters, counted as letters, not bytes', () => {
    expect(passwordProblem('Thobe7!', null)).toBe('short');
    expect(passwordProblem('ثوب-أبيض', null)).toBeNull();
    expect(passwordProblem('خيط🧵خيط🧵', null)).toBeNull();
    expect(passwordProblem('x'.repeat(7) + 'y', null)).toBeNull();
  });

  it('allows up to 128 characters', () => {
    expect(passwordProblem('ab'.repeat(64), null)).toBeNull();
    expect(passwordProblem('ab'.repeat(64) + 'c', null)).toBe('long');
  });

  it('refuses the most common passwords and one character repeated, in any case', () => {
    expect(passwordProblem('12345678', null)).toBe('common');
    expect(passwordProblem('PassWord1', null)).toBe('common');
    expect(passwordProblem('aaaaaaaaaa', null)).toBe('common');
    expect(passwordProblem('٣٣٣٣٣٣٣٣', null)).toBe('common');
  });

  it('refuses the email address or its first part', () => {
    expect(passwordProblem('salem.tailor@example.com', 'salem.tailor@example.com')).toBe('email');
    expect(passwordProblem('Salem.Tailor', 'salem.tailor@example.com')).toBe('email');
    expect(passwordProblem('salem.tailor!', 'salem.tailor@example.com')).toBeNull();
  });

  it('asks nothing else: no mix of letters, digits or signs', () => {
    expect(passwordProblem('correct horse battery staple', null)).toBeNull();
    expect(passwordProblem('tailoring', null)).toBeNull();
  });

  it('is the same password typed in full-width or half-width characters', () => {
    expect(normalizePassword('ＡＢＣ１２３')).toBe('ABC123');
  });
});

describe('a mistyped mail service', () => {
  it('gives the address the person most likely meant', () => {
    for (const [typed, meant] of [
      ['salem@gmial.com', 'salem@gmail.com'],
      ['salem@gmail.con', 'salem@gmail.com'],
      ['salem@gmail.co', 'salem@gmail.com'],
      ['a.b+shop@hotmial.com', 'a.b+shop@hotmail.com'],
      ['salem@outlok.con', 'salem@outlook.com'],
      ['salem@yahooo.com', 'salem@yahoo.com'],
      ['salem@iclod.com', 'salem@icloud.com'],
      ['info@noor-tailoring.cmo', 'info@noor-tailoring.com'],
    ] as const)
      expect(meantEmail(typed), typed).toBe(meant);
  });

  it('leaves every other address alone, also one that looks like a big service’s', () => {
    for (const typed of ['salem@gmail.com', 'salem@mail.com', 'salem@ymail.com', 'salem@hotmail.co.uk', 'salem@yahoo.com.sa', 'salem@outlook.sa', 'salem@noor.co', 'salem@example.cm'])
      expect(meantEmail(typed), typed).toBeNull();
  });
});

describe('trying passwords', () => {
  const decide = (emailTries: Date[], addressTries: Date[] = []) => passwordTryDecision({ now, emailTries, addressTries });

  it('allows four wrong passwords for an address in 15 minutes, then waits for the oldest to leave', () => {
    expect(decide(times(4, 1))).toEqual({ ok: true });
    expect(decide(times(5, 1))).toEqual({ ok: false, minutes: 11 });
    expect(decide(times(5, 1, 15))).toEqual({ ok: true });
  });

  it('allows twenty wrong passwords for an address in a day', () => {
    const day = times(ACCOUNT_LIMITS.passwordPerEmailDay, 60, 20);
    expect(decide(day)).toEqual({ ok: false, minutes: 4 * 60 + 40 });
    expect(decide(day.slice(1))).toEqual({ ok: true });
  });

  it('allows sixty wrong passwords from one network address in an hour, whatever the addresses tried', () => {
    expect(decide([], times(ACCOUNT_LIMITS.passwordPerAddressHour - 1, 0.5))).toEqual({ ok: true });
    expect(decide([], times(ACCOUNT_LIMITS.passwordPerAddressHour, 0.5))).toEqual({ ok: false, minutes: 31 });
  });

  it('gives the longest of the waits', () => {
    expect(decide(times(5, 1), times(ACCOUNT_LIMITS.passwordPerAddressHour, 0.1, 50))).toEqual({ ok: false, minutes: 11 });
  });
});

describe('new accounts', () => {
  const decide = (addressSignUps: Date[], signUpsInHour = 0) => signUpDecision({ now, addressSignUps, signUpsInHour });

  it('allows thirty an hour from one network address, which a mobile network shares among many phones', () => {
    expect(decide(times(ACCOUNT_LIMITS.signUpPerAddressHour - 1, 1))).toEqual({ ok: true });
    expect(decide(times(ACCOUNT_LIMITS.signUpPerAddressHour, 1))).toEqual({ ok: false, reason: 'tooMany', minutes: 31 });
    expect(decide(times(ACCOUNT_LIMITS.signUpPerAddressHour, 1, 60))).toEqual({ ok: true });
  });

  it('stops new accounts for a while when Khayt gets three hundred in an hour', () => {
    expect(decide([], ACCOUNT_LIMITS.signUpPerHour - 1)).toEqual({ ok: true });
    expect(decide([], ACCOUNT_LIMITS.signUpPerHour)).toEqual({ ok: false, reason: 'busy' });
  });
});

describe('invitation links', () => {
  it(`work for ${INVITE_DAYS} days after they were made`, () => {
    expect(inviteOpen(ago(60), now)).toBe(true);
    expect(inviteOpen(ago(INVITE_DAYS * 24 * 60 - 1), now)).toBe(true);
    expect(inviteOpen(ago(INVITE_DAYS * 24 * 60), now)).toBe(false);
    expect(inviteOpen(null, now)).toBe(false);
    expect(inviteEnds(now).toISOString()).toBe('2026-12-27T12:00:00.000Z');
  });
});

describe('where a sign-in goes next', () => {
  const token = 'a'.repeat(43);

  it('is only an invitation’s page, or the welcome page of a new shop', () => {
    expect(safeNext(`/join/${token}`)).toBe(`/join/${token}`);
    expect(safeNext('/welcome')).toBe('/welcome');
    for (const value of ['/', '/dashboard', '//evil.example/x', 'https://evil.example', `/join/${token}/x`, `/join/${token}?x=1`, '/join/short', '/welcome/x', '/welcome?x=1', null, undefined]) {
      expect(safeNext(value), String(value)).toBeNull();
    }
  });
});

describe('Google’s ID token', () => {
  const expected = { clientId: 'khayt.apps.googleusercontent.com', nonce: 'n-123', now };
  const at = Math.floor(now.getTime() / 1000);
  const claims = {
    iss: 'https://accounts.google.com',
    aud: 'khayt.apps.googleusercontent.com',
    sub: '110169484474386276334',
    email: 'Salem@Gmail.com',
    email_verified: true,
    name: '  سالم   العتيبي ',
    nonce: 'n-123',
    iat: at - 10,
    exp: at + 3600,
  };

  it('gives who signed in, with the verified address in lowercase', () => {
    expect(checkGoogleClaims(claims, expected)).toEqual({
      ok: true,
      identity: { sub: '110169484474386276334', email: 'salem@gmail.com', name: 'سالم العتيبي' },
    });
    expect(checkGoogleClaims({ ...claims, iss: 'accounts.google.com', name: undefined }, expected)).toMatchObject({ ok: true, identity: { name: null } });
  });

  it('refuses a token for another app, from someone else, too old, or without this browser’s nonce', () => {
    for (const changed of [
      { iss: 'https://evil.example' },
      { aud: 'other.apps.googleusercontent.com' },
      { aud: ['other.apps.googleusercontent.com', 'khayt.apps.googleusercontent.com'], azp: 'other.apps.googleusercontent.com' },
      { exp: at - 61 },
      { iat: at + 3600 },
      { nonce: 'n-456' },
      { nonce: undefined },
      { sub: undefined },
    ]) {
      expect(checkGoogleClaims({ ...claims, ...changed }, expected), JSON.stringify(changed)).toEqual({ ok: false, reason: 'invalid' });
    }
    expect(checkGoogleClaims(null, expected)).toEqual({ ok: false, reason: 'invalid' });
  });

  it('refuses an address Google hasn’t verified', () => {
    expect(checkGoogleClaims({ ...claims, email_verified: false }, expected)).toEqual({ ok: false, reason: 'unverified' });
    expect(checkGoogleClaims({ ...claims, email_verified: 'true' }, expected)).toEqual({ ok: false, reason: 'unverified' });
    expect(checkGoogleClaims({ ...claims, email: undefined }, expected)).toEqual({ ok: false, reason: 'unverified' });
  });
});
