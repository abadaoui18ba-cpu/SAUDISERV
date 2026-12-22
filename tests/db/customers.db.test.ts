/**
 * Customers, profiles and measurements through the real services, as the app's database role:
 * search, unique numbers per shop, consent dates, the append-only history, permissions, and the
 * customer's rights (export and deletion).
 */
import { randomUUID } from 'node:crypto';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { fromMm, MEASURES, type Measure, type Measurements, type Unit } from '@/domain/measurements';
import type { Role } from '@/domain/roles';
import {
  customerAccessLog,
  deleteCustomer,
  exportCustomer,
  findByMobile,
  getCustomer,
  PROFILES_MAX,
  removeProfile,
  saveCustomer,
  saveMeasurements,
  saveProfile,
  saveQuickCheck,
  searchCustomers,
  type CustomerInput,
  type MeasurementsInput,
} from '@/server/customers';
import { withTenant } from '@/server/tenant';
import { PermissionError, type Viewer } from '@/server/viewer';
import { asOwner, createShop, dropShops, type TestShop } from './helpers';

let shop: TestShop;
let other: TestShop;
let owner: Viewer;
let reception: Viewer;
let tailor: Viewer;
let workshopBranchId: string;

/** Khalid's measurements in the prototype, in millimetres. */
const KHALID: Measurements = { length: 1480, shoulder: 470, sleeve: 620, chest: 1120, waist: 1040, hip: 1100, neck: 410, cuff: 240, hem: 620 };

/** The measurement form as the counter sends it. */
function typed(m: Measurements, source: MeasurementsInput['source'] = 'body', unit: Unit = 'cm', basedOn: string | null = null): MeasurementsInput {
  return { typed: Object.fromEntries(MEASURES.map((k) => [k, String(fromMm(m[k], unit))])) as Record<Measure, string>, unit, source, basedOn };
}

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

const input = (over: Partial<CustomerInput> = {}): CustomerInput => ({
  name: 'خالد الحربي',
  mobile: null,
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
  ...over,
});

async function create(over: Partial<CustomerInput> = {}): Promise<string> {
  const result = await saveCustomer(reception, null, input(over));
  if (!result.ok) throw new Error(result.reason);
  return result.id;
}

const auditOf = (entityId: string) =>
  withTenant(shop.tenantId, (tx) => tx.auditLog.findMany({ where: { entityId }, orderBy: { at: 'asc' }, select: { action: true, after: true } }));

beforeAll(async () => {
  [shop, other] = [await createShop('C1'), await createShop('C2')];
  [owner, reception, tailor] = [await viewerAs(shop, 'owner'), await viewerAs(shop, 'reception'), await viewerAs(shop, 'tailor')];
  workshopBranchId = (await withTenant(shop.tenantId, (tx) => tx.branch.create({ data: { nameAr: 'الورشة', kind: 'workshop' } }))).id;
});

afterAll(async () => {
  await dropShops([shop.tenantId, other.tenantId]);
});

describe('creating and changing customers', () => {
  it('gives a person a first profile of their own, and a company none', async () => {
    const made = await saveCustomer(reception, null, input({ name: 'ماجد الدوسري', mobile: '+966551110001' }));
    if (!made.ok) throw new Error(made.reason);
    const person = await getCustomer(reception, made.id);
    expect(person?.profiles).toMatchObject([{ name: 'ماجد الدوسري', relation: 'self', sets: [], freshness: { state: 'none' } }]);
    // The phone goes straight on to measure that person.
    expect(made.profileId).toBe(person?.profiles[0]?.id);

    const company = await getCustomer(
      reception,
      await create({ name: 'مدارس الروابي', mobile: '+966551110002', isCompany: true, vatNumber: '300000000000003', poNumber: 'PO-77', address: 'حي الملقا، الرياض' }),
    );
    expect(company).toMatchObject({ isCompany: true, vatNumber: '300000000000003', poNumber: 'PO-77', address: 'حي الملقا، الرياض', profiles: [] });
    expect(await saveCustomer(reception, null, input({ name: 'شركة', mobile: '+966551110015', isCompany: true }))).not.toHaveProperty('profileId');
    // Only a company keeps an address: its tax invoices print it.
    expect(await getCustomer(reception, await create({ name: 'سالم الدوسري', mobile: '+966551110014', address: 'حي النرجس' }))).toMatchObject({ address: null });
  });

  it('keeps a mobile number to one customer per shop, and says who has it', async () => {
    const first = await create({ name: 'فيصل العتيبي', mobile: '+966551110003' });
    expect(await saveCustomer(reception, null, input({ name: 'آخر', mobile: '+966551110003' }))).toEqual({
      ok: false,
      reason: 'mobileTaken',
      holderId: first,
    });
    // Another shop may have a customer with the same number (createShop gives both +966551234821).
    const there = await searchCustomers(await viewerAs(other, 'owner'), '0551234821');
    expect(there.exactId).toBe(other.customerId);
  });

  it('sends a customer without a phone to the printed receipt, without marketing consent', async () => {
    const id = await create({ name: 'أبو صالح', channel: 'sms', marketingConsent: true });
    expect(await getCustomer(reception, id)).toMatchObject({ mobile: null, channel: 'receipt', marketingConsent: false, marketingConsentAt: null });
  });

  it('records when marketing consent is given and withdrawn, in the customer and the audit log', async () => {
    const id = await create({ name: 'تركي الشمري', mobile: '+966551110004', marketingConsent: true });
    const given = (await getCustomer(reception, id))?.marketingConsentAt;
    expect(given).toBeInstanceOf(Date);

    expect(await saveCustomer(reception, id, input({ name: 'تركي الشمري', mobile: '+966551110004', marketingConsent: false }))).toEqual({ ok: true, id });
    const after = await getCustomer(reception, id);
    expect(after?.marketingConsent).toBe(false);
    expect(after?.marketingConsentAt?.getTime()).toBeGreaterThanOrEqual(given?.getTime() ?? Infinity);

    const log = await auditOf(id);
    expect(log.map((e) => e.action)).toEqual(['customer.created', 'customer.updated', 'customer.consent_withdrawn']);
    // Field names only: the audit log can't be deleted, so it keeps nothing personal.
    expect(log[1]?.after).toEqual({ changed: ['marketingConsent'] });
    expect(JSON.stringify(log)).not.toContain('تركي');
  });

  it('refuses a workshop, a closed branch or another shop’s branch as home branch', async () => {
    for (const homeBranchId of [workshopBranchId, other.branchId, randomUUID(), 'not-an-id']) {
      expect(await saveCustomer(reception, null, input({ homeBranchId }))).toEqual({ ok: false, reason: 'branchInvalid' });
    }
  });

  it('does not find or change another shop’s customer', async () => {
    expect(await getCustomer(reception, other.customerId)).toBeNull();
    expect(await saveCustomer(reception, other.customerId, input())).toEqual({ ok: false, reason: 'notFound' });
    expect(await saveProfile(reception, other.customerId, null, { name: 'x', relation: 'son', birthYear: null })).toEqual({
      ok: false,
      reason: 'notFound',
    });
  });
});

describe('search', () => {
  let khalid: string;
  let ahmad: string;

  beforeAll(async () => {
    khalid = await create({ name: 'خالد الحربى', mobile: '+966551234567' });
    ahmad = await create({ name: 'أحمد السُّبيعي', mobile: '+966559876543' });
  });

  it('finds Arabic names however the hamza, alef maqsura and diacritics were typed', async () => {
    const ids = async (typed: string) => (await searchCustomers(reception, typed)).items.map((c) => c.id);
    expect(await ids('خالد')).toContain(khalid);
    expect(await ids('الحربي')).toContain(khalid);
    expect(await ids('احمد السبيعي')).toEqual([ahmad]);
    expect(await ids('أحمد')).toContain(ahmad);
    expect(await ids('سبيع احم')).toEqual([ahmad]);
    expect(await ids('خالد السبيعي')).toEqual([]);
  });

  it('finds a name whose words were written joined, apart or with a hyphen', async () => {
    const abdullah = await create({ name: 'عبد الله القحطاني', mobile: null });
    const abdullahToo = await create({ name: 'عبدالله القحطاني', mobile: null });
    const harbi = await create({ name: 'Khalid Al-Harbi', mobile: null });
    const ids = async (typed: string) => (await searchCustomers(reception, typed)).items.map((c) => c.id);
    for (const typed of ['عبدالله القحطاني', 'عبد الله القحطاني', 'عبدالله']) expect(await ids(typed), typed).toEqual(expect.arrayContaining([abdullah, abdullahToo]));
    for (const typed of ['alharbi', 'al harbi', 'Al-Harbi']) expect(await ids(typed), typed).toContain(harbi);
  });

  it('opens the customer for a whole number written any way, and matches part of one', async () => {
    // The third is as WhatsApp copies it: between marks nobody sees.
    for (const typed of ['0551234567', '+966 55 123 4567', '\u202A+966 55 123 4567\u202C', '٠٥٥١٢٣٤٥٦٧', '00966551234567']) {
      expect((await searchCustomers(reception, typed)).exactId).toBe(khalid);
    }
    expect((await searchCustomers(reception, '0551239999')).exactId).toBeNull();
    const part = await searchCustomers(reception, '4567');
    expect(part.items.map((c) => c.id)).toContain(khalid);
    expect(part.exactId).toBeNull();
  });

  it('shows only the last four digits in the list', async () => {
    const found = (await searchCustomers(reception, 'خالد الحربي')).items.find((c) => c.id === khalid);
    expect(found).toEqual({ id: khalid, name: 'خالد الحربى', mobileTail: '4567', vip: false, isCompany: false });
  });

  it('treats % and _ as letters, not patterns', async () => {
    expect((await searchCustomers(reception, '%')).items).toEqual([]);
    expect((await searchCustomers(reception, '_')).items).toEqual([]);
  });

  it('never lists another shop’s customers', async () => {
    const all = await searchCustomers(reception, '');
    expect(all.items.map((c) => c.id)).not.toContain(other.customerId);
    expect(all.items.map((c) => c.id)).toContain(shop.customerId);
  });
});

describe('the phone starts from the mobile number', () => {
  it('finds the shop’s customer however the number is written', async () => {
    const id = await create({ name: 'عبدالعزيز', mobile: '+966551110016' });
    for (const typed of ['0551110016', '055 111 0016', '+966551110016', '966551110016', '٠٥٥١١١٠٠١٦']) {
      expect(await findByMobile(reception, typed)).toEqual({ kind: 'found', id });
    }
  });

  it('offers a new customer for a valid number no one has, and nothing for a number that is not one', async () => {
    expect(await findByMobile(reception, '0551110099')).toEqual({ kind: 'new', mobile: '+966551110099' });
    for (const typed of ['', '0551', '0451110099', 'خالد', '05511100990']) expect(await findByMobile(reception, typed)).toEqual({ kind: 'invalid' });
  });

  it('looks only in the shop’s own customers, and only for those who take orders', async () => {
    // createShop gives both shops a customer with +966551234821.
    expect(await findByMobile(reception, '0551234821')).toEqual({ kind: 'found', id: shop.customerId });
    expect(await findByMobile(await viewerAs(other, 'reception'), '0551234821')).toEqual({ kind: 'found', id: other.customerId });
    await expect(findByMobile(tailor, '0551234821')).rejects.toThrow(PermissionError);
  });
});

describe('profiles', () => {
  it('adds family members, up to the limit, and removes one without measurements', async () => {
    const id = await create({ name: 'عبدالله الزهراني', mobile: '+966551110005' });
    const son = await saveProfile(reception, id, null, { name: 'سعود', relation: 'son', birthYear: new Date().getFullYear() - 11 });
    expect(son.ok).toBe(true);
    const view = await getCustomer(reception, id);
    expect(view?.profiles.map((p) => [p.name, p.relation, p.child])).toEqual([
      ['عبدالله الزهراني', 'self', false],
      ['سعود', 'son', true],
    ]);

    for (let i = view?.profiles.length ?? 0; i < PROFILES_MAX; i++) {
      expect((await saveProfile(reception, id, null, { name: `مقاس ${i}`, relation: 'size', birthYear: null })).ok).toBe(true);
    }
    expect(await saveProfile(reception, id, null, { name: 'زائد', relation: 'size', birthYear: null })).toEqual({ ok: false, reason: 'tooMany' });

    if (!son.ok) throw new Error('no son');
    expect(await removeProfile(reception, id, son.id)).toEqual({ ok: true });
    const self = view?.profiles[0]?.id ?? '';
    await saveMeasurements(reception, id, self, typed(KHALID, 'body'));
    expect(await removeProfile(reception, id, self)).toEqual({ ok: false, reason: 'hasMeasurements' });
  });
});

describe('measurements', () => {
  let customerId: string;
  let profileId: string;

  beforeAll(async () => {
    customerId = await create({ name: 'خالد', mobile: '+966551110006' });
    profileId = (await getCustomer(reception, customerId))?.profiles[0]?.id ?? '';
  });

  it('saves a new dated set each time, never changing an earlier one', async () => {
    const first = await saveMeasurements(reception, customerId, profileId, typed(KHALID, 'body'));
    expect(first).toMatchObject({ ok: true, first: true, warnings: [] });
    expect(await saveMeasurements(reception, customerId, profileId, typed(KHALID, 'body'))).toEqual({ ok: false, reason: 'unchanged' });

    const second = await saveMeasurements(reception, customerId, profileId, typed({ ...KHALID, chest: 1080 }, 'body'));
    expect(second).toMatchObject({ ok: true, changed: ['chest'], first: false });

    const view = await getCustomer(reception, customerId);
    const sets = view?.profiles[0]?.sets ?? [];
    expect(sets.map((s) => s.values.chest)).toEqual([1080, 1120]);
    expect(sets[0]).toMatchObject({ source: 'body', takenByAr: reception.nameAr });
    expect(view?.profiles[0]?.freshness).toEqual({ state: 'valid', validDays: 365 });

    const log = await withTenant(shop.tenantId, (tx) =>
      tx.auditLog.findMany({ where: { action: 'measurement.created', entityId: second.ok ? second.setId : '' }, select: { after: true } }),
    );
    expect(log).toEqual([{ after: { customerId, profileId, source: 'body', changed: ['chest'] } }]);
  });

  it('returns the sanity warnings without blocking the save', async () => {
    const odd = await saveMeasurements(reception, customerId, profileId, typed({ ...KHALID, sleeve: 800, waist: 1500 }, 'body'));
    expect(odd).toMatchObject({ ok: true, warnings: ['sleeve', 'waist'] });
  });

  it('saves the same values again when the latest set is out of date or estimated', async () => {
    const id = await create({ name: 'نايف', mobile: '+966551110007' });
    const profile = (await getCustomer(reception, id))?.profiles[0]?.id ?? '';
    await withTenant(shop.tenantId, (tx) =>
      tx.measurementSet.create({ data: { profileId: profile, takenById: reception.staffId, source: 'body', takenAt: new Date(Date.now() - 400 * 864e5), ...KHALID } }),
    );
    expect((await getCustomer(reception, id))?.profiles[0]?.freshness).toEqual({ state: 'stale', validDays: 365 });
    expect(await saveMeasurements(reception, id, profile, typed(KHALID, 'body'))).toMatchObject({ ok: true, changed: [] });
    expect((await getCustomer(reception, id))?.profiles[0]?.freshness.state).toBe('valid');

    await saveMeasurements(reception, id, profile, typed(KHALID, 'estimate'));
    expect((await getCustomer(reception, id))?.profiles[0]?.freshness).toEqual({ state: 'estimated' });
    expect(await saveMeasurements(reception, id, profile, typed(KHALID, 'body'))).toMatchObject({ ok: true, changed: [] });
  });

  it('only confirms, on the phone, values still the same as a valid set, whatever its source', async () => {
    const id = await create({ name: 'مشعل', mobile: '+966551110017' });
    const profile = (await getCustomer(reception, id))?.profiles[0]?.id ?? '';
    await saveMeasurements(reception, id, profile, typed(KHALID, 'sample'));
    const phone = { ...typed(KHALID, 'body'), confirmsValid: true };
    expect(await saveMeasurements(reception, id, profile, phone)).toEqual({ ok: false, reason: 'unchanged' });
    expect((await getCustomer(reception, id))?.profiles[0]?.sets).toHaveLength(1);
    // At the counter, the same values taken on the body are a new set.
    expect(await saveMeasurements(reception, id, profile, typed(KHALID, 'body'))).toMatchObject({ ok: true, changed: [] });

    // Out of date, the same values are saved again: the staff has measured again.
    const old = await create({ name: 'متعب', mobile: '+966551110018' });
    const person = (await getCustomer(reception, old))?.profiles[0]?.id ?? '';
    await withTenant(shop.tenantId, (tx) =>
      tx.measurementSet.create({ data: { profileId: person, takenById: reception.staffId, source: 'body', takenAt: new Date(Date.now() - 400 * 864e5), ...KHALID } }),
    );
    expect(await saveMeasurements(reception, old, person, phone)).toMatchObject({ ok: true, changed: [] });
    expect((await getCustomer(reception, old))?.profiles[0]?.freshness.state).toBe('valid');
  });

  it('runs the quick check on real measurements only, and flags a change over 3 cm', async () => {
    const id = await create({ name: 'سلمان', mobile: '+966551110008' });
    const profile = (await getCustomer(reception, id))?.profiles[0]?.id ?? '';
    const check = { length: '148', chest: '112', sleeve: '62' };
    expect(await saveQuickCheck(reception, id, profile, check)).toEqual({ ok: false, reason: 'notMeasured' });
    await saveMeasurements(reception, id, profile, typed(KHALID, 'estimate'));
    expect(await saveQuickCheck(reception, id, profile, check)).toEqual({ ok: false, reason: 'notMeasured' });

    await saveMeasurements(reception, id, profile, typed(KHALID, 'body'));
    expect(await saveQuickCheck(reception, id, profile, { length: '١٤٩', chest: '112', sleeve: '62' })).toMatchObject({ ok: true, bigChange: false });
    expect(await saveQuickCheck(reception, id, profile, { length: '149', chest: '116', sleeve: '62' })).toMatchObject({ ok: true, bigChange: true });
    expect(await saveQuickCheck(reception, id, profile, { length: '', chest: '500', sleeve: '62' })).toEqual({
      ok: false,
      reason: 'invalid',
      errors: { length: 'format', chest: 'range' },
    });

    const latest = (await getCustomer(reception, id))?.profiles[0]?.sets[0];
    expect(latest).toMatchObject({ source: 'quick', values: { ...KHALID, length: 1490, chest: 1160 } });
  });

  it('refuses values outside 10 to 250 cm, and what is not a number', async () => {
    const input = typed(KHALID);
    expect(await saveMeasurements(reception, customerId, profileId, { ...input, typed: { ...input.typed, length: '1480', neck: '4l', cuff: '' } })).toEqual({
      ok: false,
      reason: 'invalid',
      errors: { length: 'range', neck: 'format', cuff: 'format' },
    });
  });

  it('keeps untouched values exact when saving in inches, and reads Arabic digits and commas', async () => {
    const id = await create({ name: 'يزيد', mobile: '+966551110012' });
    const profile = (await getCustomer(reception, id))?.profiles[0]?.id ?? '';
    await saveMeasurements(reception, id, profile, typed(KHALID));
    // 1480 mm shows as 58.3 in, which is 1481 mm: unchanged values keep the set's millimetres.
    expect(await saveMeasurements(reception, id, profile, typed(KHALID, 'body', 'in'))).toEqual({ ok: false, reason: 'unchanged' });
    const inches = typed(KHALID, 'body', 'in');
    const saved = await saveMeasurements(reception, id, profile, { ...inches, typed: { ...inches.typed, chest: '٤٥٫٥' } });
    expect(saved).toMatchObject({ ok: true, changed: ['chest'] });
    expect((await getCustomer(reception, id))?.profiles[0]?.sets[0]?.values).toEqual({ ...KHALID, chest: 1156 });
  });

  it('starts a new version from an earlier one that was being viewed', async () => {
    const id = await create({ name: 'زياد', mobile: '+966551110013' });
    const profile = (await getCustomer(reception, id))?.profiles[0]?.id ?? '';
    await saveMeasurements(reception, id, profile, typed(KHALID));
    await saveMeasurements(reception, id, profile, typed({ ...KHALID, waist: 1000 }));
    const earlier = (await getCustomer(reception, id))?.profiles[0]?.sets[1];
    expect(earlier?.values.waist).toBe(1040);
    const back = await saveMeasurements(reception, id, profile, typed(KHALID, 'body', 'in', earlier?.id ?? null));
    expect(back).toMatchObject({ ok: true, changed: ['waist'] });
    expect((await getCustomer(reception, id))?.profiles[0]?.sets[0]?.values).toEqual(KHALID);
  });

  it('is for the owner and the front desk, not the workshop', async () => {
    expect((await saveMeasurements(owner, customerId, profileId, typed({ ...KHALID, neck: 420 }, 'body'))).ok).toBe(true);
    await expect(saveMeasurements(tailor, customerId, profileId, typed(KHALID, 'body'))).rejects.toThrow(PermissionError);
    await expect(getCustomer(tailor, customerId)).rejects.toThrow(PermissionError);
    await expect(searchCustomers(tailor, '')).rejects.toThrow(PermissionError);
    const driver = await viewerAs(shop, 'driver');
    await expect(saveCustomer(driver, null, input())).rejects.toThrow(PermissionError);
  });
});

describe('access log', () => {
  it('logs who opened a customer, once per ten minutes, and shows it to the owner only', async () => {
    const id = await create({ name: 'بندر', mobile: '+966551110009' });
    await getCustomer(reception, id);
    await getCustomer(reception, id);
    await getCustomer(owner, id);
    const entries = await customerAccessLog(owner, id);
    expect(entries.map((e) => [e.action, e.staffNameAr])).toEqual([
      ['customer.view', owner.nameAr],
      ['customer.view', reception.nameAr],
    ]);
    await expect(customerAccessLog(reception, id)).rejects.toThrow(PermissionError);
  });
});

describe('the customer’s rights', () => {
  it('exports everything held about a customer, for the owner only, and logs it', async () => {
    const id = await create({ name: 'راكان', mobile: '+966551110010', notes: 'يفضل الكم أطول', marketingConsent: true });
    const profile = (await getCustomer(reception, id))?.profiles[0]?.id ?? '';
    await saveMeasurements(reception, id, profile, typed(KHALID, 'body'));

    await expect(exportCustomer(reception, id)).rejects.toThrow(PermissionError);
    const data = await exportCustomer(owner, id);
    expect(data?.customer).toMatchObject({ name: 'راكان', mobile: '+966551110010', notes: 'يفضل الكم أطول', marketingConsent: true, company: null });
    expect(data?.customer.marketingConsentAt).toMatch(/^\d{4}-\d\d-\d\dT/);
    expect(data?.profiles[0]?.measurements[0]).toMatchObject({ source: 'body', recordedBy: reception.nameAr, cm: { length: 148, chest: 112, cuff: 24 } });

    expect((await customerAccessLog(owner, id)).map((e) => e.action)).toContain('customer.export');
    expect((await auditOf(id)).map((e) => e.action)).toContain('customer.exported');
  });

  it('deletes a customer with their profiles and measurements, for the owner only', async () => {
    const id = await create({ name: 'مشعل', mobile: '+966551110011' });
    const profile = (await getCustomer(reception, id))?.profiles[0]?.id ?? '';
    await saveMeasurements(reception, id, profile, typed(KHALID, 'body'));

    await expect(deleteCustomer(reception, id)).rejects.toThrow(PermissionError);
    expect(await deleteCustomer(owner, id)).toEqual({ ok: true, kept: 0 });
    expect(await getCustomer(owner, id)).toBeNull();
    expect(await deleteCustomer(owner, id)).toEqual({ ok: false, reason: 'notFound' });

    const left = await asOwner(async (c) => {
      const q = async (sql: string) => Number((await c.query<{ n: string }>(sql, [profile])).rows[0]?.n);
      return {
        profiles: await q('SELECT count(*) AS n FROM customer_profiles WHERE id = $1'),
        sets: await q('SELECT count(*) AS n FROM measurement_sets WHERE profile_id = $1'),
      };
    });
    expect(left).toEqual({ profiles: 0, sets: 0 });
    expect((await auditOf(id)).map((e) => e.action)).toContain('customer.deleted');
  });
});
