/**
 * Emails (decisions 266 to 276 and 301), through the server services on the app's database role,
 * with the development driver: codes that confirm an account's address (sending, typing, voiding
 * and their limits) and the button beside them, a mistyped address corrected, links to choose a
 * new password by email and the address they confirm, Google's linking, and the nightly clean-up.
 * The emails go to the development outbox, where the tests read them.
 */
import { randomBytes, randomUUID } from 'node:crypto';
import { afterAll, describe, expect, it, vi } from 'vitest';
import { ACCOUNT_LIMITS, RESET_LINK_MINUTES } from '@/domain/accounts';
import { CONFIRM_LATER_HOURS, EMAIL_CODE, RESET_EMAIL } from '@/domain/email';
import { changeAddressToConfirm, resetAccount, resetLinkFor, resetPassword, signInWithGoogle, signInWithPassword } from '@/server/auth/accounts';
import { deleteExpiredAuthData } from '@/server/auth/cleanup';
import { keyedHash } from '@/server/auth/crypto';
import {
  accountMustConfirm,
  confirmAddressByHand,
  confirmEmailCode,
  confirmEmailLink,
  confirmLater,
  confirmLinkState,
  confirmState,
  requestPasswordEmail,
  sendConfirmationCode,
} from '@/server/auth/emails';
import { db } from '@/server/db';
import { asOwner } from './helpers';
import { codeIn, testPeople, type EmailAccount } from './people';

// Emails on, whatever the .env says: the settings are read when a service first needs them.
vi.hoisted(() => {
  process.env.EMAIL_DRIVER = 'dev';
});

const { newMobile, newEmail, newAddress, lastEmail, signIn, signUp, cleanup } = testPeople();

afterAll(cleanup);

/** Emails the account a code, from a network address of its own unless one is given. */
const send = (account: { userId: string }, more: { address?: string; locale?: 'ar' | 'en'; unlessLive?: boolean } = {}) =>
  sendConfirmationCode({ userId: account.userId, address: more.address ?? newAddress(), locale: more.locale ?? 'ar', unlessLive: more.unlessLive });

/** The code in the last email to the account's address. */
const lastCode = async (email: string) => codeIn((await lastEmail(email)).body);

/** The token of the button in the last email to the address: the link that confirms it. */
const linkIn = async (email: string) => /\/confirm\/link\/([0-9a-f]{32}[A-Za-z0-9_-]{43})(?![A-Za-z0-9_-])/.exec((await lastEmail(email)).body)?.[1] ?? '';

/** A code that isn't the one given. */
const otherThan = (code: string) => (code === '000000' ? '111111' : '000000');

/** Moves the account's codes back in time, as if they had been sent `seconds` earlier. */
async function age(userId: string, seconds: number) {
  await asOwner((c) =>
    c.query('UPDATE email_codes SET created_at = created_at - make_interval(secs => $2), expires_at = expires_at - make_interval(secs => $2) WHERE user_id = $1', [
      userId,
      seconds,
    ]),
  );
}

const userOf = (userId: string) => db().user.findUniqueOrThrow({ where: { id: userId } });

/** An account whose address was confirmed with an emailed code. */
async function confirmed(): Promise<EmailAccount> {
  const account = await signUp();
  expect(await send(account)).toEqual({ ok: true, sent: true });
  expect(await confirmEmailCode(account.userId, await lastCode(account.email))).toEqual({ ok: true });
  return account;
}

describe('codes that confirm an address', () => {
  it('asks only an account with an address it hasn’t confirmed', async () => {
    const account = await signUp();
    expect(await accountMustConfirm(account.userId)).toBe(true);
    const google = await signInWithGoogle({ sub: `g-${randomBytes(8).toString('hex')}`, email: newEmail(), name: null });
    if (!google.ok) throw new Error('no Google account');
    expect(await accountMustConfirm(google.userId)).toBe(false);
    expect(await accountMustConfirm((await signIn(newMobile())).userId)).toBe(false);
    expect(await accountMustConfirm('not-an-id')).toBe(false);
  });

  it('emails a 6-digit code that confirms the address once, keeping only its hash', async () => {
    const account = await signUp('سالم');
    expect(await confirmState(account.userId)).toEqual({ email: account.email, codeEndsAt: null, hasPassword: true });
    expect(await send(account)).toEqual({ ok: true, sent: true });

    const email = await lastEmail(account.email);
    const code = codeIn(email.body);
    expect(code).toMatch(/^\d{6}$/);
    expect(email.subject).toContain(code);
    expect(email.body).toContain('سالم');
    expect(email.body).toContain('خيط');
    const row = await db().emailCode.findFirstOrThrow({ where: { userId: account.userId } });
    expect(row.codeHash).not.toContain(code);
    expect(row.email).toBe(account.email);
    const state = await confirmState(account.userId);
    expect(state?.codeEndsAt?.getTime()).toBeGreaterThan(Date.now() + (EMAIL_CODE.ttlMinutes - 1) * 60_000);

    expect(await confirmEmailCode(account.userId, otherThan(code))).toEqual({ ok: false, reason: 'wrong', triesLeft: EMAIL_CODE.maxAttempts - 1 });
    expect(await confirmEmailCode(account.userId, code)).toEqual({ ok: true });
    expect((await userOf(account.userId)).emailVerifiedAt).not.toBeNull();
    expect(await accountMustConfirm(account.userId)).toBe(false);
    expect(await confirmState(account.userId)).toBeNull();
    expect((await db().emailCode.findUniqueOrThrow({ where: { id: row.id } })).consumedAt).not.toBeNull();
    // Nothing more to send.
    expect(await send(account)).toEqual({ ok: false, reason: 'confirmed' });
  });

  it('writes the email in English when the page was in English', async () => {
    const account = await signUp('Salem');
    expect(await send(account, { locale: 'en' })).toEqual({ ok: true, sent: true });
    const email = await lastEmail(account.email);
    expect(email.subject).toMatch(/^Your Khayt code: \d{6}$/);
    expect(email.body).toContain('Hello Salem,');
  });

  it('makes the person wait a minute before a new code, which replaces the last', async () => {
    const account = await signUp();
    expect(await send(account)).toEqual({ ok: true, sent: true });
    const first = await lastCode(account.email);
    const waited = await send(account);
    expect(waited).toMatchObject({ ok: false, reason: 'wait' });
    if (!waited.ok && waited.reason === 'wait') expect(waited.seconds).toBeLessThanOrEqual(EMAIL_CODE.resendAfterSeconds);

    await age(account.userId, EMAIL_CODE.resendAfterSeconds + 1);
    expect(await send(account)).toEqual({ ok: true, sent: true });
    const second = await lastCode(account.email);
    if (first !== second) expect(await confirmEmailCode(account.userId, first)).toMatchObject({ ok: false, reason: 'wrong' });
    expect(await confirmEmailCode(account.userId, second)).toEqual({ ok: true });
  });

  it('keeps a code that still works when the person signs in again, and sends one when none does', async () => {
    const account = await signUp();
    expect(await send(account)).toEqual({ ok: true, sent: true });
    const outbox = () => db().devOutboxMessage.count({ where: { to: account.email } });
    const before = await outbox();
    expect(await send(account, { unlessLive: true })).toEqual({ ok: true, sent: false });
    expect(await outbox()).toBe(before);

    await age(account.userId, (EMAIL_CODE.ttlMinutes + 1) * 60);
    expect(await confirmEmailCode(account.userId, await lastCode(account.email))).toEqual({ ok: false, reason: 'expired' });
    expect(await send(account, { unlessLive: true })).toEqual({ ok: true, sent: true });
    expect(await outbox()).toBe(before + 1);
  });

  it(`locks a code after ${EMAIL_CODE.maxAttempts} wrong tries`, async () => {
    const account = await signUp();
    expect(await send(account)).toEqual({ ok: true, sent: true });
    const code = await lastCode(account.email);
    for (let left = EMAIL_CODE.maxAttempts - 1; left > 0; left--) {
      expect(await confirmEmailCode(account.userId, otherThan(code))).toEqual({ ok: false, reason: 'wrong', triesLeft: left });
    }
    expect(await confirmEmailCode(account.userId, otherThan(code))).toEqual({ ok: false, reason: 'locked' });
    expect(await confirmEmailCode(account.userId, code)).toEqual({ ok: false, reason: 'locked' });
    // A locked code doesn't count as one that works: signing in again sends a new one.
    await age(account.userId, EMAIL_CODE.resendAfterSeconds + 1);
    expect(await send(account, { unlessLive: true })).toEqual({ ok: true, sent: true });
    expect(await confirmEmailCode(account.userId, await lastCode(account.email))).toEqual({ ok: true });
  });

  it(`lets the person go on for ${CONFIRM_LATER_HOURS} hours when Khayt couldn’t send the code, then asks again`, async () => {
    const account = await signUp();
    expect(await accountMustConfirm(account.userId)).toBe(true);
    await confirmLater(account.userId);
    expect(await accountMustConfirm(account.userId)).toBe(false);
    await asOwner((c) => c.query(`UPDATE users SET email_confirm_after = now() - interval '1 second' WHERE id = $1`, [account.userId]));
    expect(await accountMustConfirm(account.userId)).toBe(true);
    // Nothing is confirmed by waiting.
    expect((await userOf(account.userId)).emailVerifiedAt).toBeNull();
  });

  it('answers nothing to type before a code was sent, and nothing for an unknown account', async () => {
    const account = await signUp();
    expect(await confirmEmailCode(account.userId, '123456')).toEqual({ ok: false, reason: 'missing' });
    expect(await confirmEmailCode('not-an-id', '123456')).toEqual({ ok: false, reason: 'missing' });
    expect(await send({ userId: '00000000-0000-4000-8000-000000000000' })).toEqual({ ok: false, reason: 'confirmed' });
  });

  it(`emails an account ${EMAIL_CODE.perHour} codes an hour and ${EMAIL_CODE.perDay} a day`, async () => {
    const account = await signUp();
    for (let i = 0; i < EMAIL_CODE.perHour; i++) {
      expect(await send(account)).toEqual({ ok: true, sent: true });
      await age(account.userId, EMAIL_CODE.resendAfterSeconds + 1);
    }
    expect(await send(account)).toMatchObject({ ok: false, reason: 'tooMany' });
    await age(account.userId, 60 * 60);
    for (let i = EMAIL_CODE.perHour; i < EMAIL_CODE.perDay; i++) {
      expect(await send(account)).toEqual({ ok: true, sent: true });
      await age(account.userId, EMAIL_CODE.resendAfterSeconds + 1);
    }
    expect(await send(account)).toMatchObject({ ok: false, reason: 'tooManyToday' });
  });

  it('counts the codes an address received, whichever account asked', async () => {
    const [account, other] = [await signUp(), await signUp()];
    // Codes the other account sent to this address earlier in the hour (before its address changed).
    await db().emailCode.createMany({
      data: Array.from({ length: EMAIL_CODE.perHour }, (_, i) => ({
        userId: other.userId,
        email: account.email,
        codeHash: 'x',
        createdAt: new Date(Date.now() - (10 + i) * 60_000),
        expiresAt: new Date(Date.now() - 60_000),
      })),
    });
    expect(await send(account)).toMatchObject({ ok: false, reason: 'tooMany' });
  });

  it(`emails ${EMAIL_CODE.perNetworkPerHour} codes an hour from one network address`, async () => {
    const address = newAddress();
    const other = await signUp();
    await db().emailCode.createMany({
      data: Array.from({ length: EMAIL_CODE.perNetworkPerHour }, (_, i) => ({
        userId: other.userId,
        email: other.email,
        codeHash: 'x',
        addressHash: keyedHash('address', address),
        createdAt: new Date(Date.now() - (120 + i * 30) * 1000),
        expiresAt: new Date(Date.now() - 60_000),
      })),
    });
    const account = await signUp();
    expect(await send(account, { address })).toMatchObject({ ok: false, reason: 'tooMany' });
    expect(await send(account)).toEqual({ ok: true, sent: true });
  });

  it(`after ${EMAIL_CODE.wrongPerDay} wrong codes in a day, emails the account no code and checks none`, async () => {
    const account = await signUp();
    expect(await send(account)).toEqual({ ok: true, sent: true });
    const code = await lastCode(account.email);
    // Earlier codes of the day, each typed wrong until it locked.
    await db().emailCode.createMany({
      data: Array.from({ length: EMAIL_CODE.wrongPerDay / EMAIL_CODE.maxAttempts }, (_, i) => ({
        userId: account.userId,
        email: account.email,
        codeHash: 'x',
        attempts: EMAIL_CODE.maxAttempts,
        createdAt: new Date(Date.now() - (3 + i) * 60 * 60_000),
        expiresAt: new Date(Date.now() - 2 * 60 * 60_000),
      })),
    });
    expect(await confirmEmailCode(account.userId, code)).toEqual({ ok: false, reason: 'locked' });
    await age(account.userId, EMAIL_CODE.resendAfterSeconds + 1);
    expect(await send(account)).toMatchObject({ ok: false, reason: 'tooManyToday' });
  });

  it(`stops codes across Khayt after ${EMAIL_CODE.perHourAcrossKhayt} in an hour`, async () => {
    const flood = await signUp();
    const ids = Array.from({ length: EMAIL_CODE.perHourAcrossKhayt }, () => randomUUID());
    await db().emailCode.createMany({
      data: ids.map((id) => ({ id, userId: flood.userId, email: newEmail(), codeHash: 'x', createdAt: new Date(Date.now() - 20 * 60_000), expiresAt: new Date(Date.now() - 5 * 60_000) })),
    });
    try {
      expect(await send(await signUp())).toEqual({ ok: false, reason: 'busy' });
    } finally {
      await db().emailCode.deleteMany({ where: { id: { in: ids } } });
    }
  });
});

describe('the button in a confirmation email (decisions 301 and 325)', () => {
  it('confirms the address the code went to, once, and answers the same when opened again', async () => {
    const account = await signUp();
    expect(await send(account)).toEqual({ ok: true, sent: true });
    const token = await linkIn(account.email);
    expect(token).toHaveLength(75);
    expect(await confirmLinkState(token)).toEqual({ state: 'open', userId: account.userId, email: account.email });
    expect(await confirmEmailLink(token, account.userId)).toBe(true);
    expect((await userOf(account.userId)).emailVerifiedAt).not.toBeNull();
    expect(await accountMustConfirm(account.userId)).toBe(false);
    // Its code is used up with it.
    expect((await db().emailCode.findFirstOrThrow({ where: { userId: account.userId } })).consumedAt).not.toBeNull();
    // Opened again: still confirmed, nothing else changes.
    expect(await confirmEmailLink(token, account.userId)).toBe(true);
    expect(await confirmLinkState(token)).toEqual({ state: 'confirmed', userId: account.userId, email: account.email });
  });

  it('confirms nothing for whoever only holds the email, nor for another account', async () => {
    const account = await signUp();
    expect(await send(account)).toEqual({ ok: true, sent: true });
    const token = await linkIn(account.email);
    // Opening it, as anyone or a mail scanner may, only says whose link it is.
    expect(await confirmLinkState(token)).toMatchObject({ state: 'open' });
    const other = await signUp();
    expect(await confirmEmailLink(token, other.userId)).toBe(false);
    expect((await userOf(account.userId)).emailVerifiedAt).toBeNull();
    expect((await userOf(other.userId)).emailVerifiedAt).toBeNull();
    expect(await confirmEmailLink(token, account.userId)).toBe(true);
  });

  it('stops working once its time is over, a new code replaces it, or the address changes', async () => {
    const late = await signUp();
    expect(await send(late)).toEqual({ ok: true, sent: true });
    const expired = await linkIn(late.email);
    await age(late.userId, (EMAIL_CODE.ttlMinutes + 1) * 60);
    expect(await confirmLinkState(expired)).toEqual({ state: 'closed' });
    expect(await confirmEmailLink(expired, late.userId)).toBe(false);
    expect((await userOf(late.userId)).emailVerifiedAt).toBeNull();

    const again = await signUp();
    expect(await send(again)).toEqual({ ok: true, sent: true });
    const first = await linkIn(again.email);
    await age(again.userId, EMAIL_CODE.resendAfterSeconds + 1);
    expect(await send(again)).toEqual({ ok: true, sent: true });
    const second = await linkIn(again.email);
    expect(second).not.toBe(first);
    expect(await confirmEmailLink(first, again.userId)).toBe(false);
    expect(await confirmEmailLink(second, again.userId)).toBe(true);

    const moved = await signUp();
    expect(await send(moved)).toEqual({ ok: true, sent: true });
    const before = await linkIn(moved.email);
    expect(await changeAddressToConfirm(moved.userId, { email: newEmail(), password: moved.password, address: newAddress() })).toEqual({ ok: true });
    expect(await confirmLinkState(before)).toEqual({ state: 'closed' });
    expect(await confirmEmailLink(before, moved.userId)).toBe(false);
    expect((await userOf(moved.userId)).emailVerifiedAt).toBeNull();
  });

  it('is refused when a letter of it changes, and once its code was mistyped too often', async () => {
    const account = await signUp();
    expect(await send(account)).toEqual({ ok: true, sent: true });
    const token = await linkIn(account.email);
    const changed = token.slice(0, -1) + (token.endsWith('A') ? 'B' : 'A');
    for (const bad of [changed, token.slice(0, -1), 'not-a-token']) {
      expect(await confirmLinkState(bad)).toEqual({ state: 'closed' });
      expect(await confirmEmailLink(bad, account.userId)).toBe(false);
    }
    const code = await lastCode(account.email);
    for (let i = 0; i < EMAIL_CODE.maxAttempts; i++) await confirmEmailCode(account.userId, otherThan(code));
    expect(await confirmEmailLink(token, account.userId)).toBe(false);
    expect((await userOf(account.userId)).emailVerifiedAt).toBeNull();
  });
});

describe('a mistyped address', () => {
  it('is corrected with the account’s password: the codes sent before stop working, and the next goes to the new address', async () => {
    const account = await signUp();
    const address = newAddress();
    expect(await send(account)).toEqual({ ok: true, sent: true });
    const old = await lastCode(account.email);
    const typo = { address, password: account.password };

    expect(await changeAddressToConfirm(account.userId, { ...typo, email: newEmail(), password: 'not the password' })).toEqual({ ok: false, reason: 'wrong' });
    expect(await changeAddressToConfirm(account.userId, { ...typo, email: account.email })).toEqual({ ok: false, reason: 'same' });
    const taken = await signUp();
    expect(await changeAddressToConfirm(account.userId, { ...typo, email: taken.email })).toEqual({ ok: false, reason: 'emailTaken' });

    const right = newEmail();
    expect(await changeAddressToConfirm(account.userId, { ...typo, email: right })).toEqual({ ok: true });
    const user = await userOf(account.userId);
    expect(user.email).toBe(right);
    expect(user.emailVerifiedAt).toBeNull();
    expect(await confirmState(account.userId)).toEqual({ email: right, codeEndsAt: null, hasPassword: true });
    expect(await confirmEmailCode(account.userId, old)).toEqual({ ok: false, reason: 'missing' });

    // At once: the minute's wait is per inbox, and the last code went to the mistyped one.
    expect(await send(account)).toEqual({ ok: true, sent: true });
    expect(await confirmEmailCode(account.userId, await lastCode(right))).toEqual({ ok: true });
    // The password signs in with the new address only.
    expect(await signInWithPassword({ email: right, password: account.password, address: newAddress() })).toEqual({ ok: true, userId: account.userId });
    expect(await signInWithPassword({ email: account.email, password: account.password, address: newAddress() })).toEqual({ ok: false, reason: 'wrong' });
    // Confirmed: it can't move any more from here.
    expect(await changeAddressToConfirm(account.userId, { ...typo, email: newEmail() })).toEqual({ ok: false, reason: 'confirmed' });
  });

  it('counts each address tried like a new account, so it can’t be used to ask who has one', async () => {
    const account = await signUp();
    const address = newAddress();
    const taken = await signUp();
    await db().authAttempt.createMany({
      data: Array.from({ length: ACCOUNT_LIMITS.signUpPerAddressHour - 1 }, () => ({ kind: 'sign_up', addressHash: keyedHash('address', address) })),
    });
    const change = (email: string) => changeAddressToConfirm(account.userId, { email, password: account.password, address });
    expect(await change(taken.email)).toEqual({ ok: false, reason: 'emailTaken' });
    expect(await change(newEmail())).toMatchObject({ ok: false, reason: 'tooManyAddresses' });
    expect((await userOf(account.userId)).email).toBe(account.email);
  });

  it('can’t be corrected without a password', async () => {
    const email = newEmail();
    const made = await asOwner((c) =>
      c.query<{ id: string }>('INSERT INTO users (id, email, updated_at) VALUES (gen_random_uuid(), $1, now()) RETURNING id', [email]),
    );
    const userId = made.rows[0]?.id ?? '';
    expect(await confirmState(userId)).toEqual({ email, codeEndsAt: null, hasPassword: false });
    expect(await changeAddressToConfirm(userId, { email: newEmail(), password: 'a guess', address: newAddress() })).toEqual({ ok: false, reason: 'noPassword' });
  });
});

describe('links to choose a new password, by email', () => {
  it('emails the account a link, and answers the same for an address without an account', async () => {
    const account = await signUp();
    expect(await requestPasswordEmail({ email: account.email, address: newAddress(), locale: 'en' })).toEqual({ ok: true });
    const email = await lastEmail(account.email);
    expect(email.subject).toBe('Choose a new password for your Khayt account');
    expect(email.body).toContain(account.email);
    const token = /\/password\/([\w-]+)/.exec(email.body)?.[1] ?? '';
    expect(await resetAccount(token)).toEqual({ userId: account.userId, email: account.email, hasPassword: true, emailed: true });

    const nobody = newEmail();
    expect(await requestPasswordEmail({ email: nobody, address: newAddress(), locale: 'en' })).toEqual({ ok: true });
    expect(await db().devOutboxMessage.count({ where: { to: nobody } })).toBe(0);
    // Both were counted, under the address's keyed hash only.
    expect(await db().authAttempt.count({ where: { kind: 'reset_email', emailHash: { in: [keyedHash('email', account.email), keyedHash('email', nobody)] } } })).toBe(2);
  });

  it('confirms the address when the emailed link sets the password, once, signing out everywhere', async () => {
    const account = await signUp();
    const session = await db().session.create({
      data: { userId: account.userId, tokenHash: `test-${randomBytes(12).toString('hex')}`, expiresAt: new Date(Date.now() + 60 * 60_000) },
    });
    expect(await requestPasswordEmail({ email: account.email, address: newAddress(), locale: 'ar' })).toEqual({ ok: true });
    const token = /\/password\/([\w-]+)/.exec((await lastEmail(account.email)).body)?.[1] ?? '';
    expect(await resetAccount(token, new Date(Date.now() + (RESET_LINK_MINUTES + 1) * 60_000))).toBeNull();

    expect(await resetPassword(token, 'a new long password')).toEqual({ userId: account.userId });
    expect((await userOf(account.userId)).emailVerifiedAt).not.toBeNull();
    expect(await accountMustConfirm(account.userId)).toBe(false);
    expect(await db().session.findUnique({ where: { id: session.id } })).toBeNull();
    expect(await resetPassword(token, 'another long password')).toBeNull();
  });

  it('leaves the address unconfirmed when the link came from Khayt’s team', async () => {
    const account = await signUp();
    const link = await resetLinkFor(account.email);
    const token = link?.url.split('/').pop() ?? '';
    expect(await resetAccount(token)).toMatchObject({ emailed: false });
    expect(await resetPassword(token, 'a new long password')).toEqual({ userId: account.userId });
    expect((await userOf(account.userId)).emailVerifiedAt).toBeNull();
  });

  it('stops a link from working once the account’s address changes', async () => {
    const account = await signUp();
    expect(await requestPasswordEmail({ email: account.email, address: newAddress(), locale: 'ar' })).toEqual({ ok: true });
    const token = /\/password\/([\w-]+)/.exec((await lastEmail(account.email)).body)?.[1] ?? '';
    expect(await changeAddressToConfirm(account.userId, { email: newEmail(), password: account.password, address: newAddress() })).toEqual({ ok: true });
    expect(await resetAccount(token)).toBeNull();
    expect(await resetPassword(token, 'a new long password')).toBeNull();
  });

  it(`sends an address ${RESET_EMAIL.perHour} links an hour, whether or not an account has it, and ${RESET_EMAIL.perNetworkPerHour} from one network address`, async () => {
    for (const email of [(await signUp()).email, newEmail()]) {
      for (let i = 0; i < RESET_EMAIL.perHour; i++) {
        expect(await requestPasswordEmail({ email, address: newAddress(), locale: 'ar' })).toEqual({ ok: true });
      }
      expect(await requestPasswordEmail({ email, address: newAddress(), locale: 'ar' })).toMatchObject({ ok: false, reason: 'tooMany' });
    }
    const address = newAddress();
    for (let i = 0; i < RESET_EMAIL.perNetworkPerHour; i++) {
      expect(await requestPasswordEmail({ email: newEmail(), address, locale: 'ar' })).toEqual({ ok: true });
    }
    expect(await requestPasswordEmail({ email: newEmail(), address, locale: 'ar' })).toMatchObject({ ok: false, reason: 'tooMany' });
  });
});

describe('Google and confirmed addresses (decision 269)', () => {
  it('signs in to an account whose address was confirmed, and links it to Google from then on', async () => {
    const account = await confirmed();
    const sub = `g-${randomBytes(8).toString('hex')}`;
    expect(await signInWithGoogle({ sub, email: account.email, name: null })).toEqual({ ok: true, userId: account.userId, created: false });
    expect((await userOf(account.userId)).googleSub).toBe(sub);
    // Another Google account with the same address can't take it.
    expect(await signInWithGoogle({ sub: `g-${randomBytes(8).toString('hex')}`, email: account.email, name: null })).toEqual({ ok: false, reason: 'emailTaken' });
  });
});

describe('confirmed by Khayt’s team (decision 277)', () => {
  it('confirms an account’s address by hand, and says when there is nothing to do', async () => {
    const account = await signUp();
    expect(await confirmAddressByHand(account.email)).toBe('confirmed');
    expect(await accountMustConfirm(account.userId)).toBe(false);
    expect(await confirmAddressByHand(account.email)).toBe('already');
    expect(await confirmAddressByHand(newEmail())).toBe('none');
  });
});

describe('nightly clean-up', () => {
  it('deletes emailed codes older than a day, and keeps the rest', async () => {
    const account = await signUp();
    const day = 24 * 60 * 60_000;
    const old = await db().emailCode.create({
      data: { userId: account.userId, email: account.email, codeHash: 'x', createdAt: new Date(Date.now() - day - 60_000), expiresAt: new Date(Date.now() - day) },
    });
    const recent = await db().emailCode.create({
      data: { userId: account.userId, email: account.email, codeHash: 'x', createdAt: new Date(Date.now() - 60_000), expiresAt: new Date(Date.now() + 60_000) },
    });
    expect((await deleteExpiredAuthData()).codes).toBeGreaterThanOrEqual(1);
    expect(await db().emailCode.findUnique({ where: { id: old.id } })).toBeNull();
    expect(await db().emailCode.findUnique({ where: { id: recent.id } })).not.toBeNull();
  });
});
