/**
 * The marketing through its real services, as the app's database role (decisions 471 to 482): the groups, a
 * campaign and what it brought, the offers and the loyalty card on real orders and invoices, Eid's last day,
 * and the families' occasions. The clock stands at a Wednesday noon 48 days before Eid al-Fitr 1448.
 */
import { randomUUID } from 'node:crypto';
import { afterAll, beforeAll, beforeEach, describe, expect, it, vi } from 'vitest';
import { addDays, riyadhDay, type Day } from '@/domain/calendar';
import { ROLES, type Role } from '@/domain/roles';
import { activityLog } from '@/server/activity';
import { saveDirectGarment } from '@/server/catalog';
import { deleteCustomer, exportCustomer, getCustomer } from '@/server/customers';
import { getDashboard } from '@/server/dashboard';
import { retryMessage } from '@/server/messages';
import { campaignStart, campaignsView, campaignView, stopCampaign, writeCampaign } from '@/server/modules/reach/campaigns';
import { addOccasion, familyView, occasionFor, setOccasion } from '@/server/modules/reach/occasions';
import { offerOf, offersView, saveOffer, switchOffer, type OfferInput } from '@/server/modules/reach/offers';
import { groupsView, groupView } from '@/server/modules/reach/people';
import { saveSeason, seasonView } from '@/server/modules/reach/season';
import { moduleAlerts, ModuleOffError, switchModule } from '@/server/modules/gate';
import { cancelOrder, changePromisedDate, createOrder, getOrder, newOrderContext, type CreateOrderResult, type NewOrderInput } from '@/server/orders';
import { handOver } from '@/server/payments';
import { PermissionError, type Viewer } from '@/server/permissions';
import { withTenant } from '@/server/tenant';
import { asAppRole, asOwner, createShop, dropShops, type TestShop } from './helpers';

const shops: string[] = [];
afterAll(async () => {
  vi.useRealTimers();
  await dropShops(shops);
});

const NOW = new Date('2027-01-20T09:00:00Z'), TODAY: Day = '2027-01-20', EID: Day = '2027-03-09', PRICE = 40_000;
const MM = { length: 1480, shoulder: 470, sleeve: 620, chest: 1120, waist: 1040, hip: 1100, neck: 410, cuff: 240, hem: 620 };
const ago = (days: number) => new Date(NOW.getTime() - days * 86_400_000);
const at = (time: Date | string) => vi.setSystemTime(time);
beforeAll(() => vi.useFakeTimers({ toFake: ['Date'], now: NOW }));
beforeEach(() => at(NOW));

interface Shop extends TestShop {
  owner: Viewer;
  reception: Viewer;
  abaya: string;
}

/** A shop with the marketing on and an abaya at 400 riyals; what createShop() left of campaigns, offers and orders is moved to long ago. */
async function newShop(label: string, on = true): Promise<Shop> {
  // Its free days begin at the database's own time.
  vi.useRealTimers();
  const shop = await createShop(label);
  vi.useFakeTimers({ toFake: ['Date'], now: NOW });
  shops.push(shop.tenantId);
  const viewer = async (role: Role): Promise<Viewer> => {
    const staff = await withTenant(shop.tenantId, (tx) => tx.staff.create({ data: { branchId: shop.branchId, nameAr: `موظف ${role}`, role } }));
    return { userId: randomUUID(), sessionId: 'test', mobile: null, email: null, tenantId: shop.tenantId, staffId: staff.id, role, branchId: shop.branchId, nameAr: staff.nameAr, nameEn: null, shopNameAr: 'محل', shopNameEn: null, isDemo: false };
  };
  const owner = await viewer('owner');
  await asOwner(async (c) => {
    await c.query("UPDATE tenants SET vat_number = '300000000000003', trial_ends_at = '2028-01-01' WHERE id = $1", [shop.tenantId]);
    await c.query("UPDATE orders SET created_at = '2025-01-01', delivered_at = '2025-01-10' WHERE tenant_id = $1", [shop.tenantId]);
    await c.query("UPDATE outbound_messages SET created_at = '2025-01-01', sent_at = CASE WHEN sent_at IS NULL THEN NULL ELSE '2025-01-01'::timestamptz END WHERE tenant_id = $1", [shop.tenantId]);
    await c.query('UPDATE customers SET marketing_consent = false WHERE tenant_id = $1', [shop.tenantId]);
  });
  await withTenant(shop.tenantId, (tx) => tx.branch.updateMany({ data: { address: 'طريق العليا، الرياض 12211' } }));
  if (on) expect(await switchModule(owner, 'reach', true)).toEqual({ ok: true });
  const garment = await saveDirectGarment(owner, null, { kind: 'other', nameAr: 'عباية', nameEn: 'Abaya', price: '400', workDays: '6', active: true });
  if (!garment.ok) throw new Error(JSON.stringify(garment));
  return { ...shop, owner, reception: await viewer('reception'), abaya: garment.id };
}

interface Person {
  customerId: string;
  profileId: string;
}
async function person(shop: Shop, name: string, over: { agreed?: boolean; english?: boolean; company?: boolean; mobile?: null; channel?: 'whatsapp' | 'receipt' } = {}): Promise<Person> {
  const customerId = await withTenant(shop.tenantId, async (tx) => {
    const mobile = over.mobile === null ? null : `+9665${String(Math.floor(Math.random() * 1e8)).padStart(8, '0')}`, agreed = over.agreed ?? true;
    const customer = await tx.customer.create({ data: { name, nameKey: name, mobile, homeBranchId: shop.branchId, channel: over.channel ?? 'whatsapp', language: over.english ? 'en' : 'ar', isCompany: over.company ?? false, marketingConsent: agreed, marketingConsentAt: agreed ? ago(400) : null } });
    return customer.id;
  });
  return { customerId, profileId: await relative(shop, customerId, name, 'self') };
}
/** Somebody of a customer's family, measured so many days ago. */
async function relative(shop: Shop, customerId: string, name: string, relation: 'self' | 'son' = 'son', birthYear: number | null = null, measured = 30): Promise<string> {
  return withTenant(shop.tenantId, async (tx) => {
    const profile = await tx.customerProfile.create({ data: { customerId, name, relation, birthYear } });
    await tx.measurementSet.create({ data: { profileId: profile.id, takenById: shop.staffId, source: 'body', takenAt: ago(measured), ...MM } });
    return profile.id;
  });
}

/** An order of abayas as the counter sends it: with an offer's cut in the total it shows. */
function take(shop: Shop, who: Person, over: Partial<NewOrderInput> & { cut?: number; by?: Viewer } = {}): Promise<CreateOrderResult> {
  const { cut = 0, by = shop.reception, ...rest } = over, quantity = rest.quantity ?? 1;
  return createOrder(by, {
    ...who, branchId: shop.branchId, source: { kind: 'garment', garmentTypeId: shop.abaya, addOnIds: [] }, quantity, rush: false, note: null, promisedOn: addDays(TODAY, 20), shownTotal: PRICE * quantity - cut, deposit: null, fitting: null, delivery: null, ...rest,
  });
}
async function taken(shop: Shop, who: Person, over: Parameters<typeof take>[2] = {}): Promise<{ id: string; number: number }> {
  const result = await take(shop, who, over);
  if (!result.ok) throw new Error(`order not taken: ${JSON.stringify(result)}`);
  return result;
}
/** An order of theirs so many days ago, handed over since when `delivered`. */
async function earlier(shop: Shop, who: Person, daysAgo: number, { quantity = 1, delivered = true, winter = false } = {}): Promise<void> {
  const { id } = await taken(shop, who, { quantity });
  await withTenant(shop.tenantId, async (tx) => {
    await tx.order.update({ where: { id }, data: { createdAt: ago(daysAgo), ...(delivered ? { stage: 'done', deliveredAt: ago(Math.max(0, daysAgo - 7)) } : {}) } });
    if (winter) await tx.$executeRaw`UPDATE order_items SET snapshot = jsonb_set(snapshot, '{spec}', '{"cloth":"wl"}') WHERE order_id = ${id}::uuid`;
  });
}
/** What an order of alterations says, at 40 riyals a piece. */
async function hem(shop: Shop, quantity = 1) {
  const made = await saveDirectGarment(shop.owner, null, { kind: 'alteration', nameAr: 'تعديل', nameEn: null, price: '40', workDays: '1', active: true });
  if (!made.ok) throw new Error(JSON.stringify(made));
  return { source: { kind: 'garment' as const, garmentTypeId: made.id, addOnIds: [] }, quantity, note: 'تقصير 3 سم', shownTotal: 4_000 * quantity };
}
const offers = async (shop: Shop, who: Person) => (await newOrderContext(shop.reception, who.customerId, who.profileId))?.offers.map((o) => o.nameAr).sort() ?? null;

const OFFER: OfferInput = { kind: 'every', nameAr: 'أربعة والخامس مجانًا', nameEn: 'Four, and the fifth is free', percent: 100, every: 5, until: '' };
async function offer(shop: Shop, over: Partial<OfferInput> = {}): Promise<string> {
  const saved = await saveOffer(shop.owner, null, { ...OFFER, ...over });
  if (!saved.ok) throw new Error(JSON.stringify(saved));
  return saved.id;
}

describe('who opens the marketing', () => {
  it('is the owner; the front desk sends campaigns and writes occasions down', async () => {
    const shop = await newShop('M1'), who = await person(shop, 'فهد القحطاني'), id = randomUUID();
    const campaign = { group: 'all', name: 'أقمشة', bodyAr: 'حياك الله', bodyEn: '' }, occasion = { kind: 'wedding', day: addDays(TODAY, 40), pieces: 3, note: '', remind: true };
    const owners: ((v: Viewer) => Promise<unknown>)[] = [
      (v) => seasonView(v), (v) => saveSeason(v, { lastDay: '', expected: null }), (v) => groupsView(v), (v) => groupView(v, 'all'), (v) => campaignStart(v, 'all'), (v) => writeCampaign(v, campaign), (v) => stopCampaign(v, id),
      (v) => offersView(v), (v) => offerOf(v, id), (v) => saveOffer(v, null, OFFER), (v) => switchOffer(v, id, false),
    ];
    const desk: typeof owners = [(v) => campaignsView(v), (v) => campaignView(v, id), (v) => familyView(v), (v) => occasionFor(v, who.customerId), (v) => addOccasion(v, who.customerId, occasion), (v) => setOccasion(v, id, 'closed')];
    for (const role of ROLES.filter((r) => r !== 'owner')) for (const [i, door] of owners.entries()) await expect(door({ ...shop.owner, role }), `${role} ${i}`).rejects.toThrow(PermissionError);
    for (const role of ROLES.filter((r) => r !== 'owner' && r !== 'reception')) for (const [i, door] of desk.entries()) await expect(door({ ...shop.owner, role }), `${role} ${i}`).rejects.toThrow(PermissionError);
    for (const door of desk) await door(shop.reception);
    expect(await switchModule(shop.owner, 'reach', false)).toEqual({ ok: true });
    for (const [i, door] of [...owners, ...desk].entries()) await expect(door(shop.owner), `off ${i}`).rejects.toThrow(ModuleOffError);
  });

  it('never sees another shop', async () => {
    const [a, b] = [await newShop('M2'), await newShop('M3')], who = await person(a, 'خالد العتيبي'), id = await offer(a);
    const occasion = await addOccasion(a.owner, who.customerId, { kind: 'wedding', day: addDays(TODAY, 60), pieces: 5, note: 'عرس الابن', remind: true });
    const sent = await writeCampaign(a.owner, { group: 'all', name: 'أقمشة', bodyAr: 'حياك الله {name}', bodyEn: '' });
    if (!occasion.ok || !sent.ok) throw new Error('not written');
    expect(await offerOf(b.owner, id)).toBeNull();
    expect(await saveOffer(b.owner, id, OFFER)).toEqual({ ok: false, reason: 'gone' });
    expect(await switchOffer(b.owner, id, false)).toEqual({ ok: false, reason: 'gone' });
    expect(await campaignView(b.owner, sent.id)).toBeNull();
    expect(await stopCampaign(b.owner, sent.id)).toEqual({ ok: false });
    expect(await setOccasion(b.owner, occasion.id, 'closed')).toBe(false);
    expect(await addOccasion(b.owner, who.customerId, { kind: 'wedding', day: addDays(TODAY, 60), pieces: 5, note: '', remind: true })).toEqual({ ok: false, reason: 'gone' });
    expect((await familyView(b.owner)).occasions).toEqual([]);
  });
});

describe('the groups', () => {
  it('are read from the orders and the measurements, and say who an offer may go to', async () => {
    const shop = await newShop('M4');
    const eid = await person(shop, 'سعد الدوسري'), away = await person(shop, 'ناصر العمري'), winter = await person(shop, 'عبدالعزيز الشهري', { agreed: false }), best = await person(shop, 'فهد القحطاني'), father = await person(shop, 'تركي الحربي', { mobile: null }), firm = await person(shop, 'شركة الواحة', { company: true });
    // Eid al-Fitr 1447 was on 20 March 2026: an order in the 60 days before it, none since.
    await earlier(shop, eid, 320);
    await earlier(shop, away, 200);
    await earlier(shop, winter, 390, { winter: true });
    await earlier(shop, best, 40, { quantity: 9 });
    await earlier(shop, firm, 300, { quantity: 20 });
    await relative(shop, father.customerId, 'سلطان', 'son', 2018, 200);
    const view = await groupsView(shop.owner), of = Object.fromEntries(view.groups.map((g) => [g.group, g]));
    expect(of.eid).toEqual({ group: 'eid', people: 1, can: 1, resting: 0 });
    // Everybody silent for 180 days: the one of Eid, the one of 200 days, winter's, and the shop's first customer.
    expect(of.away).toMatchObject({ people: 4, can: 2 });
    expect(of.winter).toEqual({ group: 'winter', people: 1, can: 0, resting: 0 });
    expect(of.best).toMatchObject({ people: 1, can: 1 });
    expect(of.kids).toEqual({ group: 'kids', people: 1, can: 0, resting: 0 });
    expect(view).toMatchObject({ customers: 7, agreed: 5, reachable: 4 });
    const kids = await groupView(shop.owner, 'kids');
    expect(kids.rows).toEqual([expect.objectContaining({ name: 'تركي الحربي', state: 'unreachable' })]);
    expect((await groupView(shop.owner, 'winter')).rows[0]).toMatchObject({ name: 'عبدالعزيز الشهري', state: 'unasked' });
  });
});

describe('a campaign', () => {
  let shop: Shop;
  let people: Person[];
  beforeAll(async () => {
    vi.setSystemTime(NOW);
    shop = await newShop('M5');
    people = [await person(shop, 'فهد القحطاني'), await person(shop, 'أبو سعد'), await person(shop, 'John Carter', { english: true }), await person(shop, 'سعود', { agreed: false }), await person(shop, 'ماجد', { channel: 'receipt' })];
  });
  const WORDS = { group: 'all', name: 'أقمشة الموسم', bodyAr: 'حياك الله {name}، وصلت أقمشة جديدة.', bodyEn: 'Welcome {name}, new cloths are in.' };
  const messages = (id: string) => withTenant(shop.tenantId, (tx) => tx.outboundMessage.findMany({ where: { batchId: id }, orderBy: { body: 'asc' } }));

  it('refuses words that say nothing, and English left out when somebody reads it', async () => {
    expect(await campaignStart(shop.owner, 'all')).toMatchObject({ people: 3, english: 1, byHand: false, resting: 0 });
    expect(await campaignStart(shop.owner, 'nobody')).toBeNull();
    expect(await writeCampaign(shop.owner, { ...WORDS, name: ' ', bodyAr: '' })).toMatchObject({ ok: false, reason: 'invalid', problems: { name: 'empty', bodyAr: 'empty' } });
    expect(await writeCampaign(shop.owner, { ...WORDS, bodyEn: '' })).toEqual({ ok: false, reason: 'invalid', problems: { bodyEn: 'empty' } });
    expect(await writeCampaign(shop.owner, { ...WORDS, bodyAr: 'حياك الله {balance}' })).toMatchObject({ ok: false, reason: 'invalid', problems: { bodyAr: expect.any(String) } });
    expect(await writeCampaign(shop.owner, { ...WORDS, group: 'kids' })).toEqual({ ok: false, reason: 'nobody' });
    expect(await writeCampaign(shop.owner, { ...WORDS, group: 'x' })).toEqual({ ok: false, reason: 'group' });
    expect((await campaignsView(shop.owner)).rows.filter((r) => r.name === WORDS.name)).toEqual([]);
  });

  it('writes to each by name and in their language, once in a fortnight, and says what it brought', async () => {
    const send = { key: randomUUID(), print: 'a' }, sent = await writeCampaign(shop.owner, WORDS, send);
    if (!sent.ok) throw new Error(JSON.stringify(sent));
    expect(sent.people).toBe(3);
    // Pressed again after the connection dropped: once.
    expect(await writeCampaign(shop.owner, WORDS, send)).toEqual(sent);
    expect((await campaignsView(shop.owner)).rows.filter((r) => r.name === WORDS.name)).toHaveLength(1);
    const made = await messages(sent.id);
    expect(made.map((m) => m.body).sort()).toEqual(['Welcome John, new cloths are in.', 'حياك الله أبو سعد، وصلت أقمشة جديدة.', 'حياك الله فهد، وصلت أقمشة جديدة.'].sort());
    expect(made.every((m) => m.kind === 'marketing' && m.status === 'queued' && !m.byHand)).toBe(true);
    expect(await campaignStart(shop.owner, 'all')).toMatchObject({ people: 0, resting: 3 });
    expect(await groupsView(shop.owner)).toMatchObject({ agreed: 4, reachable: 0 });
    expect(await writeCampaign(shop.owner, WORDS)).toEqual({ ok: false, reason: 'nobody' });

    // They went out; the first ordered two abayas six days later, and another customer without a message did too.
    await withTenant(shop.tenantId, (tx) => tx.outboundMessage.updateMany({ where: { batchId: sent.id }, data: { status: 'sent', sentAt: NOW } }));
    at(new Date(NOW.getTime() + 6 * 86_400_000));
    await taken(shop, people[0]!, { quantity: 2 });
    await taken(shop, people[3]!);
    const cancelled = await taken(shop, people[1]!);
    expect(await cancelOrder(shop.owner, cancelled.id, { reason: 'غيّر رأيه', refund: null })).toMatchObject({ ok: true });
    const row = (await campaignsView(shop.owner)).rows.find((r) => r.id === sent.id);
    expect(row).toMatchObject({ people: 3, sent: 3, waiting: 0, stopped: 0, brought: { orders: 1, pieces: 2, amount: 80_000 }, counting: true });
    // A fortnight on, an order isn't of its making any more.
    at(new Date(NOW.getTime() + 15 * 86_400_000));
    await taken(shop, people[2]!);
    expect((await campaignView(shop.owner, sent.id))?.row).toMatchObject({ brought: { orders: 1 }, counting: false });
    expect(await campaignStart(shop.owner, 'all')).toMatchObject({ people: 3, resting: 0 });
  });

  it('is stopped for those it hasn’t gone to, and the front desk sees only what waits, never what it brought', async () => {
    at(new Date(NOW.getTime() + 30 * 86_400_000));
    const sent = await writeCampaign(shop.owner, { ...WORDS, name: 'عرض الشهر' });
    if (!sent.ok) throw new Error(JSON.stringify(sent));
    await withTenant(shop.tenantId, async (tx) => {
      const [first] = await tx.outboundMessage.findMany({ where: { batchId: sent.id }, take: 1 });
      await tx.outboundMessage.update({ where: { id: first?.id ?? '' }, data: { status: 'sent', sentAt: new Date() } });
    });
    const desk = await campaignsView(shop.reception);
    expect(desk.rows).toEqual([expect.objectContaining({ id: sent.id, waiting: 2, brought: null })]);
    expect((await campaignView(shop.reception, sent.id))?.row.brought).toBeNull();
    expect(await stopCampaign(shop.owner, sent.id)).toEqual({ ok: true, stopped: 2 });
    expect(await stopCampaign(shop.owner, sent.id)).toEqual({ ok: true, stopped: 0 });
    expect((await campaignsView(shop.reception)).rows).toEqual([]);
    expect((await messages(sent.id)).map((m) => m.status).sort()).toEqual(['cancelled', 'cancelled', 'sent']);
    // Those it was stopped for may hear from the shop again.
    expect(await campaignStart(shop.owner, 'all')).toMatchObject({ people: 2, resting: 1 });
  });

  it('tries again one that failed only while its campaign goes on and nothing newer was written to them', async () => {
    const fail = (id: string) => withTenant(shop.tenantId, (tx) => tx.outboundMessage.update({ where: { id }, data: { status: 'failed', note: 'busy line' } }));
    const write = async (name: string) => {
      const c = await writeCampaign(shop.owner, { ...WORDS, name });
      if (!c.ok) throw new Error(JSON.stringify(c));
      return { ...c, messages: await messages(c.id) };
    };
    at(new Date(NOW.getTime() + 60 * 86_400_000));
    const first = await write('الأولى'), [one, two] = first.messages;
    expect(first.people).toBe(3);
    await fail(one!.id);
    expect(await retryMessage(shop.owner, one!.id)).toMatchObject({ ok: true, byHand: false });
    // It fails again, and the next day's campaign goes to the one the first didn't reach.
    await fail(one!.id);
    at(new Date(NOW.getTime() + 61 * 86_400_000));
    const second = await write('الثانية');
    expect(second.messages.map((m) => m.customerId)).toEqual([one!.customerId]);
    expect(await retryMessage(shop.owner, one!.id)).toEqual({ ok: false, reason: 'offerOver' });
    // Nor one of a campaign the owner stopped.
    await fail(two!.id);
    expect(await stopCampaign(shop.owner, first.id)).toMatchObject({ ok: true, stopped: 1 });
    expect(await retryMessage(shop.owner, two!.id)).toEqual({ ok: false, reason: 'offerOver' });
    expect((await messages(first.id)).map((m) => m.status).sort()).toEqual(['cancelled', 'failed', 'failed']);
  });

  it('reaches a customer once when two are written at the same moment, and is listed for as long as its messages are kept', async () => {
    at(new Date(NOW.getTime() + 90 * 86_400_000));
    const both = await Promise.all([writeCampaign(shop.owner, WORDS), writeCampaign(shop.owner, { ...WORDS, name: 'أخرى' })]);
    expect(both.filter((c) => c.ok)).toEqual([expect.objectContaining({ people: 3 })]);
    expect(both.filter((c) => !c.ok)).toEqual([{ ok: false, reason: 'nobody' }]);
    const written = both.find((c) => c.ok) as { id: string };
    await asOwner((c) => c.query("UPDATE tenants SET trial_ends_at = '2029-01-01' WHERE id = $1", [shop.tenantId]));
    at(new Date(NOW.getTime() + 440 * 86_400_000));
    expect((await campaignsView(shop.owner)).rows.map((r) => r.id)).toEqual([written.id]);
    at(new Date(NOW.getTime() + 460 * 86_400_000));
    expect((await campaignsView(shop.owner)).rows).toEqual([]);
    expect(await campaignView(shop.owner, written.id)).toBeNull();
  });
});

describe('the offers', () => {
  it('apply when they hold: the thobes of one order, the family, the date, a customer who comes back', async () => {
    const shop = await newShop('M6'), father = await person(shop, 'فهد القحطاني'), old = await person(shop, 'ناصر العمري'), son = await relative(shop, father.customerId, 'سلطان');
    await offer(shop);
    await offer(shop, { kind: 'family', nameAr: 'الأب وأولاده', nameEn: '', percent: 15, every: null });
    await offer(shop, { kind: 'until', nameAr: 'اليوم الوطني', nameEn: '', percent: 10, every: null, until: TODAY });
    await offer(shop, { kind: 'back', nameAr: 'اشتقنا لك', nameEn: '', percent: 20, every: null });
    await earlier(shop, old, 200);
    expect(await offers(shop, father)).toEqual(['أربعة والخامس مجانًا', 'اليوم الوطني'].sort());
    expect(await offers(shop, await person(shop, 'شركة الواحة', { company: true }))).toEqual([]);
    expect(await offers(shop, old)).toEqual(['أربعة والخامس مجانًا', 'اليوم الوطني', 'اشتقنا لك'].sort());
    // A hem neither brings back who was away nor counts as the family's order.
    const alteration = await hem(shop);
    await taken(shop, old, alteration);
    await taken(shop, father, alteration);
    expect(await offers(shop, old)).toContain('اشتقنا لك');
    expect(await offers(shop, { ...father, profileId: son })).not.toContain('الأب وأولاده');
    await taken(shop, father);
    expect(await offers(shop, { ...father, profileId: son })).toEqual(['أربعة والخامس مجانًا', 'الأب وأولاده', 'اليوم الوطني'].sort());
    expect(await offers(shop, father)).toEqual(['أربعة والخامس مجانًا', 'اليوم الوطني'].sort());
    at(new Date(NOW.getTime() + 86_400_000));
    expect(await offers(shop, father)).toEqual(['أربعة والخامس مجانًا']);
  });

  it('is on the order, its invoice and its row, one to an order; an order that comes to nothing has no invoice', async () => {
    const shop = await newShop('M7'), who = await person(shop, 'فهد القحطاني'), id = await offer(shop);
    // Fewer than five: the total with a cut isn't the shop's.
    expect(await take(shop, who, { quantity: 4, cut: PRICE, offer: id })).toEqual({ ok: false, reason: 'priceChanged', total: 4 * PRICE });
    const order = await taken(shop, who, { quantity: 5, cut: PRICE, offer: id });
    const view = await getOrder(shop.owner, String(order.number));
    expect(view).toMatchObject({ total: 4 * PRICE, items: [{ unitPrice: PRICE, quantity: 5, discount: { amount: PRICE, nameAr: OFFER.nameAr, nameEn: OFFER.nameEn }, total: 4 * PRICE }] });
    const [invoice] = await withTenant(shop.tenantId, (tx) => tx.invoice.findMany({ where: { orderId: order.id } }));
    expect(invoice).toMatchObject({ total: 4 * PRICE, vat: Math.round((4 * PRICE * 15) / 115) });
    expect(invoice?.lines).toEqual([expect.objectContaining({ quantity: 5, unitPrice: PRICE, total: 4 * PRICE, discount: { amount: PRICE, nameAr: OFFER.nameAr, nameEn: OFFER.nameEn } })]);
    expect((await offersView(shop.owner)).offers.find((o) => o.id === id)).toMatchObject({ orders: 1, amount: PRICE });
    // Without it, the full price; switched off, the counter hears that the price changed.
    await taken(shop, who, { quantity: 5 });
    expect(await switchOffer(shop.owner, id, false)).toEqual({ ok: true });
    expect(await take(shop, who, { quantity: 5, cut: PRICE, offer: id })).toEqual({ ok: false, reason: 'priceChanged', total: 5 * PRICE });
    // What the orders took is never changed by the app.
    await expect(asAppRole((c) => c.query('DELETE FROM reach_uses'))).rejects.toThrow(/permission denied/);
    const free = await offer(shop, { kind: 'until', nameAr: 'هدية الافتتاح', nameEn: '', percent: 100, every: null, until: addDays(TODAY, 5) });
    const gift = await taken(shop, who, { cut: PRICE, offer: free });
    expect(await withTenant(shop.tenantId, (tx) => tx.invoice.count({ where: { orderId: gift.id } }))).toBe(0);
    expect((await getOrder(shop.owner, String(gift.number)))?.total).toBe(0);
  });

  it('says what is wrong with one, keeps one card, and changes only what comes after', async () => {
    const shop = await newShop('M8'), of = (over: Partial<OfferInput>) => saveOffer(shop.owner, null, { ...OFFER, ...over });
    expect(await of({ kind: 'x' })).toEqual({ ok: false, reason: 'invalid', problems: { kind: 'required' } });
    expect(await of({ nameAr: ' ', percent: 0, every: 1 })).toEqual({ ok: false, reason: 'invalid', problems: { nameAr: 'required', percent: 'invalid', every: 'invalid' } });
    expect(await of({ percent: 101, nameEn: 'x'.repeat(61) })).toEqual({ ok: false, reason: 'invalid', problems: { nameEn: 'tooLong', percent: 'invalid' } });
    expect(await of({ kind: 'until', every: null })).toEqual({ ok: false, reason: 'invalid', problems: { until: 'required' } });
    expect(await of({ kind: 'until', every: null, until: addDays(TODAY, -1) })).toEqual({ ok: false, reason: 'invalid', problems: { until: 'past' } });
    const card = await offer(shop, { kind: 'card', nameAr: 'بطاقة الولاء', nameEn: '', every: 3 });
    expect(await of({ kind: 'card', nameAr: 'بطاقة ثانية', nameEn: '' })).toEqual({ ok: false, reason: 'invalid', problems: { kind: 'hasCard' } });
    expect(await switchOffer(shop.owner, card, false)).toEqual({ ok: true });
    const second = await offer(shop, { kind: 'card', nameAr: 'بطاقة ثانية', nameEn: '', every: 4 });
    expect(await switchOffer(shop.owner, card, true)).toEqual({ ok: false, reason: 'hasCard' });
    // Its kind stays whatever the form says, and its own last day may pass.
    expect(await saveOffer(shop.owner, second, { ...OFFER, kind: 'every', nameAr: 'بطاقة المحل', nameEn: '', every: 6, until: '' })).toMatchObject({ ok: true });
    expect(await offerOf(shop.owner, second)).toMatchObject({ kind: 'card', nameAr: 'بطاقة المحل', every: 6, percent: 100 });
    const log = await activityLog(shop.owner, 'shop', null);
    expect(log.entries.filter((e) => e.action.startsWith('reach.')).map((e) => e.action)).toEqual(['reach.offer_changed', 'reach.offer_added', 'reach.offer_off', 'reach.offer_added']);
  });

  it('starts a new card once the last day of the one before has passed, which gives it its place', async () => {
    const shop = await newShop('ME'), CARD = { ...OFFER, kind: 'card', nameEn: '' }, ended = await offer(shop, { ...CARD, nameAr: 'بطاقة الافتتاح', until: addDays(TODAY, 5) });
    const second = () => saveOffer(shop.owner, null, { ...CARD, nameAr: 'بطاقة ثانية' });
    expect(await second()).toEqual({ ok: false, reason: 'invalid', problems: { kind: 'hasCard' } });
    at(new Date(NOW.getTime() + 6 * 86_400_000));
    // Handed over while it ran: still counted on it, and no order takes a gift of it.
    const who = await person(shop, 'فهد القحطاني');
    await earlier(shop, who, 2, { quantity: 6 });
    expect(await offersView(shop.owner)).toMatchObject({ card: { id: ended, active: true, over: true }, members: 1, waiting: 1 });
    expect(await offers(shop, who)).toEqual([]);
    const saved = await second();
    if (!saved.ok) throw new Error(JSON.stringify(saved));
    const view = await offersView(shop.owner);
    expect(view).toMatchObject({ card: { id: saved.id, over: false }, members: 0, waiting: 0 });
    expect(view.offers.find((o) => o.id === ended)).toMatchObject({ active: false, over: true });
    // Given a later day, the first one still doesn't run beside it.
    expect(await saveOffer(shop.owner, ended, { ...CARD, nameAr: 'بطاقة الافتتاح', until: addDays(TODAY, 60) })).toMatchObject({ ok: true });
    expect(await switchOffer(shop.owner, ended, true)).toEqual({ ok: false, reason: 'hasCard' });
  });
});

describe('the loyalty card', () => {
  it('counts what was handed over since it began, gives its thobe once, and has it back when the order is cancelled', async () => {
    const shop = await newShop('M9'), who = await person(shop, 'فهد القحطاني'), firm = await person(shop, 'شركة الواحة', { company: true });
    await earlier(shop, who, 60, { quantity: 4 });
    const id = await offer(shop, { kind: 'card', nameAr: 'بطاقة الولاء', nameEn: '', every: 3 });
    const card = async () => (await getCustomer(shop.owner, who.customerId))?.reach?.card;
    expect(await card()).toEqual({ filled: 0, every: 3, earned: 0 });
    expect((await getCustomer(shop.owner, firm.customerId))?.reach?.card).toBeNull();
    // Taken is not handed over.
    const first = await taken(shop, who, { quantity: 4 });
    expect(await card()).toEqual({ filled: 0, every: 3, earned: 0 });
    await withTenant(shop.tenantId, async (tx) => {
      await tx.order.update({ where: { id: first.id }, data: { stage: 'ready' } });
      await tx.orderItem.updateMany({ where: { orderId: first.id }, data: { stage: 'ready' } });
    });
    const code = (await getOrder(shop.owner, String(first.number)))?.pickupCode ?? '';
    expect(await handOver(shop.owner, first.id, { code, paid: null, method: null, owe: true })).toMatchObject({ ok: true });
    expect(await card()).toEqual({ filled: 1, every: 3, earned: 1 });
    expect(await offersView(shop.owner)).toMatchObject({ card: { id, orders: 0 }, members: 1, waiting: 1 });
    expect(await offers(shop, who)).toEqual(['بطاقة الولاء']);

    // Two orders at once: one gift.
    const both = await Promise.all([take(shop, who, { quantity: 2, cut: PRICE, offer: id }), take(shop, who, { quantity: 2, cut: PRICE, offer: id })]);
    expect(both.filter((r) => r.ok)).toHaveLength(1);
    expect(both.find((r) => !r.ok)).toEqual({ ok: false, reason: 'priceChanged', total: 2 * PRICE });
    expect(await card()).toEqual({ filled: 1, every: 3, earned: 0 });
    expect(await offers(shop, who)).toEqual([]);
    const given = both.find((r) => r.ok) as { id: string };
    expect(await cancelOrder(shop.owner, given.id, { reason: 'غيّر رأيه', refund: null })).toMatchObject({ ok: true });
    expect(await card()).toEqual({ filled: 1, every: 3, earned: 1 });
    // Its gift taken, then the card made longer and shorter: what the gift used up is used up, and what is left is left.
    const resize = (every: number) => saveOffer(shop.owner, id, { ...OFFER, kind: 'card', nameAr: 'بطاقة الولاء', nameEn: '', every });
    await taken(shop, who, { quantity: 2, cut: PRICE, offer: id });
    expect(await card()).toEqual({ filled: 1, every: 3, earned: 0 });
    expect(await resize(5)).toMatchObject({ ok: true });
    expect(await card()).toEqual({ filled: 1, every: 5, earned: 0 });
    expect(await resize(2)).toMatchObject({ ok: true });
    expect(await card()).toEqual({ filled: 1, every: 2, earned: 0 });
    expect(await offers(shop, who)).toEqual([]);
    // Switched off, nobody has a card.
    expect(await switchOffer(shop.owner, id, false)).toEqual({ ok: true });
    expect(await card()).toBeNull();
  });
});

describe('Eid', () => {
  it('says what the workshop can sew before it, and after its last day only the owner promises a day before it', async () => {
    const shop = await newShop('MA'), who = await person(shop, 'فهد القحطاني');
    await withTenant(shop.tenantId, (tx) => tx.staff.create({ data: { branchId: shop.branchId, nameAr: 'خياط', role: 'tailor', dailyCapacity: 3 } }));
    expect(await seasonView(shop.owner)).toMatchObject({ source: null, plan: { toCome: null } });
    // Ten pieces a fortnight before last year's Eid: a tenth more this year.
    await earlier(shop, who, 320, { quantity: 10 });
    const before = await seasonView(shop.owner);
    expect(before).toMatchObject({ today: TODAY, eid: { eid: 'fitr', year: 1448, day: EID }, source: 'lastYear', expected: null, lastDay: null, plan: { toCome: 11 } });
    expect(before.dates.map((d) => d.key)).toEqual(['ramadan', 'founding', 'fitr', 'adha', 'national']);
    expect(before.choices.every((c) => c.day >= TODAY)).toBe(true);
    await taken(shop, who, { quantity: 6, promisedOn: addDays(EID, -10) });
    await taken(shop, who, { quantity: 5, promisedOn: addDays(EID, 3) });
    const plan = await seasonView(shop.owner);
    expect(plan.plan?.booked).toBe((before.plan?.booked ?? 0) + 6);
    expect(plan.plan?.capacity).toBe(plan.perDay * (plan.plan?.days ?? 0));

    expect((await withTenant(shop.tenantId, (tx) => moduleAlerts(tx))).filter((a) => a.key === 'reachEid')).toEqual([{ key: 'reachEid', count: 48, href: '/marketing' }]);
    // The dashboard says it once: without its general word about Ramadan, which the front desk still reads.
    expect((await getDashboard(shop.owner)).ramadan).toBeNull();
    expect((await getDashboard(shop.reception)).ramadan).not.toBeNull();
    expect(await saveSeason(shop.owner, { lastDay: EID, expected: -1 })).toEqual({ ok: false, reason: 'invalid', problems: { lastDay: 'afterEid', expected: 'invalid' } });
    expect(await saveSeason(shop.owner, { lastDay: addDays(TODAY, -1), expected: null })).toEqual({ ok: false, reason: 'invalid', problems: { lastDay: 'past' } });
    expect(await saveSeason(shop.owner, { lastDay: addDays(EID, -14), expected: 100 })).toEqual({ ok: true });
    expect(await seasonView(shop.owner)).toMatchObject({ source: 'owner', expected: { pieces: 100, at: NOW }, lastDay: addDays(EID, -14) });
    expect((await withTenant(shop.tenantId, (tx) => moduleAlerts(tx))).filter((a) => a.key === 'reachEid')).toEqual([]);

    // What is taken since is less to come; the day before, the order form says the last day.
    at(new Date(NOW.getTime() + 2 * 86_400_000));
    await taken(shop, who, { quantity: 10, promisedOn: addDays(EID, -9) });
    expect((await seasonView(shop.owner)).plan?.toCome).toBe(90);
    expect((await newOrderContext(shop.reception, who.customerId, null))?.eid).toEqual({ eid: EID, lastDay: addDays(EID, -14) });

    at(new Date(`${addDays(EID, -13)}T09:00:00Z`));
    expect(await take(shop, who, { promisedOn: addDays(EID, -1) })).toMatchObject({ ok: false, reason: 'invalid', problems: { promisedOn: 'eidClosed' } });
    const after = await taken(shop, who, { promisedOn: EID }), move = (by: Viewer, days: number) => changePromisedDate(by, after.id, addDays(EID, days));
    // Nor by moving one that was for after it; one the owner put before it may move among those days.
    expect(await move(shop.reception, -2)).toEqual({ ok: false, reason: 'eidClosed' });
    expect(await move(shop.reception, 2)).toEqual({ ok: true });
    expect(await move(shop.owner, -2)).toEqual({ ok: true });
    expect(await move(shop.reception, -1)).toEqual({ ok: true });
    expect(await take(shop, who, { promisedOn: addDays(EID, -1), by: shop.owner })).toMatchObject({ ok: true });
    // The pieces to come may change once the last day has passed; it stays.
    expect(await saveSeason(shop.owner, { lastDay: addDays(EID, -14), expected: 20 })).toEqual({ ok: true });
    expect(await saveSeason(shop.owner, { lastDay: '', expected: null })).toEqual({ ok: true });
    expect(await take(shop, who, { promisedOn: addDays(EID, -1) })).toMatchObject({ ok: true });
  });

  it('has nothing to plan while the next one is far', async () => {
    const shop = await newShop('MB');
    at('2027-07-01T09:00:00Z');
    expect(await seasonView(shop.owner)).toMatchObject({ eid: null, plan: null, lastDay: null, choices: [] });
    expect(await saveSeason(shop.owner, { lastDay: '2027-08-01', expected: null })).toEqual({ ok: false, reason: 'far' });
  });
});

describe('families and occasions', () => {
  it('are written down by the front desk, reminded only for those who asked, and go with the customer', async () => {
    const shop = await newShop('MC'), who = await person(shop, 'فهد القحطاني'), day = addDays(TODAY, 40);
    await relative(shop, who.customerId, 'سلطان', 'son', 2018, 200);
    const add = (over: object) => addOccasion(shop.reception, who.customerId, { kind: 'wedding', day, pieces: 12, note: 'عرس الابن', remind: true, ...over });
    expect(await add({ kind: 'x', day: TODAY, pieces: 0, note: 'ن'.repeat(121) })).toEqual({ ok: false, reason: 'invalid', problems: { kind: 'required', day: 'past', pieces: 'invalid', note: 'tooLong' } });
    expect(await add({ day: '' })).toMatchObject({ problems: { day: 'required' } });
    expect(await add({ day: addDays(TODAY, 800) })).toMatchObject({ problems: { day: 'far' } });
    const written = await add({}), quiet = await add({ kind: 'graduation', day: addDays(TODAY, 90), pieces: 1, note: '', remind: false });
    if (!written.ok || !quiet.ok) throw new Error('not written');
    const view = await familyView(shop.reception), first = view.occasions[0];
    expect(view.families).toBe(1);
    expect(view.boys).toEqual([expect.objectContaining({ name: 'سلطان', age: 9, months: 6 })]);
    expect(first).toMatchObject({ id: written.id, kind: 'wedding', pieces: 12, note: 'عرس الابن', order: null, remindedAt: null });
    expect(first && first.before < day && first.before > TODAY).toBe(true);
    expect(decodeURIComponent(first?.href ?? '')).toContain('حياك الله فهد، طلبت أن نذكّرك');
    expect(view.occasions[1]?.href).toBeNull();
    // An order of theirs in time for it; a hem isn't one.
    const altered = await hem(shop, 3), shortened = await taken(shop, who, altered);
    expect((await familyView(shop.reception)).occasions[0]?.order).toBeNull();
    const order = await taken(shop, who, { quantity: 12, promisedOn: addDays(day, -5) });
    expect((await familyView(shop.reception)).occasions[0]?.order).toBe(order.number);
    expect(await setOccasion(shop.reception, written.id, 'reminded')).toBe(true);
    expect((await familyView(shop.reception)).occasions[0]?.remindedAt).toEqual(NOW);
    expect(await setOccasion(shop.reception, quiet.id, 'closed')).toBe(true);
    expect((await familyView(shop.reception)).occasions).toHaveLength(1);
    expect((await getCustomer(shop.owner, who.customerId))?.reach?.occasions).toEqual([{ id: written.id, kind: 'wedding', day, pieces: 12 }]);

    // What a family has sewn in a year is thobes: an alteration isn't one.
    const single = await person(shop, 'تركي الشمري');
    await taken(shop, single, altered);
    expect(await familyView(shop.reception)).toMatchObject({ families: 1, perFamily: 12, perSingle: null });
    await taken(shop, single, { quantity: 2 });
    expect(await familyView(shop.reception)).toMatchObject({ perFamily: 12, perSingle: 2 });

    // The copy of their data has them with the section off, and nobody's words are in the log.
    expect(await switchModule(shop.owner, 'reach', false)).toEqual({ ok: true });
    expect((await getCustomer(shop.owner, who.customerId))?.reach).toBeNull();
    expect((await exportCustomer(shop.owner, who.customerId))?.occasions).toEqual([expect.objectContaining({ kind: 'wedding', day, thobes: 12, note: 'عرس الابن' }), expect.objectContaining({ kind: 'graduation' })]);
    const logged = await asOwner((c) => c.query("SELECT action, after FROM audit_logs WHERE tenant_id = $1 AND action LIKE 'reach.occasion%' ORDER BY at, action", [shop.tenantId]));
    expect(logged.rows).toEqual([{ action: 'reach.occasion_added', after: null }, { action: 'reach.occasion_added', after: null }, { action: 'reach.occasion_closed', after: null }]);
    for (const { id } of [order, shortened]) expect(await cancelOrder(shop.owner, id, { reason: 'غيّر رأيه', refund: null })).toMatchObject({ ok: true });
    expect(await deleteCustomer(shop.owner, who.customerId)).toMatchObject({ ok: true });
    expect(await withTenant(shop.tenantId, (tx) => tx.reachOccasion.count({ where: { id: { in: [written.id, quiet.id] } } }))).toBe(0);
  });
});

describe('a shop without the section', () => {
  it('takes its orders at their price, whatever was offered before', async () => {
    const shop = await newShop('MD'), who = await person(shop, 'فهد القحطاني'), id = await offer(shop, { kind: 'until', nameAr: 'عرض', nameEn: '', percent: 50, every: null, until: addDays(TODAY, 9) });
    expect(await switchModule(shop.owner, 'reach', false)).toEqual({ ok: true });
    expect(await newOrderContext(shop.reception, who.customerId, null)).toMatchObject({ offers: [], eid: null });
    expect(await take(shop, who, { cut: PRICE / 2, offer: id })).toEqual({ ok: false, reason: 'priceChanged', total: PRICE });
    expect(riyadhDay(new Date())).toBe(TODAY);
  });
});
