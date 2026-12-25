/**
 * Accounts and shop setup through the server services, on the app's database role: sign-in
 * codes and their limits, accounts with an email address (passwords, their limits, Google, reset
 * links), sign-up, invitation links, the owner rule, branches and the nightly clean-up. Text
 * messages go to the development outbox, where the tests read them.
 */
import { randomBytes, randomInt } from 'node:crypto';
import { afterAll, describe, expect, it } from 'vitest';
import { ACCOUNT_LIMITS, INVITE_DAYS, RESET_LINK_MINUTES } from '@/domain/accounts';
import { MAX_SHOPS_PER_PERSON } from '@/domain/shop';
import { SIGN_IN_CODE } from '@/domain/signin';
import {
  addEmailAndPassword,
  changePassword,
  choosePassword,
  createPasswordAccount,
  FRESH_MINUTES,
  giveEmail,
  resetAccount,
  resetLinkFor,
  resetPassword,
  signInWithGoogle,
  signInWithPassword,
} from '@/server/auth/accounts';
import { deleteExpiredAuthData } from '@/server/auth/cleanup';
import { requestSignInCode, pendingCodeMobile, verifySignInCode } from '@/server/auth/codes';
import { keyedHash, tokenHash } from '@/server/auth/crypto';
import { listMemberships } from '@/server/auth/memberships';
import { endOtherSessions, otherSessionCount } from '@/server/auth/session';
import { listBranches, saveBranch } from '@/server/branches';
import { saveGarments } from '@/server/catalog';
import { db } from '@/server/db';
import { createShop, getShopProfile, hideChecklist, setupProgress, updateShopProfile } from '@/server/shops';
import { invitationByToken, inviteStaff, joinWithInvitation, listTeam, removeAccess, saveStaff, type StaffInput } from '@/server/team';
import { withTenant } from '@/server/tenant';
import { PermissionError, type Viewer } from '@/server/viewer';
import { asOwner, dropShops } from './helpers';
import { codeIn, testPeople } from './people';

const { newMobile, newEmail, newAddress, lastText, signIn, signUp, viewerOf, newShop, cleanup } = testPeople();

/** Moves a code's creation time back, as if it had been sent earlier. */
async function age(codeId: string, seconds: number) {
  await asOwner((c) =>
    c.query(`UPDATE sign_in_codes SET created_at = created_at - make_interval(secs => $2) WHERE id = $1`, [codeId, seconds]),
  );
}

afterAll(cleanup);

describe('sign-in codes', () => {
  it('sends a code by text message and signs in with it once', async () => {
    const mobile = newMobile();
    const sent = await requestSignInCode({ mobile, address: '203.0.113.7', locale: 'ar' });
    expect(sent.ok).toBe(true);
    if (!sent.ok) return;
    const text = await lastText(mobile);
    const code = codeIn(text);
    expect(code).toMatch(/^\d{6}$/);
    expect(text).toContain('خيط');
    expect(await pendingCodeMobile(sent.codeId)).toBe(mobile);

    // Only keyed hashes are stored: neither the code nor the address can be read back.
    const row = await db().signInCode.findUniqueOrThrow({ where: { id: sent.codeId } });
    expect(row.codeHash).not.toContain(code);
    expect(row.addressHash).toBe(keyedHash('address', '203.0.113.7'));

    const first = await verifySignInCode(sent.codeId, code);
    expect(first).toMatchObject({ ok: true, mobile });
    expect(await verifySignInCode(sent.codeId, code)).toEqual({ ok: false, reason: 'used' });
    expect(await pendingCodeMobile(sent.codeId)).toBeNull();

    // The same number signs in to the same account next time.
    await age(sent.codeId, SIGN_IN_CODE.resendAfterSeconds + 1);
    const again = await signIn(mobile);
    expect(first.ok && again.userId).toBe(first.ok && first.userId);
  });

  it('sends the text in English when asked', async () => {
    const mobile = newMobile();
    await requestSignInCode({ mobile, address: null, locale: 'en' });
    expect(await lastText(mobile)).toContain('Your Khayt sign-in code');
  });

  it('counts wrong codes and locks after the last try', async () => {
    const mobile = newMobile();
    const sent = await requestSignInCode({ mobile, address: null, locale: 'ar' });
    if (!sent.ok) throw new Error('not sent');
    const code = codeIn(await lastText(mobile));
    const wrong = code === '000000' ? '111111' : '000000';

    for (let left = SIGN_IN_CODE.maxAttempts - 1; left >= 1; left--) {
      expect(await verifySignInCode(sent.codeId, wrong)).toEqual({ ok: false, reason: 'wrong', triesLeft: left });
    }
    expect(await verifySignInCode(sent.codeId, wrong)).toEqual({ ok: false, reason: 'locked' });
    // Locked even with the right code now.
    expect(await verifySignInCode(sent.codeId, code)).toEqual({ ok: false, reason: 'locked' });
    expect((await db().signInCode.findUniqueOrThrow({ where: { id: sent.codeId } })).attempts).toBe(SIGN_IN_CODE.maxAttempts);
  });

  it('refuses an expired code and unknown ids', async () => {
    const mobile = newMobile();
    const sent = await requestSignInCode({ mobile, address: null, locale: 'ar' });
    if (!sent.ok) throw new Error('not sent');
    await asOwner((c) => c.query(`UPDATE sign_in_codes SET expires_at = now() - interval '1 second' WHERE id = $1`, [sent.codeId]));
    expect(await verifySignInCode(sent.codeId, codeIn(await lastText(mobile)))).toEqual({ ok: false, reason: 'expired' });
    expect(await verifySignInCode('not-a-uuid', '123456')).toEqual({ ok: false, reason: 'missing' });
    expect(await verifySignInCode('00000000-0000-4000-8000-000000000000', '123456')).toEqual({ ok: false, reason: 'missing' });
  });

  it('makes the person wait before a new code, and the new code replaces the old one', async () => {
    const mobile = newMobile();
    const first = await requestSignInCode({ mobile, address: null, locale: 'ar' });
    if (!first.ok) throw new Error('not sent');
    const firstCode = codeIn(await lastText(mobile));

    const tooSoon = await requestSignInCode({ mobile, address: null, locale: 'ar' });
    expect(tooSoon).toMatchObject({ ok: false, reason: 'wait' });
    expect(!tooSoon.ok && tooSoon.reason === 'wait' && tooSoon.seconds).toBeGreaterThan(50);

    await age(first.codeId, SIGN_IN_CODE.resendAfterSeconds + 1);
    const second = await requestSignInCode({ mobile, address: null, locale: 'ar' });
    expect(second.ok).toBe(true);
    expect(await verifySignInCode(first.codeId, firstCode)).toEqual({ ok: false, reason: 'expired' });
  });

  it('limits codes per number and per network address', async () => {
    const mobile = newMobile();
    for (let i = 0; i < SIGN_IN_CODE.perMobilePerHour; i++) {
      const sent = await requestSignInCode({ mobile, address: null, locale: 'ar' });
      if (!sent.ok) throw new Error(`refused at ${i}: ${sent.reason}`);
      await age(sent.codeId, SIGN_IN_CODE.resendAfterSeconds + 1);
    }
    expect(await requestSignInCode({ mobile, address: null, locale: 'ar' })).toMatchObject({ ok: false, reason: 'tooMany' });

    const address = `198.51.100.${randomInt(1, 254)}`;
    const addressHash = keyedHash('address', address);
    const other = newMobile();
    await db().signInCode.createMany({
      data: Array.from({ length: SIGN_IN_CODE.perAddressPerHour }, () => ({
        mobile: other,
        codeHash: 'x',
        addressHash,
        createdAt: new Date(Date.now() - 10 * 60_000),
        expiresAt: new Date(Date.now() - 5 * 60_000),
      })),
    });
    expect(await requestSignInCode({ mobile: newMobile(), address, locale: 'ar' })).toMatchObject({ ok: false, reason: 'tooMany' });
  });

  it('gives one address its last code of the hour once, however quickly two requests come', async () => {
    const address = `198.51.100.${randomInt(1, 254)}`;
    const other = newMobile();
    await db().signInCode.createMany({
      data: Array.from({ length: SIGN_IN_CODE.perAddressPerHour - 1 }, () => ({
        mobile: other,
        codeHash: 'x',
        addressHash: keyedHash('address', address),
        createdAt: new Date(Date.now() - 10 * 60_000),
        expiresAt: new Date(Date.now() - 5 * 60_000),
      })),
    });
    const both = await Promise.all([newMobile(), newMobile()].map((mobile) => requestSignInCode({ mobile, address, locale: 'ar' })));
    expect(both.filter((r) => r.ok)).toHaveLength(1);
    expect(both.filter((r) => !r.ok)).toEqual([expect.objectContaining({ reason: 'tooMany' })]);
  });

  /** Codes sent to a number hours ago, with wrong tries typed for each. */
  async function earlierCodes(mobile: string, codes: { hoursAgo: number; wrong: number }[]) {
    await db().signInCode.createMany({
      data: codes.map((c) => ({
        mobile,
        codeHash: 'x',
        attempts: c.wrong,
        createdAt: new Date(Date.now() - c.hoursAgo * 3_600_000),
        expiresAt: new Date(Date.now() - c.hoursAgo * 3_600_000 + 300_000),
      })),
    });
  }

  it('sends a number ten codes a day at most', async () => {
    const mobile = newMobile();
    await earlierCodes(mobile, Array.from({ length: SIGN_IN_CODE.perMobilePerDay }, (_, i) => ({ hoursAgo: 2 + i * 2, wrong: 0 })));
    // The oldest of the ten was sent 20 hours ago: a day old in 4 hours.
    expect(await requestSignInCode({ mobile, address: null, locale: 'ar' })).toEqual({ ok: false, reason: 'tooManyToday', hours: 4 });
  });

  it('after fifteen wrong codes in a day, sends the number no code and checks none of its codes', async () => {
    const mobile = newMobile();
    const sent = await requestSignInCode({ mobile, address: null, locale: 'ar' });
    if (!sent.ok) throw new Error('not sent');
    const code = codeIn(await lastText(mobile));
    const wrong = code === '000000' ? '111111' : '000000';
    await earlierCodes(mobile, [
      { hoursAgo: 20, wrong: 5 },
      { hoursAgo: 10, wrong: 5 },
      { hoursAgo: 2, wrong: 3 },
    ]);
    // Thirteen wrong today: this code has two tries left, not five.
    expect(await verifySignInCode(sent.codeId, wrong)).toEqual({ ok: false, reason: 'wrong', triesLeft: 1 });
    expect(await verifySignInCode(sent.codeId, wrong)).toEqual({ ok: false, reason: 'locked' });
    expect(await verifySignInCode(sent.codeId, code)).toEqual({ ok: false, reason: 'locked' });
    expect((await db().signInCode.findUniqueOrThrow({ where: { id: sent.codeId } })).attempts).toBe(2);
    // Without the five of 20 hours ago, ten are left: in 4 hours.
    expect(await requestSignInCode({ mobile, address: null, locale: 'ar' })).toEqual({ ok: false, reason: 'tooManyToday', hours: 4 });
  });

  it('stops codes to numbers that never signed in after 200 in an hour, and never to people who have', async () => {
    const known = await signIn(newMobile());
    await asOwner((c) => c.query("UPDATE sign_in_codes SET created_at = created_at - interval '2 minutes' WHERE mobile = $1", [known.mobile]));
    const flood = Array.from({ length: SIGN_IN_CODE.newNumbersPerHour }, () => newMobile());
    await db().signInCode.createMany({
      data: flood.map((mobile) => ({ mobile, codeHash: 'x', createdAt: new Date(Date.now() - 20 * 60_000), expiresAt: new Date(Date.now() - 15 * 60_000) })),
    });
    try {
      expect(await requestSignInCode({ mobile: newMobile(), address: null, locale: 'ar' })).toEqual({ ok: false, reason: 'busy' });
      expect(await requestSignInCode({ mobile: known.mobile, address: null, locale: 'ar' })).toMatchObject({ ok: true });
    } finally {
      await db().signInCode.deleteMany({ where: { mobile: { in: flood } } });
    }
  });
});

describe('accounts with an email address', () => {
  /** A live session of the account, signed in `minutesAgo`. */
  async function sessionOf(userId: string, minutesAgo = 0) {
    const created = await db().session.create({
      data: {
        userId,
        tokenHash: `test-${randomBytes(12).toString('hex')}`,
        createdAt: new Date(Date.now() - minutesAgo * 60_000),
        expiresAt: new Date(Date.now() + 24 * 60 * 60_000),
      },
    });
    return { id: created.id, userId, signedInAt: created.createdAt };
  }

  const live = async (id: string) => (await db().session.findUnique({ where: { id } })) !== null;

  it('makes an account with a password, keeps only its hash, and signs in with it', async () => {
    const account = await signUp('سالم');
    const user = await db().user.findUniqueOrThrow({ where: { id: account.userId } });
    expect(user).toMatchObject({ email: account.email, name: 'سالم', mobile: null, googleSub: null, emailVerifiedAt: null });
    expect(user.passwordHash).toMatch(/^scrypt\$15\$8\$3\$[\w-]+\$[\w-]+$/);
    expect(user.passwordHash).not.toContain(account.password);

    const address = newAddress();
    expect(await signInWithPassword({ email: account.email, password: account.password, address })).toEqual({ ok: true, userId: account.userId });
    expect(await signInWithPassword({ email: account.email, password: `${account.password}x`, address })).toEqual({ ok: false, reason: 'wrong' });
    // An address without an account gets the same answer as a wrong password.
    expect(await signInWithPassword({ email: newEmail(), password: account.password, address })).toEqual({ ok: false, reason: 'wrong' });
    // One address, one account.
    expect(await createPasswordAccount({ name: 'آخر', email: account.email, password: 'another password', address: newAddress() })).toEqual({
      ok: false,
      reason: 'emailTaken',
    });
  });

  it('reads a password the same whichever keyboard typed it', async () => {
    const email = newEmail();
    const made = await createPasswordAccount({ name: 'منيرة', email, password: 'cafe\u0301 au lait', address: newAddress() });
    if (!made.ok) throw new Error(made.reason);
    expect(await signInWithPassword({ email, password: 'caf\u00e9 au lait', address: newAddress() })).toEqual({ ok: true, userId: made.userId });
  });

  it('limits wrong passwords for an address; a right one forgets them', async () => {
    const account = await signUp();
    const address = newAddress();
    const wrong = () => signInWithPassword({ email: account.email, password: 'not the password', address });
    for (let i = 0; i < ACCOUNT_LIMITS.passwordPerEmail - 1; i++) expect(await wrong()).toEqual({ ok: false, reason: 'wrong' });
    expect(await signInWithPassword({ email: account.email, password: account.password, address })).toMatchObject({ ok: true });
    for (let i = 0; i < ACCOUNT_LIMITS.passwordPerEmail; i++) expect(await wrong()).toEqual({ ok: false, reason: 'wrong' });
    // Now even the right password waits.
    expect(await signInWithPassword({ email: account.email, password: account.password, address })).toEqual({
      ok: false,
      reason: 'tooMany',
      minutes: ACCOUNT_LIMITS.passwordPerEmailMinutes,
    });
  });

  it('counts tries sent at once before checking any of them', async () => {
    const account = await signUp();
    const address = newAddress();
    const tries = await Promise.all(
      Array.from({ length: ACCOUNT_LIMITS.passwordPerEmail + 2 }, () => signInWithPassword({ email: account.email, password: 'not the password', address })),
    );
    expect(tries.filter((r) => !r.ok && r.reason === 'wrong')).toHaveLength(ACCOUNT_LIMITS.passwordPerEmail);
    expect(tries.filter((r) => !r.ok && r.reason === 'tooMany')).toHaveLength(2);
  });

  it('limits wrong passwords from one network address, whichever addresses they try', async () => {
    const address = newAddress();
    await db().authAttempt.createMany({
      data: Array.from({ length: ACCOUNT_LIMITS.passwordPerAddressHour }, () => ({
        kind: 'password',
        emailHash: keyedHash('email', newEmail()),
        addressHash: keyedHash('address', address),
        createdAt: new Date(Date.now() - 30 * 60_000),
      })),
    });
    const account = await signUp();
    expect(await signInWithPassword({ email: account.email, password: account.password, address })).toEqual({ ok: false, reason: 'tooMany', minutes: 30 });
    // From elsewhere, the account signs in.
    expect(await signInWithPassword({ email: account.email, password: account.password, address: newAddress() })).toMatchObject({ ok: true });
  });

  it('limits new accounts from one network address, an address already taken counting too', async () => {
    const taken = await signUp();
    const address = newAddress();
    const make = (email: string) => createPasswordAccount({ name: 'زائر', email, password: 'a long password', address });
    for (let i = 0; i < ACCOUNT_LIMITS.signUpPerAddressHour - 1; i++) expect(await make(taken.email)).toEqual({ ok: false, reason: 'emailTaken' });
    expect(await make(newEmail())).toMatchObject({ ok: true });
    const refused = await make(newEmail());
    expect(refused).toMatchObject({ ok: false, reason: 'tooMany' });
    expect(!refused.ok && refused.reason === 'tooMany' && refused.minutes).toBeGreaterThanOrEqual(59);
  });

  it(`stops new accounts across Khayt after ${ACCOUNT_LIMITS.signUpPerHour} in an hour`, async () => {
    const flood = `flood-${randomBytes(8).toString('hex')}`;
    await db().authAttempt.createMany({
      data: Array.from({ length: ACCOUNT_LIMITS.signUpPerHour }, () => ({ kind: 'sign_up', addressHash: flood, createdAt: new Date(Date.now() - 30 * 60_000) })),
    });
    try {
      expect(await createPasswordAccount({ name: 'زائر', email: newEmail(), password: 'a long password', address: newAddress() })).toEqual({
        ok: false,
        reason: 'busy',
      });
    } finally {
      await db().authAttempt.deleteMany({ where: { addressHash: flood } });
    }
  });

  it('changes a password given the current one, and signs out every other browser', async () => {
    const account = await signUp();
    const here = await sessionOf(account.userId, 600);
    const phone = await sessionOf(account.userId);
    const change = (current: string) => changePassword(here, { current, next: 'a new long password', address: newAddress() });

    expect(await change('not the password')).toEqual({ ok: false, reason: 'wrong' });
    expect(await live(phone.id)).toBe(true);
    // Not a first password: an old sign-in is enough when the current password is given.
    expect(await change(account.password)).toEqual({ ok: true, signedOut: 1 });
    expect(await live(phone.id)).toBe(false);
    expect(await live(here.id)).toBe(true);
    expect(await signInWithPassword({ email: account.email, password: account.password, address: newAddress() })).toEqual({ ok: false, reason: 'wrong' });
    expect(await signInWithPassword({ email: account.email, password: 'a new long password', address: newAddress() })).toMatchObject({ ok: true });
  });

  it('gives an account made with Google its first password only after a recent sign-in', async () => {
    const email = newEmail();
    const google = await signInWithGoogle({ sub: `g-${randomBytes(8).toString('hex')}`, email, name: 'نورة' });
    if (!google.ok) throw new Error(google.reason);

    expect(await changePassword(await sessionOf(google.userId), { current: 'x', next: 'a new long password', address: null })).toEqual({
      ok: false,
      reason: 'noPassword',
    });
    expect(await choosePassword(await sessionOf(google.userId, FRESH_MINUTES + 1), 'a new long password')).toEqual({ ok: false, reason: 'notFresh' });
    expect(await choosePassword(await sessionOf(google.userId), 'a new long password')).toMatchObject({ ok: true });
    expect(await choosePassword(await sessionOf(google.userId), 'another long password')).toEqual({ ok: false, reason: 'hasPassword' });
    expect(await signInWithPassword({ email, password: 'a new long password', address: newAddress() })).toEqual({ ok: true, userId: google.userId });
  });

  it('adds an email address and a password to an account made with a number', async () => {
    const byNumber = await signIn(newMobile());
    const email = newEmail();
    expect(await addEmailAndPassword(await sessionOf(byNumber.userId, FRESH_MINUTES + 1), { email, password: 'a new long password' })).toEqual({
      ok: false,
      reason: 'notFresh',
    });
    const taken = await signUp();
    expect(await addEmailAndPassword(await sessionOf(byNumber.userId), { email: taken.email, password: 'a new long password' })).toEqual({
      ok: false,
      reason: 'emailTaken',
    });
    expect(await addEmailAndPassword(await sessionOf(byNumber.userId), { email, password: 'a new long password' })).toMatchObject({ ok: true });
    expect(await addEmailAndPassword(await sessionOf(byNumber.userId), { email: newEmail(), password: 'a new long password' })).toEqual({
      ok: false,
      reason: 'hasEmail',
    });
    expect(await signInWithPassword({ email, password: 'a new long password', address: newAddress() })).toEqual({ ok: true, userId: byNumber.userId });
    expect(await db().user.findUniqueOrThrow({ where: { id: byNumber.userId } })).toMatchObject({ mobile: byNumber.mobile, email });
  });

  it('signs in with Google: a new account with the address Google verified, found again by Google’s id', async () => {
    const sub = `g-${randomBytes(8).toString('hex')}`;
    const email = newEmail();
    const first = await signInWithGoogle({ sub, email, name: 'نورة' });
    expect(first).toMatchObject({ ok: true, created: true });
    if (!first.ok) return;
    const user = await db().user.findUniqueOrThrow({ where: { id: first.userId } });
    expect(user).toMatchObject({ email, name: 'نورة', googleSub: sub, passwordHash: null, mobile: null });
    expect(user.emailVerifiedAt).not.toBeNull();
    // Next time too, even after the person changed their address at Google.
    expect(await signInWithGoogle({ sub, email: newEmail(), name: null })).toEqual({ ok: true, userId: first.userId, created: false });
  });

  it('never lets Google take an account whose address isn’t confirmed (decisions 258 and 269)', async () => {
    const account = await signUp();
    expect(await signInWithGoogle({ sub: `g-${randomBytes(8).toString('hex')}`, email: account.email, name: null })).toEqual({ ok: false, reason: 'emailTaken' });
    expect((await db().user.findUniqueOrThrow({ where: { id: account.userId } })).googleSub).toBeNull();
  });

  it('sets a new password with a link Khayt’s team made: once, within the hour, signing out everywhere', async () => {
    const account = await signUp();
    const phone = await sessionOf(account.userId);
    expect(await resetLinkFor(newEmail())).toBeNull();
    const link = await resetLinkFor(account.email);
    if (!link) throw new Error('no link');
    expect(link.url).toMatch(/^https?:\/\/[^/]+\/password\/[\w-]{60,80}$/);
    expect(link.endsAt.getTime() - Date.now()).toBeGreaterThan((RESET_LINK_MINUTES - 1) * 60_000);
    const token = link.url.split('/').pop() ?? '';

    expect(await resetAccount(token)).toEqual({ userId: account.userId, email: account.email, hasPassword: true, emailed: false });
    expect(await resetAccount(token, new Date(Date.now() + (RESET_LINK_MINUTES + 1) * 60_000))).toBeNull();
    // One character of its signature changed.
    const changed = `${token.slice(0, 50)}${token[50] === 'A' ? 'B' : 'A'}${token.slice(51)}`;
    expect(await resetAccount(changed)).toBeNull();
    expect(await resetPassword(changed, 'a new long password')).toBeNull();

    expect(await resetPassword(token, 'a new long password')).toEqual({ userId: account.userId });
    expect(await live(phone.id)).toBe(false);
    // Spent: the password it was made for has changed.
    expect(await resetAccount(token)).toBeNull();
    expect(await resetPassword(token, 'another long password')).toBeNull();
    expect(await signInWithPassword({ email: account.email, password: 'a new long password', address: newAddress() })).toMatchObject({ ok: true });
  });

  it('lets a link set the first password of an account made by Khayt’s team, and forgets the address’s wrong tries', async () => {
    const email = newEmail();
    const made = await asOwner((c) =>
      c.query<{ id: string }>('INSERT INTO users (id, email, updated_at) VALUES (gen_random_uuid(), $1, now()) RETURNING id', [email]),
    );
    const userId = made.rows[0]?.id ?? '';
    const address = newAddress();
    for (let i = 0; i < ACCOUNT_LIMITS.passwordPerEmail; i++) {
      expect(await signInWithPassword({ email, password: 'a guess', address })).toEqual({ ok: false, reason: 'wrong' });
    }
    const link = await resetLinkFor(email);
    const token = link?.url.split('/').pop() ?? '';
    expect(await resetAccount(token)).toEqual({ userId, email, hasPassword: false, emailed: false });
    expect(await resetPassword(token, 'a new long password')).toEqual({ userId });
    expect(await signInWithPassword({ email, password: 'a new long password', address })).toEqual({ ok: true, userId });
  });

  it('gives an account made with a mobile number an address and a link: it opens again without texted codes', async () => {
    const { userId, mobile } = await signIn(newMobile());
    const email = newEmail();
    expect(await giveEmail(newMobile(), email)).toEqual({ ok: false, reason: 'none' });
    expect(await giveEmail(mobile, (await signUp()).email)).toEqual({ ok: false, reason: 'emailTaken' });

    const given = await giveEmail(mobile, email);
    if (!given.ok) throw new Error(given.reason);
    expect(await giveEmail(mobile, newEmail())).toEqual({ ok: false, reason: 'hasEmail' });
    expect(await resetPassword(given.url.split('/').pop() ?? '', 'a new long password')).toEqual({ userId });
    expect(await signInWithPassword({ email, password: 'a new long password', address: newAddress() })).toEqual({ ok: true, userId });
    expect((await db().user.findUniqueOrThrow({ where: { id: userId } })).mobile).toBe(mobile);
  });
});

describe('sign-up', () => {
  it('creates a shop with a first branch and the person as its joined owner', async () => {
    const owner = await signIn(newMobile());
    const tenantId = await newShop(owner, 'خياط النخبة');

    const memberships = await listMemberships(owner);
    expect(memberships).toEqual([
      {
        tenantId,
        staffId: expect.any(String),
        role: 'owner',
        mobile: owner.mobile,
        shopNameAr: 'خياط النخبة',
        shopNameEn: 'Test shop',
        isDemo: false,
        paused: false,
        locked: false,
      },
    ]);
    const viewer = await viewerOf(owner, tenantId);
    const branches = await listBranches(viewer);
    expect(branches).toMatchObject([{ nameAr: 'الفرع الرئيسي', nameEn: 'Main branch', kind: 'showroom', active: true, people: 1 }]);
    const audit = await withTenant(tenantId, (tx) => tx.auditLog.findMany({ select: { action: true } }));
    expect(audit.map((a) => a.action)).toEqual(['shop.created']);
  });

  it('keeps the number typed at sign-up as the owner’s contact in the shop, never as their account’s, and sends nothing to it (decision 376)', async () => {
    const owner = await signUp('سالم');
    const typed = newMobile();
    const tenantId = await newShop(owner, 'خياط سالم', typed);
    const viewer = await viewerOf(owner, tenantId);
    expect(await listMemberships(owner)).toMatchObject([{ tenantId, role: 'owner', mobile: typed }]);
    expect(await listTeam(viewer)).toMatchObject([
      { id: viewer.staffId, nameAr: 'المالك', mobile: typed, role: 'owner', access: 'joined', account: { email: owner.email, mobile: null } },
    ]);
    expect(await db().devOutboxMessage.count({ where: { to: typed } })).toBe(0);

    // Nobody checked it, so it opens nothing: whoever holds that phone and signs in with it has an account of their own, without this shop.
    const holder = await signIn(typed);
    expect(holder.userId).not.toBe(owner.userId);
    expect(await listMemberships(holder)).toEqual([]);
    // Nor is it refused because another shop's owner typed it: that would say whose it is.
    const other = await signUp('فهد');
    expect(await listMemberships(other)).toEqual([]);
    const second = await newShop(other, 'خياط فهد', typed);
    expect(await listMemberships(other)).toMatchObject([{ tenantId: second, mobile: typed }]);
  });

  it('creates one shop at a time per person: two at once can’t pass the limit', async () => {
    const owner = await signIn(newMobile());
    for (let i = 0; i < MAX_SHOPS_PER_PERSON - 1; i++) await newShop(owner, `محل ${i}`);
    const both = await Promise.all([1, 2].map((n) => createShop(owner, { shopNameAr: `محل أخير ${n}`, shopNameEn: null, ownerNameAr: 'المالك', ownerMobile: owner.mobile })));
    await dropShops(both.flatMap((r) => (r.ok ? [r.tenantId] : [])));
    expect(both.filter((r) => r.ok)).toHaveLength(1);
    expect(both.filter((r) => !r.ok)).toEqual([{ ok: false, reason: 'tooManyShops' }]);
  });

  it('makes shops for many people at the same moment, each on one database connection', async () => {
    const owners = await Promise.all(Array.from({ length: 40 }, () => signIn(newMobile())));
    const made = await Promise.all(
      owners.map((owner, n) => createShop(owner, { shopNameAr: `محل الزحام ${n}`, shopNameEn: null, ownerNameAr: 'المالك', ownerMobile: owner.mobile })),
    );
    await dropShops(made.flatMap((r) => (r.ok ? [r.tenantId] : [])));
    expect(made.filter((r) => r.ok)).toHaveLength(owners.length);
  });

  it('refuses a web address in a shop’s name, which goes into text messages', async () => {
    const owner = await signIn(newMobile());
    const named = (shopNameAr: string, shopNameEn: string | null) => createShop(owner, { shopNameAr, shopNameEn, ownerNameAr: 'المالك', ownerMobile: owner.mobile });
    expect(await named('خياط النور www.example.com', null)).toEqual({ ok: false, reason: 'webAddress', field: 'nameAr' });
    expect(await named('خياط النور', 'Noor tailors.example')).toEqual({ ok: false, reason: 'webAddress', field: 'nameEn' });
    const viewer = await viewerOf(owner, await newShop(owner, 'خياط النور'));
    const profile = { nameAr: 'خياط النور', crNumber: null, vatNumber: null, noVat: false };
    expect(await updateShopProfile(viewer, { ...profile, nameEn: 'Visit https://x.co' })).toEqual({ ok: false, reason: 'webAddress', field: 'nameEn' });
    expect((await getShopProfile(viewer)).nameEn).toBe('Test shop');
    expect(await updateShopProfile(viewer, { ...profile, nameEn: 'Al Noor Tailoring Co.' })).toEqual({ ok: true });
  });

  it(`stops at ${MAX_SHOPS_PER_PERSON} shops per person`, async () => {
    const owner = await signIn(newMobile());
    for (let i = 0; i < MAX_SHOPS_PER_PERSON; i++) await newShop(owner, `محل ${i}`);
    expect(await createShop(owner, { shopNameAr: 'محل زائد', shopNameEn: null, ownerNameAr: 'المالك', ownerMobile: owner.mobile })).toEqual({
      ok: false,
      reason: 'tooManyShops',
    });
  });
});

describe('team and invitations', () => {
  const person = (over: Partial<StaffInput> & { branchId: string }): StaffInput => ({
    nameAr: 'ليلى',
    nameEn: null,
    mobile: null,
    role: 'reception',
    dailyCapacity: null,
    active: true,
    ...over,
  });

  const tokenOf = (url: string) => url.split('/').pop() ?? '';

  /** Makes a person's invitation link, as the owner does on the team page, and returns its token. */
  async function linkFor(viewer: Viewer, staffId: string): Promise<string> {
    const made = await inviteStaff(viewer, staffId);
    if (!made.ok) throw new Error(made.reason);
    return tokenOf(made.url);
  }

  it('invites a person with a link that works once, for 7 days, keeping only its hash', async () => {
    const owner = await signIn(newMobile());
    const tenantId = await newShop(owner, 'محل الدعوات');
    const viewer = await viewerOf(owner, tenantId);
    const added = await saveStaff(viewer, null, person({ branchId: viewer.branchId }));
    if (!added.ok) throw new Error(added.reason);
    expect((await listTeam(viewer)).find((p) => p.id === added.id)).toMatchObject({ access: 'none', inviteEndsAt: null, account: null });

    const made = await inviteStaff(viewer, added.id);
    if (!made.ok) throw new Error(made.reason);
    expect(made.url).toMatch(/^https?:\/\/[^/]+\/join\/[\w-]{43}$/);
    expect(made.endsAt.getTime() - Date.now()).toBeGreaterThan((INVITE_DAYS * 24 * 60 - 1) * 60_000);
    const token = tokenOf(made.url);
    const row = await withTenant(tenantId, (tx) => tx.staff.findUniqueOrThrow({ where: { id: added.id }, select: { inviteTokenHash: true } }));
    expect(row.inviteTokenHash).toBe(tokenHash(token));
    expect((await listTeam(viewer)).find((p) => p.id === added.id)).toMatchObject({ access: 'invited', inviteEndsAt: made.endsAt });
    expect(await invitationByToken(token)).toEqual({
      tenantId,
      staffId: added.id,
      role: 'reception',
      nameAr: 'ليلى',
      nameEn: null,
      shopNameAr: 'محل الدعوات',
      shopNameEn: 'Test shop',
    });

    const staff = await signUp('ليلى');
    expect(await listMemberships(staff)).toEqual([]);
    expect(await joinWithInvitation(token, staff.userId)).toEqual({ ok: true, tenantId });
    expect(await listMemberships(staff)).toMatchObject([{ tenantId, staffId: added.id, role: 'reception' }]);
    expect((await listTeam(viewer)).find((p) => p.id === added.id)).toMatchObject({
      access: 'joined',
      inviteEndsAt: null,
      account: { email: staff.email, mobile: null },
    });

    // Spent: nobody else can use it.
    expect(await invitationByToken(token)).toBeNull();
    const stranger = await signUp();
    expect(await joinWithInvitation(token, stranger.userId)).toEqual({ ok: false, reason: 'invalid' });
    expect(await listMemberships(stranger)).toEqual([]);
    expect(await inviteStaff(viewer, added.id)).toEqual({ ok: false, reason: 'alreadyJoined' });
    const audit = await withTenant(tenantId, (tx) => tx.auditLog.findMany({ where: { entityId: added.id }, select: { action: true } }));
    expect(audit.map((a) => a.action).sort()).toEqual(['staff.created', 'staff.invited', 'staff.joined']);
  });

  it('replaces a person’s earlier link with a new one, and ends a link after 7 days', async () => {
    const owner = await signIn(newMobile());
    const tenantId = await newShop(owner);
    const viewer = await viewerOf(owner, tenantId);
    const added = await saveStaff(viewer, null, person({ branchId: viewer.branchId }));
    if (!added.ok) throw new Error(added.reason);
    const first = await linkFor(viewer, added.id);
    const second = await linkFor(viewer, added.id);
    expect(await invitationByToken(first)).toBeNull();
    expect(await invitationByToken(second)).toMatchObject({ staffId: added.id });

    await asOwner((c) =>
      c.query(`UPDATE staff SET invited_at = now() - make_interval(days => $2) - interval '1 minute' WHERE id = $1`, [added.id, INVITE_DAYS]),
    );
    expect(await invitationByToken(second)).toBeNull();
    const late = await signUp();
    expect(await joinWithInvitation(second, late.userId)).toEqual({ ok: false, reason: 'invalid' });
    expect((await listTeam(viewer)).find((p) => p.id === added.id)?.access).toBe('none');
  });

  it('ends a link when the person leaves the team or the owner cancels it, and opens nothing with a made-up one', async () => {
    const owner = await signIn(newMobile());
    const tenantId = await newShop(owner);
    const viewer = await viewerOf(owner, tenantId);
    const leila = person({ branchId: viewer.branchId });
    const added = await saveStaff(viewer, null, leila);
    if (!added.ok) throw new Error(added.reason);

    const beforeLeaving = await linkFor(viewer, added.id);
    expect(await saveStaff(viewer, added.id, { ...leila, active: false })).toEqual({ ok: true, id: added.id });
    expect(await invitationByToken(beforeLeaving)).toBeNull();
    expect(await inviteStaff(viewer, added.id)).toEqual({ ok: false, reason: 'inactive' });

    expect(await saveStaff(viewer, added.id, leila)).toEqual({ ok: true, id: added.id });
    const cancelled = await linkFor(viewer, added.id);
    expect(await removeAccess(viewer, added.id)).toEqual({ ok: true });
    expect(await invitationByToken(cancelled)).toBeNull();
    expect((await listTeam(viewer)).find((p) => p.id === added.id)?.access).toBe('none');

    for (const madeUp of ['', 'short', 'x'.repeat(43), randomBytes(32).toString('base64url'), `${'a'.repeat(42)}/`]) {
      expect(await invitationByToken(madeUp), madeUp).toBeNull();
    }
    expect(await joinWithInvitation(randomBytes(32).toString('base64url'), owner.userId)).toEqual({ ok: false, reason: 'invalid' });
  });

  it('joins an account to one place per shop, and keeps it joined when the person’s number changes (decision 257)', async () => {
    const owner = await signIn(newMobile());
    const tenantId = await newShop(owner);
    const viewer = await viewerOf(owner, tenantId);
    const leila = person({ branchId: viewer.branchId, mobile: newMobile() });
    const first = await saveStaff(viewer, null, leila);
    const second = await saveStaff(viewer, null, person({ branchId: viewer.branchId, nameAr: 'هند' }));
    if (!first.ok || !second.ok) throw new Error('not saved');
    const staff = await signUp();
    expect(await joinWithInvitation(await linkFor(viewer, first.id), staff.userId)).toEqual({ ok: true, tenantId });

    // The same account can't take a second place in the shop, nor can the owner, who has one.
    const secondLink = await linkFor(viewer, second.id);
    expect(await joinWithInvitation(secondLink, staff.userId)).toEqual({ ok: false, reason: 'alreadyMember' });
    expect(await joinWithInvitation(secondLink, owner.userId)).toEqual({ ok: false, reason: 'alreadyMember' });
    expect(await invitationByToken(secondLink)).toMatchObject({ staffId: second.id });

    expect(await saveStaff(viewer, first.id, { ...leila, mobile: newMobile() })).toEqual({ ok: true, id: first.id });
    expect((await listTeam(viewer)).find((p) => p.id === first.id)?.access).toBe('joined');
    expect(await listMemberships(staff)).toMatchObject([{ tenantId, staffId: first.id }]);

    expect(await removeAccess(viewer, first.id)).toEqual({ ok: true });
    expect(await listMemberships(staff)).toEqual([]);
  });

  it('makes 30 invitation links a day per shop at most', async () => {
    const owner = await signIn(newMobile());
    const tenantId = await newShop(owner);
    const viewer = await viewerOf(owner, tenantId);
    const added = await saveStaff(viewer, null, person({ branchId: viewer.branchId }));
    if (!added.ok) throw new Error(added.reason);
    for (let i = 0; i < 30; i++) expect(await inviteStaff(viewer, added.id)).toMatchObject({ ok: true });
    expect(await inviteStaff(viewer, added.id)).toEqual({ ok: false, reason: 'dailyLimit' });
  });

  it('keeps an active owner who signs in', async () => {
    const owner = await signIn(newMobile());
    const tenantId = await newShop(owner);
    const viewer = await viewerOf(owner, tenantId);
    const self = person({ branchId: viewer.branchId, nameAr: 'المالك', mobile: owner.mobile, role: 'owner' });

    expect(await saveStaff(viewer, viewer.staffId, { ...self, role: 'reception' })).toEqual({ ok: false, reason: 'keepOwner' });
    expect(await saveStaff(viewer, viewer.staffId, { ...self, active: false })).toEqual({ ok: false, reason: 'keepOwner' });
    expect(await removeAccess(viewer, viewer.staffId)).toEqual({ ok: false, reason: 'keepOwner' });
    // A new number is the person's contact only: the owner stays signed in to the shop.
    expect(await saveStaff(viewer, viewer.staffId, { ...self, mobile: newMobile() })).toEqual({ ok: true, id: viewer.staffId });
    expect(await listMemberships(owner)).toMatchObject([{ tenantId, role: 'owner' }]);
    // An unchanged save is fine.
    expect(await saveStaff(viewer, viewer.staffId, self)).toEqual({ ok: true, id: viewer.staffId });
  });

  it('keeps an owner when two owners take away each other’s role at once', async () => {
    const first = await signIn(newMobile());
    const tenantId = await newShop(first);
    const firstView = await viewerOf(first, tenantId);
    const second = await signUp();
    const partner = person({ branchId: firstView.branchId, nameAr: 'الشريك', role: 'owner' });
    const added = await saveStaff(firstView, null, partner);
    if (!added.ok) throw new Error(added.reason);
    expect(await joinWithInvitation(await linkFor(firstView, added.id), second.userId)).toEqual({ ok: true, tenantId });
    const secondView = await viewerOf(second, tenantId);

    const both = await Promise.all([
      saveStaff(firstView, added.id, { ...partner, role: 'reception' }),
      saveStaff(secondView, firstView.staffId, person({ branchId: firstView.branchId, nameAr: 'المالك', mobile: first.mobile, role: 'reception' })),
    ]);
    expect(both.filter((r) => r.ok)).toHaveLength(1);
    expect(both.filter((r) => !r.ok)).toEqual([{ ok: false, reason: 'keepOwner' }]);
    expect((await listTeam(firstView)).filter((p) => p.role === 'owner')).toHaveLength(1);
  });

  it('refuses a number already on the team, and keeps capacity for workshop roles only', async () => {
    const owner = await signIn(newMobile());
    const tenantId = await newShop(owner);
    const viewer = await viewerOf(owner, tenantId);
    const mobile = newMobile();

    const desk = await saveStaff(viewer, null, person({ branchId: viewer.branchId, mobile, dailyCapacity: 9 }));
    expect(await saveStaff(viewer, null, person({ branchId: viewer.branchId, mobile }))).toEqual({ ok: false, reason: 'mobileTaken' });
    const tailor = await saveStaff(viewer, null, person({ branchId: viewer.branchId, role: 'tailor', dailyCapacity: 4 }));

    const team = await listTeam(viewer);
    expect(team.find((p) => desk.ok && p.id === desk.id)?.dailyCapacity).toBeNull();
    expect(team.find((p) => tailor.ok && p.id === tailor.id)?.dailyCapacity).toBe(4);
  });

  it('leaves shop setup to the owner, whatever the page showed', async () => {
    const owner = await signIn(newMobile());
    const tenantId = await newShop(owner);
    const ownerView = await viewerOf(owner, tenantId);
    const desk = await saveStaff(ownerView, null, person({ branchId: ownerView.branchId }));
    if (!desk.ok) throw new Error(desk.reason);
    const deskAccount = await signUp();
    await joinWithInvitation(await linkFor(ownerView, desk.id), deskAccount.userId);
    const deskView = await viewerOf(deskAccount, tenantId);

    await expect(listTeam(deskView)).rejects.toThrow(PermissionError);
    await expect(saveStaff(deskView, null, person({ branchId: deskView.branchId, role: 'owner' }))).rejects.toThrow(PermissionError);
    await expect(inviteStaff(deskView, desk.id)).rejects.toThrow(PermissionError);
    await expect(removeAccess(deskView, ownerView.staffId)).rejects.toThrow(PermissionError);
    await expect(
      saveBranch(deskView, null, { nameAr: 'فرع', nameEn: null, kind: 'showroom', phone: null, address: null, active: true }),
    ).rejects.toThrow(PermissionError);
    await expect(updateShopProfile(deskView, { nameAr: 'x', nameEn: null, crNumber: null, vatNumber: null, noVat: false })).rejects.toThrow(
      PermissionError,
    );
  });

  it('works only inside the viewer’s own shop', async () => {
    const a = await signIn(newMobile());
    const shopA = await newShop(a, 'محل أ');
    const b = await signIn(newMobile());
    const shopB = await newShop(b, 'محل ب');
    const viewerA = await viewerOf(a, shopA);
    const viewerB = await viewerOf(b, shopB);

    expect(await inviteStaff(viewerA, viewerB.staffId)).toEqual({ ok: false, reason: 'notFound' });
    expect(await removeAccess(viewerA, viewerB.staffId)).toEqual({ ok: false, reason: 'notFound' });
    expect(await saveStaff(viewerA, viewerB.staffId, person({ branchId: viewerA.branchId }))).toEqual({ ok: false, reason: 'notFound' });
    expect(await saveStaff(viewerA, null, person({ branchId: viewerB.branchId }))).toEqual({ ok: false, reason: 'branchInactive' });
    expect((await listTeam(viewerA)).map((p) => p.id)).toEqual([viewerA.staffId]);
  });
});

describe('branches and shop details', () => {
  const branch = { nameAr: 'الورشة', nameEn: 'Workshop', kind: 'workshop' as const, phone: null, address: null, active: true };

  it('adds and closes branches, never one where people still work', async () => {
    const owner = await signIn(newMobile());
    const tenantId = await newShop(owner);
    const viewer = await viewerOf(owner, tenantId);

    const added = await saveBranch(viewer, null, branch);
    if (!added.ok) throw new Error(added.reason);
    expect(await saveBranch(viewer, viewer.branchId, { ...branch, nameAr: 'الفرع الرئيسي', kind: 'showroom', active: false })).toEqual({
      ok: false,
      reason: 'hasPeople',
      people: 1,
    });
    expect(await saveBranch(viewer, added.id, { ...branch, active: false })).toEqual({ ok: true, id: added.id });
    expect((await listBranches(viewer)).map((b) => [b.nameAr, b.active])).toEqual([
      ['الفرع الرئيسي', true],
      ['الورشة', false],
    ]);
    // Nobody can be placed in a closed branch.
    expect(await saveStaff(viewer, null, { nameAr: 'خياط', nameEn: null, mobile: null, role: 'tailor', branchId: added.id, dailyCapacity: 3, active: true })).toEqual({
      ok: false,
      reason: 'branchInactive',
    });
  });

  it('keeps one open branch even if the data says nobody works anywhere', async () => {
    const owner = await signIn(newMobile());
    const tenantId = await newShop(owner);
    const viewer = await viewerOf(owner, tenantId);
    await asOwner((c) => c.query('UPDATE staff SET active = false WHERE tenant_id = $1', [tenantId]));
    expect(await saveBranch(viewer, viewer.branchId, { ...branch, active: false })).toEqual({ ok: false, reason: 'lastBranch' });
  });

  it('saves the shop details and tracks the first steps', async () => {
    const owner = await signIn(newMobile());
    const tenantId = await newShop(owner);
    const viewer = await viewerOf(owner, tenantId);
    expect(await setupProgress(viewer)).toEqual({ profileDone: false, pricesDone: false, addressesDone: false, branches: 1, people: 1, joined: 1, workshopDone: false, orderDone: false, hidden: false });

    // A new shop has no thobe price until the owner sets one.
    expect(await saveGarments(viewer, { thobe: { price: '250', workDays: '6' }, kid_thobe: { price: '', workDays: '' } })).toEqual({ ok: true, changed: true });
    expect((await setupProgress(viewer)).pricesDone).toBe(true);

    const profile = { nameAr: 'محل الاختبار', nameEn: 'Test shop', crNumber: '1010123456' };
    // It says whether it is registered for VAT: with its number, or that it isn't; never both.
    await updateShopProfile(viewer, { ...profile, vatNumber: null, noVat: false });
    expect((await setupProgress(viewer)).profileDone).toBe(false);
    expect(await updateShopProfile(viewer, { ...profile, vatNumber: '300000000000003', noVat: true })).toEqual({ ok: false, reason: 'vatBoth' });
    await updateShopProfile(viewer, { ...profile, vatNumber: null, noVat: true });
    // Not registered, it issues no tax invoice: no showroom needs an address for them.
    expect(await setupProgress(viewer)).toMatchObject({ profileDone: true, addressesDone: null });
    await updateShopProfile(viewer, { ...profile, vatNumber: '300000000000003', noVat: false });
    expect(await getShopProfile(viewer)).toMatchObject({ crNumber: '1010123456', vatNumber: '300000000000003' });
    expect((await setupProgress(viewer)).profileDone).toBe(true);
    // Its showroom's address, which its invoices print; a workshop needs none.
    const workshop = await saveBranch(viewer, null, branch);
    if (!workshop.ok) throw new Error(workshop.reason);
    expect((await setupProgress(viewer)).addressesDone).toBe(false);
    expect(await saveBranch(viewer, viewer.branchId, { ...branch, nameAr: 'الفرع الرئيسي', kind: 'showroom', address: 'حي العليا، الرياض' })).toEqual({ ok: true, id: viewer.branchId });
    expect((await setupProgress(viewer)).addressesDone).toBe(true);
    await hideChecklist(viewer);
    expect((await setupProgress(viewer)).hidden).toBe(true);
    // The first of the changes above.
    const log = await withTenant(tenantId, (tx) => tx.auditLog.findFirstOrThrow({ where: { action: 'shop.updated' }, orderBy: [{ at: 'asc' }, { id: 'asc' }] }));
    expect(log.before).toMatchObject({ crNumber: null });
    expect(log.after).toMatchObject({ crNumber: '1010123456', vatNumber: null, noVat: false });
  });
});

describe('signed in elsewhere', () => {
  it('counts the account’s other live sessions and signs them out, this one staying, nobody else’s touched', async () => {
    const day = 24 * 60 * 60_000;
    const mine = await signIn(newMobile());
    const someoneElse = await signIn(newMobile());
    const session = (userId: string, name: string, expiresAt: Date) => db().session.create({ data: { userId, tokenHash: `${name}-${userId}`, expiresAt } });
    const here = await session(mine.userId, 'here', new Date(Date.now() + day));
    const phone = await session(mine.userId, 'phone', new Date(Date.now() + day));
    await session(mine.userId, 'ended', new Date(Date.now() - 1000));
    const theirs = await session(someoneElse.userId, 'theirs', new Date(Date.now() + day));

    const current = { id: here.id, userId: mine.userId };
    expect(await otherSessionCount(current)).toBe(1);
    expect(await endOtherSessions(current)).toBe(2);
    expect(await db().session.findUnique({ where: { id: phone.id } })).toBeNull();
    expect(await db().session.findUnique({ where: { id: here.id } })).not.toBeNull();
    expect(await db().session.findUnique({ where: { id: theirs.id } })).not.toBeNull();
    expect(await otherSessionCount(current)).toBe(0);
  });
});

describe('nightly clean-up', () => {
  it('deletes old codes, ended sessions, old outbox messages and day-old tries, and keeps the rest', async () => {
    const mobile = newMobile();
    const account = await signIn(mobile);
    const day = 24 * 60 * 60_000;
    const old = await db().signInCode.create({
      data: { mobile, codeHash: 'x', createdAt: new Date(Date.now() - 2 * day), expiresAt: new Date(Date.now() - 2 * day) },
    });
    const ended = await db().session.create({
      data: { userId: account.userId, tokenHash: `ended-${mobile}`, expiresAt: new Date(Date.now() - 1000) },
    });
    const live = await db().session.create({
      data: { userId: account.userId, tokenHash: `live-${mobile}`, expiresAt: new Date(Date.now() + day) },
    });
    const oldText = await db().devOutboxMessage.create({ data: { to: mobile, body: 'old', createdAt: new Date(Date.now() - 8 * day) } });
    const marker = `clean-up-${randomBytes(8).toString('hex')}`;
    const oldTry = await db().authAttempt.create({ data: { kind: 'password', emailHash: marker, createdAt: new Date(Date.now() - day - 60_000) } });
    const newTry = await db().authAttempt.create({ data: { kind: 'password', emailHash: marker, createdAt: new Date(Date.now() - 60_000) } });

    const deleted = await deleteExpiredAuthData();
    expect(deleted.codes).toBeGreaterThanOrEqual(1);
    expect(deleted.attempts).toBeGreaterThanOrEqual(1);
    expect(await db().authAttempt.findUnique({ where: { id: oldTry.id } })).toBeNull();
    expect(await db().authAttempt.findUnique({ where: { id: newTry.id } })).not.toBeNull();
    await db().authAttempt.delete({ where: { id: newTry.id } });
    expect(await db().signInCode.findUnique({ where: { id: old.id } })).toBeNull();
    expect(await db().session.findUnique({ where: { id: ended.id } })).toBeNull();
    expect(await db().session.findUnique({ where: { id: live.id } })).not.toBeNull();
    expect(await db().devOutboxMessage.findUnique({ where: { id: oldText.id } })).toBeNull();
    expect(await db().devOutboxMessage.count({ where: { to: mobile } })).toBeGreaterThanOrEqual(1);
  });
});
