/**
 * Orders through the real services, as the app's database role (brief section 5, rules 3 to 7
 * and 9): taking an order from an approved design or directly, rework, the price the counter
 * showed, deposits, promised dates and fittings, the list and the order page, changes and
 * cancelling, the shop's order settings and direct garments, and who may do what.
 */
import { randomUUID } from 'node:crypto';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { addDays, riyadhDay } from '@/domain/calendar';
import { specFields, type DesignSpec } from '@/domain/catalog';
import { itemPrice } from '@/domain/order';
import type { Role } from '@/domain/roles';
import { getOrderCatalog, saveAddOn, saveDirectGarment } from '@/server/catalog';
import { deleteCustomer, exportCustomer, removeProfile } from '@/server/customers';
import { createDesign, freezeApproval, getDesign } from '@/server/designs';
import {
  bookFitting,
  cancelOrder,
  changeDelivery,
  changePromisedDate,
  closeFitting,
  createOrder,
  customerOrders,
  designOrders,
  fittingsWeek,
  getOrder,
  listOrders,
  newOrderContext,
  type NewOrderInput,
  type OrderSourceInput,
} from '@/server/orders';
import { getOrderSettings, saveOrderSettings } from '@/server/settings';
import { withTenant } from '@/server/tenant';
import { PermissionError, type Viewer } from '@/server/viewer';
import { createShop, dropShops, TEST_SPEC, type TestShop } from './helpers';

let shop: TestShop;
let other: TestShop;
let owner: Viewer;
let reception: Viewer;
let driver: Viewer;
let tailor: Viewer;
let foreign: Viewer;
let workshopId: string;
let abaya: string;
let alteration: string;
let embroidery: string;
let cuffs: string;

const today = () => riyadhDay(new Date());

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

const MM = { length: 1480, shoulder: 470, sleeve: 620, chest: 1120, waist: 1040, hip: 1100, neck: 410, cuff: 240, hem: 620 };

interface Person {
  customerId: string;
  profileId: string;
}

/** A customer of the test shop with one person, measured as asked (valid by default). */
async function newCustomer(name = 'خالد الحربي', measured: 'valid' | 'stale' | 'estimated' | 'none' = 'valid'): Promise<Person> {
  return withTenant(shop.tenantId, async (tx) => {
    const customer = await tx.customer.create({
      data: { name, nameKey: name, mobile: `+9665${String(Math.floor(Math.random() * 1e8)).padStart(8, '0')}`, homeBranchId: shop.branchId },
    });
    const profile = await tx.customerProfile.create({ data: { customerId: customer.id, name, relation: 'self' } });
    if (measured !== 'none') {
      await tx.measurementSet.create({
        data: {
          profileId: profile.id,
          takenById: shop.staffId,
          source: measured === 'estimated' ? 'estimate' : 'body',
          takenAt: measured === 'stale' ? new Date(Date.now() - 400 * 86_400_000) : new Date(),
          ...MM,
        },
      });
    }
    return { customerId: customer.id, profileId: profile.id };
  });
}

const spec = (over: Partial<DesignSpec> = {}, options: Partial<DesignSpec['options']> = {}): DesignSpec => {
  const base = TEST_SPEC as unknown as DesignSpec;
  return { ...base, ...over, options: { ...base.options, ...options } };
};

/** A design for the person, approved at the counter (without the signature files). */
async function approvedDesign(person: Person, s: DesignSpec = spec()): Promise<{ id: string; total: number }> {
  const created = await createDesign(reception, person.customerId, person.profileId, specFields(s));
  if (!created.ok) throw new Error(`design not created: ${JSON.stringify(created)}`);
  const d = await getDesign(reception, created.id);
  if (!d?.price) throw new Error('no price');
  const total = d.price.total;
  await withTenant(shop.tenantId, (tx) =>
    freezeApproval(tx, created.id, { channel: 'counter', staffId: reception.staffId, revision: d.revision }, total, { signatureKey: null, imageKey: null }, new Date()),
  );
  return { id: created.id, total };
}

function order(person: Person, source: OrderSourceInput, over: Partial<NewOrderInput> = {}): NewOrderInput {
  return {
    customerId: person.customerId,
    profileId: person.profileId,
    branchId: shop.branchId,
    source,
    quantity: 1,
    rush: false,
    note: null,
    promisedOn: addDays(today(), 10),
    shownTotal: 0,
    deposit: null,
    fitting: null,
    delivery: null,
    ...over,
  };
}

const priced = (base: number, quantity = 1, rush = false, addOns: number[] = []) => itemPrice({ base, addOns, quantity, rush, rushPercent: 30, free: false }).total;

async function take(input: NewOrderInput): Promise<{ id: string; number: number }> {
  const result = await createOrder(reception, input);
  if (!result.ok) throw new Error(`order not taken: ${JSON.stringify(result)}`);
  return result;
}

/** A design order for a new customer, ready to change. */
async function designOrder(over: Partial<NewOrderInput> = {}) {
  const person = await newCustomer();
  const design = await approvedDesign(person);
  const shownTotal = priced(design.total, over.quantity ?? 1, over.rush ?? false);
  const taken = await take(order(person, { kind: 'design', designId: design.id, version: 1 }, { shownTotal, ...over }));
  return { person, design, ...taken };
}

const setStage = (orderId: string, stage: 'new' | 'cut' | 'sew' | 'ready' | 'done') =>
  withTenant(shop.tenantId, async (tx) => {
    await tx.order.update({ where: { id: orderId }, data: { stage } });
    await tx.orderItem.updateMany({ where: { orderId }, data: { stage } });
  });

const eventsOf = (orderId: string) =>
  withTenant(shop.tenantId, (tx) => tx.orderEvent.findMany({ where: { orderId }, orderBy: [{ at: 'asc' }, { id: 'asc' }], select: { kind: true, data: true, note: true } }));

beforeAll(async () => {
  [shop, other] = [await createShop('O1'), await createShop('O2')];
  [owner, reception, driver, tailor] = [await viewerAs(shop, 'owner'), await viewerAs(shop, 'reception'), await viewerAs(shop, 'driver'), await viewerAs(shop, 'tailor')];
  foreign = await viewerAs(other, 'owner');
  workshopId = (await withTenant(shop.tenantId, (tx) => tx.branch.create({ data: { nameAr: 'الورشة', kind: 'workshop' } }))).id;

  const ids = async (r: Awaited<ReturnType<typeof saveDirectGarment>>) => {
    if (!r.ok) throw new Error(JSON.stringify(r));
    return r.id;
  };
  abaya = await ids(await saveDirectGarment(owner, null, { kind: 'other', nameAr: 'عباية', nameEn: 'Abaya', price: '360', workDays: '6', active: true }));
  alteration = await ids(await saveDirectGarment(owner, null, { kind: 'alteration', nameAr: 'تعديل', nameEn: null, price: '40', workDays: '1', active: true }));
  embroidery = await ids(await saveAddOn(owner, null, { nameAr: 'تطريز يدوي', nameEn: 'Hand embroidery', price: '60', needsEmbroidery: true, active: true }));
  cuffs = await ids(await saveAddOn(owner, null, { nameAr: 'أكمام كبك', nameEn: null, price: '25', needsEmbroidery: false, active: true }));
});

afterAll(async () => {
  await dropShops([shop.tenantId, other.tenantId]);
});

describe('taking an order from an approved design', () => {
  it('freezes the approved design, its price and the measurements, with the deposit, the fitting and a pickup code', async () => {
    const person = await newCustomer();
    const design = await approvedDesign(person, spec({ monogram: 'KH' }));
    const fittingDay = addDays(today(), 3);
    const total = priced(design.total, 2, true);
    const result = await createOrder(
      reception,
      order(person, { kind: 'design', designId: design.id, version: 1 }, {
        quantity: 2,
        rush: true,
        shownTotal: total,
        deposit: { amount: 30_000, method: 'mada' },
        fitting: { day: fittingDay, time: '17:30' },
        note: '  كم أطول بسنتيمتر  ',
      }),
    );
    expect(result).toMatchObject({ ok: true });
    if (!result.ok) return;
    // The test shop took A-1001 when it was created.
    expect(result.number).toBeGreaterThanOrEqual(1002);

    const o = await getOrder(reception, `A-${result.number}`);
    expect(o).toMatchObject({
      type: 'new',
      rush: true,
      total,
      paid: 30_000,
      balance: total - 30_000,
      state: 'notStarted',
      stage: 'new',
      delivery: false,
      fitting: { status: 'booked' },
      customer: { id: person.customerId },
      branch: { id: shop.branchId },
    });
    expect(o?.pickupCode).toMatch(/^[1-9]\d{3}$/);
    expect(o?.items).toHaveLength(1);
    expect(o?.items[0]).toMatchObject({
      quantity: 2,
      unitPrice: total / 2,
      needsEmbroidery: true,
      note: 'كم أطول بسنتيمتر',
      stages: ['new', 'cut', 'sew', 'emb', 'fin', 'qc', 'ready', 'done'],
      garment: { code: 'thobe', kind: 'thobe' },
      design: { id: design.id, version: 1, spec: { monogram: 'KH' }, price: { total: design.total } },
      measurements: { source: 'body', values: MM },
    });
    expect(o?.events.map((e) => e.detail.kind).reverse()).toEqual(['created_from_design', 'deposit', 'fitting_booked']);
    expect(o?.payments).toMatchObject([{ kind: 'deposit', method: 'mada', amount: 30_000 }]);
    expect(await designOrders(reception, design.id)).toMatchObject([{ number: result.number, version: 1 }]);
  });

  it('orders an approved design again at its approved price, even after the shop changed its prices', async () => {
    const person = await newCustomer();
    const design = await approvedDesign(person);
    await withTenant(shop.tenantId, (tx) => tx.garmentType.updateMany({ where: { code: 'thobe' }, data: { basePrice: 30_000 } }));
    try {
      const first = await take(order(person, { kind: 'design', designId: design.id, version: 1 }, { shownTotal: design.total }));
      const second = await take(order(person, { kind: 'design', designId: design.id, version: 1 }, { shownTotal: design.total }));
      expect(second.number).toBeGreaterThan(first.number);
      // The first order's piece is written again, as at each stage of its making: its row then lies after the second's.
      await withTenant(shop.tenantId, (tx) => tx.orderItem.updateMany({ where: { order: { number: first.number } }, data: { note: 'كما في المرة الأولى' } }));
      const ctx = await newOrderContext(reception, person.customerId, person.profileId);
      expect(ctx?.designs).toMatchObject([{ id: design.id, price: design.total, orderNumbers: [first.number, second.number] }]);
    } finally {
      await withTenant(shop.tenantId, (tx) => tx.garmentType.updateMany({ where: { code: 'thobe' }, data: { basePrice: 28_000 } }));
    }
  });

  it('answers with the new total when the price shown is not the price, and takes nothing', async () => {
    const person = await newCustomer();
    const design = await approvedDesign(person);
    const input = order(person, { kind: 'design', designId: design.id, version: 1 }, { quantity: 3, shownTotal: design.total });
    expect(await createOrder(reception, input)).toEqual({ ok: false, reason: 'priceChanged', total: design.total * 3 });
    expect(await customerOrders(reception, person.customerId)).toEqual({ items: [], due: 0, owed: 0 });
  });

  it('refuses a design that is not approved as shown, or is for someone else', async () => {
    const person = await newCustomer();
    const draft = await createDesign(reception, person.customerId, person.profileId, specFields(spec()));
    if (!draft.ok) throw new Error('no draft');
    expect(await createOrder(reception, order(person, { kind: 'design', designId: draft.id, version: 1 }, { shownTotal: 28_000 }))).toEqual({
      ok: false,
      reason: 'notApproved',
    });
    const design = await approvedDesign(person);
    expect(await createOrder(reception, order(person, { kind: 'design', designId: design.id, version: 2 }, { shownTotal: design.total }))).toEqual({
      ok: false,
      reason: 'notApproved',
    });
    const someoneElse = await newCustomer('سعد');
    expect(await createOrder(reception, order(someoneElse, { kind: 'design', designId: design.id, version: 1 }, { shownTotal: design.total }))).toEqual({
      ok: false,
      reason: 'notFound',
    });
  });

  it('is blocked by missing, estimated or out-of-date measurements until they are taken again (rule 3)', async () => {
    for (const state of ['stale', 'estimated', 'none'] as const) {
      const person = await newCustomer('ماجد', state);
      const design = await approvedDesign(person);
      expect(await createOrder(reception, order(person, { kind: 'design', designId: design.id, version: 1 }, { shownTotal: design.total }))).toEqual({
        ok: false,
        reason: 'measurements',
        state,
      });
    }
  });
});

describe('taking an order directly', () => {
  it('prices another garment with its add-ons, and the embroidery add-on adds the embroidery stage', async () => {
    const person = await newCustomer('نورة');
    const total = priced(36_000, 1, false, [6_000, 2_500]);
    const taken = await take(order(person, { kind: 'garment', garmentTypeId: abaya, addOnIds: [embroidery, cuffs, embroidery] }, { shownTotal: total }));
    const o = await getOrder(reception, String(taken.number));
    expect(o).toMatchObject({ type: 'new', total });
    expect(o?.items[0]).toMatchObject({
      garment: { kind: 'other', nameAr: 'عباية', nameEn: 'Abaya' },
      basePrice: 36_000,
      addOns: [{ nameAr: 'تطريز يدوي', price: 6_000, needsEmbroidery: true }, { nameAr: 'أكمام كبك', price: 2_500 }],
      needsEmbroidery: true,
      design: null,
      measurements: { values: MM },
    });
  });

  it('makes 20 pieces or more a bulk order', async () => {
    const person = await newCustomer('مدارس الروابي');
    const taken = await take(order(person, { kind: 'garment', garmentTypeId: abaya, addOnIds: [] }, { quantity: 20, shownTotal: 36_000 * 20 }));
    expect((await getOrder(reception, String(taken.number)))?.type).toBe('bulk');
  });

  it('takes an alteration without measurements, but needs to know what to change', async () => {
    const person = await newCustomer('أبو صالح', 'none');
    const input = order(person, { kind: 'garment', garmentTypeId: alteration, addOnIds: [] }, { quantity: 2, shownTotal: 8_000 });
    expect(await createOrder(reception, input)).toEqual({ ok: false, reason: 'invalid', problems: { note: 'required' } });
    const taken = await take({ ...input, note: 'تقصير 3 سم' });
    expect(await getOrder(reception, String(taken.number))).toMatchObject({ type: 'alteration', total: 8_000, items: [{ measurements: null, needsEmbroidery: false }] });
  });

  it('does not take a thobe without its design, nor what the shop switched off', async () => {
    const person = await newCustomer();
    const thobe = await withTenant(shop.tenantId, (tx) => tx.garmentType.findFirstOrThrow({ where: { code: 'thobe' }, select: { id: true } }));
    expect(await createOrder(reception, order(person, { kind: 'garment', garmentTypeId: thobe.id, addOnIds: [] }, { shownTotal: 28_000 }))).toEqual({
      ok: false,
      reason: 'notOffered',
    });
    const coat = await saveDirectGarment(owner, null, { kind: 'other', nameAr: 'دقلة', nameEn: null, price: '900', workDays: '9', active: false });
    if (!coat.ok) throw new Error('no coat');
    expect(await createOrder(reception, order(person, { kind: 'garment', garmentTypeId: coat.id, addOnIds: [] }, { shownTotal: 90_000 }))).toEqual({
      ok: false,
      reason: 'notOffered',
    });
    expect(await createOrder(reception, order(person, { kind: 'garment', garmentTypeId: abaya, addOnIds: [randomUUID()] }, { shownTotal: 36_000 }))).toEqual({
      ok: false,
      reason: 'notFound',
    });
  });

  it('checks the deposit, the dates, the branch and the quantity, all at once', async () => {
    const person = await newCustomer();
    const input = order(person, { kind: 'garment', garmentTypeId: abaya, addOnIds: [] }, { shownTotal: 36_000 });
    expect(
      await createOrder(reception, {
        ...input,
        branchId: workshopId,
        promisedOn: addDays(today(), -1),
        deposit: { amount: 40_000, method: 'cash' },
        fitting: { day: addDays(today(), 2), time: '25:00' },
        delivery: { note: 'ب'.repeat(201) },
      }),
    ).toEqual({ ok: false, reason: 'invalid', problems: { branch: 'invalid', promisedOn: 'past', deposit: 'tooMuch', fitting: 'invalid', deliveryNote: 'tooLong' } });
    expect(
      await createOrder(reception, { ...input, promisedOn: addDays(today(), 400), deposit: { amount: 0, method: 'cheque' }, fitting: { day: addDays(today(), 12), time: '17:00' } }),
    ).toEqual({ ok: false, reason: 'invalid', problems: { promisedOn: 'far', deposit: 'invalid', method: 'invalid' } });
    expect(await createOrder(reception, { ...input, fitting: { day: addDays(today(), 12), time: '17:00' } })).toEqual({
      ok: false,
      reason: 'invalid',
      problems: { fitting: 'afterPromised' },
    });
    expect(await createOrder(reception, { ...input, fitting: { day: addDays(today(), -1), time: '17:00' } })).toEqual({
      ok: false,
      reason: 'invalid',
      problems: { fitting: 'past' },
    });
    expect(await createOrder(reception, { ...input, quantity: 0 })).toEqual({ ok: false, reason: 'invalid', problems: { quantity: 'invalid' } });
  });

  it('delivers with the shop driver when asked, and says where', async () => {
    const person = await newCustomer();
    const taken = await take(order(person, { kind: 'garment', garmentTypeId: abaya, addOnIds: [] }, { shownTotal: 36_000, delivery: { note: ' حي الملقا ' } }));
    expect(await getOrder(reception, String(taken.number))).toMatchObject({ delivery: true, deliveryNote: 'حي الملقا' });
  });
});

describe('rework', () => {
  it('makes a delivered piece again at no charge, as it was, and links the order it remakes', async () => {
    const { person, id, number } = await designOrder({ quantity: 2 });
    const original = await getOrder(reception, String(number));
    const itemId = original?.items[0]?.id ?? '';
    const rework: OrderSourceInput = { kind: 'rework', itemId };
    expect(await createOrder(reception, order(person, rework, { note: 'الكم' }))).toEqual({ ok: false, reason: 'notDelivered' });

    await setStage(id, 'done');
    expect((await newOrderContext(reception, person.customerId, person.profileId))?.rework).toMatchObject([{ itemId, orderNumber: number, quantity: 2 }]);
    expect(await createOrder(reception, order(person, rework, { quantity: 3 }))).toEqual({ ok: false, reason: 'invalid', problems: { quantity: 'tooMany', note: 'required' } });
    expect(await createOrder(reception, order(person, rework, { note: 'الكم', deposit: { amount: 1_000, method: 'cash' } }))).toEqual({
      ok: false,
      reason: 'invalid',
      problems: { deposit: 'tooMuch' },
    });
    const taken = await take(order(person, rework, { note: 'الكم أطول من المطلوب', rush: true }));
    const o = await getOrder(reception, String(taken.number));
    expect(o).toMatchObject({ type: 'rework', total: 0, balance: 0, reworkOf: { number } });
    expect(o?.items[0]).toMatchObject({ quantity: 1, unitPrice: 0, design: original?.items[0]?.design, note: 'الكم أطول من المطلوب' });
    expect((await getOrder(reception, String(number)))?.reworks).toEqual([{ number: taken.number }]);
  });

  it('takes at most the pieces delivered, counting those already ordered again', async () => {
    const { person, id, number } = await designOrder({ quantity: 2 });
    const itemId = (await getOrder(reception, String(number)))?.items[0]?.id ?? '';
    const rework: OrderSourceInput = { kind: 'rework', itemId };
    await setStage(id, 'done');
    const reworkable = async () => (await newOrderContext(reception, person.customerId, person.profileId))?.rework.filter((r) => r.itemId === itemId);

    const first = await take(order(person, rework, { note: 'الكم' }));
    expect(await reworkable()).toMatchObject([{ quantity: 2, left: 1 }]);
    expect(await createOrder(reception, order(person, rework, { quantity: 2, note: 'الياقة' }))).toEqual({ ok: false, reason: 'invalid', problems: { quantity: 'tooMany' } });
    await take(order(person, rework, { note: 'الياقة' }));
    expect(await reworkable()).toEqual([]);
    expect(await createOrder(reception, order(person, rework, { note: 'الجيب' }))).toEqual({ ok: false, reason: 'invalid', problems: { quantity: 'tooMany' } });

    // A cancelled rework gives its pieces back.
    expect(await cancelOrder(reception, first.id, { reason: 'خطأ', refund: null })).toMatchObject({ ok: true });
    expect(await reworkable()).toMatchObject([{ left: 1 }]);
    await take(order(person, rework, { note: 'الجيب' }));
  });

  it('takes one rework at a time of a delivered piece', async () => {
    const { person, id, number } = await designOrder();
    const itemId = (await getOrder(reception, String(number)))?.items[0]?.id ?? '';
    await setStage(id, 'done');
    const both = await Promise.all([1, 2].map(() => createOrder(reception, order(person, { kind: 'rework', itemId }, { note: 'الكم' }))));
    expect(both.filter((r) => r.ok)).toHaveLength(1);
    expect(both.find((r) => !r.ok)).toEqual({ ok: false, reason: 'invalid', problems: { quantity: 'tooMany' } });
  });
});

describe('the list and the order page', () => {
  it('filters, counts, searches and sorts', async () => {
    const late = await designOrder();
    await withTenant(shop.tenantId, (tx) => tx.order.update({ where: { id: late.id }, data: { promisedOn: new Date(`${addDays(today(), -2)}T00:00:00Z`) } }));
    await setStage(late.id, 'cut');
    const ready = await designOrder();
    await setStage(ready.id, 'ready');
    const name = `تركي ${randomUUID().slice(0, 6)}`;
    const turki = await newCustomer(name);
    const turkiOrder = await take(order(turki, { kind: 'garment', garmentTypeId: abaya, addOnIds: [] }, { shownTotal: 36_000, deposit: { amount: 10_000, method: 'cash' } }));

    const all = await listOrders(reception, { filter: 'all', sort: 'newest', q: '', branchId: null });
    expect(all.items[0]?.number).toBe(turkiOrder.number);
    expect(all.counts.all).toBe(all.items.length);
    const lateList = await listOrders(reception, { filter: 'late', sort: 'promised', q: '', branchId: null });
    expect(lateList.items.map((i) => i.number)).toContain(late.number);
    expect(lateList.items.every((i) => i.state === 'late')).toBe(true);
    expect(lateList.counts.late).toBe(lateList.items.length);
    const readyList = await listOrders(reception, { filter: 'ready', sort: 'promised', q: '', branchId: null });
    expect(readyList.items.map((i) => [i.number, i.state])).toContainEqual([ready.number, 'ready']);

    const byName = await listOrders(reception, { filter: 'all', sort: 'promised', q: name, branchId: null });
    expect(byName.items).toMatchObject([{ number: turkiOrder.number, customerName: name, paid: 10_000, balance: 26_000, items: [{ quantity: 1, nameAr: 'عباية' }] }]);
    expect((await listOrders(reception, { filter: 'all', sort: 'promised', q: `A-${turkiOrder.number}`, branchId: null })).items.map((i) => i.number)).toEqual([
      turkiOrder.number,
    ]);
    const mobile = (await withTenant(shop.tenantId, (tx) => tx.customer.findUniqueOrThrow({ where: { id: turki.customerId } }))).mobile ?? '';
    const byTail = await listOrders(reception, { filter: 'all', sort: 'promised', q: mobile.slice(-6), branchId: null });
    expect(byTail.items.map((i) => i.number)).toContain(turkiOrder.number);
    expect(byTail.items[0]?.mobileTail).toBe(mobile.slice(-4));
    // % and _ typed in the search are letters.
    expect((await listOrders(reception, { filter: 'all', sort: 'promised', q: '%', branchId: null })).items).toEqual([]);

    const byBalance = await listOrders(reception, { filter: 'open', sort: 'balance', q: '', branchId: null });
    const balances = byBalance.items.map((i) => i.balance);
    expect(balances).toEqual([...balances].sort((a, b) => b - a));
    expect((await listOrders(reception, { filter: 'all', sort: 'promised', q: '', branchId: workshopId })).items).toEqual([]);
  });

  it('gives the driver the deliveries that are ready first, with where to go, and the customer’s number while one is on its way', async () => {
    const address = 'حي الملقا، https://maps.app.goo.gl/abc123';
    const pickup = await designOrder();
    await withTenant(shop.tenantId, (tx) => tx.order.update({ where: { id: pickup.id }, data: { promisedOn: new Date(`${addDays(today(), -30)}T00:00:00Z`) } }));
    const delivery = await designOrder({ delivery: { note: address } });
    const making = await designOrder({ delivery: { note: address } });
    // Being made: the driver has nothing to do yet, neither an address nor a number.
    expect((await getOrder(driver, String(making.number)))?.customer.call).toBeNull();
    for (const o of [pickup, delivery]) await setStage(o.id, 'ready');

    const forDriver = await listOrders(driver, { filter: 'ready', sort: 'promised', q: '', branchId: null });
    const numbers = forDriver.items.map((i) => i.number);
    expect(numbers.indexOf(delivery.number)).toBeLessThan(numbers.indexOf(pickup.number));
    expect(forDriver.items.find((i) => i.number === delivery.number)).toMatchObject({ delivery: true, deliveryNote: address });
    expect(forDriver.items.find((i) => i.number === pickup.number)).toMatchObject({ delivery: false, deliveryNote: null });
    // The counter's list keeps the order asked for: the oldest promise first.
    const forDesk = (await listOrders(reception, { filter: 'ready', sort: 'promised', q: '', branchId: null })).items.map((i) => i.number);
    expect(forDesk.indexOf(pickup.number)).toBeLessThan(forDesk.indexOf(delivery.number));
    // An address isn't shown for an order that isn't ready.
    const open = await listOrders(driver, { filter: 'open', sort: 'promised', q: '', branchId: null });
    expect(open.items.find((i) => i.number === making.number)).toMatchObject({ delivery: true, deliveryNote: null });

    const { mobile } = await withTenant(shop.tenantId, (tx) => tx.customer.findUniqueOrThrow({ where: { id: delivery.person.customerId } }));
    expect((await getOrder(driver, String(delivery.number)))?.customer.call).toBe(mobile);
    expect((await getOrder(driver, String(pickup.number)))?.customer.call).toBeNull();
    expect((await getOrder(reception, String(pickup.number)))?.customer.call).not.toBeNull();
    await setStage(delivery.id, 'done');
    expect((await getOrder(driver, String(delivery.number)))?.customer.call).toBeNull();
  });

  it('adds up what a customer still owes, for orders not collected yet and for those they took home', async () => {
    const person = await newCustomer();
    const direct = (over: Partial<NewOrderInput> = {}) => take(order(person, { kind: 'garment', garmentTypeId: abaya, addOnIds: [] }, { shownTotal: 36_000, ...over }));
    const collected = await direct({ deposit: { amount: 10_000, method: 'cash' } });
    await direct({ deposit: { amount: 6_000, method: 'mada' } });
    const called = await direct();
    expect(await cancelOrder(reception, called.id, { reason: 'خطأ', refund: null })).toMatchObject({ ok: true });
    await setStage(collected.id, 'done');
    const sums = await customerOrders(reception, person.customerId);
    expect(sums).toMatchObject({ due: 30_000, owed: 26_000 });
    expect(sums.items).toHaveLength(3);
  });

  it('shows the driver the order without the measurements, and logs who opened it', async () => {
    const { number, person } = await designOrder();
    const forDriver = await getOrder(driver, String(number));
    expect(forDriver).toMatchObject({ canEdit: false, items: [{ measurements: null }] });
    const logged = await withTenant(shop.tenantId, (tx) => tx.accessLog.count({ where: { staffId: driver.staffId, customerId: person.customerId, action: 'customer.view' } }));
    expect(logged).toBe(1);
    expect((await getOrder(reception, String(number)))?.canEdit).toBe(true);
  });

  it("never shows another shop's orders", async () => {
    const { id, number } = await designOrder();
    expect((await getOrder(foreign, String(number)))?.id).not.toBe(id);
    expect(await customerOrders(foreign, (await getOrder(reception, String(number)))?.customer.id ?? '')).toEqual({ items: [], due: 0, owed: 0 });
    expect(await changePromisedDate(foreign, id, addDays(today(), 20))).toEqual({ ok: false, reason: 'notFound' });
    expect(await cancelOrder(foreign, id, { reason: 'خطأ', refund: null })).toEqual({ ok: false, reason: 'notFound' });
    expect((await listOrders(foreign, { filter: 'all', sort: 'newest', q: '', branchId: null })).items.map((i) => i.id)).not.toContain(id);
  });
});

describe('changing an order', () => {
  it('moves the promised date, but not before the booked fitting', async () => {
    const fittingDay = addDays(today(), 5);
    const { id, number } = await designOrder({ fitting: { day: fittingDay, time: '17:00' } });
    expect(await changePromisedDate(reception, id, addDays(today(), 4))).toEqual({ ok: false, reason: 'fittingAfter' });
    expect(await changePromisedDate(reception, id, addDays(today(), -1))).toEqual({ ok: false, reason: 'past' });
    expect(await changePromisedDate(reception, id, addDays(today(), 10))).toEqual({ ok: false, reason: 'unchanged' });
    expect(await changePromisedDate(reception, id, fittingDay)).toEqual({ ok: true });
    expect((await getOrder(reception, String(number)))?.promisedOn).toBe(fittingDay);
    expect((await eventsOf(id)).at(-1)).toMatchObject({ kind: 'promised_changed', data: { from: addDays(today(), 10), to: fittingDay } });
  });

  it('books, moves and closes the fitting', async () => {
    const { id, number } = await designOrder();
    expect(await closeFitting(reception, id, 'done')).toEqual({ ok: false, reason: 'noFitting' });
    expect(await bookFitting(reception, id, addDays(today(), 11), '17:00')).toEqual({ ok: false, reason: 'afterPromised' });
    expect(await bookFitting(reception, id, addDays(today(), 3), '5pm')).toEqual({ ok: false, reason: 'invalid' });
    expect(await bookFitting(reception, id, addDays(today(), 3), '17:00')).toEqual({ ok: true });
    expect(await bookFitting(reception, id, addDays(today(), 4), '18:30')).toEqual({ ok: true });
    const week = await fittingsWeek(reception, null);
    expect(week.days[4]?.fittings.find((f) => f.number === number)).toMatchObject({ time: '18:30', status: 'booked' });
    // The outcome comes bound into the page's form: a changed request is refused, not stored.
    expect(await closeFitting(reception, id, 'booked' as 'done')).toEqual({ ok: false, reason: 'notFound' });
    expect(await closeFitting(reception, id, 'done')).toEqual({ ok: true });
    expect((await getOrder(reception, String(number)))?.fitting).toMatchObject({ status: 'done' });
    expect((await eventsOf(id)).map((e) => e.kind)).toEqual(['created_from_design', 'fitting_booked', 'fitting_moved', 'fitting_done']);
  });

  it('keeps a fitting whose day passed in sight until someone says how it went', async () => {
    const { id, number } = await designOrder({ fitting: { day: addDays(today(), 3), time: '17:00' } });
    const missed = async () => (await fittingsWeek(reception, null)).missed.map((f) => f.number);
    expect(await missed()).not.toContain(number);
    await withTenant(shop.tenantId, (tx) => tx.fitting.updateMany({ where: { orderId: id }, data: { at: new Date(Date.now() - 2 * 86_400_000) } }));
    expect(await missed()).toContain(number);
    expect((await fittingsWeek(foreign, null)).missed).toEqual([]);
    expect(await closeFitting(reception, id, 'done')).toEqual({ ok: true });
    expect(await missed()).not.toContain(number);
  });

  it('lists orders in production without a fitting, with the next working day to book when there is time', async () => {
    const { id, number } = await designOrder();
    await setStage(id, 'sew');
    const without = (await fittingsWeek(owner, null)).without.find((w) => w.number === number);
    expect(without?.bookOn).not.toBeNull();
    await changePromisedDate(reception, id, today());
    expect((await fittingsWeek(owner, null)).without.find((w) => w.number === number)?.bookOn).toBeNull();
  });

  it('changes the delivery', async () => {
    const { id, number } = await designOrder();
    expect(await changeDelivery(reception, id, true, 'حي النرجس')).toEqual({ ok: true });
    expect(await changeDelivery(reception, id, true, 'حي النرجس')).toEqual({ ok: false, reason: 'unchanged' });
    expect(await getOrder(reception, String(number))).toMatchObject({ delivery: true, deliveryNote: 'حي النرجس' });
    expect(await changeDelivery(reception, id, false, 'ignored')).toEqual({ ok: true });
    expect(await getOrder(reception, String(number))).toMatchObject({ delivery: false, deliveryNote: null });
  });

  it('cancels an order before cutting, gives back what was paid, and keeps it', async () => {
    const paid = await designOrder({ deposit: { amount: 5_000, method: 'cash' } });
    expect(await cancelOrder(reception, paid.id, { reason: 'غيّر رأيه', refund: null })).toEqual({ ok: false, reason: 'changed' });
    expect(await cancelOrder(reception, paid.id, { reason: 'غيّر رأيه', refund: { amount: 5_000, method: null } })).toEqual({ ok: false, reason: 'method' });
    expect(await cancelOrder(reception, paid.id, { reason: 'غيّر رأيه', refund: { amount: 5_000, method: 'mada' } })).toEqual({ ok: true, refunded: 5_000, creditNote: null });
    expect(await getOrder(reception, String(paid.number))).toMatchObject({ state: 'cancelled', paid: 0, balance: 0 });
    const started = await designOrder();
    await setStage(started.id, 'cut');
    expect(await cancelOrder(reception, started.id, { reason: 'غيّر رأيه', refund: null })).toEqual({ ok: false, reason: 'started' });

    const { id, number } = await designOrder({ fitting: { day: addDays(today(), 2), time: '17:00' } });
    expect(await cancelOrder(reception, id, { reason: '   ', refund: null })).toEqual({ ok: false, reason: 'reason' });
    expect(await cancelOrder(reception, id, { reason: 'سُجّل لعميل آخر', refund: null })).toEqual({ ok: true, refunded: 0, creditNote: null });
    expect(await cancelOrder(reception, id, { reason: 'مرة أخرى', refund: null })).toEqual({ ok: false, reason: 'closed' });
    expect(await getOrder(reception, String(number))).toMatchObject({ state: 'cancelled', cancelReason: 'سُجّل لعميل آخر', balance: 0, fitting: null });
    expect(await changePromisedDate(reception, id, addDays(today(), 20))).toEqual({ ok: false, reason: 'closed' });
    const audit = await withTenant(shop.tenantId, (tx) => tx.auditLog.findFirst({ where: { action: 'order.cancelled', entityId: id } }));
    expect(audit?.actorId).toBe(reception.staffId);
    // The app can never delete an order.
    await expect(withTenant(shop.tenantId, (tx) => tx.order.delete({ where: { id } }))).rejects.toThrow();
  });
});

describe('who may do what', () => {
  it('lets the owner and the front desk take orders; the driver only opens them; the workshop neither', async () => {
    const person = await newCustomer();
    const input = order(person, { kind: 'garment', garmentTypeId: abaya, addOnIds: [] }, { shownTotal: 36_000 });
    await expect(createOrder(driver, input)).rejects.toThrow(PermissionError);
    await expect(createOrder(tailor, input)).rejects.toThrow(PermissionError);
    await expect(listOrders(tailor, { filter: 'open', sort: 'promised', q: '', branchId: null })).rejects.toThrow(PermissionError);
    await expect(newOrderContext(driver, person.customerId, null)).rejects.toThrow(PermissionError);
    await expect(fittingsWeek(driver, null)).rejects.toThrow(PermissionError);
    const taken = await createOrder(owner, input);
    expect(taken.ok).toBe(true);
    if (!taken.ok) return;
    expect((await listOrders(driver, { filter: 'open', sort: 'promised', q: '', branchId: null })).items.map((i) => i.id)).toContain(taken.id);
    await expect(changePromisedDate(driver, taken.id, addDays(today(), 20))).rejects.toThrow(PermissionError);
    await expect(cancelOrder(driver, taken.id, { reason: 'x', refund: null })).rejects.toThrow(PermissionError);
  });

  it("keeps a customer while an order is open, and a person who has orders; exports the orders with the customer's data", async () => {
    const { person, number } = await designOrder();
    expect(await deleteCustomer(owner, person.customerId)).toEqual({ ok: false, reason: 'openOrders', count: 1 });
    const second = await withTenant(shop.tenantId, (tx) => tx.customerProfile.create({ data: { customerId: person.customerId, name: 'سعود', relation: 'son' } }));
    await take(order({ customerId: person.customerId, profileId: second.id }, { kind: 'garment', garmentTypeId: alteration, addOnIds: [] }, { shownTotal: 4_000, note: 'تضييق' }));
    expect(await removeProfile(reception, person.customerId, second.id)).toEqual({ ok: false, reason: 'hasOrders' });
    const data = await exportCustomer(owner, person.customerId);
    expect(data?.orders.map((o) => [o.number, o.person])).toEqual([
      [`A-${number}`, 'خالد الحربي'],
      [expect.stringMatching(/^A-\d+$/), 'سعود'],
    ]);
  });
});

describe("the shop's order settings and direct garments", () => {
  it('belong to the owner; the rush share they set prices new orders', async () => {
    await expect(getOrderSettings(reception)).rejects.toThrow(PermissionError);
    expect(await getOrderSettings(owner)).toMatchObject({
      orders: { depositPercent: 50, rushPercent: 30, rushDaysPercent: 50, queuePercent: 50, workDays: [6, 0, 1, 2, 3, 4] },
      // The shop's tailor (4 pieces a day) and the tailor these tests sign in as, who has no daily pieces.
      tailors: { count: 2, piecesPerDay: 4 },
    });
    const input = { depositPercent: '40', rushPercent: '٥٠٪', rushDaysPercent: '50', queuePercent: '50', workDays: ['6', '0', '1', '2', '3'] };
    expect(await saveOrderSettings(owner, { ...input, depositPercent: '140', workDays: [] })).toEqual({
      ok: false,
      problems: { depositPercent: 'percent', workDays: 'workDays' },
    });
    expect(await saveOrderSettings(owner, input)).toEqual({ ok: true, changed: true });
    try {
      const person = await newCustomer();
      const design = await approvedDesign(person);
      const rushed = itemPrice({ base: design.total, addOns: [], quantity: 1, rush: true, rushPercent: 50, free: false }).total;
      const taken = await take(order(person, { kind: 'design', designId: design.id, version: 1 }, { rush: true, shownTotal: rushed }));
      expect((await getOrder(reception, String(taken.number)))?.total).toBe(rushed);
      const ctx = await newOrderContext(reception, person.customerId, null);
      expect(ctx?.settings).toMatchObject({ depositPercent: 40, rushPercent: 50, workDays: [6, 0, 1, 2, 3] });
    } finally {
      await saveOrderSettings(owner, { depositPercent: '50', rushPercent: '30', rushDaysPercent: '50', queuePercent: '50', workDays: ['6', '0', '1', '2', '3', '4'] });
    }
  });

  it('adds and changes garments and add-ons, never the thobe, and offers only what is on', async () => {
    await expect(saveAddOn(reception, null, { nameAr: 'x', nameEn: null, price: '1', needsEmbroidery: false, active: true })).rejects.toThrow(PermissionError);
    expect(await saveDirectGarment(owner, null, { kind: 'other', nameAr: '', nameEn: null, price: 'abc', workDays: '0', active: true })).toEqual({
      ok: false,
      reason: 'invalid',
      problems: { nameAr: 'required', price: 'price', workDays: 'workDays' },
    });
    const thobe = await withTenant(shop.tenantId, (tx) => tx.garmentType.findFirstOrThrow({ where: { code: 'thobe' }, select: { id: true } }));
    expect(await saveDirectGarment(owner, thobe.id, { kind: 'other', nameAr: 'ثوب', nameEn: null, price: '1', workDays: '1', active: true })).toEqual({
      ok: false,
      reason: 'notFound',
    });
    const bisht = await saveDirectGarment(owner, null, { kind: 'other', nameAr: 'بشت', nameEn: 'Bisht', price: '1400', workDays: '12', active: true });
    if (!bisht.ok) throw new Error('no bisht');
    expect(await saveDirectGarment(owner, bisht.id, { kind: 'other', nameAr: 'بشت', nameEn: 'Bisht', price: '1400', workDays: '12', active: true })).toEqual({
      ok: true,
      id: bisht.id,
      changed: false,
    });
    expect(await saveDirectGarment(owner, bisht.id, { kind: 'other', nameAr: 'بشت', nameEn: 'Bisht', price: '1500', workDays: '12', active: false })).toMatchObject({
      ok: true,
      changed: true,
    });
    const catalog = await getOrderCatalog(owner);
    expect(catalog.garments.find((g) => g.id === bisht.id)).toMatchObject({ price: 150_000, active: false });
    expect(catalog.garments.every((g) => g.kind === 'other' || g.kind === 'alteration')).toBe(true);
    const person = await newCustomer();
    const ctx = await newOrderContext(reception, person.customerId, null);
    expect(ctx?.garments.map((g) => g.id)).toEqual(expect.arrayContaining([abaya, alteration]));
    expect(ctx?.garments.map((g) => g.id)).not.toContain(bisht.id);
    expect(ctx?.addOns.map((a) => a.id)).toEqual([shop.addOnId, embroidery, cuffs]);
    expect(ctx?.branches.map((b) => b.id)).toEqual([shop.branchId]);
    expect(ctx?.workload.tailorPiecesPerDay).toBe(4);
    const changes = await withTenant(shop.tenantId, (tx) => tx.auditLog.count({ where: { action: 'price.garment_changed', entityId: bisht.id } }));
    expect(changes).toBe(2);
  });
});
