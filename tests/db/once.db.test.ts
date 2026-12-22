/**
 * Saved once (decision 347): a form sent again because its first answer never came gives back what
 * the first one saved, through the real services, as the app's database role.
 */
import { randomUUID } from 'node:crypto';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { REQUEST_KEY } from '@/components/forms/state';
import { addDays, riyadhDay } from '@/domain/calendar';
import { specFields, type DesignSpec } from '@/domain/catalog';
import type { Role } from '@/domain/roles';
import { saveBranch } from '@/server/branches';
import { saveDirectGarment } from '@/server/catalog';
import { saveCustomer, type CustomerInput } from '@/server/customers';
import { approveAtCounter, copyDesign, createDesign, getDesign, sendDesign } from '@/server/designs';
import { sendOf } from '@/server/form';
import { forgetOldSends, SAVED_SEND_DAYS, saveOnce, type Send } from '@/server/once';
import { createOrder, getOrder, type NewOrderInput } from '@/server/orders';
import { correctPayment, recordPayment } from '@/server/payments';
import { withTenant } from '@/server/tenant';
import type { Viewer } from '@/server/viewer';
import { designPng, signaturePng } from './drawn';
import { asOwner, createShop, dropShops, TEST_SPEC, type TestShop } from './helpers';

let shop: TestShop;
let other: TestShop;
let reception: Viewer;
let owner: Viewer;
let foreign: Viewer;
let abaya: string;

const ABAYA = 36_000;

async function viewerAs(s: TestShop, role: Role): Promise<Viewer> {
  const staff = await withTenant(s.tenantId, (tx) => tx.staff.create({ data: { branchId: s.branchId, nameAr: `موظف ${role}`, role } }));
  return {
    userId: randomUUID(),
    sessionId: 'test',
    mobile: '+966500000000',
    email: null,
    tenantId: s.tenantId,
    staffId: staff.id,
    role,
    branchId: s.branchId,
    nameAr: staff.nameAr,
    nameEn: null,
    shopNameAr: 'محل',
    shopNameEn: null,
    isDemo: false,
  };
}

/** A form as the browser sends it: its fields and the key of this send. */
function sent(key: string | null, fields: Record<string, string>): Send | null {
  const data = new FormData();
  if (key) data.set(REQUEST_KEY, key);
  data.set('$ACTION_ID_0', randomUUID());
  for (const [name, value] of Object.entries(fields)) data.set(name, value);
  return sendOf(data);
}

const orderInput = (over: Partial<NewOrderInput> = {}): NewOrderInput => ({
  customerId: shop.customerId,
  profileId: shop.profileId,
  branchId: shop.branchId,
  source: { kind: 'garment', garmentTypeId: abaya, addOnIds: [] },
  quantity: 1,
  rush: false,
  note: null,
  promisedOn: addDays(riyadhDay(new Date()), 7),
  shownTotal: ABAYA,
  deposit: { amount: 10_000, method: 'cash' },
  fitting: null,
  delivery: null,
  ...over,
});

const counted = <T,>(work: (tx: Parameters<Parameters<typeof withTenant>[1]>[0]) => Promise<T>) => withTenant(shop.tenantId, work);
const ordersNow = () => counted((tx) => tx.order.count());
const paymentsOf = (orderId: string) => counted((tx) => tx.payment.findMany({ where: { orderId }, orderBy: { at: 'asc' }, select: { kind: true, amount: true, method: true } }));

beforeAll(async () => {
  [shop, other] = [await createShop('O1'), await createShop('O2')];
  [owner, reception, foreign] = [await viewerAs(shop, 'owner'), await viewerAs(shop, 'reception'), await viewerAs(other, 'reception')];
  const garment = await saveDirectGarment(owner, null, { kind: 'other', nameAr: 'عباية', nameEn: 'Abaya', price: '360', workDays: '6', active: true });
  if (!garment.ok) throw new Error(JSON.stringify(garment));
  abaya = garment.id;
});

afterAll(async () => {
  await dropShops([shop.tenantId, other.tenantId]);
});

describe('a form sent again for want of an answer', () => {
  it('is one order with one deposit, and gives the same order back', async () => {
    const before = await ordersNow();
    const again = sent(randomUUID(), { quantity: '1', deposit: '100' });
    const first = await createOrder(reception, orderInput(), again);
    const second = await createOrder(reception, orderInput(), again);
    expect(first).toMatchObject({ ok: true });
    expect(second).toEqual(first);
    expect(await ordersNow()).toBe(before + 1);
    if (!first.ok) throw new Error('not taken');
    expect(await paymentsOf(first.id)).toEqual([{ kind: 'deposit', amount: 10_000, method: 'cash' }]);
  });

  it('is one payment, even when the two sends arrive together', async () => {
    const taken = await createOrder(reception, orderInput());
    if (!taken.ok) throw new Error('not taken');
    const again = sent(randomUUID(), { amount: '50', method: 'cash' });
    const answers = await Promise.all([1, 2, 3].map(() => recordPayment(reception, taken.id, 5_000, 'cash', again)));
    for (const a of answers) expect(a).toEqual({ ok: true, number: taken.number, balance: ABAYA - 15_000 });
    expect((await paymentsOf(taken.id)).map((p) => p.amount)).toEqual([10_000, 5_000]);

    // The same amount paid again is another send, with a key of its own.
    expect(await recordPayment(reception, taken.id, 5_000, 'cash', sent(randomUUID(), { amount: '50', method: 'cash' }))).toMatchObject({ ok: true, balance: ABAYA - 20_000 });
    // So is one the browser posted by itself, which has no key.
    expect(await recordPayment(reception, taken.id, 5_000, 'cash', sent(null, { amount: '50', method: 'cash' }))).toMatchObject({ ok: true, balance: ABAYA - 25_000 });
  });

  it('says what was saved, and saves nothing more, when the form changed in between', async () => {
    const taken = await createOrder(reception, orderInput());
    if (!taken.ok) throw new Error('not taken');
    const key = randomUUID();
    const first = await recordPayment(reception, taken.id, 5_000, 'cash', sent(key, { amount: '50', method: 'cash' }));
    expect(await recordPayment(reception, taken.id, 6_000, 'cash', sent(key, { amount: '60', method: 'cash' }))).toEqual({ ok: false, reason: 'savedBefore', saved: first });
    expect((await paymentsOf(taken.id)).map((p) => p.amount)).toEqual([10_000, 5_000]);
  });

  it('is tried again in full when the first was refused: nothing was saved', async () => {
    const taken = await createOrder(reception, orderInput());
    if (!taken.ok) throw new Error('not taken');
    const key = randomUUID();
    expect(await recordPayment(reception, taken.id, ABAYA, 'cash', sent(key, { amount: '360' }))).toEqual({ ok: false, reason: 'tooMuch' });
    expect(await recordPayment(reception, taken.id, 26_000, 'cash', sent(key, { amount: '260' }))).toMatchObject({ ok: true, balance: 0 });
    // Work that fails keeps nothing either.
    await expect(
      saveOnce(shop.tenantId, sent(key, {}), 'test', async (tx): Promise<{ ok: true }> => {
        await tx.auditLog.create({ data: { action: 'test.once', entity: 'order', entityId: taken.id } });
        throw new Error('the database went away');
      }),
    ).rejects.toThrow('the database went away');
    expect(await saveOnce(shop.tenantId, sent(key, {}), 'test', async () => ({ ok: true as const, n: 7 }))).toEqual({ ok: true, n: 7 });
    expect(await counted((tx) => tx.auditLog.count({ where: { action: 'test.once' } }))).toBe(0);
  });

  it('is one customer, one correction, one branch, one design and one approval', async () => {
    const customer: CustomerInput = {
      name: 'ماجد العنزي',
      mobile: `+9665${String(Math.floor(Math.random() * 1e8)).padStart(8, '0')}`,
      homeBranchId: shop.branchId,
      vip: false,
      channel: 'whatsapp',
      language: 'ar',
      marketingConsent: false,
      notes: null,
      isCompany: false,
      vatNumber: null,
      poNumber: null,
      address: null,
    };
    const key = randomUUID();
    const made = await saveCustomer(reception, null, customer, sent(key, { name: customer.name }));
    if (!made.ok || !made.profileId) throw new Error(JSON.stringify(made));
    // Without the key the second would meet its own number and be refused.
    expect(await saveCustomer(reception, null, customer, sent(key, { name: customer.name }))).toEqual(made);
    expect(await saveCustomer(reception, null, customer)).toMatchObject({ ok: false, reason: 'mobileTaken' });

    const branch = { nameAr: 'فرع جديد', nameEn: null, kind: 'showroom' as const, phone: null, address: null, active: true };
    const opened = await saveBranch(owner, null, branch, sent(key, { nameAr: branch.nameAr }));
    expect(opened).toMatchObject({ ok: true });
    expect(await saveBranch(owner, null, branch, sent(key, { nameAr: branch.nameAr }))).toEqual(opened);
    expect(await counted((tx) => tx.branch.count({ where: { nameAr: 'فرع جديد' } }))).toBe(1);

    const spec = specFields(TEST_SPEC as unknown as DesignSpec);
    const design = await createDesign(reception, made.id, made.profileId, spec, sent(key, { cloth: 'jp' }));
    if (!design.ok) throw new Error(JSON.stringify(design));
    expect(await createDesign(reception, made.id, made.profileId, spec, sent(key, { cloth: 'jp' }))).toEqual(design);
    const copy = await copyDesign(reception, design.id, sent(key, {}));
    expect(await copyDesign(reception, design.id, sent(key, {}))).toEqual(copy);
    expect(await counted((tx) => tx.design.count({ where: { customerId: made.id } }))).toBe(2);

    const total = (await getDesign(reception, design.id))?.price?.total ?? 0;
    const files = { signature: signaturePng(), image: designPng() };
    const signed = await approveAtCounter(reception, { id: design.id, revision: design.revision }, total, files, sent(key, { shownTotal: '1' }));
    expect(signed).toMatchObject({ ok: true, id: design.id, version: 1 });
    // Signed again, a little differently: it is approved already, with the first signature.
    expect(await approveAtCounter(reception, { id: design.id, revision: design.revision }, total, files, sent(key, { shownTotal: '1', signature: '2' }))).toEqual(signed);
    expect(await counted((tx) => tx.designApproval.count({ where: { designId: design.id } }))).toBe(1);

    const taken = await createOrder(reception, orderInput());
    if (!taken.ok) throw new Error('not taken');
    const deposit = (await getOrder(owner, String(taken.number)))!.payments[0]!;
    const fix = { amount: 1_000, method: 'cash', reason: 'صفر زائد' };
    const fixed = await correctPayment(owner, taken.id, deposit.id, fix, sent(key, { amount: '10' }));
    expect(fixed).toMatchObject({ ok: true, balance: ABAYA - 1_000 });
    expect(await correctPayment(owner, taken.id, deposit.id, fix, sent(key, { amount: '10' }))).toEqual(fixed);
    expect((await paymentsOf(taken.id)).length).toBe(3);
  });

  it('gives an approval link back without keeping it, and never makes a second one', async () => {
    const design = await createDesign(reception, shop.customerId, shop.profileId, specFields(TEST_SPEC as unknown as DesignSpec));
    if (!design.ok) throw new Error(JSON.stringify(design));
    const again = sent(randomUUID(), { revision: '1' });
    const first = await sendDesign(reception, design.id, design.revision, again);
    expect(first).toMatchObject({ ok: true });
    expect(await sendDesign(reception, design.id, design.revision, again)).toEqual(first);
    const kept = await counted((tx) => tx.savedSend.findFirstOrThrow({ where: { kind: `link:${design.id}` }, select: { result: true } }));
    const token = first.ok ? first.url.split('/').pop()! : '';
    expect(token.length).toBe(43);
    for (const secret of [token, '+966551234821']) expect(JSON.stringify(kept)).not.toContain(secret);
    expect(await counted((tx) => tx.designLink.count({ where: { designId: design.id } }))).toBe(1);
  });
});

describe('what is kept', () => {
  it('belongs to one shop and one kind of work: the same key elsewhere is a send of its own', async () => {
    const send = sent(randomUUID(), { a: '1' });
    expect(await saveOnce(shop.tenantId, send, 'one', async () => ({ ok: true as const, n: 1 }))).toEqual({ ok: true, n: 1 });
    expect(await saveOnce(shop.tenantId, send, 'two', async () => ({ ok: true as const, n: 2 }))).toEqual({ ok: true, n: 2 });
    expect(await saveOnce(foreign.tenantId, send, 'one', async () => ({ ok: true as const, n: 3 }))).toEqual({ ok: true, n: 3 });
    expect(await saveOnce(shop.tenantId, send, 'one', async () => ({ ok: true as const, n: 4 }))).toEqual({ ok: true, n: 1 });
  });

  it('is deleted after a week', async () => {
    const [old, recent] = [sent(randomUUID(), {})!, sent(randomUUID(), {})!];
    await saveOnce(shop.tenantId, old, 'week', async () => ({ ok: true as const }));
    await saveOnce(shop.tenantId, recent, 'week', async () => ({ ok: true as const }));
    await asOwner((c) => c.query("UPDATE saved_sends SET created_at = now() - interval '8 days' WHERE key = $1", [old.key]));
    expect(SAVED_SEND_DAYS).toBe(7);
    await counted((tx) => forgetOldSends(tx, new Date()));
    expect((await counted((tx) => tx.savedSend.findMany({ where: { kind: 'week' }, select: { key: true } }))).map((s) => s.key)).toEqual([recent.key]);
  });

  it('holds a keyed print of the form, which says nothing about what was typed', () => {
    const [a, b] = [sent(randomUUID(), { name: 'خالد', amount: '50' }), sent(randomUUID(), { amount: '50', name: 'خالد' })];
    expect(a?.print).toBe(b?.print);
    expect(a?.print).not.toBe(sent(randomUUID(), { name: 'خالد', amount: '51' })?.print);
    expect(a?.print).not.toContain('خالد');
    const files = new FormData();
    files.set(REQUEST_KEY, randomUUID());
    files.set('signature', new File([signaturePng() as BlobPart], 's.png', { type: 'image/png' }));
    expect(sendOf(files)?.print).toMatch(/\S/);
    files.set(REQUEST_KEY, 'not-a-key');
    expect(sendOf(files)).toBeNull();
  });
});
