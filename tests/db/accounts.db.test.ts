/**
 * Accounts and shop setup through the server services, on the app's database role:
 * sign-in codes and their limits, sign-up, invitations, the owner rule, branches and the
 * nightly clean-up. Text messages go to the development outbox, where the tests read them.
 */
import { randomInt } from 'node:crypto';
import { afterAll, describe, expect, it } from 'vitest';
import { MAX_SHOPS_PER_PERSON } from '@/domain/shop';
import { SIGN_IN_CODE } from '@/domain/signin';
import { deleteExpiredAuthData } from '@/server/auth/cleanup';
import { requestSignInCode, pendingCodeMobile, verifySignInCode } from '@/server/auth/codes';
import { keyedHash } from '@/server/auth/crypto';
import { acceptInvitation, declineInvitation, listMemberships } from '@/server/auth/memberships';
import { listBranches, saveBranch } from '@/server/branches';
import { db } from '@/server/db';
import { createShop, getShopProfile, hideChecklist, setupProgress, updateShopProfile } from '@/server/shops';
import { inviteStaff, listTeam, removeAccess, saveStaff, type StaffInput } from '@/server/team';
import { withTenant } from '@/server/tenant';
import { PermissionError, type Viewer } from '@/server/viewer';
import { asOwner, dropShops } from './helpers';

const mobiles: string[] = [];
const tenants: string[] = [];

function newMobile(): string {
  const mobile = `+9665${String(randomInt(10_000_000, 99_999_999))}`;
  mobiles.push(mobile);
  return mobile;
}

async function lastText(to: string): Promise<string> {
  const row = await db().devOutboxMessage.findFirst({ where: { to }, orderBy: { createdAt: 'desc' } });
  if (!row) throw new Error(`No text message to ${to}`);
  return row.body;
}

const codeIn = (text: string) => /\b(\d{6})\b/.exec(text)?.[1] ?? '';

/** Signs a number in through the real code flow and returns the account. */
async function signIn(mobile: string) {
  const sent = await requestSignInCode({ mobile, address: null, locale: 'ar' });
  if (!sent.ok) throw new Error('code not sent');
  const verified = await verifySignInCode(sent.codeId, codeIn(await lastText(mobile)));
  if (!verified.ok) throw new Error(`sign-in failed: ${verified.reason}`);
  return { userId: verified.userId, mobile };
}

/** The viewer the app would build for this person in this shop (normally from the session). */
async function viewerOf(account: { userId: string; mobile: string }, tenantId: string): Promise<Viewer> {
  const seat = await withTenant(tenantId, (tx) =>
    tx.staff.findFirstOrThrow({
      where: { userId: account.userId, active: true },
      include: { tenant: { select: { nameAr: true, nameEn: true, isDemo: true } } },
    }),
  );
  return {
    userId: account.userId,
    sessionId: 'test',
    mobile: account.mobile,
    tenantId,
    staffId: seat.id,
    role: seat.role,
    branchId: seat.branchId,
    nameAr: seat.nameAr,
    nameEn: seat.nameEn,
    shopNameAr: seat.tenant.nameAr,
    shopNameEn: seat.tenant.nameEn,
    isDemo: seat.tenant.isDemo,
  };
}

async function newShop(account: { userId: string; mobile: string }, name = 'محل الاختبار') {
  const created = await createShop(account, { shopNameAr: name, shopNameEn: 'Test shop', ownerNameAr: 'المالك' });
  if (!created.ok) throw new Error(created.reason);
  tenants.push(created.tenantId);
  return created.tenantId;
}

/** Moves a code's creation time back, as if it had been sent earlier. */
async function age(codeId: string, seconds: number) {
  await asOwner((c) =>
    c.query(`UPDATE sign_in_codes SET created_at = created_at - make_interval(secs => $2) WHERE id = $1`, [codeId, seconds]),
  );
}

afterAll(async () => {
  await dropShops(tenants);
  await asOwner(async (c) => {
    await c.query('DELETE FROM users WHERE mobile = ANY($1)', [mobiles]);
    await c.query('DELETE FROM sign_in_codes WHERE mobile = ANY($1)', [mobiles]);
    await c.query('DELETE FROM dev_outbox WHERE to_number = ANY($1)', [mobiles]);
  });
});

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
});

describe('sign-up', () => {
  it('creates a shop with a first branch and the person as its joined owner', async () => {
    const owner = await signIn(newMobile());
    const tenantId = await newShop(owner, 'خياط النخبة');

    const memberships = await listMemberships(owner);
    expect(memberships).toEqual([
      { tenantId, staffId: expect.any(String), role: 'owner', status: 'member', shopNameAr: 'خياط النخبة', shopNameEn: 'Test shop', isDemo: false },
    ]);
    const viewer = await viewerOf(owner, tenantId);
    const branches = await listBranches(viewer);
    expect(branches).toMatchObject([{ nameAr: 'الفرع الرئيسي', nameEn: 'Main branch', kind: 'showroom', active: true, people: 1 }]);
    const audit = await withTenant(tenantId, (tx) => tx.auditLog.findMany({ select: { action: true } }));
    expect(audit.map((a) => a.action)).toEqual(['shop.created']);
  });

  it(`stops at ${MAX_SHOPS_PER_PERSON} shops per person`, async () => {
    const owner = await signIn(newMobile());
    for (let i = 0; i < MAX_SHOPS_PER_PERSON; i++) await newShop(owner, `محل ${i}`);
    expect(await createShop(owner, { shopNameAr: 'محل زائد', shopNameEn: null, ownerNameAr: 'المالك' })).toEqual({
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

  it('invites a person by text message; only that number can join', async () => {
    const owner = await signIn(newMobile());
    const tenantId = await newShop(owner, 'محل الدعوات');
    const viewer = await viewerOf(owner, tenantId);
    const staffMobile = newMobile();

    const added = await saveStaff(viewer, null, person({ branchId: viewer.branchId, mobile: staffMobile }));
    if (!added.ok) throw new Error(added.reason);
    expect((await listTeam(viewer)).find((p) => p.id === added.id)?.access).toBe('none');

    expect(await inviteStaff(viewer, added.id)).toEqual({ ok: true, mobile: staffMobile });
    const text = await lastText(staffMobile);
    expect(text).toContain('محل الدعوات');
    expect(text).toContain('/sign-in');
    expect(text).toContain('Test shop added you');
    expect((await listTeam(viewer)).find((p) => p.id === added.id)?.access).toBe('invited');
    expect(await inviteStaff(viewer, added.id)).toMatchObject({ ok: false, reason: 'tooSoon' });

    // Another number can't take the invitation.
    const stranger = await signIn(newMobile());
    expect(await listMemberships(stranger)).toEqual([]);
    expect(await acceptInvitation(stranger, tenantId, added.id)).toBe(false);

    const staff = await signIn(staffMobile);
    expect(await listMemberships(staff)).toMatchObject([{ tenantId, staffId: added.id, role: 'reception', status: 'invited' }]);
    expect(await acceptInvitation(staff, tenantId, added.id)).toBe(true);
    expect(await listMemberships(staff)).toMatchObject([{ tenantId, status: 'member' }]);
    expect((await listTeam(viewer)).find((p) => p.id === added.id)?.access).toBe('joined');
    expect(await inviteStaff(viewer, added.id)).toEqual({ ok: false, reason: 'alreadyJoined' });

    // Changing the number disconnects the account; the new number must be invited.
    const changed = await saveStaff(viewer, added.id, person({ branchId: viewer.branchId, mobile: newMobile() }));
    expect(changed.ok).toBe(true);
    expect((await listTeam(viewer)).find((p) => p.id === added.id)?.access).toBe('none');
    expect(await listMemberships(staff)).toEqual([]);
  });

  it('lets a person decline, and the owner remove access', async () => {
    const owner = await signIn(newMobile());
    const tenantId = await newShop(owner);
    const viewer = await viewerOf(owner, tenantId);
    const staffMobile = newMobile();
    const added = await saveStaff(viewer, null, person({ branchId: viewer.branchId, mobile: staffMobile }));
    if (!added.ok) throw new Error(added.reason);
    const staff = await signIn(staffMobile);

    await inviteStaff(viewer, added.id);
    expect(await declineInvitation(staff, tenantId, added.id)).toBe(true);
    expect(await listMemberships(staff)).toEqual([]);

    await asOwner((c) => c.query(`UPDATE staff SET invited_at = now() - interval '1 hour' WHERE id = $1`, [added.id]));
    await inviteStaff(viewer, added.id);
    expect(await acceptInvitation(staff, tenantId, added.id)).toBe(true);
    expect(await removeAccess(viewer, added.id)).toEqual({ ok: true });
    expect(await listMemberships(staff)).toEqual([]);
  });

  it('keeps an active owner who signs in', async () => {
    const owner = await signIn(newMobile());
    const tenantId = await newShop(owner);
    const viewer = await viewerOf(owner, tenantId);
    const self = person({ branchId: viewer.branchId, nameAr: 'المالك', mobile: owner.mobile, role: 'owner' });

    expect(await saveStaff(viewer, viewer.staffId, { ...self, role: 'reception' })).toEqual({ ok: false, reason: 'keepOwner' });
    expect(await saveStaff(viewer, viewer.staffId, { ...self, active: false })).toEqual({ ok: false, reason: 'keepOwner' });
    expect(await saveStaff(viewer, viewer.staffId, { ...self, mobile: newMobile() })).toEqual({ ok: false, reason: 'keepOwner' });
    expect(await removeAccess(viewer, viewer.staffId)).toEqual({ ok: false, reason: 'keepOwner' });
    // An unchanged save is fine.
    expect(await saveStaff(viewer, viewer.staffId, self)).toEqual({ ok: true, id: viewer.staffId });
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
    const deskMobile = newMobile();
    const desk = await saveStaff(ownerView, null, person({ branchId: ownerView.branchId, mobile: deskMobile }));
    if (!desk.ok) throw new Error(desk.reason);
    await inviteStaff(ownerView, desk.id);
    const deskAccount = await signIn(deskMobile);
    await acceptInvitation(deskAccount, tenantId, desk.id);
    const deskView = await viewerOf(deskAccount, tenantId);

    await expect(listTeam(deskView)).rejects.toThrow(PermissionError);
    await expect(saveStaff(deskView, null, person({ branchId: deskView.branchId, role: 'owner' }))).rejects.toThrow(PermissionError);
    await expect(inviteStaff(deskView, desk.id)).rejects.toThrow(PermissionError);
    await expect(removeAccess(deskView, ownerView.staffId)).rejects.toThrow(PermissionError);
    await expect(
      saveBranch(deskView, null, { nameAr: 'فرع', nameEn: null, kind: 'showroom', phone: null, address: null, active: true }),
    ).rejects.toThrow(PermissionError);
    await expect(updateShopProfile(deskView, { nameAr: 'x', nameEn: null, crNumber: null, vatNumber: null })).rejects.toThrow(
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
    expect(await acceptInvitation(a, shopB, viewerB.staffId)).toBe(false);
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
    expect(await setupProgress(viewer)).toEqual({ profileDone: false, branches: 1, people: 1, joined: 1, hidden: false });

    await updateShopProfile(viewer, { nameAr: 'محل الاختبار', nameEn: 'Test shop', crNumber: '1010123456', vatNumber: '300000000000003' });
    expect(await getShopProfile(viewer)).toMatchObject({ crNumber: '1010123456', vatNumber: '300000000000003' });
    expect((await setupProgress(viewer)).profileDone).toBe(true);
    await hideChecklist(viewer);
    expect((await setupProgress(viewer)).hidden).toBe(true);
    const log = await withTenant(tenantId, (tx) => tx.auditLog.findFirstOrThrow({ where: { action: 'shop.updated' } }));
    expect(log.before).toMatchObject({ crNumber: null });
    expect(log.after).toMatchObject({ crNumber: '1010123456' });
  });
});

describe('nightly clean-up', () => {
  it('deletes old codes, ended sessions and old outbox messages, and keeps the rest', async () => {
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

    const deleted = await deleteExpiredAuthData();
    expect(deleted.codes).toBeGreaterThanOrEqual(1);
    expect(await db().signInCode.findUnique({ where: { id: old.id } })).toBeNull();
    expect(await db().session.findUnique({ where: { id: ended.id } })).toBeNull();
    expect(await db().session.findUnique({ where: { id: live.id } })).not.toBeNull();
    expect(await db().devOutboxMessage.findUnique({ where: { id: oldText.id } })).toBeNull();
    expect(await db().devOutboxMessage.count({ where: { to: mobile } })).toBeGreaterThanOrEqual(1);
  });
});
