/**
 * The stock through its real services, as the app's database role (decisions 405 to 426): cloth by the
 * roll, what each order is made from, the cuts and who says them, counting, supplies, and who may do
 * what. Whatever happens in the stock, an order is taken and a stage is finished.
 */
import { randomUUID } from 'node:crypto';
import { afterAll, beforeAll, describe, expect, it, vi } from 'vitest';
import { addDays, riyadhDay } from '@/domain/calendar';
import { specFields, type DesignSpec } from '@/domain/catalog';
import { MODULE_HOME } from '@/domain/modules';
import { choosesCloth, keepsStock } from '@/domain/modules/stock/access';
import { ROLES, type Role } from '@/domain/roles';
import { saveDirectGarment } from '@/server/catalog';
import { deleteCustomer, exportCustomer } from '@/server/customers';
import { createDesign, freezeApproval, getDesign } from '@/server/designs';
import { deliverEvent } from '@/server/modules/delivery';
import { moduleAlerts, ModuleOffError, switchModule } from '@/server/modules/gate';
import { PORTS, type ModulePort } from '@/server/modules/registry';
import { changeRoll, clothList, clothPage, rollPage, saveCloth, takeRollsIn, writeOff, type ClothInput } from '@/server/modules/stock/cloths';
import { countCloth, countList, countPage, countSupplies } from '@/server/modules/stock/counts';
import { correctCut, cutMore, letCutGo, recordCut, takeCutBack } from '@/server/modules/stock/cuts';
import { cuttingDesk } from '@/server/modules/stock/desk';
import { offcuts, paceList, stockLog } from '@/server/modules/stock/history';
import { needList, saveNeeds } from '@/server/modules/stock/needs';
import { giveBack, orderClothPage, ownCloths, setCloth } from '@/server/modules/stock/order-cloth';
import { addSupply, saveSupply, supplyList } from '@/server/modules/stock/supplies';
import { cancelOrder, createOrder, getOrder, newOrderContext, type NewOrderInput } from '@/server/orders';
import { advancePiece, assignStages, movePieceBack, sendBackForRework, workerQueue } from '@/server/production';
import { withTenant } from '@/server/tenant';
import { PermissionError, type Viewer } from '@/server/permissions';
import { asOwner, createShop, dropShops, TEST_SPEC, type TestShop } from './helpers';

const shops: string[] = [];
afterAll(() => dropShops(shops));

interface Shop extends TestShop {
  owner: Viewer;
  reception: Viewer;
  cutter: Viewer;
  tailor: Viewer;
  abaya: string;
}

/** A shop whose stock is on: its thobe takes 3 m (createShop types it), its abaya nothing yet. */
async function newShop(label: string): Promise<Shop> {
  const shop = await createShop(label);
  shops.push(shop.tenantId);
  const viewer = async (role: Role): Promise<Viewer> => {
    const staff = await withTenant(shop.tenantId, (tx) => tx.staff.create({ data: { branchId: shop.branchId, nameAr: `موظف ${role}`, role } }));
    return { userId: randomUUID(), sessionId: 'test', mobile: null, email: null, tenantId: shop.tenantId, staffId: staff.id, role, branchId: shop.branchId, nameAr: staff.nameAr, nameEn: null, shopNameAr: 'محل', shopNameEn: null, isDemo: false };
  };
  const owner = await viewer('owner');
  const garment = await saveDirectGarment(owner, null, { kind: 'other', nameAr: 'عباية', nameEn: 'Abaya', price: '360', workDays: '6', active: true });
  if (!garment.ok) throw new Error('garment');
  expect(await switchModule(owner, 'stock', true)).toEqual({ ok: true });
  return { ...shop, owner, reception: await viewer('reception'), cutter: await viewer('cutter'), tailor: await viewer('tailor'), abaya: garment.id };
}

const CLOTH: ClothInput = { nameAr: 'توراي أبيض', nameEn: 'Toray white', origin: 'ياباني', supplier: '', cloth: 'jp', colour: 'W-02', pattern: 'plain', rollMetres: '', minMetres: '', active: true };

async function newCloth(shop: Shop, over: Partial<ClothInput> = {}): Promise<string> {
  const saved = await saveCloth(shop.owner, null, { ...CLOTH, ...over });
  if (!saved.ok) throw new Error(JSON.stringify(saved));
  return saved.id;
}

/** Rolls of a cloth, "metres" or "metres lot": their numbers. */
async function rolls(shop: Shop, clothId: string, ...typed: string[]): Promise<number[]> {
  const taken = await takeRollsIn(shop.owner, clothId, 'm', typed.map((r) => { const [length = '', lot = ''] = r.split(' '); return { length, lot, price: '' }; }));
  if (!taken.ok) throw new Error(JSON.stringify(taken));
  return taken.numbers;
}

const leftOf = async (shop: Shop, number: number) => (await rollPage(shop.owner, number))?.leftCm;

/** A thobe design approved for the shop's customer, and the total of one. */
async function approved(shop: Shop, spec: Partial<DesignSpec> = {}): Promise<{ id: string; total: number }> {
  const created = await createDesign(shop.reception, shop.customerId, shop.profileId, specFields({ ...(TEST_SPEC as unknown as DesignSpec), ...spec }));
  if (!created.ok) throw new Error(JSON.stringify(created));
  const d = await getDesign(shop.reception, created.id);
  if (!d?.price) throw new Error('no price');
  const { total } = d.price;
  await withTenant(shop.tenantId, (tx) => freezeApproval(tx, created.id, { channel: 'counter', staffId: shop.reception.staffId, revision: d.revision }, total, { signatureKey: null, imageKey: null }, new Date()));
  return { id: created.id, total };
}

type Over = Partial<Pick<NewOrderInput, 'quantity' | 'promisedOn' | 'cloth'>> & { spec?: Partial<DesignSpec> };

/** Takes thobes for the shop's customer, from a design approved for them. */
async function tryOrder(shop: Shop, { spec, quantity = 1, ...over }: Over = {}) {
  const design = await approved(shop, spec);
  return createOrder(shop.reception, {
    customerId: shop.customerId, profileId: shop.profileId, branchId: shop.branchId, source: { kind: 'design', designId: design.id, version: 1 }, quantity, rush: false, note: null,
    promisedOn: addDays(riyadhDay(new Date()), 10), shownTotal: design.total * quantity, deposit: null, fitting: null, delivery: null, ...over,
  });
}

interface Taken {
  id: string;
  number: number;
  itemId: string;
}

async function takeOrder(shop: Shop, over: Over = {}): Promise<Taken> {
  const taken = await tryOrder(shop, over);
  if (!taken.ok) throw new Error(JSON.stringify(taken));
  const item = await withTenant(shop.tenantId, (tx) => tx.orderItem.findFirstOrThrow({ where: { orderId: taken.id }, select: { id: true } }));
  return { id: taken.id, number: taken.number, itemId: item.id };
}

/** Onto the cutter's table, and theirs. */
async function toTable(shop: Shop, o: Taken): Promise<void> {
  expect(await advancePiece(shop.owner, o.itemId, 'new')).toMatchObject({ ok: true });
  expect(await assignStages(shop.owner, o.itemId, { cut: shop.cutter.staffId })).toMatchObject({ ok: true });
}

const cardOf = async (shop: Shop, o: Taken) => {
  const queue = await workerQueue(shop.cutter, shop.cutter.staffId);
  return queue?.mine.find((c) => c.itemId === o.itemId)?.cloth ?? null;
};
const done = (shop: Shop, o: Taken, says: { said?: string; roll?: string; metres?: string } = {}) => advancePiece(shop.cutter, o.itemId, 'cut', { said: '', roll: '', metres: '', ...says });

/** What the worker does with the events that wait. */
async function deliver(shop: Shop): Promise<void> {
  const events = await withTenant(shop.tenantId, (tx) => tx.shopEvent.findMany({ where: { takes: { none: {} } }, orderBy: [{ at: 'asc' }, { id: 'asc' }], select: { id: true } }));
  for (const e of events) await deliverEvent(shop.tenantId, e.id);
}

/** As if this order's cutting had been finished so many hours ago, and the worker hadn't come to it. */
async function cutAgo(shop: Shop, o: Taken, hours: number): Promise<void> {
  await asOwner(async (c) => {
    await c.query("UPDATE tenant_modules SET on_at = on_at - interval '100 days' WHERE tenant_id = $1", [shop.tenantId]);
    await c.query('UPDATE shop_events SET at = at - make_interval(hours => $2) WHERE entity_id IN (SELECT id FROM order_events WHERE item_id = $1)', [o.itemId, hours]);
    await c.query('UPDATE order_events SET at = at - make_interval(hours => $2) WHERE item_id = $1', [o.itemId, hours]);
  });
}

const factsOf = async (shop: Shop, o: Taken) => (await getOrder(shop.owner, String(o.number)))?.items[0]?.cloth ?? null;
/** The supplies in use, without the one createShop() makes. */
const suppliesOf = async (viewer: Viewer) => (await supplyList(viewer)).filter((s) => s.active);
const alertsOf = (shop: Shop) => withTenant(shop.tenantId, (tx) => moduleAlerts(tx));

describe('cloth and its rolls', () => {
  let shop: Shop;
  beforeAll(async () => {
    shop = await newShop('طاقات');
  });

  it('come in by the metre or the yard, each roll with the shop’s next number and its dye lot', async () => {
    const id = await newCloth(shop);
    const [first = 0] = await rolls(shop, id, '٢٢٫٥ jp-2611');
    const yards = await takeRollsIn(shop.cutter, id, 'yd', [{ length: '25', lot: ' JP-2611 ', price: '900' }, { length: '30', lot: '', price: '' }]);
    expect(yards).toEqual({ ok: true, clothId: id, numbers: [first + 1, first + 2], cm: 2_286 + 2_743 });
    const page = await clothPage(shop.owner, id);
    expect(page?.rollRows.map((r) => [r.number, r.lot, r.leftCm, r.makes])).toEqual([[first, 'JP-2611', 2_250, 7], [first + 1, 'JP-2611', 2_286, 7], [first + 2, null, 2_743, 9]]);
    expect(page).toMatchObject({ leftCm: 7_279, heldCm: 0, freeCm: 7_279, makes: 23, inOneLot: 14, lots: 2, state: 'enough' });
  });

  it('refuse what can’t be right, beside the roll it is on', async () => {
    const id = await newCloth(shop);
    expect(await takeRollsIn(shop.owner, id, 'm', [{ length: '22.5', lot: '', price: '' }, { length: '900', lot: 'x'.repeat(41), price: 'كثير' }, { length: '', lot: '', price: '' }])).toEqual({
      ok: false, reason: 'invalid', problems: [{}, { length: 'invalid', lot: 'tooLong', price: 'invalid' }, { length: 'required' }],
    });
    expect(await takeRollsIn(shop.owner, id, 'm', [])).toEqual({ ok: false, reason: 'empty' });
    expect(await takeRollsIn(shop.owner, randomUUID(), 'm', [{ length: '20', lot: '', price: '' }])).toEqual({ ok: false, reason: 'notFound' });
    expect(await saveCloth(shop.owner, null, { ...CLOTH, nameAr: ' ', colour: '', minMetres: 'x' })).toEqual({ ok: false, reason: 'invalid', problems: { nameAr: 'required', colour: 'required', minMetres: 'invalid' } });
  });

  it('come in once when the form is sent twice', async () => {
    const id = await newCloth(shop);
    const key = randomUUID();
    const send = (print = 'as typed') => ({ key, print });
    const roll = [{ length: '20', lot: '', price: '' }];
    const first = await takeRollsIn(shop.owner, id, 'm', roll, send());
    expect(first).toMatchObject({ ok: true });
    expect(await takeRollsIn(shop.owner, id, 'm', roll, send())).toEqual(first);
    expect(await takeRollsIn(shop.owner, id, 'm', roll, send('changed since'))).toMatchObject({ ok: false, reason: 'savedBefore' });
    // Nor under another cloth, chosen after the connection dropped.
    const other = await newCloth(shop);
    expect(await takeRollsIn(shop.owner, other, 'm', roll, send('another cloth'))).toMatchObject({ ok: false, reason: 'savedBefore', saved: { clothId: id } });
    expect(await clothPage(shop.owner, id)).toMatchObject({ rolls: 1, leftCm: 2_000 });
    expect(await clothPage(shop.owner, other)).toMatchObject({ rolls: 0, counts: false });
  });

  it('change only by their movements, which nobody rewrites', async () => {
    const id = await newCloth(shop);
    const [number = 0] = await rolls(shop, id, '10');
    const inShop = <T>(run: Parameters<typeof withTenant<T>>[1]) => withTenant(shop.tenantId, run);
    await expect(inShop((tx) => tx.stockRoll.updateMany({ where: { number }, data: { leftCm: 5_000 } }))).rejects.toThrow();
    await expect(inShop((tx) => tx.stockMove.deleteMany({ where: { roll: { number } } }))).rejects.toThrow(/permission denied/);
    await expect(inShop((tx) => tx.stockMove.updateMany({ where: { roll: { number } }, data: { cm: 1 } }))).rejects.toThrow(/permission denied/);
    const roll = await inShop((tx) => tx.stockRoll.findFirstOrThrow({ where: { number }, select: { id: true } }));
    await expect(inShop((tx) => tx.stockMove.create({ data: { rollId: roll.id, kind: 'count', cm: -1_001 } }))).rejects.toThrow();
    expect(await leftOf(shop, number)).toBe(1_000);
  });

  it('cost what only the owner reads', async () => {
    const id = await newCloth(shop);
    const taken = await takeRollsIn(shop.owner, id, 'm', [{ length: '20', lot: '', price: '500' }]);
    const number = taken.ok ? (taken.numbers[0] ?? 0) : 0;
    expect(await rollPage(shop.owner, number)).toMatchObject({ price: 50_000, worth: 50_000 });
    expect(await rollPage(shop.cutter, number)).toMatchObject({ price: null, worth: null });
    expect(await clothPage(shop.cutter, id)).toMatchObject({ costs: null, rollRows: [{ price: null, worth: null }] });
    expect(await clothList(shop.reception)).toMatchObject({ worth: null });
    // The cutter changes the lot, and leaves the price as it is, whatever is sent.
    expect(await changeRoll(shop.cutter, number, { lot: 'kr-1', price: '1' })).toEqual({ ok: true });
    expect(await rollPage(shop.owner, number)).toMatchObject({ lot: 'KR-1', price: 50_000 });
    expect(await writeOff(shop.owner, number, { reason: 'damaged', all: false, metres: '5', shown: 2_000 })).toEqual({ ok: true, cm: 500 });
    expect(await rollPage(shop.owner, number)).toMatchObject({ leftCm: 1_500, worth: 37_500 });
  });

  it('are written off with a reason, and tell the accounts', async () => {
    const id = await newCloth(shop);
    const [number = 0] = await rolls(shop, id, '3.2');
    expect(await writeOff(shop.cutter, number, { reason: '', all: true, metres: '', shown: 320 })).toEqual({ ok: false, reason: 'reason' });
    expect(await writeOff(shop.cutter, number, { reason: 'offcut', all: false, metres: '4', shown: 320 })).toEqual({ ok: false, reason: 'tooMuch' });
    expect(await writeOff(shop.cutter, number, { reason: 'offcut', all: true, metres: '', shown: 300 })).toEqual({ ok: false, reason: 'changed' });
    expect(await writeOff(shop.cutter, number, { reason: 'offcut', all: true, metres: '', shown: 320 })).toEqual({ ok: true, cm: 320 });
    const page = await rollPage(shop.owner, number);
    expect(page).toMatchObject({ leftCm: 0, moves: [{ kind: 'off', cm: -320, reason: 'offcut', staffAr: 'موظف cutter' }, { kind: 'in', cm: 320 }] });
    const event = await withTenant(shop.tenantId, (tx) => tx.shopEvent.findFirst({ where: { kind: 'stock.adjusted' }, orderBy: { at: 'desc' }, select: { entityId: true } }));
    expect(event?.entityId).toBe(page?.moves[0]?.id);
    expect((await offcuts(shop.owner)).wastedCm).toBeGreaterThanOrEqual(320);
  });
});

describe('what an order is made from', () => {
  let shop: Shop;
  let toray: string;
  beforeAll(async () => {
    shop = await newShop('قماش الطلب');
    toray = await newCloth(shop);
    await rolls(shop, toray, '10 A', '10 B');
  });

  it('is offered on the order form: the design’s own cloth first, and chosen when it is the only one', async () => {
    const grey = await newCloth(shop, { nameAr: 'رمادي', cloth: '', colour: '', pattern: '' });
    const design = await approved(shop);
    const context = await newOrderContext(shop.reception, shop.customerId, shop.profileId);
    expect(context?.cloths.get(design.id)).toEqual({
      pieceCm: 300, first: toray,
      cloths: [
        { id: toray, nameAr: 'توراي أبيض', nameEn: 'Toray white', fits: true, freeCm: 2_000, makes: 6, inOneLot: 3 },
        { id: grey, nameAr: 'رمادي', nameEn: 'Toray white', fits: false, freeCm: 0, makes: 0, inOneLot: 0 },
      ],
    });
    // Nobody typed what an abaya takes: the stock asks nothing of it.
    expect(context?.cloths.has(shop.abaya)).toBe(false);
  });

  it('is what the form says: a cloth, the customer’s own with its metres, or none of the shop’s', async () => {
    expect(await tryOrder(shop, { cloth: { from: '', ownWhat: '', ownMetres: '' } })).toEqual({ ok: false, reason: 'invalid', problems: { cloth: 'required' } });
    expect(await tryOrder(shop, { cloth: { from: randomUUID(), ownWhat: '', ownMetres: '' } })).toEqual({ ok: false, reason: 'invalid', problems: { cloth: 'invalid' } });
    expect(await tryOrder(shop, { cloth: { from: 'own', ownWhat: ' ', ownMetres: 'ثلاثة' } })).toEqual({ ok: false, reason: 'invalid', problems: { ownWhat: 'required', ownMetres: 'invalid' } });

    const own = await takeOrder(shop, { cloth: { from: 'own', ownWhat: 'قطن أبيض', ownMetres: '3.5' } });
    expect(await factsOf(shop, own)).toMatchObject({ state: 'own', own: { what: 'قطن أبيض', cm: 350, backCm: null }, rolls: [] });
    expect((await ownCloths(shop.reception)).map((c) => [c.number, c.cm, c.takesCm, c.cut])).toEqual([[own.number, 350, 300, false]]);
    expect(await giveBack(shop.reception, own.itemId, '4')).toEqual({ ok: false, reason: 'tooMuch' });
    expect(await giveBack(shop.reception, own.itemId, '0.4')).toEqual({ ok: true });
    expect((await ownCloths(shop.reception))[0]).toMatchObject({ backCm: 40 });

    const none = await takeOrder(shop, { cloth: { from: 'none', ownWhat: '', ownMetres: '' } });
    expect(await factsOf(shop, none)).toMatchObject({ state: 'none' });
    expect((await clothPage(shop.owner, toray))?.heldCm).toBe(0);
    for (const o of [own, none]) expect(await cancelOrder(shop.owner, o.id, { reason: 'انتهى الاختبار', refund: null })).toMatchObject({ ok: true });
  });

  it('is found from the design when nobody was asked, held for the order, and let go when it is cancelled', async () => {
    const o = await takeOrder(shop, { quantity: 2 });
    expect(await factsOf(shop, o)).toMatchObject({ state: 'held', cloth: { nameAr: 'توراي أبيض' }, cm: 600, rolls: [{ lot: 'A', cm: 600 }], lots: 1, missing: 0 });
    expect(await clothPage(shop.owner, toray)).toMatchObject({ leftCm: 2_000, heldCm: 600, freeCm: 1_400, orders: [{ number: o.number }] });
    expect(await cancelOrder(shop.owner, o.id, { reason: 'ألغى العميل', refund: null })).toMatchObject({ ok: true });
    expect(await clothPage(shop.owner, toray)).toMatchObject({ heldCm: 0, orders: [] });
  });

  it('is asked for when the design has no cloth in the list, and changes until it is cut', async () => {
    const o = await takeOrder(shop, { spec: { colour: 'W-01' } });
    expect(await factsOf(shop, o)).toMatchObject({ state: 'ask', cloth: null, cm: 300 });
    expect((await cuttingDesk(shop.reception)).ask.map((a) => a.number)).toEqual([o.number]);
    expect(await alertsOf(shop)).toEqual([{ key: 'stockSay', count: 1, href: '/stock?tab=cut' }]);
    const choice = { ownWhat: '', ownMetres: '' };
    expect(await setCloth(shop.reception, o.itemId, { ...choice, from: '', pieceMetres: '0' })).toEqual({ ok: false, reason: 'invalid', problems: { cloth: 'required', pieceMetres: 'invalid' } });
    expect(await setCloth(shop.reception, o.itemId, { ...choice, from: toray, pieceMetres: '3.4' })).toEqual({ ok: true });
    expect(await factsOf(shop, o)).toMatchObject({ state: 'held', cm: 340, rolls: [{ cm: 340 }] });
    await toTable(shop, o);
    expect(await done(shop, o, { said: (await cardOf(shop, o))?.said })).toMatchObject({ ok: true });
    expect(await setCloth(shop.reception, o.itemId, { ...choice, from: 'none', pieceMetres: '' })).toEqual({ ok: false, reason: 'closed' });
  });

  it('goes to the orders in their turn: the one on the table, then by their day', async () => {
    const own = await newShop('الدور');
    const cloth = await newCloth(own);
    const [only = 0] = await rolls(own, cloth, '7');
    const day = (n: number) => addDays(riyadhDay(new Date()), n);
    const late = await takeOrder(own, { promisedOn: day(9) });
    const next = await takeOrder(own, { promisedOn: day(5) });
    const third = await takeOrder(own, { promisedOn: day(12) });
    const state = async (o: Taken) => (await factsOf(own, o))?.state;
    expect([await state(next), await state(late), await state(third)]).toEqual(['held', 'held', 'short']);
    expect(await clothList(own.owner)).toMatchObject({ waiting: 3, short: [{ number: third.number, clothAr: 'توراي أبيض' }] });
    expect((await alertsOf(own)).map((a) => a.key)).toEqual(['stockShort']);
    // On the table it goes first, whatever its day.
    await toTable(own, third);
    expect([await state(third), await state(next), await state(late)]).toEqual(['held', 'held', 'short']);
    expect((await cardOf(own, third))?.rolls).toEqual([{ number: only, lot: null, cm: 300 }]);
  });

  it('says so on the order form when a single dye lot isn’t enough', async () => {
    const own = await newShop('تشغيلات');
    const cloth = await newCloth(own);
    await rolls(own, cloth, '7 A', '6.5 B');
    const o = await takeOrder(own, { quantity: 3 });
    expect(await factsOf(own, o)).toMatchObject({ state: 'held', lots: 2, rolls: [{ cm: 600 }, { cm: 300 }] });
  });
});

describe('the cut', () => {
  let shop: Shop;
  let toray: string;
  beforeAll(async () => {
    shop = await newShop('القص');
    toray = await newCloth(shop);
    for (const s of [{ nameAr: 'طقاطق', unit: 'piece', perThobe: '7', first: '100' }, { nameAr: 'حشوة', unit: 'metre', perThobe: '0.35', first: '10' }, { nameAr: 'إبر', unit: 'piece', perThobe: '', first: '50' }]) {
      expect(await saveSupply(shop.owner, null, { nameEn: '', min: '', active: true, ...s })).toMatchObject({ ok: true });
    }
  });
  const supplies = async () => Object.fromEntries((await suppliesOf(shop.owner)).map((s) => [s.nameAr, s.leftQty / 1000]));

  it('is recorded with the cutter’s "Done", from the rolls their card showed, and its supplies come off once', async () => {
    const [a = 0] = await rolls(shop, toray, '7 A');
    const o = await takeOrder(shop, { quantity: 2 });
    await toTable(shop, o);
    const card = await cardOf(shop, o);
    expect(card).toMatchObject({ state: 'held', rolls: [{ number: a, lot: 'A', cm: 600 }], said: `${a}:600` });
    // A shorter roll that came in meanwhile would be the plan now: what they saw is what is recorded.
    const [shorter = 0] = await rolls(shop, toray, '6');
    expect((await cardOf(shop, o))?.rolls).toEqual([{ number: shorter, lot: null, cm: 600 }]);
    expect(await done(shop, o, { said: card?.said })).toMatchObject({ ok: true, stage: 'sew' });
    await deliver(shop);
    expect([await leftOf(shop, a), await leftOf(shop, shorter)]).toEqual([100, 600]);
    expect(await supplies()).toEqual({ طقاطق: 86, حشوة: 9.3, إبر: 50 });
    expect(await factsOf(shop, o)).toMatchObject({ state: 'cut', cm: 600, rolls: [{ number: a, cm: 600 }] });
    expect((await cuttingDesk(shop.cutter)).today).toMatchObject([{ number: o.number, cm: 600, rolls: [a] }]);
    expect(await writeOff(shop.owner, shorter, { reason: 'mistake', all: true, metres: '', shown: 600 })).toMatchObject({ ok: true });
  });

  it('is from another roll when the cutter says so; what they typed wrong is said, and the piece stays', async () => {
    const [b = 0, c = 0] = await rolls(shop, toray, '9 B', '4 C');
    const o = await takeOrder(shop);
    await toTable(shop, o);
    const card = await cardOf(shop, o);
    expect(card?.rolls.map((r) => r.number)).toEqual([c]);
    expect(card?.others.map((r) => r.number)).toEqual(expect.arrayContaining([b, c]));
    const said = card?.said;
    expect(await done(shop, o, { said, metres: '3' })).toEqual({ ok: false, reason: 'roll', refusal: { ok: false, field: 'roll', reason: 'required' } });
    expect(await done(shop, o, { said, roll: String(b) })).toEqual({ ok: false, reason: 'roll', refusal: { ok: false, field: 'metres', reason: 'required' } });
    expect(await done(shop, o, { said, roll: String(b), metres: '9.5' })).toEqual({ ok: false, reason: 'roll', refusal: { ok: false, field: 'metres', reason: 'short', leftCm: 900 } });
    expect(await done(shop, o, { said, roll: '999999', metres: '3' })).toEqual({ ok: false, reason: 'roll', refusal: { ok: false, field: 'roll', reason: 'invalid' } });
    expect([await leftOf(shop, b), await leftOf(shop, c)]).toEqual([900, 400]);
    expect(await cardOf(shop, o)).toMatchObject({ state: 'held' });

    expect(await done(shop, o, { said, roll: String(b), metres: '3.1' })).toMatchObject({ ok: true });
    await deliver(shop);
    expect([await leftOf(shop, b), await leftOf(shop, c)]).toEqual([590, 400]);
    expect(await factsOf(shop, o)).toMatchObject({ state: 'cut', rolls: [{ number: b, cm: 310 }] });
    for (const [n, shown] of [[b, 590], [c, 400]] as const) expect(await writeOff(shop.owner, n, { reason: 'mistake', all: true, metres: '', shown })).toMatchObject({ ok: true });
  });

  it('is the plan of that moment when it is finished on the board, where nobody sees the rolls', async () => {
    const [d = 0] = await rolls(shop, toray, '5 D');
    const o = await takeOrder(shop);
    await toTable(shop, o);
    expect(await advancePiece(shop.owner, o.itemId, 'cut')).toMatchObject({ ok: true });
    expect(await leftOf(shop, d)).toBe(500);
    await deliver(shop);
    expect(await leftOf(shop, d)).toBe(200);
    expect(await factsOf(shop, o)).toMatchObject({ state: 'cut', rolls: [{ number: d, cm: 300 }] });
    // Delivered again, or after the cutter's own word, it changes nothing.
    await deliver(shop);
    expect(await leftOf(shop, d)).toBe(200);
    expect(await writeOff(shop.owner, d, { reason: 'offcut', all: true, metres: '', shown: 200 })).toMatchObject({ ok: true });
  });

  it('is asked for when nobody could tell the roll, and said afterwards by who keeps the stock', async () => {
    const o = await takeOrder(shop);
    await toTable(shop, o);
    expect(await cardOf(shop, o)).toMatchObject({ state: 'short', missing: 1, said: '' });
    const before = await supplies();
    expect(await done(shop, o)).toMatchObject({ ok: true, stage: 'sew' });
    await deliver(shop);
    // The supplies went into the thobe all the same.
    expect((await supplies()).طقاطق).toBe((before.طقاطق ?? 0) - 7);
    expect(await factsOf(shop, o)).toMatchObject({ state: 'unsaid' });
    expect(await cuttingDesk(shop.cutter)).toMatchObject({ unsaid: [{ number: o.number, why: 'unsaid' }] });
    expect((await cuttingDesk(shop.reception)).unsaid).toEqual([]);

    const [e = 0] = await rolls(shop, toray, '5 E');
    await expect(recordCut(shop.reception, o.itemId, [{ number: e, cm: 300 }])).rejects.toThrow(PermissionError);
    expect(await recordCut(shop.cutter, o.itemId, [{ number: e, cm: 600 }])).toEqual({ ok: false, reason: 'short', roll: e, leftCm: 500 });
    expect(await recordCut(shop.cutter, o.itemId, [{ number: e, cm: 310 }])).toEqual({ ok: true, cm: 310 });
    expect(await recordCut(shop.cutter, o.itemId, [{ number: e, cm: 100 }])).toEqual({ ok: false, reason: 'cut' });
    expect((await cuttingDesk(shop.cutter)).unsaid).toEqual([]);
    expect((await supplies()).طقاطق).toBe((before.طقاطق ?? 0) - 7);
    expect(await writeOff(shop.owner, e, { reason: 'offcut', all: true, metres: '', shown: 190 })).toMatchObject({ ok: true });
  });

  it('is put right, added to, or taken back: every metre goes back where it came from', async () => {
    const [f = 0, g = 0] = await rolls(shop, toray, '6 F', '8 G');
    const o = await takeOrder(shop);
    const start = await supplies();
    // Recorded before the cutter finished: it can be taken back.
    expect(await recordCut(shop.owner, o.itemId, [{ number: f, cm: 300 }])).toEqual({ ok: true, cm: 300 });
    expect(await correctCut(shop.owner, o.itemId, [{ number: f, cm: 300 }])).toEqual({ ok: false, reason: 'same' });
    expect(await correctCut(shop.owner, o.itemId, [{ number: g, cm: 320 }])).toEqual({ ok: true, cm: 320 });
    expect([await leftOf(shop, f), await leftOf(shop, g)]).toEqual([600, 480]);
    expect(await cutMore(shop.owner, o.itemId, [{ number: g, cm: 60 }])).toEqual({ ok: true, cm: 60 });
    expect(await factsOf(shop, o)).toMatchObject({ state: 'cut', cm: 380, rolls: [{ number: g, cm: 380 }] });
    expect((await supplies()).طقاطق).toBe((start.طقاطق ?? 0) - 7);
    expect(await takeCutBack(shop.owner, o.itemId)).toEqual({ ok: true, cm: 380 });
    expect([await leftOf(shop, f), await leftOf(shop, g)]).toEqual([600, 800]);
    expect(await supplies()).toEqual(start);
    expect(await factsOf(shop, o)).toMatchObject({ state: 'held' });

    // Then it is cut like any other.
    await toTable(shop, o);
    expect(await done(shop, o, { said: (await cardOf(shop, o))?.said })).toMatchObject({ ok: true });
    await deliver(shop);
    expect(await factsOf(shop, o)).toMatchObject({ state: 'cut', rolls: [{ number: f, cm: 300 }] });
    expect((await supplies()).طقاطق).toBe((start.طقاطق ?? 0) - 7);
    expect(await takeCutBack(shop.owner, o.itemId)).toEqual({ ok: false, reason: 'started' });

    // Sent back to the table for a new sleeve: the card adds to the cut, and only from its own cloth.
    const other = await newCloth(shop, { nameAr: 'كوري', cloth: '', colour: '', pattern: '' });
    const [h = 0] = await rolls(shop, other, '9');
    for (const stage of ['sew', 'fin'] as const) expect(await advancePiece(shop.owner, o.itemId, stage)).toMatchObject({ ok: true });
    expect(await sendBackForRework(shop.owner, o.itemId, 'cut', 'كم أقصر')).toMatchObject({ ok: true });
    const card = await cardOf(shop, o);
    expect(card).toMatchObject({ state: 'cut', said: '' });
    expect(card?.others.map((r) => r.number)).not.toContain(h);
    expect(await done(shop, o, { roll: String(h), metres: '0.6' })).toMatchObject({ ok: false, reason: 'roll' });
    expect(await done(shop, o, { roll: String(g), metres: '0.6' })).toMatchObject({ ok: true });
    await deliver(shop);
    expect(await factsOf(shop, o)).toMatchObject({ cm: 360, rolls: [{ number: f, cm: 300 }, { number: g, cm: 60 }] });
  });

  it('that was taken back and finished again without a word is asked for', async () => {
    const [i = 0] = await rolls(shop, toray, '9.9 I');
    const o = await takeOrder(shop);
    await toTable(shop, o);
    expect(await done(shop, o, { said: `${i}:300` })).toMatchObject({ ok: true });
    await deliver(shop);
    expect(await movePieceBack(shop.owner, o.itemId, 'sew')).toMatchObject({ ok: true });
    expect(await takeCutBack(shop.owner, o.itemId)).toMatchObject({ ok: true });
    expect(await leftOf(shop, i)).toBe(990);
    // From the board, a second time: nothing says so to the modules, so the stock asks.
    expect(await advancePiece(shop.owner, o.itemId, 'cut')).toMatchObject({ ok: true });
    await deliver(shop);
    expect((await cuttingDesk(shop.owner)).unsaid.map((u) => u.number)).toContain(o.number);
    expect(await recordCut(shop.owner, o.itemId, [{ number: i, cm: 300 }])).toMatchObject({ ok: true });
    expect(await leftOf(shop, i)).toBe(690);
  });

  it('is recorded whole from as many rolls as it takes', async () => {
    const own = await newShop('طاقات كثيرة');
    const cloth = await newCloth(own);
    const numbers = await rolls(own, cloth, ...Array.from({ length: 14 }, () => '3.2'));
    const o = await takeOrder(own, { quantity: 14 });
    await toTable(own, o);
    const card = await cardOf(own, o);
    expect(card?.rolls).toHaveLength(14);
    expect(await done(own, o, { said: card?.said })).toMatchObject({ ok: true });
    expect(await factsOf(own, o)).toMatchObject({ state: 'cut', cm: 4_200, rolls: numbers.map((number) => ({ number, cm: 300 })) });
    expect((await clothPage(own.owner, cloth))?.leftCm).toBe(14 * 20);
    expect(await correctCut(own.owner, o.itemId, numbers.map((number) => ({ number, cm: 310 })))).toEqual({ ok: true, cm: 4_340 });
    expect((await clothPage(own.owner, cloth))?.leftCm).toBe(14 * 10);
  });

  it('never takes the same metres twice, however two people press at once', async () => {
    const own = await newShop('معاً');
    const cloth = await newCloth(own);
    const [only = 0] = await rolls(own, cloth, '4');
    const [first, second] = [await takeOrder(own), await takeOrder(own)];
    for (const o of [first, second]) await toTable(own, o);
    const both = await Promise.all([first, second].map((o) => done(own, o, { said: `${only}:300` })));
    expect(both.map((r) => r.ok)).toEqual([true, true]);
    await deliver(own);
    expect(await leftOf(own, only)).toBe(100);
    expect((await cuttingDesk(own.owner)).unsaid).toHaveLength(1);
    // One order recorded twice at once: once.
    const third = await takeOrder(own);
    const [roll = 0] = await rolls(own, cloth, '20');
    const twice = await Promise.all([1, 2].map(() => recordCut(own.owner, third.itemId, [{ number: roll, cm: 300 }])));
    expect(twice.map((r) => r.ok).sort()).toEqual([false, true]);
    expect(await leftOf(own, roll)).toBe(1_700);
    // And put right by two at once: the last one holds, and what is left on the rolls says the same as the order.
    const [spare = 0] = await rolls(own, cloth, '20');
    const right = await Promise.all([310, 320].map((cm) => correctCut(own.owner, third.itemId, [{ number: spare, cm }])));
    expect(right.map((r) => r.ok)).toEqual([true, true]);
    const [now] = (await factsOf(own, third))?.rolls ?? [];
    expect([await leftOf(own, roll), await leftOf(own, spare)]).toEqual([2_000, 2_000 - (now?.cm ?? 0)]);
  });
});

describe('the customer’s own cloth', () => {
  it('takes nothing off the shop’s, but the supplies go into it', async () => {
    const shop = await newShop('قماش العميل');
    const cloth = await newCloth(shop);
    const [roll = 0] = await rolls(shop, cloth, '10');
    expect(await saveSupply(shop.owner, null, { nameAr: 'أزرار', nameEn: '', unit: 'piece', perThobe: '5', min: '', active: true, first: '20' })).toMatchObject({ ok: true });
    const o = await takeOrder(shop, { cloth: { from: 'own', ownWhat: 'قطن', ownMetres: '3.5' } });
    await toTable(shop, o);
    expect(await cardOf(shop, o)).toMatchObject({ state: 'own', own: { what: 'قطن', cm: 350 }, others: [] });
    expect(await done(shop, o)).toMatchObject({ ok: true });
    await deliver(shop);
    expect(await leftOf(shop, roll)).toBe(1_000);
    expect((await suppliesOf(shop.owner)).map((s) => s.leftQty)).toEqual([15_000]);
    expect(await cuttingDesk(shop.owner)).toMatchObject({ unsaid: [], ask: [] });
    expect(await recordCut(shop.owner, o.itemId, [{ number: roll, cm: 300 }])).toEqual({ ok: false, reason: 'own' });
  });

  it('is in the copy of the customer’s data, and nothing said of it stays when they are deleted, the stock on or off', async () => {
    const made = await newShop('نسخة وحذف');
    // A customer with nothing owed, unlike the one createShop() makes.
    const shop = await withTenant(made.tenantId, async (tx) => {
      const customer = await tx.customer.create({ data: { name: 'فهد', nameKey: 'فهد', mobile: '+966551234822', homeBranchId: made.branchId } });
      const profile = await tx.customerProfile.create({ data: { customerId: customer.id, name: 'فهد', relation: 'self' } });
      const mm = { length: 1500, shoulder: 480, sleeve: 620, chest: 1140, waist: 1060, hip: 1120, neck: 410, cuff: 240, hem: 620 };
      await tx.measurementSet.create({ data: { profileId: profile.id, takenById: made.owner.staffId, source: 'body', ...mm } });
      return { ...made, customerId: customer.id, profileId: profile.id };
    });
    const [roll = 0] = await rolls(shop, await newCloth(shop), '10 A');
    const what = 'كتان أحضره أبو فهد';
    const own = await takeOrder(shop, { cloth: { from: 'own', ownWhat: what, ownMetres: '3.5' } });
    expect(await setCloth(shop.reception, own.itemId, { from: 'own', ownWhat: `${what} أمس`, ownMetres: '3.5', pieceMetres: '' })).toEqual({ ok: true });
    expect(await giveBack(shop.reception, own.itemId, '0.4')).toEqual({ ok: true });
    const cut = await takeOrder(shop);
    expect(await recordCut(shop.owner, cut.itemId, [{ number: roll, cm: 300 }])).toEqual({ ok: true, cm: 300 });

    // Of a third the stock only noted that nobody said its roll: nothing about the customer.
    const unsaid = await takeOrder(shop);
    await withTenant(shop.tenantId, (tx) => tx.stockItem.create({ data: { itemId: unsaid.itemId, unsaid: true } }));
    const kept = async () => (await exportCustomer(shop.owner, shop.customerId))?.orders.flatMap((o) => o.items.map((i) => i.cloth));
    const all = [
      { cloth: null, cutMetres: null, ownCloth: { what: `${what} أمس`, metres: 3.5, broughtAt: expect.any(String), givenBackMetres: 0.4, givenBackAt: expect.any(String) } },
      { cloth: 'توراي أبيض', cutMetres: 3, ownCloth: null },
      null,
    ];
    expect(await kept()).toEqual(all);
    expect(await switchModule(shop.owner, 'stock', false)).toEqual({ ok: true });
    expect(await kept()).toEqual(all);

    for (const o of [own, cut, unsaid]) expect(await cancelOrder(shop.owner, o.id, { reason: 'ألغى العميل', refund: null })).toMatchObject({ ok: true });
    expect(await deleteCustomer(shop.owner, shop.customerId)).toEqual({ ok: true, kept: 3 });
    // Its metres stay with the order; not a word of it is left, here or in the log.
    const { rows } = await asOwner((c) => c.query<{ own_what: string; own_cm: number }>('SELECT own_what, own_cm FROM stock_items WHERE tenant_id = $1 AND source = $2', [shop.tenantId, 'own']));
    expect(rows).toEqual([{ own_what: '—', own_cm: 350 }]);
    const said = await asOwner((c) => c.query('SELECT 1 FROM audit_logs WHERE tenant_id = $1 AND (before::text LIKE $2 OR after::text LIKE $2)', [shop.tenantId, '%أبو فهد%']));
    expect(said.rowCount).toBe(0);
    expect(await switchModule(shop.owner, 'stock', true)).toEqual({ ok: true });
    expect(await ownCloths(shop.reception)).toEqual([]);
  });
});

describe('a count', () => {
  let shop: Shop;
  let toray: string;
  let numbers: number[];
  beforeAll(async () => {
    shop = await newShop('جرد');
    toray = await newCloth(shop);
    numbers = await rolls(shop, toray, '10', '8');
  });

  it('sets each roll to what was measured, under the name of who counted, and tells the accounts', async () => {
    const [a = 0, b = 0] = numbers;
    expect(await countCloth(shop.cutter, toray, [{ number: a, shown: 1_000, metres: '' }, { number: b, shown: 800, metres: ' ' }])).toEqual({ ok: false, reason: 'empty' });
    expect(await countCloth(shop.cutter, toray, [{ number: a, shown: 1_000, metres: '9,4' }, { number: b, shown: 800, metres: 'كثير' }])).toEqual({ ok: false, reason: 'invalid', problems: { [b]: 'invalid' } });
    expect(await countCloth(shop.cutter, toray, [{ number: a, shown: 1_000, metres: '9.4' }, { number: b, shown: 800, metres: '' }])).toEqual({ ok: true, counted: 1, rolls: 2, differenceCm: -60 });
    // Only a part of it was measured.
    expect((await clothPage(shop.owner, toray))?.countedAt).toBeNull();
    expect(await countCloth(shop.cutter, toray, [{ number: a, shown: 1_000, metres: '9.4' }])).toEqual({ ok: false, reason: 'changed' });
    expect(await countCloth(shop.cutter, toray, [{ number: a, shown: 940, metres: '9.4' }, { number: b, shown: 800, metres: '8.1' }])).toEqual({ ok: true, counted: 2, rolls: 2, differenceCm: 10 });
    expect(await clothPage(shop.owner, toray)).toMatchObject({ leftCm: 1_750, countedAt: expect.any(Date) });
    const { entries } = await stockLog(shop.owner, 'cloth', null);
    expect(entries.filter((e) => e.kind === 'count').map((e) => [e.roll, e.amount, e.staffAr])).toEqual([[b, 10, 'موظف cutter'], [a, -60, 'موظف cutter']]);
    expect(await withTenant(shop.tenantId, (tx) => tx.shopEvent.count({ where: { kind: 'stock.adjusted' } }))).toBe(2);
  });

  it('settles the cuts that nobody said, of its own cloth', async () => {
    const o = await takeOrder(shop, { quantity: 9 });
    await toTable(shop, o);
    expect(await done(shop, o)).toMatchObject({ ok: true });
    await deliver(shop);
    expect((await countList(shop.cutter)).find((c) => c.id === toray)).toMatchObject({ unsaid: 1 });
    expect(await alertsOf(shop)).toEqual([{ key: 'stockSay', count: 1, href: '/stock?tab=cut' }]);
    const shown = (await clothPage(shop.owner, toray))?.rollRows ?? [];
    expect(await countCloth(shop.owner, toray, shown.map((r) => ({ number: r.number, shown: r.leftCm, metres: '1' })))).toMatchObject({ ok: true });
    expect(await alertsOf(shop)).toEqual([]);
    expect(await factsOf(shop, o)).toBeNull();
    expect((await clothPage(shop.owner, toray))?.leftCm).toBe(200);
  });

  it('finds cloth on a roll that was finished, and says that there is none left', async () => {
    const own = await newShop('طاقة منتهية');
    const cloth = await newCloth(own);
    const [a = 0, b = 0] = await rolls(own, cloth, '5 A', '4 B');
    for (const [n, shown] of [[a, 500], [b, 400]] as const) expect(await writeOff(own.owner, n, { reason: 'mistake', all: true, metres: '', shown })).toMatchObject({ ok: true });
    // Nothing is written as left, and nobody is asked to count it; its page can be opened all the same.
    expect((await countList(own.owner)).map((c) => c.id)).not.toContain(cloth);
    expect(await countPage(own.owner, cloth)).toMatchObject({ rolls: [], finished: [{ number: b, lot: 'B' }, { number: a, lot: 'A' }], atTable: 0 });
    expect(await countPage(own.owner, randomUUID())).toBeNull();
    expect(await countPage(own.owner, await newCloth(own))).toBeNull();
    await expect(countPage(own.reception, cloth)).rejects.toThrow(PermissionError);
    expect(await countCloth(own.owner, cloth, [])).toEqual({ ok: true, counted: 0, rolls: 0, differenceCm: 0 });
    expect((await clothPage(own.owner, cloth))?.countedAt).toEqual(expect.any(Date));
    expect(await countCloth(own.owner, cloth, [{ number: a, shown: 0, metres: '1.5' }])).toEqual({ ok: true, counted: 1, rolls: 1, differenceCm: 150 });
    expect(await leftOf(own, a)).toBe(150);
    expect(await countPage(own.owner, cloth)).toMatchObject({ rolls: [{ number: a, leftCm: 150 }], finished: [{ number: b }] });
    expect(await countCloth(own.owner, cloth, [])).toEqual({ ok: false, reason: 'empty' });
  });

  it('says what is with the cutter while it is made: its cut isn’t recorded yet', async () => {
    const own = await newShop('على الطاولة');
    const cloth = await newCloth(own);
    await rolls(own, cloth, '30');
    const atTable = async () => (await countPage(own.owner, cloth))?.atTable;
    const o = await takeOrder(own);
    expect(await atTable()).toBe(0);
    await toTable(own, o);
    expect(await atTable()).toBe(1);
    expect(await done(own, o, { said: (await cardOf(own, o))?.said })).toMatchObject({ ok: true });
    expect(await atTable()).toBe(0);
  });

  it('of a cloth that is sold out, once a cut of it waits for a word', async () => {
    const own = await newShop('نفد قماشه');
    const cloth = await newCloth(own);
    const [only = 0] = await rolls(own, cloth, '3');
    const o = await takeOrder(own);
    expect(await writeOff(own.owner, only, { reason: 'damaged', all: true, metres: '', shown: 300 })).toMatchObject({ ok: true });
    await toTable(own, o);
    expect(await done(own, o)).toMatchObject({ ok: true });
    await deliver(own);
    expect((await countList(own.owner)).find((c) => c.id === cloth)).toMatchObject({ rolls: [], unsaid: 1 });
    expect(await countCloth(own.owner, cloth, [])).toMatchObject({ ok: true });
    expect((await countList(own.owner)).map((c) => c.id)).not.toContain(cloth);
    expect((await cuttingDesk(own.owner)).unsaid).toEqual([]);
  });

  it('is asked for after the stock was off, for what was cut meanwhile', async () => {
    const own = await newShop('انقطاع');
    const cloth = await newCloth(own);
    const [roll = 0] = await rolls(own, cloth, '20');
    const [before, meanwhile] = [await takeOrder(own), await takeOrder(own)];
    for (const o of [before, meanwhile]) await toTable(own, o);
    expect(await done(own, before, { said: `${roll}:300` })).toMatchObject({ ok: true });
    expect(await switchModule(own.owner, 'stock', false)).toEqual({ ok: true });
    await expect(clothList(own.owner)).rejects.toThrow(ModuleOffError);
    expect(await factsOf(own, meanwhile)).toBeNull();
    expect(await done(own, meanwhile, { said: `${roll}:300` })).toMatchObject({ ok: true });
    await deliver(own);
    expect(await switchModule(own.owner, 'stock', true)).toEqual({ ok: true });
    await deliver(own);
    expect(await leftOf(own, roll)).toBe(1_700);
    expect((await cuttingDesk(own.owner)).unsaid).toMatchObject([{ number: meanwhile.number, why: 'missed' }]);
    expect((await orderClothPage(own.owner, meanwhile.number))?.pieces).toMatchObject([{ facts: { state: 'unsaid', rolls: [] }, known: false }]);
    // Said, or counted: either settles it.
    expect(await countCloth(own.owner, cloth, [{ number: roll, shown: 1_700, metres: '14' }])).toMatchObject({ ok: true, differenceCm: -300 });
    expect((await cuttingDesk(own.owner)).unsaid).toEqual([]);
    // Its page has nothing more to ask either; what somebody records of it now is in the count.
    expect(await factsOf(own, meanwhile)).toBeNull();
    expect(await recordCut(own.owner, meanwhile.itemId, [{ number: roll, cm: 300 }])).toEqual({ ok: true, cm: 300 });
    expect(await leftOf(own, roll)).toBe(1_400);
  });
});

describe('a cut told after a count', () => {
  /** An order finished on the board, whose hand-over waits; `hours` ago. */
  async function finished(shop: Shop, hours: number, over: Over = {}): Promise<Taken> {
    const o = await takeOrder(shop, over);
    await toTable(shop, o);
    expect(await advancePiece(shop.owner, o.itemId, 'cut')).toMatchObject({ ok: true });
    await cutAgo(shop, o, hours);
    return o;
  }
  const unsaidOf = async (shop: Shop) => (await cuttingDesk(shop.owner)).unsaid.map((u) => u.number);

  it('comes off no roll that was measured since, whenever it is told or put right', async () => {
    const shop = await newShop('بعد الجرد');
    const cloth = await newCloth(shop);
    const [a = 0, b = 0, c = 0] = await rolls(shop, cloth, '10', '8', '6');
    // Handed over three days late: the plan of today is no word on where it came from.
    const o = await finished(shop, 72);
    await deliver(shop);
    expect([await leftOf(shop, a), await leftOf(shop, b), await leftOf(shop, c)]).toEqual([1_000, 800, 600]);
    expect(await unsaidOf(shop)).toEqual([o.number]);
    // Measured without the piece on it: 3 m less, which the accounts hear of.
    expect(await countCloth(shop.owner, cloth, [{ number: a, shown: 1_000, metres: '7' }])).toMatchObject({ ok: true, counted: 1, rolls: 3, differenceCm: -300 });
    expect(await recordCut(shop.owner, o.itemId, [{ number: a, cm: 3_000 }])).toEqual({ ok: false, reason: 'longer', roll: a, lengthCm: 1_000 });
    expect(await recordCut(shop.owner, o.itemId, [{ number: a, cm: 300 }])).toEqual({ ok: true, cm: 300 });
    expect(await leftOf(shop, a)).toBe(700);
    expect(await factsOf(shop, o)).toMatchObject({ state: 'cut', cm: 300, rolls: [{ number: a, cm: 300 }] });
    const told = await withTenant(shop.tenantId, (tx) => tx.stockMove.findMany({ where: { roll: { number: a } }, orderBy: { id: 'asc' }, select: { id: true, kind: true, cm: true, itemId: true } }));
    expect(told.map((m) => [m.kind, m.cm, m.itemId])).toEqual([['in', 1_000, null], ['count', -300, null], ['count', 300, null], ['cut', -300, o.itemId]]);
    const heard = await withTenant(shop.tenantId, (tx) => tx.shopEvent.findMany({ where: { kind: 'stock.adjusted' }, select: { entityId: true } }));
    expect(heard.map((e) => e.entityId).sort()).toEqual(told.filter((m) => m.kind === 'count').map((m) => m.id).sort());
    // It was the other roll: nobody has measured that one, so it comes off there, and the first stays as it was found.
    expect(await correctCut(shop.owner, o.itemId, [{ number: b, cm: 310 }])).toEqual({ ok: true, cm: 310 });
    expect([await leftOf(shop, a), await leftOf(shop, b)]).toEqual([700, 490]);
    // A sleeve cut now comes off the measured roll like anything cut after the count.
    expect(await cutMore(shop.owner, o.itemId, [{ number: a, cm: 60 }])).toEqual({ ok: true, cm: 60 });
    expect(await leftOf(shop, a)).toBe(640);
    expect(await correctCut(shop.owner, o.itemId, [{ number: b, cm: 310 }, { number: a, cm: 50 }])).toEqual({ ok: true, cm: 360 });
    expect([await leftOf(shop, a), await leftOf(shop, b)]).toEqual([650, 490]);
    // None of it was cut today, but for the sleeve.
    expect((await cuttingDesk(shop.owner)).today).toMatchObject([{ number: o.number, cm: 50, rolls: [a] }]);
    // And of a roll that has both, only what was cut since its measure moves.
    expect(await correctCut(shop.owner, o.itemId, [{ number: a, cm: 350 }])).toEqual({ ok: true, cm: 350 });
    expect([await leftOf(shop, a), await leftOf(shop, b)]).toEqual([650, 800]);
    expect(await correctCut(shop.owner, o.itemId, [{ number: a, cm: 1_050 }])).toEqual({ ok: false, reason: 'short', roll: a, leftCm: 1_000 });
  });

  it('is in the count, and nobody is asked for it again, whatever comes in later', async () => {
    const shop = await newShop('استوفاه الجرد');
    const cloth = await newCloth(shop);
    const [a = 0, b = 0] = await rolls(shop, cloth, '10', '8');
    const [known, unknown] = [await finished(shop, 1), await finished(shop, 1, { spec: { colour: 'W-01' } })];
    const count = (number: number, shown: number, metres: string) => countCloth(shop.owner, cloth, [{ number, shown, metres }]);
    expect(await count(a, 1_000, '4')).toMatchObject({ ok: true, counted: 1, rolls: 2 });
    // One of its rolls was measured: the plan of now may name another than the one it came off.
    await deliver(shop);
    expect([await leftOf(shop, a), await leftOf(shop, b)]).toEqual([400, 800]);
    expect(await unsaidOf(shop)).toEqual([known.number, unknown.number]);
    expect((await clothPage(shop.owner, cloth))?.countedAt).toBeNull();
    // The other roll, in a second go: the cloth is counted. The order of no known cloth may still be from another one.
    expect(await count(b, 800, '8')).toMatchObject({ ok: true, counted: 2, rolls: 2, differenceCm: 0 });
    expect((await clothPage(shop.owner, cloth))?.countedAt).toEqual(expect.any(Date));
    expect(await unsaidOf(shop)).toEqual([unknown.number]);
    const other = (await countList(shop.owner)).find((c) => c.id !== cloth);
    expect(other).toMatchObject({ unsaid: 1, countedAt: null });
    expect(await countCloth(shop.owner, other?.id ?? '', (other?.rolls ?? []).map((r) => ({ number: r.number, shown: r.leftCm, metres: String(r.leftCm / 100) })))).toMatchObject({ ok: true, differenceCm: 0 });
    expect(await unsaidOf(shop)).toEqual([]);
    await rolls(shop, await newCloth(shop, { nameAr: 'كوري', cloth: '', colour: '', pattern: '' }), '20');
    await rolls(shop, cloth, '20');
    expect(await unsaidOf(shop)).toEqual([]);
    for (const o of [known, unknown]) expect(await factsOf(shop, o)).toBeNull();
    // Handed over only after the whole cloth was counted: it isn't asked for at all.
    const late = await finished(shop, 0);
    const shown = (await clothPage(shop.owner, cloth))?.rollRows ?? [];
    expect(await countCloth(shop.owner, cloth, shown.map((r) => ({ number: r.number, shown: r.leftCm, metres: String(r.leftCm / 100) })))).toMatchObject({ ok: true, differenceCm: 0 });
    await deliver(shop);
    expect(await unsaidOf(shop)).toEqual([]);
    expect(await factsOf(shop, late)).toBeNull();
  });

  it('is taken from the plan while the hand-over is only hours late', async () => {
    const shop = await newShop('تأخر ساعات');
    const cloth = await newCloth(shop);
    const [a = 0] = await rolls(shop, cloth, '10');
    const o = await finished(shop, 20);
    await deliver(shop);
    expect(await leftOf(shop, a)).toBe(700);
    expect(await factsOf(shop, o)).toMatchObject({ state: 'cut', rolls: [{ number: a, cm: 300 }] });
    // Its supplies too, unless they were counted since, or typed for the first time.
  });

  it('takes no supplies that were counted since, or typed for the first time', async () => {
    const shop = await newShop('لوازم متأخرة');
    const [cloth, supply] = [await newCloth(shop), { nameEn: '', unit: 'piece', perThobe: '7', min: '', active: true, first: '100' }];
    const [a = 0] = await rolls(shop, cloth, '30');
    const add = async (nameAr: string) => { const s = await saveSupply(shop.owner, null, { ...supply, nameAr }); return s.ok ? s.id : ''; };
    const [snaps, thread] = [await add('طقاطق'), await add('خيط')];
    const left = async () => Object.fromEntries((await suppliesOf(shop.owner)).map((s) => [s.nameAr, s.leftQty / 1000]));
    await asOwner((c) => c.query("UPDATE stock_supplies SET created_at = created_at - interval '90 days' WHERE tenant_id = $1", [shop.tenantId]));
    await finished(shop, 72);
    expect(await countSupplies(shop.owner, [{ id: snaps, shown: 100_000, quantity: '90' }])).toMatchObject({ ok: true });
    await add('حشوة');
    await deliver(shop);
    expect(await left()).toEqual({ طقاطق: 90, خيط: 93, حشوة: 100 });
    // Recorded before it was cut, then counted, then taken back: what was counted stays as it was found.
    const early = await takeOrder(shop);
    expect(await recordCut(shop.owner, early.itemId, [{ number: a, cm: 300 }])).toMatchObject({ ok: true });
    expect(await left()).toEqual({ طقاطق: 83, خيط: 86, حشوة: 93 });
    expect(await countSupplies(shop.owner, [{ id: thread, shown: 86_000, quantity: '93' }])).toMatchObject({ ok: true });
    expect(await countCloth(shop.owner, cloth, [{ number: a, shown: 2_700, metres: '30' }])).toMatchObject({ ok: true });
    expect(await takeCutBack(shop.owner, early.itemId)).toEqual({ ok: true, cm: 300 });
    expect(await left()).toEqual({ طقاطق: 90, خيط: 93, حشوة: 100 });
    expect(await leftOf(shop, a)).toBe(3_000);
    // And they come off when it is really cut.
    expect(await recordCut(shop.owner, early.itemId, [{ number: a, cm: 300 }])).toMatchObject({ ok: true });
    expect(await left()).toEqual({ طقاطق: 83, خيط: 86, حشوة: 93 });
  });
});

describe('a piece that the quality check sent back', () => {
  let shop: Shop;
  let cloth: string;
  beforeAll(async () => {
    shop = await newShop('أعادها الفحص');
    cloth = await newCloth(shop);
    expect(await saveSupply(shop.owner, null, { nameAr: 'طقاطق', nameEn: '', unit: 'piece', perThobe: '7', min: '', active: true, first: '100' })).toMatchObject({ ok: true });
  });
  const left = async () => (await suppliesOf(shop.owner))[0]?.leftQty;
  /** Cut without its roll being said, sewn, finished, and back on the cutter's table for a new sleeve. */
  async function sentBack(): Promise<Taken> {
    const o = await takeOrder(shop, { quantity: 9 });
    await toTable(shop, o);
    expect(await done(shop, o)).toMatchObject({ ok: true });
    await deliver(shop);
    for (const stage of ['sew', 'fin'] as const) expect(await advancePiece(shop.owner, o.itemId, stage)).toMatchObject({ ok: true });
    expect(await sendBackForRework(shop.owner, o.itemId, 'cut', 'كم أقصر')).toMatchObject({ ok: true });
    return o;
  }

  it('holds no second length, and only what is cut again comes off', async () => {
    const [a = 0] = await rolls(shop, cloth, '10');
    const before = await left();
    const o = await sentBack();
    expect(await clothPage(shop.owner, cloth)).toMatchObject({ heldCm: 0, freeCm: 1_000, orders: [] });
    // Its first cut is still asked for: its own page has the question.
    expect((await cuttingDesk(shop.owner)).unsaid.map((u) => u.number)).toEqual([o.number]);
    expect((await orderClothPage(shop.owner, o.number))?.pieces).toMatchObject([{ facts: { state: 'unsaid', rolls: [] }, open: false, early: false, known: false }]);
    expect(await cardOf(shop, o)).toMatchObject({ state: 'unsaid', rolls: [], said: '' });
    expect(await done(shop, o, { said: `${a}:300`, roll: String(a), metres: '0.6' })).toMatchObject({ ok: true });
    await deliver(shop);
    expect(await leftOf(shop, a)).toBe(940);
    expect(await left()).toBe((before ?? 0) - 63_000);
    expect(await factsOf(shop, o)).toMatchObject({ state: 'unsaid', cloth: { nameAr: 'توراي أبيض' }, rolls: [{ number: a, cm: 60 }] });
    // Said afterwards, of the same cloth, it is added to the sleeve; and it can't be taken back.
    const [other = 0] = await rolls(shop, await newCloth(shop, { nameAr: 'كوري', cloth: '', colour: '', pattern: '' }), '30');
    const [b = 0] = await rolls(shop, cloth, '30');
    expect(await recordCut(shop.owner, o.itemId, [{ number: other, cm: 2_700 }])).toEqual({ ok: false, reason: 'roll' });
    expect(await recordCut(shop.owner, o.itemId, [{ number: b, cm: 2_700 }])).toEqual({ ok: true, cm: 2_700 });
    expect(await factsOf(shop, o)).toMatchObject({ state: 'cut', cm: 2_760, rolls: [{ number: a, cm: 60 }, { number: b, cm: 2_700 }] });
    expect(await left()).toBe((before ?? 0) - 63_000);
    expect(await takeCutBack(shop.owner, o.itemId)).toEqual({ ok: false, reason: 'started' });
    for (const [n, shown] of [[a, 940], [b, 300]] as const) expect(await writeOff(shop.owner, n, { reason: 'mistake', all: true, metres: '', shown })).toMatchObject({ ok: true });
  });

  it('is let go when nobody can say its roll: it isn’t asked for again', async () => {
    const o = await sentBack();
    await expect(letCutGo(shop.reception, o.itemId)).rejects.toThrow(PermissionError);
    expect(await letCutGo(shop.cutter, o.itemId)).toEqual({ ok: true });
    expect(await letCutGo(shop.cutter, o.itemId)).toEqual({ ok: false, reason: 'notCut' });
    expect((await cuttingDesk(shop.owner)).unsaid).toEqual([]);
    expect((await alertsOf(shop)).map((a) => a.key)).not.toContain('stockSay');
    // Back on the table, it says that it was cut, of which nobody knows the roll. More cloth can still be cut for it.
    expect(await factsOf(shop, o)).toMatchObject({ state: 'cut', cm: null, rolls: [] });
    const [roll = 0] = await rolls(shop, cloth, '5');
    expect(await cutMore(shop.owner, o.itemId, [{ number: roll, cm: 60 }])).toEqual({ ok: true, cm: 60 });
    expect(await leftOf(shop, roll)).toBe(440);
    expect((await orderClothPage(shop.owner, o.number))?.pieces).toMatchObject([{ facts: { state: 'cut', cm: 60 }, known: false }]);
  });
});

describe('supplies', () => {
  it('say how many thobes they are enough for, come in, are counted, and never go under nothing', async () => {
    const shop = await newShop('لوازم');
    expect(await saveSupply(shop.owner, null, { nameAr: '', nameEn: '', unit: 'x', perThobe: '-1', min: '', active: true, first: '' })).toEqual({ ok: false, reason: 'invalid', problems: { unit: 'required', perThobe: 'invalid', nameAr: 'required' } });
    expect(await saveSupply(shop.owner, null, { nameAr: 'طقاطق', nameEn: 'Snaps', unit: 'piece', perThobe: '7', min: '50', active: true, first: '10.5' })).toEqual({ ok: false, reason: 'invalid', problems: { first: 'invalid' } });
    const saved = await saveSupply(shop.owner, null, { nameAr: 'طقاطق', nameEn: 'Snaps', unit: 'piece', perThobe: '7', min: '50', active: true, first: '10' });
    const id = saved.ok ? saved.id : '';
    expect(await suppliesOf(shop.cutter)).toMatchObject([{ id, leftQty: 10_000, enough: 1, state: 'low' }]);
    expect((await alertsOf(shop)).map((a) => a.key)).toEqual(['stockStart']);
    const cloth = await newCloth(shop, { minMetres: '45' });
    expect(await alertsOf(shop)).toEqual([{ key: 'stockLow', count: 2, href: '/stock' }]);
    await rolls(shop, cloth, '25', '25');
    expect(await alertsOf(shop)).toEqual([{ key: 'stockLow', count: 1, href: '/stock?tab=supplies' }]);

    const o = await takeOrder(shop, { quantity: 2 });
    await toTable(shop, o);
    expect(await done(shop, o, { said: (await cardOf(shop, o))?.said })).toMatchObject({ ok: true });
    expect(await suppliesOf(shop.owner)).toMatchObject([{ leftQty: 0, state: 'none' }]);
    expect(await addSupply(shop.cutter, id, '')).toEqual({ ok: false, reason: 'required' });
    expect(await addSupply(shop.cutter, id, '100')).toEqual({ ok: true, leftQty: 100_000 });
    expect(await countSupplies(shop.cutter, [{ id, shown: 0, quantity: '90' }])).toEqual({ ok: false, reason: 'changed' });
    expect(await countSupplies(shop.cutter, [{ id, shown: 100_000, quantity: '90' }])).toEqual({ ok: true, counted: 1, changed: 1 });
    expect((await stockLog(shop.owner, 'supplies', null)).entries.map((e) => [e.kind, e.amount / 1000, e.orderNumber])).toEqual([['count', -10, null], ['in', 100, null], ['cut', -10, o.number], ['in', 10, null], ['in', 100, null]]);
    // Its unit stays, whatever is sent: its movements are counted in it.
    expect(await saveSupply(shop.owner, id, { nameAr: 'طقاطق', nameEn: '', unit: 'metre', perThobe: '8', min: '', active: true, first: '5' })).toEqual({ ok: true, id });
    expect(await suppliesOf(shop.owner)).toMatchObject([{ unit: 'piece', perThobe: 8_000, leftQty: 90_000, enough: 11, state: 'enough' }]);
  });
});

describe('what a garment takes', () => {
  it('is typed by the shop, with less for the short, and changes what the orders hold', async () => {
    const shop = await newShop('أمتار');
    const cloth = await newCloth(shop);
    await rolls(shop, cloth, '30');
    const thobe = shop.garmentId;
    const o = await takeOrder(shop);
    const save = (metres: string, steps: [string, string][] = []) => saveNeeds(shop.cutter, [{ garmentTypeId: thobe, metres, steps: steps.map(([upTo, m]) => ({ upTo, metres: m })) }]);
    expect(await save('25')).toEqual({ ok: false, problems: { [thobe]: { metres: 'invalid' } } });
    expect(await save('', [['140', '3']])).toEqual({ ok: false, problems: { [thobe]: { metres: 'required' } } });
    expect(await save('3.2', [['5', '3']])).toEqual({ ok: false, problems: { [thobe]: { steps: 'invalid' } } });
    // A shorter customer can't take more than a longer one.
    expect(await save('3.2', [['140', '3.5']])).toEqual({ ok: false, problems: { [thobe]: { steps: 'order' } } });
    expect(await save('٣٫٢', [['١٥٥', '3']])).toEqual({ ok: true });
    // The customer of this shop is 148 cm long.
    expect((await factsOf(shop, o))?.cm).toBe(300);
    expect((await needList(shop.owner)).find((n) => n.garmentTypeId === thobe)).toMatchObject({ metres: '3.2', steps: [{ upTo: '155', metres: '3' }] });
    expect(await save('3.2')).toEqual({ ok: true });
    expect((await factsOf(shop, o))?.cm).toBe(320);
    expect(await save('')).toEqual({ ok: true });
    expect(await factsOf(shop, o)).toBeNull();
    expect(await cuttingDesk(shop.owner)).toMatchObject({ waiting: [], ask: [], unmeasured: 1 });
    await expect(saveNeeds(shop.reception, [])).rejects.toThrow(PermissionError);
  });
});

describe('the owner’s figures', () => {
  it('say which cloth goes and which stands still, and what is too short to use', async () => {
    const shop = await newShop('أرقام');
    const [fast, still] = [await newCloth(shop), await newCloth(shop, { nameAr: 'راكد', cloth: '', colour: '', pattern: '' })];
    const [a = 0] = await rolls(shop, fast, '30');
    await rolls(shop, still, '12', '1.6');
    const o = await takeOrder(shop, { quantity: 3 });
    await toTable(shop, o);
    expect(await done(shop, o, { said: `${a}:900` })).toMatchObject({ ok: true });
    // Two months later.
    const later = new Date(Date.now() + 70 * 86_400_000);
    await asOwner((c) => c.query("UPDATE tenants SET trial_ends_at = now() + interval '200 days' WHERE id = $1", [shop.tenantId]));
    const { rows } = await paceList(shop.owner, new Date(Date.now() + 20 * 86_400_000));
    expect(rows.find((r) => r.id === fast)).toMatchObject({ cutCm: 900, share: 1, pace: 'fast', idleDays: 20 });
    expect((await paceList(shop.owner, later)).rows.find((r) => r.id === still)).toMatchObject({ cutCm: 0, idleDays: 70, pace: 'still', weeks: null });
    const short = await offcuts(shop.owner);
    expect(short.rows).toMatchObject([{ nameAr: 'راكد', cm: 160, goodFor: [] }]);
    // The shop's stock is older than this cloth: how long it lasts goes by the cloth's own days, not by the eight weeks.
    await asOwner((c) => c.query("UPDATE stock_moves SET at = at - interval '60 days' WHERE roll_id IN (SELECT id FROM stock_rolls WHERE cloth_id = $1)", [still]));
    const soon = await paceList(shop.owner, new Date(Date.now() + 21 * 86_400_000));
    expect(soon).toMatchObject({ days: 56 });
    expect(soon.rows.find((r) => r.id === fast)).toMatchObject({ cutCm: 900, weeks: 7 });
    await expect(paceList(shop.cutter)).rejects.toThrow(PermissionError);
    await expect(stockLog(shop.reception, 'cloth', null)).rejects.toThrow(PermissionError);
  });
});

describe('who may do what', () => {
  it('is the owner and the cutter for the stock, and the front desk for the orders’ cloth', async () => {
    const shop = await newShop('صلاحيات');
    const other = await newShop('محل آخر');
    const cloth = await newCloth(shop);
    const [roll = 0] = await rolls(shop, cloth, '10');
    const o = await takeOrder(shop);
    await expect(saveCloth(shop.reception, null, CLOTH)).rejects.toThrow(PermissionError);
    await expect(takeRollsIn(shop.reception, cloth, 'm', [])).rejects.toThrow(PermissionError);
    await expect(countCloth(shop.reception, cloth, [])).rejects.toThrow(PermissionError);
    await expect(writeOff(shop.reception, roll, { reason: 'offcut', all: true, metres: '', shown: 0 })).rejects.toThrow(PermissionError);
    await expect(supplyList(shop.reception)).rejects.toThrow(PermissionError);
    expect(await orderClothPage(shop.reception, o.number)).toMatchObject({ pieces: [{ open: true, clothId: cloth }] });
    for (const read of [() => clothList(shop.tailor), () => clothPage(shop.tailor, cloth), () => orderClothPage(shop.tailor, o.number), () => cuttingDesk(shop.tailor)]) await expect(read()).rejects.toThrow(PermissionError);
    // The driver opens the order, and nothing of its cloth; and only the cutter's own card has it, with the owner's.
    const as = (role: Role): Viewer => ({ ...shop.owner, role });
    const clothOn = async (viewer: Viewer) => (await getOrder(viewer, String(o.number)))?.items[0]?.cloth?.state;
    expect([await clothOn(shop.owner), await clothOn(shop.reception), await clothOn(as('driver'))]).toEqual(['held', 'held', undefined]);
    await toTable(shop, o);
    const cardFor = async (viewer: Viewer) => (await workerQueue(viewer, shop.cutter.staffId))?.mine.find((c) => c.itemId === o.itemId);
    expect((await cardFor(shop.owner))?.cloth).toMatchObject({ state: 'held' });
    expect(await cardFor(as('qc'))).toMatchObject({ cloth: null });
    expect(await advancePiece(as('qc'), o.itemId, 'cut', { said: '', roll: String(roll), metres: '1' })).toMatchObject({ ok: true });
    expect(await leftOf(shop, roll)).toBe(1_000);
    // Another shop's is as if it weren't there.
    expect(await clothPage(other.owner, cloth)).toBeNull();
    expect(await rollPage(other.owner, roll + 1_000)).toBeNull();
    expect(await setCloth(other.owner, o.itemId, { from: 'none', ownWhat: '', ownMetres: '', pieceMetres: '' })).toEqual({ ok: false, reason: 'notFound' });
    expect(await takeRollsIn(other.owner, cloth, 'm', [{ length: '5', lot: '', price: '' }])).toEqual({ ok: false, reason: 'notFound' });
  });

  it('is what the menu shows', () => {
    expect(MODULE_HOME.stock?.roles.toSorted()).toEqual(ROLES.filter((r) => choosesCloth(r)).toSorted());
    expect(ROLES.filter((r) => keepsStock(r))).toEqual(['owner', 'cutter']);
  });
});

describe('an order and its stages', () => {
  it('go on whatever fails in the stock', async () => {
    const shop = await newShop('عطل المخزون');
    const cloth = await newCloth(shop);
    const [roll = 0] = await rolls(shop, cloth, '10');
    const real = PORTS.stock;
    const quiet = vi.spyOn(console, 'error').mockImplementation(() => {});
    // A failed statement would leave the whole transaction unusable without the savepoint.
    const broken = async (tx: { $executeRaw: (q: TemplateStringsArray) => Promise<unknown> }): Promise<never> => {
      await tx.$executeRaw`SELECT no_such_function()`;
      throw new Error('never here');
    };
    PORTS.stock = { clothOffers: broken, readCloth: broken, clothOf: broken, cutterDone: broken, take: broken } as unknown as ModulePort;
    try {
      const context = await newOrderContext(shop.reception, shop.customerId, shop.profileId);
      expect(context?.cloths.size).toBe(0);
      const o = await takeOrder(shop, { cloth: { from: cloth, ownWhat: '', ownMetres: '' } });
      expect((await getOrder(shop.owner, String(o.number)))?.items[0]?.cloth).toBeNull();
      await toTable(shop, o);
      expect(await cardOf(shop, o)).toBeNull();
      expect(await done(shop, o, { said: `${roll}:300` })).toMatchObject({ ok: true, stage: 'sew' });
      // The event waits for the stock to work again.
      await expect(deliver(shop)).rejects.toThrow(AggregateError);
      PORTS.stock = real;
      await deliver(shop);
      expect(await leftOf(shop, roll)).toBe(700);
      expect(quiet).toHaveBeenCalled();
    } finally {
      PORTS.stock = real;
      quiet.mockRestore();
    }
  });
});
