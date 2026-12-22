/**
 * The design studio through the real services, as the app's database role (brief rule 4 and
 * rule 11): the shop's catalog and prices, versions and locking, the approval link, change
 * requests, approval with a signature, permissions, and what the link never shows.
 */
import { randomUUID } from 'node:crypto';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { designPrice, specFields, type DesignSpec } from '@/domain/catalog';
import { CHANGE_REQUESTS_PER_LINK } from '@/domain/design';
import type { Role } from '@/domain/roles';
import { getCatalogSettings, getShopCatalog, saveChoices, saveGarments, sectionKeys, type CatalogSection } from '@/server/catalog';
import { deleteCustomer, exportCustomer, removeProfile } from '@/server/customers';
import {
  approveAtCounter,
  copyDesign,
  createDesign,
  customerDesigns,
  getDesign,
  LINKS_PER_DAY,
  openDesignId,
  saveDesign,
  sendDesign,
  stopLink,
  studioLists,
  type CounterApproval,
} from '@/server/designs';
import { approveByLink, openLink, requestChange } from '@/server/links';
import { readPng, writePng } from '@/server/png';
import { getFile } from '@/server/storage';
import { withTenant } from '@/server/tenant';
import { PermissionError, type Viewer } from '@/server/viewer';
import { designPng, signaturePng, withSecondHeader } from './drawn';
import { asAppRole, asOwner, createShop, dropShops, sendQueued, TEST_SPEC, type TestShop } from './helpers';

let shop: TestShop;
let other: TestShop;
let owner: Viewer;
let reception: Viewer;
let tailor: Viewer;
let foreign: Viewer;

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

const spec = (over: Partial<DesignSpec> = {}, options: Partial<DesignSpec['options']> = {}): DesignSpec => {
  const base = TEST_SPEC as unknown as DesignSpec;
  return { ...base, ...over, options: { ...base.options, ...options } };
};

/** A new customer of the test shop with one person, measured, and a mobile number. */
async function newCustomer(over: { mobile?: string | null; channel?: 'whatsapp' | 'sms' | 'receipt'; notes?: string } = {}) {
  return withTenant(shop.tenantId, async (tx) => {
    const customer = await tx.customer.create({
      data: {
        name: 'خالد الحربي',
        nameKey: 'خالد الحربي',
        mobile: over.mobile === undefined ? `+9665${String(Math.floor(Math.random() * 1e8)).padStart(8, '0')}` : over.mobile,
        channel: over.channel ?? 'whatsapp',
        notes: over.notes ?? null,
        homeBranchId: shop.branchId,
      },
    });
    const profile = await tx.customerProfile.create({ data: { customerId: customer.id, name: 'خالد', relation: 'self' } });
    await tx.measurementSet.create({
      data: {
        profileId: profile.id,
        takenById: shop.staffId,
        source: 'body',
        ...{ length: 1480, shoulder: 470, sleeve: 620, chest: 1120, waist: 1040, hip: 1100, neck: 410, cuff: 240, hem: 620 },
      },
    });
    return { customerId: customer.id, profileId: profile.id };
  });
}

async function newDesign(s: DesignSpec = spec(), over: Parameters<typeof newCustomer>[0] = {}) {
  const person = await newCustomer(over);
  const created = await createDesign(reception, person.customerId, person.profileId, specFields(s));
  if (!created.ok) throw new Error(`design not created: ${JSON.stringify(created)}`);
  return { ...person, id: created.id };
}

const designOf = async (id: string) => {
  const d = await getDesign(reception, id);
  if (!d) throw new Error('no design');
  return d;
};

/** Sends the design and returns the token from the message in the development outbox. */
async function send(id: string): Promise<string> {
  const d = await designOf(id);
  const sent = await sendDesign(reception, id, d.revision);
  if (!sent.ok) throw new Error(`not sent: ${sent.reason}`);
  const token = /\/l\/([A-Za-z0-9_-]{43})$/.exec(sent.url)?.[1];
  if (!token) throw new Error(`no token in ${sent.url}`);
  return token;
}

const files = (ink = true) => ({ signature: signaturePng(ink), image: designPng() });

async function totalOf(id: string): Promise<number> {
  const d = await designOf(id);
  if (!d.price) throw new Error('no price');
  return d.price.total;
}

const approvalsLogged = (id: string) =>
  withTenant(shop.tenantId, (tx) => tx.auditLog.findMany({ where: { action: 'design.approved', entityId: id }, select: { actorId: true, entity: true, after: true } }));

const eventsOf = (id: string) =>
  withTenant(shop.tenantId, (tx) => tx.designEvent.findMany({ where: { designId: id }, orderBy: [{ at: 'asc' }, { id: 'asc' }], select: { kind: true, version: true } }));

beforeAll(async () => {
  [shop, other] = [await createShop('D1'), await createShop('D2')];
  [owner, reception, tailor] = [await viewerAs(shop, 'owner'), await viewerAs(shop, 'reception'), await viewerAs(shop, 'tailor')];
  foreign = await viewerAs(other, 'owner');
});

afterAll(async () => {
  await dropShops([shop.tenantId, other.tenantId]);
});

describe("the shop's catalog", () => {
  it('prices the thobe from its garment type and keeps only what the shop changed', async () => {
    expect(await getShopCatalog(reception)).toEqual({ vat: false, thobe: 28_000, kidThobe: null, prices: { 'collar.qatari': 2_500 }, off: [] });
    expect((await getCatalogSettings(owner)).garments).toEqual([
      { code: 'thobe', price: 28_000, workDays: 5 },
      { code: 'kid_thobe', price: null, workDays: null },
    ]);
  });

  it("sets the thobe's and the boy's thobe's price and working days, and stops the boy's thobe", async () => {
    expect(
      await saveGarments(owner, { thobe: { price: '٢٨٠', workDays: '5' }, kid_thobe: { price: '170.50', workDays: '' } }),
    ).toEqual({ ok: false, problems: { 'kid_thobe.workDays': 'both' } });
    expect(await saveGarments(owner, { thobe: { price: '', workDays: '' }, kid_thobe: { price: '', workDays: '' } })).toEqual({
      ok: false,
      problems: { 'thobe.price': 'required', 'thobe.workDays': 'required' },
    });
    expect(await saveGarments(owner, { thobe: { price: '0', workDays: '200' }, kid_thobe: { price: '', workDays: '' } })).toEqual({
      ok: false,
      problems: { 'thobe.price': 'price', 'thobe.workDays': 'workDays' },
    });

    expect(await saveGarments(owner, { thobe: { price: '280', workDays: '5' }, kid_thobe: { price: '170.50', workDays: '4' } })).toEqual({
      ok: true,
      changed: true,
    });
    expect(await getShopCatalog(reception)).toMatchObject({ thobe: 28_000, kidThobe: 17_050 });
    expect(await saveGarments(owner, { thobe: { price: '280', workDays: '5' }, kid_thobe: { price: '170.50', workDays: '4' } })).toEqual({
      ok: true,
      changed: false,
    });

    expect(await saveGarments(owner, { thobe: { price: '280', workDays: '5' }, kid_thobe: { price: '', workDays: '' } })).toEqual({ ok: true, changed: true });
    expect(await getShopCatalog(reception)).toMatchObject({ kidThobe: null });
    const log = await withTenant(shop.tenantId, (tx) => tx.auditLog.findMany({ where: { action: 'price.garment_changed' } }));
    expect(log).toHaveLength(2);
  });

  it('saves extra charges and switches choices off, one section at a time', async () => {
    const result = await saveChoices(owner, 'options', {
      prices: { 'cuff.kabak': '25', 'collar.qatari': '', 'trim.tone': '60' },
      offered: new Set(sectionKeys('options').filter((k) => k !== 'collar.omani')),
    });
    expect(result).toEqual({ ok: true, changed: 4 });
    expect(await getShopCatalog(reception)).toMatchObject({
      prices: { 'cuff.kabak': 2_500, 'trim.tone': 6_000 },
      off: ['collar.omani'],
    });
    // A choice back to "offered, no extra charge" keeps no row.
    const rows = await withTenant(shop.tenantId, (tx) => tx.catalogChoice.findMany({ select: { key: true } }));
    expect(rows.map((r) => r.key).sort()).toEqual(['collar.omani', 'cuff.kabak', 'trim.tone']);
  });

  it('refuses bad prices and a list left with nothing to choose', async () => {
    expect(await saveChoices(owner, 'cloth', { prices: { 'cloth.sw': '1٤٠,٥٠٠' }, offered: new Set(['cloth.jp', 'cloth.sw']) })).toEqual({
      ok: false,
      reason: 'invalid',
      problems: { 'cloth.sw': 'price' },
    });
    expect(await saveChoices(owner, 'cloth', { prices: {}, offered: new Set(['cloth.jp']) })).toEqual({ ok: false, reason: 'emptyList', lists: ['pattern'] });
    // Swiss cotton's extra, and three cloths and two weaves switched off.
    expect(await saveChoices(owner, 'cloth', { prices: { 'cloth.sw': '140' }, offered: new Set(['cloth.jp', 'cloth.sw', 'pattern.plain']) })).toEqual({
      ok: true,
      changed: 6,
    });
    expect(await saveChoices(owner, 'monogram', { prices: { monogram: '20' }, offered: new Set(['monogram']) })).toEqual({ ok: true, changed: 1 });
    // The section comes bound into the page's form: one the page doesn't have is refused.
    for (const section of ['constructor', 'toString', '__proto__', 'garments']) {
      expect(sectionKeys(section as CatalogSection)).toEqual([]);
      expect(await saveChoices(owner, section as CatalogSection, { prices: {}, offered: new Set() })).toEqual({ ok: false, reason: 'section' });
    }
    expect((await getShopCatalog(reception)).off).toEqual(expect.arrayContaining(['cloth.sat', 'cloth.wl', 'cloth.ln', 'pattern.stripe', 'pattern.twill']));
  });

  it('is the owner’s to change', async () => {
    await expect(saveChoices(reception, 'monogram', { prices: {}, offered: new Set() })).rejects.toThrow(PermissionError);
    await expect(saveGarments(reception, { thobe: { price: '1', workDays: '1' }, kid_thobe: { price: '', workDays: '' } })).rejects.toThrow(PermissionError);
    await expect(getCatalogSettings(reception)).rejects.toThrow(PermissionError);
    await expect(getShopCatalog(tailor)).rejects.toThrow(PermissionError);
  });
});

describe('designs and versions', () => {
  it('starts a design with the next number, and refuses choices the shop does not offer', async () => {
    const person = await newCustomer();
    const refused = await createDesign(reception, person.customerId, person.profileId, specFields(spec({ cloth: 'sat' }, { collar: 'omani' })));
    expect(refused).toEqual({ ok: false, reason: 'invalid', problems: { cloth: 'notOffered', collar: 'notOffered' } });

    const created = await createDesign(reception, person.customerId, person.profileId, specFields(spec({ monogram: 'kh' }, { cuff: 'kabak' })));
    expect(created).toMatchObject({ ok: true, version: 1, newVersion: false });
    const d = await designOf(created.ok ? created.id : '');
    // createShop took design number 1.
    expect(d).toMatchObject({ number: 2, status: 'draft', version: 1, revision: 1, spec: { monogram: 'KH' } });
    expect(d.price).toEqual({
      lines: [
        { kind: 'garment', garment: 'thobe', amount: 28_000 },
        { kind: 'option', group: 'cuff', option: 'kabak', amount: 2_500 },
        { kind: 'monogram', text: 'KH', amount: 2_000 },
      ],
      total: 32_500,
    });
    expect(d.events).toMatchObject([{ kind: 'created', version: 1, staffNameAr: reception.nameAr }]);
  });

  it('keeps the version of a draft, refuses an unchanged or out-of-date save', async () => {
    const { id } = await newDesign();
    const changed = await saveDesign(reception, id, 1, specFields(spec({ colour: '#3f5b4a' })));
    expect(changed).toEqual({ ok: true, id, version: 1, revision: 2, newVersion: false });
    expect(await designOf(id)).toMatchObject({ version: 1, revision: 2, spec: { colour: '#3F5B4A' } });
    expect(await saveDesign(reception, id, 2, specFields(spec({ colour: '#3F5B4A' })))).toEqual({ ok: false, reason: 'unchanged' });
    expect(await saveDesign(owner, id, 1, specFields(spec({ colour: 'W-01' })))).toEqual({ ok: false, reason: 'stale' });
  });

  it('starts the next version when the customer has seen the design, and the old link goes out of date', async () => {
    const { id } = await newDesign();
    const token = await send(id);
    const sent = await designOf(id);
    expect(sent).toMatchObject({ status: 'sent', version: 1, link: { version: 1, state: 'open', openedAt: null } });

    const edited = await saveDesign(reception, id, sent.revision, specFields(spec({}, { placket: 'hidden' })));
    expect(edited).toEqual({ ok: true, id, version: 2, revision: sent.revision + 1, newVersion: true });
    expect(await designOf(id)).toMatchObject({ status: 'draft', version: 2, link: null });
    expect(await openLink(token)).toMatchObject({ state: 'outdated', design: null });
    expect(await eventsOf(id)).toEqual([
      { kind: 'created', version: 1 },
      { kind: 'sent', version: 1 },
      { kind: 'new_version', version: 2 },
    ]);
  });

  it('copies a design into a new draft for the same person', async () => {
    const { id, customerId } = await newDesign(spec({ colour: 'W-01' }));
    const copy = await copyDesign(reception, id);
    expect(copy.ok).toBe(true);
    const d = await designOf(copy.ok ? copy.id : '');
    expect(d).toMatchObject({ status: 'draft', version: 1, spec: { colour: 'W-01' }, person: { customerId } });
    expect(d.events[0]).toMatchObject({ kind: 'copied', note: `D-${(await designOf(id)).number}` });
    expect((await customerDesigns(reception, customerId)).map((x) => x.id).sort()).toEqual([id, d.id].sort());
  });

  it('lists the designs in progress and the latest approvals', async () => {
    const lists = await studioLists(reception);
    expect(lists.open.length).toBeGreaterThan(0);
    for (const item of lists.open) expect(['draft', 'sent', 'changes']).toContain(item.status);
  });
});

describe('sending for approval', () => {
  it('needs a number and a customer who takes messages', async () => {
    const none = await newDesign(spec(), { mobile: null });
    expect(await sendDesign(reception, none.id, 1)).toEqual({ ok: false, reason: 'noMobile' });
    const receipt = await newDesign(spec(), { channel: 'receipt' });
    expect(await sendDesign(reception, receipt.id, 1)).toEqual({ ok: false, reason: 'noMessages' });
  });

  it('sends a message in the customer’s language with the private link, and not twice in a row', async () => {
    const { id } = await newDesign();
    const d = await designOf(id);
    const sent = await sendDesign(reception, id, d.revision);
    expect(sent).toMatchObject({ ok: true, mobile: d.person.mobile });
    // The message waits in the shop's outbox with its link left out, until it goes.
    const queued = await withTenant(shop.tenantId, (tx) => tx.outboundMessage.findFirstOrThrow({ where: { designId: id }, select: { kind: true, status: true, body: true, channel: true } }));
    expect(queued).toMatchObject({ kind: 'approval', status: 'queued', channel: 'whatsapp' });
    expect(queued.body).toContain('{link}');
    expect(await sendQueued(shop.tenantId)).toContain('sent');
    const message = await asOwner(async (client) => (await client.query('SELECT body, channel FROM dev_outbox WHERE to_number = $1 ORDER BY created_at DESC LIMIT 1', [d.person.mobile])).rows[0]);
    expect(message.body).toContain(`D-${d.number}`);
    expect(message.body).toMatch(/^محل D1: تصميم ثوبك/);
    expect(message.body).not.toMatch(/your thobe design/);
    expect(message.body).toContain(sent.ok ? sent.url : 'none');
    expect(message.channel).toBe('whatsapp');

    expect(await sendDesign(reception, id, d.revision)).toEqual({ ok: false, reason: 'stale' });
    const again = await sendDesign(reception, id, (await designOf(id)).revision);
    expect(again).toMatchObject({ ok: false, reason: 'tooSoon' });
  });

  it('sends a new version at once, without the wait for sending the same version again', async () => {
    const { id } = await newDesign();
    await send(id);
    const sent = await designOf(id);
    const saved = await saveDesign(reception, id, sent.revision, specFields(spec({}, { fit: 'loose' })));
    expect(saved).toMatchObject({ ok: true, version: 2 });
    const v2 = await designOf(id);
    expect(await sendDesign(reception, id, v2.revision)).toMatchObject({ ok: true });
  });

  it('stores only the hash of the token, and a newer link replaces the older one', async () => {
    const { id } = await newDesign();
    const first = await send(id);
    // Let the shop send again without waiting a minute.
    await asOwner((client) => client.query("UPDATE design_events SET at = at - interval '2 minutes' WHERE design_id = $1", [id]));
    const second = await send(id);
    const rows = await withTenant(shop.tenantId, (tx) => tx.designLink.findMany({ where: { designId: id }, orderBy: { createdAt: 'asc' } }));
    expect(rows).toHaveLength(2);
    for (const row of rows) expect(row.tokenHash).toMatch(/^[0-9a-f]{64}$/);
    expect(JSON.stringify(rows)).not.toContain(first);
    expect(JSON.stringify(rows)).not.toContain(second);
    expect(await openLink(first)).toMatchObject({ state: 'stopped', design: null });
    expect(await openLink(second)).toMatchObject({ state: 'open' });
  });

  it("sends at most the shop's daily number of links", async () => {
    const { id } = await newDesign();
    const other = await newDesign();
    // The shop has sent its day's links (made here as events on another design).
    await asOwner((client) =>
      client.query(
        `INSERT INTO design_events (id, tenant_id, design_id, version, kind, channel, at)
         SELECT gen_random_uuid(), $1, $2, 1, 'sent', 'sms', now() - interval '1 hour' FROM generate_series(1, $3::int)`,
        [shop.tenantId, other.id, LINKS_PER_DAY],
      ),
    );
    expect(await sendDesign(reception, id, 1)).toEqual({ ok: false, reason: 'dailyLimit' });
    // A day later they no longer count.
    await asOwner((client) => client.query("UPDATE design_events SET at = at - interval '1 day' WHERE design_id = $1", [other.id]));
    expect(await sendDesign(reception, id, 1)).toMatchObject({ ok: true });
  });

  it('cannot send a design without a price, or with a choice the shop no longer offers', async () => {
    const { id } = await newDesign(spec({}, { side: 'phone' }));
    // The shop stops offering the phone pocket after the design was made.
    await saveChoices(owner, 'options', {
      prices: { 'cuff.kabak': '25', 'trim.tone': '60' },
      offered: new Set(sectionKeys('options').filter((k) => k !== 'collar.omani' && k !== 'side.phone')),
    });
    expect(await sendDesign(reception, id, 1)).toEqual({ ok: false, reason: 'notOffered' });
    const page = await designOf(id);
    expect(page.status).toBe('draft');
  });
});

describe('the approval link (rule 11)', () => {
  it('shows the design and its price, and nothing internal', async () => {
    const { id } = await newDesign(spec(), { notes: 'ملاحظة داخلية: يدفع متأخراً', mobile: '+966551112233' });
    const token = await send(id);
    const page = await openLink(token);
    expect(page).toMatchObject({
      state: 'open',
      design: { number: expect.stringMatching(/^D-\d+$/), version: 1, personName: 'خالد', kid: false },
      changeRequestsLeft: CHANGE_REQUESTS_PER_LINK,
      changeRequest: null,
    });
    expect(page?.design?.price?.total).toBe(await totalOf(id));
    const shown = JSON.stringify(page);
    expect(shown).not.toContain('ملاحظة داخلية');
    expect(shown).not.toContain(reception.nameAr);
    expect(shown).not.toContain('551112233');
    // The person's measurements shape nothing on the link: none are sent.
    expect(shown).not.toContain('1480');
    expect((await designOf(id)).link?.openedAt).toBeInstanceOf(Date);
  });

  it('a messaging app that fetches the link for its preview hasn’t opened it', async () => {
    const { id } = await newDesign();
    const token = await send(id);
    expect(await openLink(token, false)).toMatchObject({ state: 'open' });
    expect((await designOf(id)).link?.openedAt).toBeNull();
  });

  it("gives the shop's phone, the customer's branch first", async () => {
    const { id } = await newDesign();
    const token = await send(id);
    expect(await openLink(token)).toMatchObject({ phone: null });
    await withTenant(shop.tenantId, async (tx) => {
      await tx.branch.create({ data: { nameAr: 'فرع آخر', kind: 'showroom', phone: '+966112000000', sortOrder: -1 } });
    });
    expect(await openLink(token)).toMatchObject({ phone: '+966112000000' });
    await withTenant(shop.tenantId, (tx) => tx.branch.update({ where: { id: shop.branchId }, data: { phone: '+966114000000' } }));
    expect(await openLink(token)).toMatchObject({ phone: '+966114000000' });
    await withTenant(shop.tenantId, async (tx) => {
      await tx.branch.update({ where: { id: shop.branchId }, data: { phone: null } });
      await tx.branch.deleteMany({ where: { nameAr: 'فرع آخر' } });
    });
  });

  it('shows no name and no design once the link is stopped: it may have gone to the wrong number', async () => {
    const { id } = await newDesign();
    const token = await send(id);
    expect(await stopLink(reception, id)).toEqual({ ok: true });
    const page = await openLink(token);
    expect(page).toMatchObject({ state: 'stopped', design: null, changeRequest: null });
    expect(JSON.stringify(page)).not.toContain('خالد');
  });

  it('opens nothing for a wrong, made-up or other token', async () => {
    expect(await openLink('nope')).toBeNull();
    expect(await openLink('A'.repeat(43))).toBeNull();
    expect(await openLink(shop.linkToken.replace(/.$/, (c) => (c === 'A' ? 'B' : 'A')))).toBeNull();
  });

  it('lets the customer ask for changes, up to a limit, and the studio sees the note', async () => {
    const { id } = await newDesign();
    const token = await send(id);
    expect(await requestChange(token, '   ')).toEqual({ ok: false, reason: 'note' });
    expect(await requestChange(token, 'x'.repeat(501))).toEqual({ ok: false, reason: 'note' });
    expect(await requestChange(token, ' الكم أطول  بسنتيمتر ')).toEqual({ ok: true });
    expect(await designOf(id)).toMatchObject({ status: 'changes', changeNote: 'الكم أطول بسنتيمتر', version: 1 });
    expect(await openLink(token)).toMatchObject({ state: 'open', changeRequest: { note: 'الكم أطول بسنتيمتر' }, changeRequestsLeft: CHANGE_REQUESTS_PER_LINK - 1 });
    for (let i = 1; i < CHANGE_REQUESTS_PER_LINK; i++) expect(await requestChange(token, `طلب ${i}`)).toEqual({ ok: true });
    expect(await requestChange(token, 'one more')).toEqual({ ok: false, reason: 'limit' });

    // A change from the studio after a request starts the next version.
    const d = await designOf(id);
    expect(await saveDesign(reception, id, d.revision, specFields(spec({ colour: 'W-01' })))).toMatchObject({ ok: true, version: 2, newVersion: true });
    expect(await requestChange(token, 'again')).toEqual({ ok: false, reason: 'closed' });
  });

  it('approves with a signature: the version is frozen with its price, person and measurements', async () => {
    const { id, customerId } = await newDesign(spec({ monogram: 'KH' }, { cuff: 'kabak' }));
    const token = await send(id);
    const total = await totalOf(id);
    expect(await approveByLink(token, total + 100, files())).toEqual({ ok: false, reason: 'priceChanged' });
    expect(await approveByLink(token, total, files(false))).toEqual({ ok: false, reason: 'signature' });
    // Without transparency the ink can't be told from the box; a second header must not change the size read.
    expect(await approveByLink(token, total, { ...files(), signature: signaturePng(true, { opaque: true }) })).toEqual({ ok: false, reason: 'signature' });
    expect(await approveByLink(token, total, { ...files(), signature: withSecondHeader(signaturePng(), 50_000_000, 1) })).toEqual({ ok: false, reason: 'signature' });
    expect(await approveByLink(token, total, { signature: signaturePng(), image: signaturePng() })).toEqual({ ok: false, reason: 'image' });
    expect(await approveByLink(token, total, { ...files(), image: withSecondHeader(designPng(), 384, 577) })).toEqual({ ok: false, reason: 'image' });

    expect(await approveByLink(token, total, files())).toEqual({ ok: true });
    const d = await designOf(id);
    expect(d).toMatchObject({ status: 'approved', version: 1, approval: { channel: 'link', total, hasSignature: true, hasImage: true, staffNameAr: null } });
    expect(await openLink(token)).toMatchObject({ state: 'approved', design: { price: { total } } });
    expect(await approveByLink(token, total, files())).toEqual({ ok: false, reason: 'approved' });

    const approval = await withTenant(shop.tenantId, (tx) => tx.designApproval.findFirstOrThrow({ where: { designId: id } }));
    expect(approval.snapshot).toMatchObject({
      number: d.number,
      version: 1,
      garment: 'thobe',
      spec: { monogram: 'KH', options: { cuff: 'kabak' } },
      price: { total },
      person: { name: 'خالد', relation: 'self', child: false },
      measurements: { source: 'body', state: 'valid', mm: { length: 1480, chest: 1120 } },
    });
    const signature = await getFile(approval.signatureKey ?? '');
    expect(signature?.contentType).toBe('image/png');
    // Stored as this server wrote it again from the pixels, not the bytes that were sent.
    const size = { width: 640, height: 200 };
    expect(new Uint8Array(await new Response(signature?.body).arrayBuffer())).toEqual(new Uint8Array(writePng(readPng(signaturePng(), size)!)));
    expect(approval.imageKey).toMatch(new RegExp(`^shops/${shop.tenantId}/design/.+\\.png$`));
    const picture = await getFile(approval.imageKey ?? '');
    expect(picture?.contentType).toBe('image/png');
    expect(new Uint8Array(await new Response(picture?.body).arrayBuffer())).toEqual(new Uint8Array(writePng(readPng(designPng(), { width: 384, height: 576 })!)));
    expect(await eventsOf(id)).toEqual([
      { kind: 'created', version: 1 },
      { kind: 'sent', version: 1 },
      { kind: 'approved_link', version: 1 },
    ]);
    // In the activity log, by nobody of the shop: the customer approved through the link.
    expect(await approvalsLogged(id)).toEqual([
      { actorId: null, entity: 'design', after: { number: d.number, version: 1, channel: 'link', total, customerId } },
    ]);

    // Locked: an edit starts version 2, which needs approval again; the approval stays.
    expect(await saveDesign(reception, id, d.revision, specFields(spec({ monogram: 'KH' })))).toMatchObject({ ok: true, version: 2, newVersion: true });
    expect(await designOf(id)).toMatchObject({ status: 'draft', version: 2, approval: null });
    expect(await withTenant(shop.tenantId, (tx) => tx.designApproval.count({ where: { designId: id } }))).toBe(1);
  });

  it('stops working when the shop stops it or it expires', async () => {
    const { id } = await newDesign();
    const token = await send(id);
    const total = await totalOf(id);
    expect(await stopLink(reception, id)).toEqual({ ok: true });
    expect(await stopLink(reception, id)).toEqual({ ok: false, reason: 'noLink' });
    expect(await openLink(token)).toMatchObject({ state: 'stopped', design: null });
    expect(await approveByLink(token, total, files())).toEqual({ ok: false, reason: 'closed' });
    // Answered before the files are read: broken ones get the same answer.
    expect(await approveByLink(token, total, { signature: new Uint8Array(), image: new Uint8Array() })).toEqual({ ok: false, reason: 'closed' });
    expect(await requestChange(token, 'hello')).toEqual({ ok: false, reason: 'closed' });

    const late = await newDesign();
    const lateToken = await send(late.id);
    await asOwner((client) =>
      client.query("UPDATE design_links SET created_at = now() - interval '15 days', expires_at = now() - interval '1 day' WHERE design_id = $1", [late.id]),
    );
    expect(await openLink(lateToken)).toMatchObject({ state: 'expired', design: null });
    expect(await approveByLink(lateToken, await totalOf(late.id), files())).toEqual({ ok: false, reason: 'closed' });
  });

  it('shows the link row of its token only, to the app role, and nothing else', async () => {
    const { createHash } = await import('node:crypto');
    const hash = createHash('sha256').update(shop.linkToken).digest('hex');
    const seen = await asAppRole(async (client) => {
      await client.query('BEGIN');
      await client.query("SELECT set_config('app.link_token_hash', $1, true)", [hash]);
      const out = {
        links: (await client.query('SELECT design_id FROM design_links')).rows,
        designs: (await client.query('SELECT count(*)::int AS n FROM designs')).rows[0].n,
        customers: (await client.query('SELECT count(*)::int AS n FROM customers')).rows[0].n,
        changed: (await client.query("UPDATE design_links SET revoked_at = now() WHERE token_hash = $1", [hash])).rowCount,
      };
      await client.query('ROLLBACK');
      return out;
    });
    expect(seen).toEqual({ links: [{ design_id: shop.designId }], designs: 0, customers: 0, changed: 0 });
  });
});

describe('approval at the counter', () => {
  it('approves the version on the screen, signed, by the staff member', async () => {
    const { id } = await newDesign();
    const d = await designOf(id);
    expect(await approveAtCounter(reception, { id, revision: d.revision + 1 }, d.price?.total ?? 0, files())).toEqual({ ok: false, reason: 'stale' });
    // What the page binds into its form is checked as sent.
    for (const target of [null, 'design', [id], { revision: d.revision }, { customerId: id }]) {
      expect(await approveAtCounter(reception, target as unknown as CounterApproval, d.price?.total ?? 0, files())).toEqual({ ok: false, reason: 'notFound' });
    }
    expect(await approveAtCounter(reception, { id, revision: d.revision }, d.price?.total ?? 0, files())).toMatchObject({ ok: true, id });
    expect(await designOf(id)).toMatchObject({ status: 'approved', approval: { channel: 'counter', staffNameAr: reception.nameAr } });
    expect(await approveAtCounter(reception, { id, revision: d.revision + 1 }, d.price?.total ?? 0, files())).toEqual({ ok: false, reason: 'approved' });
    expect(await approvalsLogged(id)).toEqual([{ actorId: reception.staffId, entity: 'design', after: expect.objectContaining({ channel: 'counter', version: 1 }) }]);
  });

  it('prices a boy by the boy’s thobe, or the thobe when the shop has none', async () => {
    const person = await newCustomer();
    const birthYear = new Date().getFullYear() - 10;
    await withTenant(shop.tenantId, (tx) => tx.customerProfile.update({ where: { id: person.profileId }, data: { birthYear } }));
    const created = await createDesign(reception, person.customerId, person.profileId, specFields(spec()));
    const id = created.ok ? created.id : '';
    expect((await designOf(id)).price?.lines[0]).toEqual({ kind: 'garment', garment: 'thobe', amount: 28_000 });
    await saveGarments(owner, { thobe: { price: '280', workDays: '5' }, kid_thobe: { price: '170', workDays: '4' } });
    const d = await designOf(id);
    expect(d.price?.lines[0]).toEqual({ kind: 'garment', garment: 'kid_thobe', amount: 17_000 });
    expect(await approveAtCounter(reception, { id, revision: d.revision }, d.price?.total ?? 0, files())).toMatchObject({ ok: true, id });
    const approval = await withTenant(shop.tenantId, (tx) => tx.designApproval.findFirstOrThrow({ where: { designId: id } }));
    expect(approval.snapshot).toMatchObject({ garment: 'kid_thobe', person: { child: true, birthYear } });
  });

  it('saves the choices on the screen and approves them together, or neither', async () => {
    const { id } = await newDesign();
    await send(id);
    const sent = await designOf(id);
    const loose = specFields(spec({}, { fit: 'loose' }));

    // The price the customer saw is no longer the price: nothing is saved.
    expect(await approveAtCounter(reception, { id, revision: sent.revision, input: loose }, 1, files())).toEqual({ ok: false, reason: 'priceChanged' });
    const unchanged = await designOf(id);
    expect(unchanged).toMatchObject({ status: 'sent', version: 1, revision: sent.revision, spec: { options: { fit: 'regular' } }, approval: null });
    expect(unchanged.events.map((e) => e.kind)).not.toContain('new_version');

    // The change starts version 2, approved at once; the link sent for version 1 is done.
    const approved = await approveAtCounter(reception, { id, revision: sent.revision, input: loose }, sent.price?.total ?? 0, files());
    expect(approved).toMatchObject({ ok: true, id, number: sent.number, version: 2 });
    const d = await designOf(id);
    expect(d).toMatchObject({ status: 'approved', version: 2, spec: { options: { fit: 'loose' } }, approval: { version: 2, channel: 'counter' } });
    expect(d.events.slice(0, 2).map((e) => e.kind)).toEqual(['approved_counter', 'new_version']);
    const snapshot = await withTenant(shop.tenantId, (tx) => tx.designApproval.findFirstOrThrow({ where: { designId: id }, select: { snapshot: true } }));
    expect(snapshot.snapshot).toMatchObject({ version: 2, spec: { options: { fit: 'loose' } } });
  });

  it('approves the saved version when the screen changed nothing', async () => {
    const { id } = await newDesign();
    const d = await designOf(id);
    const result = await approveAtCounter(reception, { id, revision: d.revision, input: specFields(d.spec) }, d.price?.total ?? 0, files());
    expect(result).toMatchObject({ ok: true, id, version: 1 });
  });

  it('creates and approves a design not saved yet, or keeps nothing', async () => {
    const person = await newCustomer();
    const before = await customerDesigns(reception, person.customerId);
    const bad = await approveAtCounter(reception, { ...person, input: specFields(spec({ colour: 'nope' })) }, 28_000, files());
    expect(bad).toMatchObject({ ok: false, reason: 'invalid', problems: { colour: 'colour' } });
    expect(await approveAtCounter(reception, { ...person, input: specFields(spec()) }, 1, files())).toEqual({ ok: false, reason: 'priceChanged' });
    expect(await customerDesigns(reception, person.customerId)).toEqual(before);

    const made = await approveAtCounter(reception, { ...person, input: specFields(spec()) }, 28_000, files());
    expect(made).toMatchObject({ ok: true, version: 1 });
    const d = await designOf(made.ok ? made.id : '');
    expect(d).toMatchObject({ status: 'approved', version: 1, person: { customerId: person.customerId, profileId: person.profileId } });
    expect(d.events.map((e) => e.kind)).toEqual(['approved_counter', 'created']);
  });

  it('needs the thobe price', async () => {
    const { id } = await newDesign();
    await withTenant(shop.tenantId, (tx) => tx.garmentType.updateMany({ where: { code: 'thobe' }, data: { active: false } }));
    try {
      const d = await designOf(id);
      expect(d.price).toBeNull();
      expect(await approveAtCounter(reception, { id, revision: d.revision }, 28_000, files())).toEqual({ ok: false, reason: 'noPrice' });
      expect(await sendDesign(reception, id, d.revision)).toEqual({ ok: false, reason: 'noPrice' });
    } finally {
      await withTenant(shop.tenantId, (tx) => tx.garmentType.updateMany({ where: { code: 'thobe' }, data: { active: true } }));
    }
  });
});

describe('an order on the phone', () => {
  it('continues the person’s latest design not approved yet, until it is approved', async () => {
    const person = await newCustomer();
    expect(await openDesignId(reception, person.customerId, person.profileId)).toBeNull();
    const first = await createDesign(reception, person.customerId, person.profileId, specFields(spec()));
    const second = await createDesign(reception, person.customerId, person.profileId, specFields(spec({}, { fit: 'loose' })));
    if (!first.ok || !second.ok) throw new Error('designs not created');
    expect(await openDesignId(reception, person.customerId, person.profileId)).toBe(second.id);

    const d = await designOf(second.id);
    expect(await approveAtCounter(reception, { id: second.id, revision: d.revision }, d.price?.total ?? 0, files())).toMatchObject({ ok: true });
    expect(await openDesignId(reception, person.customerId, person.profileId)).toBe(first.id);

    // Another person of the customer, and another shop, have no open design here.
    const son = await withTenant(shop.tenantId, (tx) => tx.customerProfile.create({ data: { customerId: person.customerId, name: 'سعود', relation: 'son' } }));
    expect(await openDesignId(reception, person.customerId, son.id)).toBeNull();
    expect(await openDesignId(foreign, person.customerId, person.profileId)).toBeNull();
    expect(await openDesignId(reception, 'not-an-id', person.profileId)).toBeNull();
    await expect(openDesignId(tailor, person.customerId, person.profileId)).rejects.toThrow(PermissionError);
  });
});

describe('who may design, and whose designs', () => {
  it('is the owner and the front desk, in their own shop', async () => {
    const { id, customerId, profileId } = await newDesign();
    await expect(getDesign(tailor, id)).rejects.toThrow(PermissionError);
    await expect(createDesign(tailor, customerId, profileId, specFields(spec()))).rejects.toThrow(PermissionError);
    expect(await getDesign(owner, id)).not.toBeNull();
    expect(await getDesign(foreign, id)).toBeNull();
    expect(await saveDesign(foreign, id, 1, specFields(spec({ colour: 'W-01' })))).toEqual({ ok: false, reason: 'notFound' });
    expect(await sendDesign(foreign, id, 1)).toEqual({ ok: false, reason: 'notFound' });
    expect(await createDesign(foreign, customerId, profileId, specFields(spec()))).toEqual({ ok: false, reason: 'notFound' });
  });

  it('keeps the history: events and approvals can only be added', async () => {
    const attempt = (sql: string) => asAppRole(async (client) => {
      await client.query('BEGIN');
      await client.query("SELECT set_config('app.tenant_id', $1, true)", [shop.tenantId]);
      try {
        await client.query(sql);
        return 'changed';
      } catch (err) {
        return (err as Error).message;
      } finally {
        await client.query('ROLLBACK');
      }
    });
    expect(await attempt('UPDATE design_events SET note = NULL')).toMatch(/permission denied/);
    expect(await attempt('DELETE FROM design_approvals')).toMatch(/permission denied/);
  });
});

describe("the customer's data", () => {
  it('exports the designs with their signatures, and deletes the files with the customer', async () => {
    const { id, customerId } = await newDesign();
    const d = await designOf(id);
    await approveAtCounter(reception, { id, revision: d.revision }, d.price?.total ?? 0, files());

    // A person without measurements but with a design stays too.
    const son = await withTenant(shop.tenantId, (tx) => tx.customerProfile.create({ data: { customerId, name: 'سعود', relation: 'son' } }));
    const sonDesign = await createDesign(reception, customerId, son.id, specFields(spec()));
    expect(sonDesign.ok).toBe(true);
    expect(await removeProfile(reception, customerId, son.id)).toEqual({ ok: false, reason: 'hasDesigns' });

    const data = await exportCustomer(owner, customerId);
    expect(data?.designs).toMatchObject([
      { number: `D-${d.number}`, person: 'خالد', status: 'approved', approvals: [{ version: 1, channel: 'counter' }] },
      { person: 'سعود', status: 'draft', approvals: [] },
    ]);
    expect(data?.designs[0]?.approvals[0]?.signature).toMatch(/^data:image\/png;base64,/);
    expect(data?.designs[0]?.approvals[0]?.image).toMatch(/^data:image\/png;base64,/);

    const keys = await withTenant(shop.tenantId, (tx) => tx.designApproval.findFirstOrThrow({ where: { designId: id }, select: { signatureKey: true, imageKey: true } }));
    expect(await deleteCustomer(owner, customerId)).toEqual({ ok: true, kept: 0 });
    expect(await getFile(keys.signatureKey ?? '')).toBeNull();
    expect(await getFile(keys.imageKey ?? '')).toBeNull();
    expect(await withTenant(shop.tenantId, (tx) => tx.design.count({ where: { customerId } }))).toBe(0);
  });
});

it('prices a stored design the same way the studio shows it', async () => {
  const catalog = await getShopCatalog(reception);
  const { id } = await newDesign(spec({ monogram: 'AB' }, { cuff: 'kabak' }));
  expect((await designOf(id)).price).toEqual(designPrice(spec({ monogram: 'AB' }, { cuff: 'kabak' }), catalog, false));
});
