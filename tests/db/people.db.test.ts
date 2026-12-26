/**
 * People and pay through its real services, as the app's database role (decisions 447 to 458): the files, the
 * hours and the zone, who came in and how, the worker's own page and its phone's lock, leave, advances and
 * the month's pay. What it does to a showroom's drawer is checked there.
 */
import { createHash, generateKeyPairSync, randomBytes, randomUUID, sign, type KeyObject } from 'node:crypto';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { addDays, type Day, firstOf, lastOf, type Month, monthAfter, monthOf, riyadhDay, riyadhMoment } from '@/domain/calendar';
import { serviceDays } from '@/domain/modules/team/pay';
import { drawerSource } from '@/domain/payout';
import { ROLES, type Role } from '@/domain/roles';
import { activityLog } from '@/server/activity';
import { db } from '@/server/db';
import { cashDrawer } from '@/server/drawer';
import { moduleAlerts, ModuleOffError, switchModule } from '@/server/modules/gate';
import { advanceBack, advancesBoard, giveAdvance, refuseAsk, undoAdvance, type AdvanceInput } from '@/server/modules/team/advances';
import { dayBoard, markByHand, undoMark } from '@/server/modules/team/attendance';
import { addClosed, closedBoard, removeClosed, type ClosedInput } from '@/server/modules/team/closures';
import { papersBoard, peopleList, personPage, savePerson, type PaperInput } from '@/server/modules/team/files';
import { changeLeave, decideLeave, leaveBoard, leavePage, recordLeave } from '@/server/modules/team/leave';
import { lineBoard } from '@/server/modules/team/line';
import { isFiled, leaveLeftOf, loadLeaves, loadPeople } from '@/server/modules/team/load';
import { approveMonth, payMonth, payslipPage, payWages, saveAdjust, undoMonth, undoWage, wageFile, type AdjustInput } from '@/server/modules/team/pay';
import { acceptNotice, askAdvance, askLeave, askPhone, bindPhone, checkFromPhone, openWorkerPage, setWorkerLanguage, stopLink, workerLink, type WorkerPage } from '@/server/modules/team/phone';
import { listPlaces, savePlace, type PlaceInput } from '@/server/modules/team/places';
import { PermissionError, type Viewer } from '@/server/permissions';
import { saveStaff } from '@/server/team';
import { withTenant } from '@/server/tenant';
import { clockWorker, setWorkerPin, tabletClock } from '@/server/workshop';
import { asAppRole, asOwner, createShop, dropShops, type TestShop } from './helpers';

const shops: string[] = [];
afterAll(() => dropShops(shops));

const NOW = new Date(), TODAY = riyadhDay(NOW), YESTERDAY = addDays(TODAY, -1);
/** Last month: over, whatever the day the tests run. */
const MONTH = monthAfter(monthOf(TODAY), -1);
const at = (day: string, time: string) => riyadhMoment(day, time);

interface Shop extends TestShop {
  owner: Viewer;
}

const addStaff = (shop: Pick<TestShop, 'tenantId' | 'branchId'>, role: Role, nameAr: string, more: { nameEn?: string; pieceRate?: number; mobile?: string } = {}) =>
  withTenant(shop.tenantId, (tx) => tx.staff.create({ data: { branchId: shop.branchId, nameAr, role, ...more } })).then((s) => s.id);

const viewerOf = (shop: TestShop, staffId: string, role: Role): Viewer => ({
  userId: randomUUID(), sessionId: 'test', mobile: null, email: null, tenantId: shop.tenantId, staffId, role, branchId: shop.branchId, nameAr: 'موظف', nameEn: null, shopNameAr: 'محل', shopNameEn: null, isDemo: false,
});

async function newShop(label: string): Promise<Shop> {
  const shop = await createShop(label);
  shops.push(shop.tenantId);
  const owner = viewerOf(shop, await addStaff(shop, 'owner', 'المالك'), 'owner');
  expect(await switchModule(owner, 'team', true)).toEqual({ ok: true });
  // As a new shop is: its hours aren't said yet, and the tailor that every test shop has isn't of the team any more.
  await withTenant(shop.tenantId, async (tx) => {
    await tx.teamOldHours.deleteMany();
    await tx.teamPlace.deleteMany();
    await tx.staff.update({ where: { id: shop.staffId }, data: { active: false } });
  });
  return { ...shop, owner };
}

const FILE = { idNumber: '2412345678', iban: 'SA0380000000608010167519', joinedOn: '2020-01-01', leftOn: '', pay: 'month', basic: '3000', housing: '1000', other: '', rate: '', payFrom: '', insurance: 'foreign', attends: false, language: 'ar', leaveLeft: '' };
type FileOver = Partial<Omit<typeof FILE, 'attends'>> & { attends?: boolean };

async function person(shop: Shop, role: Role, name: string, over: FileOver = {}, more: { nameEn?: string; pieceRate?: number; mobile?: string } = {}, papers: PaperInput = {}): Promise<string> {
  const id = await addStaff(shop, role, name, more);
  expect(await savePerson(shop.owner, id, { ...FILE, ...over }, papers)).toEqual({ ok: true });
  return id;
}

const SHOP_SPOT = { lat: 24.7136, lng: 46.6753 };
/** From eight to eight with four hours between, every day of the week. */
const PLACE: PlaceInput = { spot: '24.7136, 46.6753', radius: '80', periods: [{ from: '08:00', to: '12:00' }, { from: '16:00', to: '20:00' }], ramadan: null, offDays: [], grace: '10', from: '' };
const HERE = { ...SHOP_SPOT, accuracy: 12 }, FAR = { lat: 24.7181, lng: 46.6753, accuracy: 12 };

/** A piece of the shop's order whose sewing this worker finished at that moment. */
const finish = (shop: TestShop, workerId: string, when: Date) =>
  withTenant(shop.tenantId, (tx) => tx.orderEvent.create({ data: { orderId: shop.orderId, itemId: shop.orderItemId, kind: 'stage_done', stage: 'sew', staffId: workerId, workerId, at: when } }));
/** What became of that piece's sewing after: moved back on the board, or finished again by somebody. */
const later = (shop: TestShop, kind: 'stage_back' | 'stage_redone', workerId: string | null, when: Date) =>
  withTenant(shop.tenantId, (tx) => tx.orderEvent.create({ data: { orderId: shop.orderId, itemId: shop.orderItemId, kind, stage: 'sew', staffId: shop.staffId, workerId, at: when } }));
/** The shop goes on past its free days, for a test that lives in the months ahead. */
const paidOn = (shop: TestShop) => asOwner((c) => c.query("UPDATE tenants SET trial_ends_at = '2099-01-01' WHERE id = $1", [shop.tenantId]));
const logged = (shop: Shop) => activityLog(shop.owner, 'team', null).then((l) => l.entries.map((e) => e.action));

describe('who opens People', () => {
  let shop: Shop;
  beforeAll(async () => { shop = await newShop('T1'); });

  it('is the owner alone', async () => {
    const id = await person(shop, 'tailor', 'سالم');
    const doors: ((v: Viewer) => Promise<unknown>)[] = [
      (v) => peopleList(v), (v) => personPage(v, id), (v) => savePerson(v, id, FILE, {}), (v) => papersBoard(v), (v) => dayBoard(v, null), (v) => markByHand(v, id, { kind: 'in', day: TODAY, time: '00:01' }), (v) => undoMark(v, id),
      (v) => listPlaces(v), (v) => savePlace(v, shop.branchId, PLACE), (v) => closedBoard(v), (v) => addClosed(v, { kind: 'other', from: TODAY, to: TODAY, branchId: '' }), (v) => removeClosed(v, id), (v) => leavePage(v, id), (v) => changeLeave(v, id, TODAY), (v) => leaveBoard(v), (v) => recordLeave(v, id, { kind: 'annual', from: TODAY, to: TODAY }), (v) => decideLeave(v, id, 'agreed'),
      (v) => advancesBoard(v), (v) => giveAdvance(v, id, { amount: '100', monthly: '10', agreed: false, from: 'bank_transfer', day: TODAY, askId: null }), (v) => advanceBack(v, id, { amount: '1', from: 'bank_transfer', day: TODAY }), (v) => undoAdvance(v, id), (v) => refuseAsk(v, id),
      (v) => payMonth(v, null), (v) => saveAdjust(v, id, MONTH, NO_CHANGE), (v) => approveMonth(v, MONTH, ''), (v) => undoMonth(v, id), (v) => payWages(v, id, { slips: [], from: 'bank_transfer', day: TODAY }), (v) => undoWage(v, id),
      (v) => payslipPage(v, id), (v) => wageFile(v, id, [], (ar) => ar), (v) => workerLink(v, id, false), (v) => stopLink(v, id), (v) => lineBoard(v),
    ];
    for (const role of ROLES.filter((r) => r !== 'owner')) for (const [i, door] of doors.entries()) await expect(door(viewerOf(shop, id, role)), `${role} ${i}`).rejects.toThrow(PermissionError);
  });

  it('closes with its section, and with it the pages of the workers', async () => {
    const id = await person(shop, 'tailor', 'رفيق');
    const link = await workerLink(shop.owner, id, false);
    const token = link.ok ? (link.url.split('/').at(-1) ?? '') : '';
    expect((await openWorkerPage(token)).state).toBe('notice');
    expect(await switchModule(shop.owner, 'team', false)).toEqual({ ok: true });
    await expect(peopleList(shop.owner)).rejects.toThrow(ModuleOffError);
    expect((await openWorkerPage(token)).state).toBe('stopped');
    expect(await acceptNotice(token)).toBe(false);
    expect(await tabletClock({ tenantId: shop.tenantId, staffId: id })).toBeNull();
    expect(await switchModule(shop.owner, 'team', true)).toEqual({ ok: true });
    expect((await openWorkerPage(token)).state).toBe('notice');
  });

  it('never reaches a person of another shop', async () => {
    const other = await newShop('T1B'), theirs = await person(other, 'tailor', 'غريب');
    expect(await personPage(shop.owner, theirs)).toBeNull();
    expect(await savePerson(shop.owner, theirs, FILE, {})).toEqual({ ok: false, reason: 'notFound' });
    expect(await markByHand(shop.owner, theirs, { kind: 'in', day: YESTERDAY, time: '08:00' })).toEqual({ ok: false, reason: 'notFound' });
    expect(await workerLink(shop.owner, theirs, false)).toEqual({ ok: false, reason: 'notFound' });
    expect(await giveAdvance(shop.owner, theirs, { amount: '100', monthly: '10', agreed: false, from: 'bank_transfer', day: TODAY, askId: null })).toEqual({ ok: false, reason: 'notFound' });
  });
});

const NO_CHANGE: AdjustInput = { absentDays: '', overtimeHours: '', added: '', addedWhy: '', taken: '', takenWhy: '', noInstalment: false };

describe('a person’s file', () => {
  let shop: Shop;
  beforeAll(async () => { shop = await newShop('T2'); });

  it('is kept with the days their papers end, and the log says only that it changed', async () => {
    const id = await person(shop, 'cutter', 'عمران', { leaveLeft: '4.5' }, {}, { iqama: addDays(TODAY, 20), passport: addDays(TODAY, -3) });
    const page = await personPage(shop.owner, id);
    expect(page).toMatchObject({ file: { idNumber: '2412345678', basic: 3_000_00, housing: 1_000_00, insurance: 'foreign' }, papers: [{ kind: 'iqama', state: 'soon' }, { kind: 'passport', state: 'ended' }], leaveLeft: 4.5 });
    // The days of leave stay of the day they were typed when the file is saved again; an emptied paper goes.
    await withTenant(shop.tenantId, (tx) => tx.teamFile.updateMany({ where: { staffId: id }, data: { leaveOn: new Date(`${addDays(TODAY, -100)}T00:00:00Z`) } }));
    expect(await savePerson(shop.owner, id, { ...FILE, leaveLeft: '4.5' }, { passport: '' })).toEqual({ ok: true });
    // A hundred days at thirty a year.
    expect(await personPage(shop.owner, id)).toMatchObject({ leaveLeft: 12.5, papers: [{ kind: 'iqama' }] });
    expect(await savePerson(shop.owner, id, { ...FILE, leaveLeft: '3' }, {})).toEqual({ ok: true });
    expect((await personPage(shop.owner, id))?.leaveLeft).toBe(3);
    const entries = (await activityLog(shop.owner, 'team', null)).entries.filter((e) => e.action.startsWith('team.'));
    expect(entries.map((e) => e.action)).toEqual(['team.file_changed', 'team.file_changed', 'team.file_made']);
    expect(JSON.stringify(entries)).not.toMatch(/2412345678|SA03|3000/);
  });

  it('refuses what is wrong before writing anything', async () => {
    const id = await addStaff(shop, 'tailor', 'بلا ملف');
    expect(await savePerson(shop.owner, id, { ...FILE, iban: 'SA00' }, { iqama: '2026-02-31' })).toEqual({ ok: false, reason: 'invalid', problems: { iban: 'invalid' }, papers: { iqama: 'invalid' } });
    expect((await personPage(shop.owner, id))?.file).toBeNull();
    expect((await dayBoard(shop.owner, null)).unfiled).toBe(1);
  });
});

describe('attendance', () => {
  let shop: Shop, id: string;
  beforeAll(async () => {
    shop = await newShop('T3');
    id = await person(shop, 'reception', 'حمد', { attends: true });
    expect(await savePlace(shop.owner, shop.branchId, PLACE)).toEqual({ ok: true });
  });
  const today = async (now: Date, day: string | null = null) => (await dayBoard(shop.owner, day, now)).branches.flatMap((b) => b.people).find((p) => p.id === id)?.record;

  it('asks nothing of anybody before they checked in once themselves, whatever the others did', async () => {
    const now = at(TODAY, '09:00'), other = await person(shop, 'tailor', 'كمال', { attends: true }), of = async (who: string, day: Day = YESTERDAY) => (await dayBoard(shop.owner, day, now)).branches.flatMap((b) => b.people).find((p) => p.id === who);
    expect(await markByHand(shop.owner, other, { kind: 'in', day: addDays(TODAY, -3), time: '08:00' }, now)).toEqual({ ok: true });
    expect([await of(id), await of(other), await of(other, addDays(TODAY, -4))]).toMatchObject([{ unbegun: true, record: { state: 'none' } }, { unbegun: false, record: { state: 'absent' } }, { unbegun: true, record: { state: 'none' } }]);
    // Not followed for a while, and followed again: from the day they check in after that, not from the old one.
    for (const attends of [false, true]) expect(await savePerson(shop.owner, other, { ...FILE, attends }, {}, now)).toEqual({ ok: true });
    expect(await of(other)).toMatchObject({ unbegun: true, record: { state: 'none' } });
    expect((await personPage(shop.owner, other, now))?.since).toBeNull();
    expect(await markByHand(shop.owner, other, { kind: 'in', day: TODAY, time: '08:00' }, now)).toEqual({ ok: true });
    expect([(await personPage(shop.owner, other, now))?.since, (await of(other))?.record.state]).toEqual([TODAY, 'none']);
  });

  it('is judged by the branch’s hours, and put right by the owner', async () => {
    const now = at(TODAY, '21:30');
    expect(await markByHand(shop.owner, id, { kind: 'in', day: addDays(TODAY, -2), time: '٠٨:٠٥' }, now)).toEqual({ ok: true });
    expect((await today(now, YESTERDAY))?.state).toBe('absent');
    expect(await markByHand(shop.owner, id, { kind: 'in', day: YESTERDAY, time: '08:25' }, now)).toEqual({ ok: true });
    expect(await markByHand(shop.owner, id, { kind: 'out', day: YESTERDAY, time: '21:00' }, now)).toEqual({ ok: true });
    expect(await today(now, YESTERDAY)).toMatchObject({ state: 'late', late: 25, overtime: 60 });
    const board = await dayBoard(shop.owner, YESTERDAY, now), marks = board.branches[0]?.people.find((p) => p.id === id)?.marks ?? [];
    expect(marks.map((m) => [m.kind, m.via])).toEqual([['in', 'hand'], ['out', 'hand']]);
    // Taken out, twice as once; the day is as if it was never said.
    expect([await undoMark(shop.owner, marks[0]?.id ?? ''), await undoMark(shop.owner, marks[0]?.id ?? '')]).toEqual([true, true]);
    expect((await today(now, YESTERDAY))?.state).toBe('absent');
    expect((await logged(shop)).filter((a) => a === 'team.mark_undone')).toHaveLength(1);
  });

  it('takes a way out after midnight as of the day they came in, and nothing to come', async () => {
    const day = addDays(TODAY, -5), now = at(TODAY, '09:00');
    for (const [kind, time] of [['in', '16:00'], ['out', '00:40']] as const) expect(await markByHand(shop.owner, id, { kind, day, time }, now)).toEqual({ ok: true });
    expect(await today(now, day)).toMatchObject({ outAt: at(addDays(day, 1), '00:40'), overtime: 280 });
    expect(await markByHand(shop.owner, id, { kind: 'in', day: TODAY, time: '10:00' }, now)).toMatchObject({ field: 'time', problem: 'future' });
    expect(await markByHand(shop.owner, id, { kind: 'in', day: addDays(TODAY, 1), time: '08:00' }, now)).toMatchObject({ field: 'day', problem: 'future' });
    expect(await markByHand(shop.owner, id, { kind: 'in', day: addDays(TODAY, -46), time: '08:00' }, now)).toMatchObject({ field: 'day', problem: 'tooOld' });
    expect(await markByHand(shop.owner, id, { kind: 'in', day: YESTERDAY, time: '25:00' }, now)).toMatchObject({ field: 'time', problem: 'invalid' });
  });

  it('comes from the workshop’s tablet too, once for a button pressed twice', async () => {
    const worker = { tenantId: shop.tenantId, staffId: await person(shop, 'tailor', 'أشرف', { attends: true }) };
    const t = (ms: number) => new Date(at(TODAY, '08:00').getTime() + ms);
    expect(await tabletClock(worker, t(0))).toEqual({ inNow: false, at: null });
    expect([await clockWorker(worker, 'in', t(0)), await clockWorker(worker, 'in', t(9_000))]).toEqual([true, false]);
    expect(await tabletClock(worker, t(60_000))).toEqual({ inNow: true, at: t(0) });
    expect(await clockWorker(worker, 'out', t(4 * 3_600_000))).toBe(true);
    expect(await tabletClock(worker, t(5 * 3_600_000))).toEqual({ inNow: false, at: t(4 * 3_600_000) });
    // Nobody follows somebody without a file.
    const free = { tenantId: shop.tenantId, staffId: await addStaff(shop, 'tailor', 'حر') };
    expect([await tabletClock(free), await clockWorker(free, 'in')]).toEqual([null, false]);
  });

  it('counts an evening that ends after midnight as that evening’s, from the tablet too', async () => {
    const worker = { tenantId: shop.tenantId, staffId: await person(shop, 'tailor', 'سهران', { attends: true }) }, night = at(TODAY, '01:30');
    const on = async (day: Day) => (await dayBoard(shop.owner, day, at(TODAY, '02:00'))).branches.flatMap((b) => b.people).find((p) => p.id === worker.staffId)?.record;
    expect(await clockWorker(worker, 'in', at(YESTERDAY, '16:00'))).toBe(true);
    expect(await tabletClock(worker, night)).toEqual({ inNow: true, at: at(YESTERDAY, '16:00') });
    expect(await clockWorker(worker, 'out', night)).toBe(true);
    expect(await on(YESTERDAY)).toMatchObject({ overtime: 330, outAt: night });
    expect(await on(TODAY)).toMatchObject({ state: 'waiting', inAt: null, outAt: null });
    // Back at eight in the morning: the day after is its own.
    expect(await clockWorker(worker, 'in', at(TODAY, '08:00'))).toBe(true);
    expect(await on(TODAY)).toMatchObject({ state: 'present', inAt: at(TODAY, '08:00') });
  });

  it('leaves the days before a change of the hours on those they were worked by', async () => {
    const own = await newShop('T3B'), who = await person(own, 'reception', 'سلمى', { attends: true }), now = at(TODAY, '21:00'), later: PlaceInput = { ...PLACE, periods: [{ from: '09:00', to: '13:00' }, { from: '16:00', to: '20:00' }] };
    const states = async (view: Shop = own) => Promise.all([addDays(TODAY, -4), addDays(TODAY, -2), YESTERDAY].map(async (d) => (await dayBoard(view.owner, d, now)).branches[0]?.people[0]?.record.state));
    expect(await savePlace(own.owner, own.branchId, PLACE, now)).toEqual({ ok: true });
    for (const back of [4, 2, 1]) expect(await markByHand(own.owner, who, { kind: 'in', day: addDays(TODAY, -back), time: '09:00' }, now)).toEqual({ ok: true });
    expect(await states()).toEqual(['late', 'late', 'late']);
    expect(await savePlace(own.owner, own.branchId, { ...later, from: addDays(TODAY, 1) }, now)).toEqual({ ok: false, reason: 'invalid', problems: { from: 'invalid' } });
    expect(await savePlace(own.owner, own.branchId, { ...later, from: addDays(TODAY, -46) }, now)).toEqual({ ok: false, reason: 'invalid', problems: { from: 'invalid' } });
    // Later from today: what was worked before it is as it was.
    expect(await savePlace(own.owner, own.branchId, later, now)).toEqual({ ok: true });
    expect([await states(), (await listPlaces(own.owner))[0]?.since]).toEqual([['late', 'late', 'late'], TODAY]);
    expect((await dayBoard(own.owner, YESTERDAY, now)).branches[0]?.periods).toEqual(PLACE.periods);
    // They were later since the day before yesterday, in truth; then from the start: the old ones are wrong.
    expect(await savePlace(own.owner, own.branchId, { ...later, from: addDays(TODAY, -2) }, now)).toEqual({ ok: true });
    expect([await states(), (await listPlaces(own.owner))[0]?.since]).toEqual([['late', 'present', 'present'], addDays(TODAY, -2)]);
    expect(await savePlace(own.owner, own.branchId, { ...later, from: addDays(TODAY, -30) }, now)).toEqual({ ok: true });
    expect([await states(), (await listPlaces(own.owner))[0]?.since]).toEqual([['present', 'present', 'present'], addDays(TODAY, -30)]);
    // The zone alone is another: the hours didn't change.
    expect(await savePlace(own.owner, own.branchId, { ...later, radius: '120' }, now)).toEqual({ ok: true });
    expect((await listPlaces(own.owner))[0]).toMatchObject({ since: addDays(TODAY, -30), place: { radius: 120 } });
  });

  it('counts nobody absent on the days the shop is closed, and what is worked on them as overtime', async () => {
    const own = await newShop('T3C'), a = await person(own, 'tailor', 'رمضان', { attends: true }), b = await person(own, 'finisher', 'شعبان', { attends: true }), now = at(TODAY, '09:00'), day = (n: number) => addDays(TODAY, -n);
    const of = async (who: string, d: Day) => (await dayBoard(own.owner, d, now)).branches[0]?.people.find((p) => p.id === who)?.record;
    const say = (more: Partial<ClosedInput>) => addClosed(own.owner, { kind: 'other', from: day(4), to: day(3), branchId: '', ...more }, null, now);
    expect(await savePlace(own.owner, own.branchId, PLACE, now)).toEqual({ ok: true });
    for (const who of [a, b]) await markByHand(own.owner, who, { kind: 'in', day: day(6), time: '08:00' }, now);
    for (const [kind, time] of [['in', '17:00'], ['out', '20:00']] as const) await markByHand(own.owner, b, { kind, day: day(3), time }, now);
    expect([(await of(a, day(4)))?.state, await of(b, day(3))]).toMatchObject(['absent', { state: 'late', overtime: 0 }]);
    expect(await say({})).toEqual({ ok: true });
    expect([(await of(a, day(4)))?.state, (await of(a, day(3)))?.state, (await of(a, day(2)))?.state, await of(b, day(3))]).toMatchObject(['off', 'off', 'absent', { state: 'present', late: 0, overtime: 180 }]);
    expect((await dayBoard(own.owner, day(4), now)).branches[0]?.closed).toBe('other');
    // Said once, for one branch or for all; and nothing that can't be.
    for (const branchId of ['', own.branchId]) expect(await say({ from: day(3), to: day(2), branchId })).toEqual({ ok: false, reason: 'invalid', field: 'from', problem: 'overlap' });
    expect(await say({ kind: 'party' })).toMatchObject({ field: 'kind' });
    expect(await say({ from: day(1), to: day(2) })).toMatchObject({ field: 'to', problem: 'order' });
    expect(await say({ from: day(91), to: day(90) })).toMatchObject({ field: 'from', problem: 'old' });
    expect(await say({ from: addDays(TODAY, 380), to: addDays(TODAY, 381) })).toMatchObject({ field: 'to', problem: 'far' });
    expect(await say({ from: day(1), to: day(1), branchId: shop.branchId })).toMatchObject({ field: 'branch' });
    const board = await closedBoard(own.owner, now);
    expect(board.closed).toMatchObject([{ kind: 'other', fromDay: day(4), toDay: day(3), branchId: null }]);
    expect(board.next.every((h) => h.toDay >= day(14))).toBe(true);
    expect([await removeClosed(own.owner, board.closed[0]?.id ?? '', now), await removeClosed(own.owner, board.closed[0]?.id ?? '', now)]).toEqual([true, false]);
    expect((await of(a, day(4)))?.state).toBe('absent');
    expect((await logged(own)).filter((x) => x.startsWith('team.closed'))).toEqual(['team.closed_undone', 'team.closed_said']);
  });

  it('refuses hours and a zone that can’t be', async () => {
    expect(await savePlace(shop.owner, shop.branchId, { ...PLACE, spot: 'the souq', radius: '10', grace: '90', periods: [{ from: '', to: '' }] })).toEqual({
      ok: false, reason: 'invalid', problems: { spot: 'invalid', radius: 'invalid', grace: 'invalid', periods: 'required' },
    });
    expect((await listPlaces(shop.owner))[0]?.place).toMatchObject({ spot: SHOP_SPOT, radius: 80, grace: 10 });
  });
});

/** A phone with a lock, as the browser speaks for it: its key, its counter, and what it signs. */
class Phone {
  private readonly keys = generateKeyPairSync('ec', { namedCurve: 'prime256v1' });
  readonly id = randomBytes(20);
  counter = 0;
  constructor(readonly origin = new URL(process.env.APP_URL ?? 'http://localhost:3000').origin) {}

  private clientData(type: string, challenge: string): Buffer { return Buffer.from(JSON.stringify({ type, challenge, origin: this.origin, crossOrigin: false })); }
  private auth(flags: number, more: Buffer = Buffer.alloc(0)): Buffer {
    const head = Buffer.alloc(5);
    head.writeUInt8(flags, 0);
    head.writeUInt32BE(this.counter, 1);
    return Buffer.concat([createHash('sha256').update(new URL(this.origin).hostname).digest(), head, more]);
  }

  make(challenge: string, flags = 0x45) {
    const length = Buffer.alloc(2);
    length.writeUInt16BE(this.id.length);
    const auth = this.auth(flags, Buffer.concat([Buffer.alloc(16), length, this.id]));
    return { id: this.id.toString('base64url'), publicKey: this.keys.publicKey.export({ format: 'der', type: 'spki' }).toString('base64url'), clientDataJson: this.clientData('webauthn.create', challenge).toString('base64url'), authenticatorData: auth.toString('base64url') };
  }

  sign(challenge: string, { flags = 0x05, key = this.keys.privateKey as KeyObject } = {}) {
    this.counter++;
    const auth = this.auth(flags), clientData = this.clientData('webauthn.get', challenge);
    const signature = sign('sha256', Buffer.concat([auth, createHash('sha256').update(clientData).digest()]), key);
    return { id: this.id.toString('base64url'), clientDataJson: clientData.toString('base64url'), authenticatorData: auth.toString('base64url'), signature: signature.toString('base64url') };
  }
}

const tokenOf = async (shop: Shop, id: string, renew = false): Promise<string> => {
  const link = await workerLink(shop.owner, id, renew);
  if (!link.ok) throw new Error(link.reason);
  return link.url.split('/').at(-1) ?? '';
};
const opened = async (token: string, now = NOW): Promise<WorkerPage> => {
  const page = await openWorkerPage(token, true, now);
  if (page.state === 'stopped') throw new Error('stopped');
  return page;
};

describe('the worker’s own page', () => {
  let shop: Shop;
  beforeAll(async () => {
    shop = await newShop('T4');
    expect(await savePlace(shop.owner, shop.branchId, PLACE)).toEqual({ ok: true });
  });

  it('says first what is kept about them, and does nothing until they read it', async () => {
    const id = await person(shop, 'tailor', 'نور', { language: 'bn', pay: 'piece', basic: '800', rate: '25', attends: true }), token = await tokenOf(shop, id);
    expect(await opened(token)).toMatchObject({ state: 'notice', language: 'bn', nameAr: 'نور', slips: [], pay: null });
    expect(await askPhone(token)).toBeNull();
    expect(await askAdvance(token, '100')).toEqual({ ok: false, reason: 'stopped' });
    expect(await checkFromPhone(token, 'in', HERE, { pin: '2468' })).toEqual({ ok: false, reason: 'stopped' });
    expect(await acceptNotice(token)).toBe(true);
    expect(await setWorkerLanguage(token, 'fr')).toBe(false);
    expect(await setWorkerLanguage(token, 'hi')).toBe(true);
    expect(await opened(token)).toMatchObject({ state: 'open', language: 'hi', placed: true, bound: false, pin: false, pieces: { today: 0, month: 0 } });
  });

  it('is opened by its own link only, which the database reads one row by', async () => {
    const id = await person(shop, 'tailor', 'كريم'), token = await tokenOf(shop, id);
    // Asked for again, it is the same address: the one they were sent goes on working.
    expect(await tokenOf(shop, id)).toBe(token);
    expect((await openWorkerPage(randomBytes(32).toString('base64url'))).state).toBe('stopped');
    expect((await openWorkerPage('x')).state).toBe('stopped');
    await asAppRole(async (c) => {
      expect((await c.query('SELECT id FROM team_phones')).rows).toEqual([]);
      await c.query('BEGIN');
      await c.query("SELECT set_config('app.worker_token_hash', $1, true)", [createHash('sha256').update(token).digest('hex')]);
      expect((await c.query('SELECT staff_id FROM team_phones')).rows).toEqual([{ staff_id: id }]);
      expect((await c.query('SELECT id FROM team_files')).rows).toEqual([]);
      expect((await c.query('UPDATE team_phones SET last_seen_at = now()')).rowCount).toBe(0);
      await c.query('ROLLBACK');
    });
    const renewed = await tokenOf(shop, id, true);
    expect(renewed).not.toBe(token);
    expect([(await openWorkerPage(token)).state, (await openWorkerPage(renewed)).state]).toEqual(['stopped', 'notice']);
    expect(await stopLink(shop.owner, id)).toBe(true);
    expect((await openWorkerPage(renewed)).state).toBe('stopped');
  });

  it('stops when they leave, and when the shop is paused', async () => {
    const id = await person(shop, 'tailor', 'مغادر'), token = await tokenOf(shop, id);
    expect(await savePerson(shop.owner, id, { ...FILE, leftOn: YESTERDAY }, {})).toEqual({ ok: true });
    expect((await openWorkerPage(token)).state).toBe('stopped');
    expect(await workerLink(shop.owner, id, false)).toEqual({ ok: false, reason: 'left' });
    const other = await newShop('T4B'), there = await tokenOf(other, await person(other, 'tailor', 'باق'));
    await asOwner((c) => c.query('UPDATE tenants SET suspended_at = now() WHERE id = $1', [other.tenantId]));
    expect((await openWorkerPage(there)).state).toBe('stopped');
  });

  it('checks in with the phone’s own lock, inside the zone, once for each thing it signs', async () => {
    const id = await person(shop, 'tailor', 'بلال', { attends: true }), token = await tokenOf(shop, id), phone = new Phone(), now = at(TODAY, '08:03');
    await acceptNotice(token);
    const asked = await askPhone(token, now);
    expect(asked).toMatchObject({ rpId: new URL(phone.origin).hostname, credentialId: null });
    // Not for this address, not what was asked, or a phone that didn't check who holds it.
    expect(await bindPhone(token, new Phone('https://khayt.example').make(asked?.challenge ?? ''), now)).toBe(false);
    expect(await bindPhone(token, phone.make(asked?.challenge ?? ''), now)).toBe(false);
    expect(await bindPhone(token, phone.make((await askPhone(token, now))?.challenge ?? '', 0x41), now)).toBe(false);
    expect(await bindPhone(token, phone.make((await askPhone(token, now))?.challenge ?? ''), now)).toBe(true);
    expect(await opened(token, now)).toMatchObject({ bound: true, clock: { inNow: false } });
    const ask = async (when = now) => (await askPhone(token, when))?.challenge ?? '';

    const first = phone.sign(await ask());
    expect(await checkFromPhone(token, 'in', HERE, { signed: first }, now)).toEqual({ ok: true, kind: 'in', at: now });
    expect(await checkFromPhone(token, 'out', HERE, { signed: first }, now)).toEqual({ ok: false, reason: 'lock' });
    expect(await checkFromPhone(token, 'in', HERE, { signed: phone.sign(await ask()) }, new Date(now.getTime() + 20_000))).toEqual({ ok: false, reason: 'already' });
    expect(await checkFromPhone(token, 'out', FAR, { signed: phone.sign(await ask()) }, at(TODAY, '12:00'))).toEqual({ ok: false, reason: 'lock' });
    const noon = at(TODAY, '12:00');
    expect(await checkFromPhone(token, 'out', FAR, { signed: phone.sign(await ask(noon)) }, noon)).toEqual({ ok: false, reason: 'far', distance: 500 });
    expect(await checkFromPhone(token, 'out', { ...HERE, accuracy: 900 }, { signed: phone.sign(await ask(noon)) }, noon)).toEqual({ ok: false, reason: 'unsure' });
    // Another key, a copy whose counter didn't grow, a lock that wasn't asked for, and a PIN on a tied phone.
    expect(await checkFromPhone(token, 'out', HERE, { signed: phone.sign(await ask(noon), { key: generateKeyPairSync('ec', { namedCurve: 'prime256v1' }).privateKey }) }, noon)).toEqual({ ok: false, reason: 'lock' });
    expect(await checkFromPhone(token, 'out', HERE, { signed: phone.sign(await ask(noon), { flags: 0x01 }) }, noon)).toEqual({ ok: false, reason: 'lock' });
    phone.counter = 0;
    expect(await checkFromPhone(token, 'out', HERE, { signed: phone.sign(await ask(noon)) }, noon)).toEqual({ ok: false, reason: 'lock' });
    phone.counter = 50;
    expect(await setWorkerPin(shop.owner, id, '2468')).toMatchObject({ ok: true });
    expect(await checkFromPhone(token, 'out', HERE, { pin: '2468' }, noon)).toEqual({ ok: false, reason: 'lock' });
    expect(await checkFromPhone(token, 'out', HERE, { signed: phone.sign(await ask(noon)) }, noon)).toEqual({ ok: true, kind: 'out', at: noon });
    const marks = await withTenant(shop.tenantId, (tx) => tx.teamMark.findMany({ where: { staffId: id }, orderBy: { at: 'asc' }, select: { kind: true, via: true, distance: true, accuracy: true } }));
    expect(marks).toEqual([{ kind: 'in', via: 'phone', distance: 0, accuracy: 12 }, { kind: 'out', via: 'phone', distance: 0, accuracy: 12 }]);
    expect(await logged(shop)).toContain('team.phone_bound');
    // A tied phone stays the one: another needs a new link.
    expect(await bindPhone(token, new Phone().make(await ask()), now)).toBe(false);
  });

  it('checks in with a PIN on a phone without a lock, and stops after wrong ones', async () => {
    const id = await person(shop, 'tailor', 'فريد', { attends: true }), token = await tokenOf(shop, id), now = at(TODAY, '08:20');
    await acceptNotice(token);
    expect(await checkFromPhone(token, 'in', HERE, { pin: '2468' }, now)).toMatchObject({ reason: 'pin', pin: { reason: 'noPin' } });
    expect(await setWorkerPin(shop.owner, id, '2468')).toMatchObject({ ok: true });
    expect(await checkFromPhone(token, 'in', HERE, { pin: '1111' }, now)).toMatchObject({ reason: 'pin', pin: { reason: 'wrong' } });
    expect(await checkFromPhone(token, 'in', HERE, { pin: '2468' }, now)).toEqual({ ok: true, kind: 'in', at: now });
    expect(await opened(token, now)).toMatchObject({ clock: { inNow: true, at: now }, record: { state: 'late', late: 20 } });
  });

  it('needs the shop to say where it is', async () => {
    const id = await person(shop, 'tailor', 'بلا مكان', { attends: true }), token = await tokenOf(shop, id), now = at(TODAY, '08:00');
    await acceptNotice(token);
    await setWorkerPin(shop.owner, id, '2468');
    expect(await savePlace(shop.owner, shop.branchId, { ...PLACE, spot: '' })).toEqual({ ok: true });
    expect(await checkFromPhone(token, 'in', HERE, { pin: '2468' }, now)).toEqual({ ok: false, reason: 'noPlace' });
    expect((await opened(token, now)).placed).toBe(false);
    expect(await savePlace(shop.owner, shop.branchId, PLACE)).toEqual({ ok: true });
  });
});

describe('leave', () => {
  let shop: Shop, id: string, token: string;
  beforeAll(async () => {
    shop = await newShop('T5');
    id = await person(shop, 'cutter', 'عمران', { leaveLeft: '10' });
    token = await tokenOf(shop, id);
    await acceptNotice(token);
  });

  it('is asked for from their page, one at a time, and answered by the owner', async () => {
    const [from, to] = [addDays(TODAY, 3), addDays(TODAY, 5)];
    expect(await askLeave(token, { kind: 'annual', from: to, to: from })).toEqual({ ok: false, reason: 'invalid' });
    expect(await askLeave(token, { kind: 'annual', from, to })).toEqual({ ok: true });
    expect(await askLeave(token, { kind: 'sick', from: TODAY, to: TODAY })).toEqual({ ok: false, reason: 'hasOne' });
    const board = await leaveBoard(shop.owner), leave = board.leaves[0];
    expect(leave).toMatchObject({ staffId: id, state: 'asked', days: 3, byWorker: true, rest: 10 });
    expect(await withTenant(shop.tenantId, (tx) => moduleAlerts(tx))).toContainEqual({ key: 'teamAsks', count: 1, href: '/people?tab=leave' });
    expect(await decideLeave(shop.owner, leave?.id ?? '', 'cancelled')).toBe(false);
    expect([await decideLeave(shop.owner, leave?.id ?? '', 'agreed'), await decideLeave(shop.owner, leave?.id ?? '', 'agreed')]).toEqual([true, true]);
    expect(await decideLeave(shop.owner, leave?.id ?? '', 'refused')).toBe(false);
    expect((await opened(token)).asks).toMatchObject([{ what: 'leave', kind: 'annual', state: 'agreed' }]);
    expect((await leaveBoard(shop.owner)).people.find((p) => p.id === id)?.rest).toBe(7);
  });

  it('never lies over leave that is there, and the log doesn’t say what it is for', async () => {
    expect(await recordLeave(shop.owner, id, { kind: 'sick', from: addDays(TODAY, 5), to: addDays(TODAY, 8) })).toEqual({ ok: false, reason: 'invalid', problem: 'overlap' });
    const send = { key: randomUUID(), print: 'sick' };
    const sent = await recordLeave(shop.owner, id, { kind: 'sick', from: YESTERDAY, to: TODAY }, send);
    expect(sent).toMatchObject({ ok: true });
    expect(await recordLeave(shop.owner, id, { kind: 'sick', from: YESTERDAY, to: TODAY }, send)).toEqual(sent);
    expect(await recordLeave(shop.owner, id, { kind: 'annual', from: addDays(TODAY, -200), to: addDays(TODAY, -199) })).toEqual({ ok: false, reason: 'invalid', problem: 'old' });
    const entries = (await activityLog(shop.owner, 'team', null)).entries.filter((e) => e.action === 'team.leave_recorded');
    expect(entries).toHaveLength(1);
    expect(JSON.stringify(entries)).not.toContain('sick');
  });

  it('ends on another day when they come back early or stay longer, and the days left with it', async () => {
    const own = await newShop('T5B'), who = await person(own, 'cutter', 'رشيد', { leaveLeft: '10' }), rest = async () => (await leaveBoard(own.owner)).people[0]?.rest;
    expect(await recordLeave(own.owner, who, { kind: 'annual', from: addDays(TODAY, 1), to: addDays(TODAY, 6) })).toMatchObject({ ok: true });
    expect(await recordLeave(own.owner, who, { kind: 'sick', from: addDays(TODAY, 9), to: addDays(TODAY, 9) })).toMatchObject({ ok: true });
    const { leaves } = await leaveBoard(own.owner), leave = leaves.find((l) => l.kind === 'annual')?.id ?? '';
    expect(await rest()).toBe(4);
    expect(await leavePage(own.owner, leave)).toMatchObject({ nameAr: 'رشيد', days: 6, toDay: addDays(TODAY, 6) });
    expect(await changeLeave(own.owner, leave, addDays(TODAY, 3))).toEqual({ ok: true });
    expect(await rest()).toBe(7);
    expect(await changeLeave(own.owner, leave, addDays(TODAY, 9))).toEqual({ ok: false, reason: 'invalid', problem: 'overlap' });
    expect(await changeLeave(own.owner, leave, TODAY)).toEqual({ ok: false, reason: 'invalid', problem: 'order' });
    expect(await changeLeave(own.owner, leave, '')).toEqual({ ok: false, reason: 'invalid', problem: 'invalid' });
    expect(await decideLeave(own.owner, leave, 'cancelled')).toBe(true);
    expect([await rest(), await leavePage(own.owner, leave), await changeLeave(own.owner, leave, addDays(TODAY, 2))]).toEqual([10, null, { ok: false, reason: 'notFound' }]);
    expect((await logged(own)).filter((x) => x === 'team.leave_changed')).toHaveLength(1);
  });

  it('is paid for on the last day by what is left then: it grows until it, and what lies after it isn’t taken', async () => {
    const own = await newShop('T5C'), who = await person(own, 'cutter', 'مودّع', { leaveLeft: '10', joinedOn: addDays(TODAY, -400) });
    expect(await recordLeave(own.owner, who, { kind: 'annual', from: addDays(TODAY, 20), to: addDays(TODAY, 29) })).toMatchObject({ ok: true });
    const left = (day: Day, leaving: boolean) => withTenant(own.tenantId, async (tx) => { const [p] = (await loadPeople(tx, null, [who])).filter(isFiled); return p ? leaveLeftOf(p, await loadLeaves(tx), day, leaving) : null; });
    // Twenty-one days a year: five more in ninety, less the ten of the leave that they went on.
    expect([await left(TODAY, false), await left(TODAY, true), await left(addDays(TODAY, 24), true), await left(addDays(TODAY, 90), true)]).toEqual([0, 10, 6, 5]);
  });
});

describe('advances', () => {
  let shop: Shop, id: string;
  const ADVANCE: AdvanceInput = { amount: '500', monthly: '100', agreed: false, from: 'bank_transfer', day: TODAY, askId: null };
  /** What the shop's drawer should hold now. */
  const held = async () => (await cashDrawer(shop.owner, shop.branchId)).expected;
  beforeAll(async () => {
    shop = await newShop('T6');
    id = await person(shop, 'reception', 'حمد');
    await withTenant(shop.tenantId, (tx) => tx.payment.create({ data: { orderId: shop.orderId, branchId: shop.branchId, kind: 'payment', method: 'cash', amount: 60_000, staffId: shop.staffId } }));
  });

  it('come out of a drawer once, and go back into it when they are taken back', async () => {
    const before = await held(), send = { key: randomUUID(), print: 'a' };
    expect(await giveAdvance(shop.owner, id, { ...ADVANCE, amount: '99999', from: drawerSource(shop.branchId) })).toMatchObject({ ok: false, reason: 'notEnough' });
    expect(await giveAdvance(shop.owner, id, { ...ADVANCE, from: drawerSource(shop.branchId) }, send)).toEqual({ ok: true, amount: 500_00 });
    expect(await giveAdvance(shop.owner, id, { ...ADVANCE, from: drawerSource(shop.branchId) }, send)).toEqual({ ok: true, amount: 500_00 });
    expect(await held()).toBe(before - 500_00);
    const board = await advancesBoard(shop.owner), given = board.moves.find((m) => m.kind === 'given');
    expect(board.people.find((p) => p.id === id)).toMatchObject({ rest: 500_00, monthly: 100_00, wage: 4_000_00 });
    expect([await undoAdvance(shop.owner, given?.id ?? ''), await undoAdvance(shop.owner, given?.id ?? '')]).toEqual([{ ok: true }, { ok: true }]);
    expect(await held()).toBe(before);
    expect((await advancesBoard(shop.owner)).people.find((p) => p.id === id)?.rest).toBe(0);
  });

  it('are paid back by no more than a tenth of the wage a month, unless they agreed in writing', async () => {
    expect(await giveAdvance(shop.owner, id, { ...ADVANCE, amount: '3000', monthly: '900' })).toEqual({ ok: false, reason: 'invalid', problems: { monthly: 'overTenth' }, most: 400_00 });
    expect(await giveAdvance(shop.owner, id, { ...ADVANCE, amount: '3000', monthly: '900', agreed: true })).toEqual({ ok: true, amount: 3_000_00 });
    expect(await advanceBack(shop.owner, id, { amount: '3500', from: 'bank_transfer', day: TODAY })).toMatchObject({ ok: false, problems: { amount: 'tooMuch' }, most: 3_000_00 });
    const before = await held();
    expect(await advanceBack(shop.owner, id, { amount: '1000', from: drawerSource(shop.branchId), day: TODAY })).toEqual({ ok: true, amount: 1_000_00 });
    expect(await held()).toBe(before + 1_000_00);
    // Part of it came back: the advance itself can't be taken back any more.
    const given = (await advancesBoard(shop.owner)).moves.find((m) => m.kind === 'given' && m.amount === 3_000_00);
    expect(await undoAdvance(shop.owner, given?.id ?? '')).toEqual({ ok: false, reason: 'repaid' });
  });

  it('answer a request from the worker’s page', async () => {
    const worker = await person(shop, 'tailor', 'أشرف', { basic: '1000', housing: '' }), token = await tokenOf(shop, worker);
    await acceptNotice(token);
    expect(await askAdvance(token, '٣٠٠')).toEqual({ ok: true });
    expect(await askAdvance(token, '200')).toEqual({ ok: false, reason: 'hasOne' });
    const ask = (await advancesBoard(shop.owner)).asks[0];
    expect(ask).toMatchObject({ staffId: worker, amount: 300_00 });
    expect(await giveAdvance(shop.owner, id, { ...ADVANCE, askId: ask?.id ?? '' })).toEqual({ ok: false, reason: 'notFound' });
    expect(await giveAdvance(shop.owner, worker, { ...ADVANCE, amount: '300', askId: ask?.id ?? '' })).toMatchObject({ ok: true });
    expect(await refuseAsk(shop.owner, ask?.id ?? '')).toBe(false);
    expect(await opened(token)).toMatchObject({ advanceLeft: 300_00, asks: [{ what: 'advance', amount: 300_00, state: 'agreed' }] });
    expect(await askAdvance(token, '150')).toEqual({ ok: true });
    expect(await refuseAsk(shop.owner, (await advancesBoard(shop.owner)).asks[0]?.id ?? '')).toBe(true);
  });

  it('never leave two at once with more than the drawer has', async () => {
    const all = `${Math.floor(((await held()) * 0.7) / 100)}`, twice = [1, 2].map(() => giveAdvance(shop.owner, id, { ...ADVANCE, amount: all, monthly: '100', from: drawerSource(shop.branchId) }));
    const answers = await Promise.all(twice);
    expect(answers.map((a) => ('ok' in a ? a.ok : null)).sort()).toEqual([false, true]);
    expect(await held()).toBeGreaterThanOrEqual(0);
  });
});

describe('a month’s pay', () => {
  let shop: Shop, monthly: string, piece: string, followed: string;
  const seen = async (month = MONTH, now = NOW) => (await payMonth(shop.owner, month, now))?.draft?.seen ?? '';
  const lineOf = async (id: string) => (await payMonth(shop.owner, MONTH))?.draft?.lines.find((l) => l.staffId === id);
  beforeAll(async () => {
    shop = await newShop('T7');
    monthly = await person(shop, 'reception', 'ليلى', { insurance: 'saudi', idNumber: '1012345678' });
    piece = await person(shop, 'tailor', 'سالم', { pay: 'piece', basic: '800', housing: '', rate: '25' });
    followed = await person(shop, 'finisher', 'بلال', { attends: true, housing: '' });
    expect(await savePlace(shop.owner, shop.branchId, PLACE)).toEqual({ ok: true });
  });

  it('is worked out from the wage, the insurance, the pieces the workshop counted, and the days', async () => {
    const day = (n: number) => addDays(firstOf(MONTH), n);
    for (const n of [0, 1, 2]) await finish(shop, piece, at(day(n), '10:00'));
    // Before the month, and after it: not this month's.
    await finish(shop, piece, at(addDays(firstOf(MONTH), -1), '23:59'));
    await finish(shop, piece, at(firstOf(monthAfter(MONTH)), '00:00'));
    // Followed from the last three days of the month: here on one, absent on one, on leave without pay on the last.
    const last = lastOf(MONTH), mark = (kind: 'in' | 'out', d: string, time: string) => withTenant(shop.tenantId, (tx) => tx.teamMark.create({ data: { staffId: followed, branchId: shop.branchId, kind, at: at(d, time), day: new Date(`${d}T00:00:00Z`), via: 'tablet' } }));
    await mark('in', addDays(last, -2), '08:00');
    await mark('out', addDays(last, -2), '22:00');
    await withTenant(shop.tenantId, (tx) => tx.teamLeave.create({ data: { staffId: followed, kind: 'unpaid', fromDay: new Date(`${last}T00:00:00Z`), toDay: new Date(`${last}T00:00:00Z`), state: 'agreed', byWorker: false, decidedAt: NOW } }));
    const page = await payMonth(shop.owner, MONTH);
    expect(page?.draft?.lines.map((l) => l.staffId)).toEqual([monthly, piece, followed]);
    expect(await lineOf(monthly)).toMatchObject({ gross: 4_000_00, insurance: 390_00, net: 3_610_00, shopInsurance: 470_00, notes: [] });
    expect(await lineOf(piece)).toMatchObject({ pieces: 3, piecePay: 75_00, basic: 800_00, net: 875_00 });
    // A day of 3,000 is 100; two hours at 12.50 and half of it again.
    expect(await lineOf(followed)).toMatchObject({ absentDays: 1, absence: 100_00, unpaidDays: 1, unpaid: 100_00, overtimeMinutes: 120, overtime: 37_50, net: 2_837_50 });
    expect(page?.sums).toMatchObject({ net: 3_610_00 + 875_00 + 2_837_50, shopInsurance: 470_00 + 16_00 + 60_00 });
  });

  it('is changed by the owner before it is agreed to, with a reason, and the log has no reason', async () => {
    expect(await saveAdjust(shop.owner, followed, MONTH, { ...NO_CHANGE, added: '200', taken: 'abc', absentDays: '40' })).toEqual({ ok: false, reason: 'invalid', problems: { addedWhy: 'required', taken: 'invalid', absentDays: 'invalid' } });
    expect(await saveAdjust(shop.owner, followed, MONTH, { ...NO_CHANGE, absentDays: '٠', overtimeHours: '1.5', added: '200', addedWhy: 'عيدية', taken: '50', takenWhy: 'قماش تالف' })).toEqual({ ok: true });
    expect(await lineOf(followed)).toMatchObject({ absentDays: 0, overtimeMinutes: 90, added: 200_00, taken: 50_00, said: { absentDays: 1, overtimeMinutes: 120 } });
    const log = (await activityLog(shop.owner, 'team', null)).entries.filter((e) => e.action === 'team.pay_changed');
    expect(log).toHaveLength(1);
    expect(JSON.stringify(log)).not.toMatch(/عيدية|تالف/);
    // A deduction that takes more than half of the wage closes the month until it is less.
    expect(await saveAdjust(shop.owner, followed, MONTH, { ...NO_CHANGE, taken: '2000', takenWhy: 'x' })).toEqual({ ok: true });
    expect((await payMonth(shop.owner, MONTH))?.draft?.may).toBe(false);
    expect(await approveMonth(shop.owner, MONTH, await seen())).toEqual({ ok: false, reason: 'tooMuch' });
    expect(await saveAdjust(shop.owner, followed, MONTH, NO_CHANGE)).toEqual({ ok: true });
  });

  it('is agreed to once, as it was seen, and doesn’t change after', async () => {
    expect(await giveAdvance(shop.owner, monthly, { amount: '1000', monthly: '300', agreed: false, from: 'bank_transfer', day: TODAY, askId: null })).toMatchObject({ ok: true });
    const before = await seen();
    await finish(shop, piece, at(addDays(firstOf(MONTH), 5), '10:00'));
    expect(await approveMonth(shop.owner, MONTH, before)).toEqual({ ok: false, reason: 'changed' });
    const now = await seen(), answers = await Promise.all([approveMonth(shop.owner, MONTH, now), approveMonth(shop.owner, MONTH, now)]);
    expect(answers.map((a) => ('reason' in a ? a.reason : 'ok')).sort()).toEqual(['approved', 'ok']);
    const page = await payMonth(shop.owner, MONTH), slip = page?.approved?.slips.find((s) => s.staffId === monthly);
    expect(page).toMatchObject({ draft: null, approved: { mayUndo: true } });
    expect(slip).toMatchObject({ instalment: 300_00, net: 3_310_00, paidOn: null });
    expect((await advancesBoard(shop.owner)).people.find((p) => p.id === monthly)?.rest).toBe(700_00);
    // The wage goes up, and another piece of that month is found: what was agreed to stays.
    expect(await savePerson(shop.owner, monthly, { ...FILE, basic: '9000', insurance: 'saudi', idNumber: '1012345678' }, {})).toEqual({ ok: true });
    await finish(shop, piece, at(addDays(firstOf(MONTH), 6), '10:00'));
    expect((await payMonth(shop.owner, MONTH))?.sums).toEqual(page?.sums);
    expect(await payslipPage(shop.owner, slip?.id ?? '')).toMatchObject({ basic: 3_000_00, net: 3_310_00, month: MONTH });
    expect(await saveAdjust(shop.owner, monthly, MONTH, NO_CHANGE)).toEqual({ ok: false, reason: 'approved' });
    const instalment = (await advancesBoard(shop.owner)).moves.find((m) => m.kind === 'instalment' && m.staffId === monthly);
    expect(await undoAdvance(shop.owner, instalment?.id ?? '')).toEqual({ ok: false, reason: 'instalment' });
    await savePerson(shop.owner, monthly, { ...FILE, insurance: 'saudi', idNumber: '1012345678' }, {});
  });

  it('can be taken back while nobody was paid, and the instalments with it', async () => {
    const id = (await payMonth(shop.owner, MONTH))?.approved?.id ?? '';
    expect([await undoMonth(shop.owner, id), await undoMonth(shop.owner, id)]).toEqual([{ ok: true, month: MONTH }, { ok: true, month: MONTH }]);
    expect((await advancesBoard(shop.owner)).people.find((p) => p.id === monthly)?.rest).toBe(1_000_00);
    expect(await lineOf(piece)).toMatchObject({ pieces: 5 });
    expect(await approveMonth(shop.owner, MONTH, await seen())).toMatchObject({ ok: true });
  });

  it('is paid from a drawer or by transfer, each person once, and undone one by one', async () => {
    const page = await payMonth(shop.owner, MONTH), roll = page?.approved, slips = roll?.slips ?? [], ids = slips.map((s) => s.id), of = (id: string) => slips.find((s) => s.staffId === id);
    const held = async () => (await cashDrawer(shop.owner, shop.branchId)).expected;
    await withTenant(shop.tenantId, (tx) => tx.payment.create({ data: { orderId: shop.orderId, branchId: shop.branchId, kind: 'payment', method: 'cash', amount: 100_000, staffId: shop.staffId } }));
    const before = await held();
    expect(await payWages(shop.owner, roll?.id ?? '', { slips: ids, from: drawerSource(shop.branchId), day: TODAY })).toEqual({ ok: false, reason: 'notEnough', held: before });
    const cash = of(piece);
    expect(await payWages(shop.owner, roll?.id ?? '', { slips: [cash?.id ?? ''], from: drawerSource(shop.branchId), day: TODAY })).toEqual({ ok: true, people: 1, amount: cash?.net });
    expect(await held()).toBe(before - (cash?.net ?? 0));
    // All of them: who has their wage already isn't paid again.
    const send = { key: randomUUID(), print: 'all' };
    expect(await payWages(shop.owner, roll?.id ?? '', { slips: ids, from: 'bank_transfer', day: TODAY }, send)).toEqual({ ok: true, people: 2, amount: (of(monthly)?.net ?? 0) + (of(followed)?.net ?? 0) });
    expect(await payWages(shop.owner, roll?.id ?? '', { slips: ids, from: 'bank_transfer', day: TODAY }, send)).toMatchObject({ ok: true, people: 2 });
    expect(await payWages(shop.owner, roll?.id ?? '', { slips: ids, from: 'bank_transfer', day: TODAY })).toEqual({ ok: false, reason: 'nobody' });
    expect(await undoMonth(shop.owner, roll?.id ?? '')).toEqual({ ok: false, reason: 'paid' });
    expect([await undoWage(shop.owner, cash?.id ?? ''), await undoWage(shop.owner, cash?.id ?? '')]).toEqual([{ ok: true, month: MONTH }, { ok: true, month: MONTH }]);
    expect(await held()).toBe(before);
    expect((await payMonth(shop.owner, MONTH))?.approved?.slips.filter((s) => s.paidOn).length).toBe(2);
    expect(await logged(shop)).toEqual(expect.arrayContaining(['team.wages_paid', 'team.wage_undone', 'team.pay_approved', 'team.pay_undone']));
  });

  it('makes a file for the bank whose lines add up', async () => {
    const id = (await payMonth(shop.owner, MONTH))?.approved?.id ?? '';
    const file = await wageFile(shop.owner, id, ['id', 'name', 'iban', 'basic', 'housing', 'other', 'less', 'net'], (ar) => ar);
    const rows = (file?.csv ?? '').replace(/^\ufeff/, '').trim().split(/\r?\n/).slice(1).map((l) => l.split(','));
    expect(rows).toHaveLength(3);
    for (const r of rows) {
      const [basic = 0, housing = 0, other = 0, less = 0, net = 0] = r.slice(3).map(Number);
      expect(Math.round((basic + housing + other - less) * 100)).toBe(Math.round(net * 100));
    }
    expect(rows[0]?.[0]).toBe('1012345678');
    // Who was paid in cash isn't asked of the bank too.
    const cash = (await payMonth(shop.owner, MONTH))?.approved?.slips.find((s) => s.staffId === piece);
    expect(await payWages(shop.owner, id, { slips: [cash?.id ?? ''], from: drawerSource(shop.branchId), day: TODAY })).toMatchObject({ ok: true });
    const rest = await wageFile(shop.owner, id, ['name'], (ar) => ar);
    expect([rest?.csv.includes('ليلى'), rest?.csv.includes('بلال'), rest?.csv.includes('سالم')]).toEqual([true, true, false]);
  });

  it('counts a piece made after the month was agreed to in the next, once', async () => {
    const other = await newShop('T8'), worker = await person(other, 'tailor', 'رفيق', { pay: 'piece', basic: '', housing: '', rate: '10' });
    // The month is agreed to five days before it ends.
    const early = at(addDays(lastOf(MONTH), -5), '18:00');
    await finish(other, worker, at(addDays(lastOf(MONTH), -6), '12:00'));
    await finish(other, worker, at(addDays(lastOf(MONTH), -4), '12:00'));
    const line = async (month: string, now: Date) => (await payMonth(other.owner, month, now))?.draft;
    expect(await approveMonth(other.owner, MONTH, '', null, at(addDays(lastOf(MONTH), -7), '10:00'))).toEqual({ ok: false, reason: 'early' });
    expect(await approveMonth(other.owner, MONTH, (await line(MONTH, early))?.seen ?? '', null, early)).toMatchObject({ ok: true, net: 10_00 });
    expect((await line(monthAfter(MONTH), NOW))?.lines[0]).toMatchObject({ pieces: 1, piecePay: 10_00 });
  });

  it('keeps each month on the wage it was worked for, when it changes', async () => {
    const own = await newShop('T11'), who = await person(own, 'reception', 'ريم', { housing: '', insurance: 'none' }), THIS = monthOf(TODAY), NEXT = monthAfter(THIS), now = at(firstOf(NEXT), '10:00');
    await paidOn(own);
    const file = { ...FILE, housing: '', insurance: 'none' }, wage = async (month: Month) => (await payMonth(own.owner, month, now))?.draft?.lines[0]?.basic, starts = async () => (await personPage(own.owner, who, now))?.payFrom;
    // Made this month and never used: what is typed puts it right, whatever the month.
    expect((await personPage(own.owner, who))?.payFrom).toBeNull();
    expect(await savePerson(own.owner, who, { ...file, basic: '2500' }, {})).toEqual({ ok: true });
    expect([await wage(MONTH), await wage(THIS), await wage(NEXT)]).toEqual([2_500_00, 2_500_00, 2_500_00]);
    // Once a month went by, a new wage starts with the month it is typed in.
    expect(await starts()).toEqual([NEXT, monthAfter(NEXT), THIS]);
    expect(await savePerson(own.owner, who, { ...file, basic: '3000' }, {}, now)).toEqual({ ok: true });
    expect([await wage(MONTH), await wage(THIS), await wage(NEXT)]).toEqual([2_500_00, 2_500_00, 3_000_00]);
    // It was meant for the month before too: put right while its pay isn't agreed to.
    expect(await savePerson(own.owner, who, { ...file, basic: '3000', payFrom: THIS }, {}, now)).toEqual({ ok: true });
    expect([await wage(MONTH), await wage(THIS), await wage(NEXT)]).toEqual([2_500_00, 3_000_00, 3_000_00]);
    const page = await payMonth(own.owner, THIS, now);
    expect(await approveMonth(own.owner, THIS, page?.draft?.seen ?? '', null, now)).toMatchObject({ ok: true, net: 3_000_00 });
    expect(await savePerson(own.owner, who, { ...file, basic: '9000', payFrom: THIS }, {}, now)).toEqual({ ok: false, reason: 'invalid', problems: { payFrom: 'invalid' }, papers: {} });
    // From the month after: until then the page says what they are paid now, and what waits.
    expect(await savePerson(own.owner, who, { ...file, basic: '3500', payFrom: monthAfter(NEXT) }, {}, now)).toEqual({ ok: true });
    expect([await wage(NEXT), await starts(), (await personPage(own.owner, who, now))?.file]).toMatchObject([3_000_00, [monthAfter(NEXT), NEXT], { basic: 3_000_00, last: { basic: 3_500_00 } }]);
    // Thought over: as it was. Nothing waits any more.
    expect(await savePerson(own.owner, who, { ...file, basic: '3000' }, {}, now)).toEqual({ ok: true });
    expect((await personPage(own.owner, who, now))?.file?.old.map((o) => [o.until, o.basic])).toEqual([[MONTH, 2_500_00]]);
  });

  it('takes a thirtieth for a day of leave without pay, and all of a month they were away', async () => {
    const own = await newShop('T12'), who = await person(own, 'reception', 'مسافر', { housing: '' }), line = async () => (await payMonth(own.owner, MONTH))?.draft?.lines[0];
    expect(await recordLeave(own.owner, who, { kind: 'unpaid', from: firstOf(MONTH), to: lastOf(MONTH) })).toMatchObject({ ok: true });
    expect(await line()).toMatchObject({ unpaidDays: 30, unpaid: 3_000_00, gross: 0, net: 0 });
    const id = (await leaveBoard(own.owner)).leaves[0]?.id ?? '';
    expect(await changeLeave(own.owner, id, addDays(firstOf(MONTH), 9))).toEqual({ ok: true });
    expect(await line()).toMatchObject({ unpaidDays: 10, unpaid: 1_000_00, net: 2_000_00 });
  });

  it('agreed to before its end, leaves what comes after to the next month: absence, leave, and who joins', async () => {
    const own = await newShop('T13'), THIS = monthOf(TODAY), last = lastOf(MONTH), day = (n: number) => addDays(last, -n), early = at(day(5), '18:00'), now = at(addDays(firstOf(THIS), 4), '10:00');
    await paidOn(own);
    const [away, absent, joined] = [await person(own, 'reception', 'عائد', { housing: '' }), await person(own, 'finisher', 'غائب', { housing: '', attends: true }), await person(own, 'cutter', 'جديد', { housing: '', joinedOn: addDays(day(3), -1) })];
    expect(await savePlace(own.owner, own.branchId, PLACE, early)).toEqual({ ok: true });
    expect(await recordLeave(own.owner, away, { kind: 'unpaid', from: day(3), to: day(0) }, null, early)).toMatchObject({ ok: true });
    for (const [kind, time] of [['in', '08:00'], ['out', '20:00']] as const) expect(await markByHand(own.owner, absent, { kind, day: day(6), time }, early)).toEqual({ ok: true });
    // Who joins two days later isn't in what is agreed to: the owner has no file of theirs yet.
    await withTenant(own.tenantId, (tx) => tx.teamFile.updateMany({ where: { staffId: joined }, data: { joinedOn: new Date(`${addDays(last, 40)}T00:00:00Z`) } }));
    const draft = (await payMonth(own.owner, MONTH, early))?.draft;
    expect(draft?.lines.map((l) => [l.staffId, l.unpaidDays, l.absentDays])).toEqual([[away, 4, 0], [absent, 0, 0]]);
    expect(await approveMonth(own.owner, MONTH, draft?.seen ?? '', null, early)).toMatchObject({ ok: true, net: 5_600_00 });
    await withTenant(own.tenantId, (tx) => tx.teamFile.updateMany({ where: { staffId: joined }, data: { joinedOn: new Date(`${day(2)}T00:00:00Z`) } }));
    // Back three days early, and absent for the six days that were left and the four of this month.
    const leave = (await leaveBoard(own.owner, now)).leaves[0]?.id ?? '';
    expect(await changeLeave(own.owner, leave, day(3), now)).toEqual({ ok: true });
    const next = (await payMonth(own.owner, THIS, now))?.draft, of = (id: string) => next?.lines.find((l) => l.staffId === id);
    expect(next?.since).toBe(day(5));
    expect(of(away)).toMatchObject({ unpaidDays: -3, unpaid: -300_00, gross: 3_300_00 });
    expect(of(absent)).toMatchObject({ absentDays: 10, said: { absent: [5, 4, 3, 2, 1, 0].map(day).concat([0, 1, 2, 3].map((n) => addDays(firstOf(THIS), n))) } });
    const before = serviceDays(MONTH, day(2), null);
    expect(of(joined)).toMatchObject({ daysBefore: before, days: 30 + before, basic: 3_000_00 + before * 100_00 });
    // The next is agreed to: the one before it stays as it is until that is taken back.
    const end = at(lastOf(THIS), '12:00'), seen = (await payMonth(own.owner, THIS, end))?.draft?.seen ?? '', first = (await payMonth(own.owner, MONTH, end))?.approved?.id ?? '', second = await approveMonth(own.owner, THIS, seen, null, end);
    expect(second).toMatchObject({ ok: true });
    // On their own phone too: the days given back are said as that, not as leave taken off.
    const link = await workerLink(own.owner, away, false, end), token = link.ok ? (link.url.split('/').pop() ?? '') : '';
    expect(await acceptNotice(token, end)).toBe(true);
    const phone = await openWorkerPage(token, true, end);
    expect(phone.state === 'open' ? phone.slips.map((s) => s.lines.filter((l) => l.key.startsWith('unpaid'))) : null).toEqual([[{ key: 'unpaidBack', amount: 300_00, detail: '3' }], [{ key: 'unpaid', amount: -400_00, detail: '4' }]]);
    expect(await undoMonth(own.owner, first, end)).toEqual({ ok: false, reason: 'later' });
    expect(await undoMonth(own.owner, 'id' in second ? second.id : '', end)).toEqual({ ok: true, month: THIS });
    expect(await undoMonth(own.owner, first, end)).toEqual({ ok: true, month: MONTH });
  });

  it('says which days nobody came, so that a holiday nobody said isn’t taken off their pay', async () => {
    const own = await newShop('T14'), people = [await person(own, 'tailor', 'أول', { attends: true }), await person(own, 'tailor', 'ثان', { attends: true })], day = (n: number) => addDays(firstOf(MONTH), n), empty = async () => (await payMonth(own.owner, MONTH))?.draft?.empty;
    expect(await savePlace(own.owner, own.branchId, PLACE)).toEqual({ ok: true });
    await withTenant(own.tenantId, (tx) => tx.teamMark.createMany({ data: people.flatMap((staffId) => Array.from({ length: 31 }, (_, n) => day(n)).filter((d) => d <= lastOf(MONTH) && ![10, 11, 12].map(day).includes(d)).map((d) => ({ staffId, branchId: own.branchId, kind: 'in', at: at(d, '08:00'), day: new Date(`${d}T00:00:00Z`), via: 'tablet' }))) }));
    expect(await empty()).toEqual([{ branchId: null, fromDay: day(10), toDay: day(12), nameAr: null, nameEn: null }]);
    expect((await payMonth(own.owner, MONTH))?.draft?.lines.map((l) => l.absentDays)).toEqual([3, 3]);
    expect(await addClosed(own.owner, { kind: 'other', from: day(10), to: day(12), branchId: '' })).toEqual({ ok: true });
    expect([await empty(), (await payMonth(own.owner, MONTH))?.draft?.lines.map((l) => l.absentDays)]).toEqual([[], [0, 0]]);
  });

  it('pays a piece that was moved back to whoever finished it in the end, and once', async () => {
    const own = await newShop('T15'), file = { pay: 'piece', basic: '', housing: '', rate: '10' }, a = await person(own, 'tailor', 'الأول', file), b = await person(own, 'tailor', 'الآخر', file), day = (n: number) => at(addDays(firstOf(MONTH), n), '10:00');
    const pieces = async () => Object.fromEntries(((await payMonth(own.owner, MONTH))?.draft?.lines ?? []).map((l) => [l.staffId, l.pieces]));
    await finish(own, a, day(2));
    // Mended after the check: still the first one's.
    await later(own, 'stage_redone', b, day(3));
    expect(await pieces()).toEqual({ [a]: 1, [b]: 0 });
    await later(own, 'stage_back', null, day(4));
    expect(await pieces()).toEqual({ [a]: 0, [b]: 0 });
    await later(own, 'stage_redone', b, day(5));
    expect(await pieces()).toEqual({ [a]: 0, [b]: 1 });
  });

  it('follows the team’s own switch: off is their last day, and on again in the same month is as if they never left', async () => {
    const own = await newShop('T16'), who = await person(own, 'reception', 'منصرف'), left = async () => (await personPage(own.owner, who))?.file?.leftOn;
    // A team changes only while an owner who signs in stays on it.
    const account = await db().user.create({ data: { email: `p-${randomUUID()}@example.com` }, select: { id: true } });
    await withTenant(own.tenantId, (tx) => tx.staff.update({ where: { id: own.owner.staffId }, data: { userId: account.id } }));
    const seat = (active: boolean) => saveStaff(own.owner, who, { nameAr: 'منصرف', nameEn: null, mobile: null, role: 'reception', branchId: own.branchId, dailyCapacity: null, active });
    expect(await seat(false)).toMatchObject({ ok: true });
    expect([await left(), (await payMonth(own.owner, null))?.draft?.lines[0]?.days]).toEqual([TODAY, serviceDays(monthOf(TODAY), null, TODAY)]);
    expect(await seat(true)).toMatchObject({ ok: true });
    expect(await left()).toBeNull();
    // Working again after another month: their file still says that they left, and the pages say so.
    await withTenant(own.tenantId, (tx) => tx.teamFile.updateMany({ where: { staffId: who }, data: { leftOn: new Date(`${lastOf(MONTH)}T00:00:00Z`) } }));
    for (const active of [false, true]) expect(await seat(active)).toMatchObject({ ok: true });
    expect([await left(), (await payMonth(own.owner, null))?.unfiled, (await dayBoard(own.owner, null)).unfiled]).toEqual([lastOf(MONTH), 1, 1]);
  });

  it('reminds the owner of a month that nobody agreed to, and of wages not paid', async () => {
    const other = await newShop('T9');
    await person(other, 'tailor', 'منتظر');
    const alerts = async () => (await withTenant(other.tenantId, (tx) => moduleAlerts(tx))).filter((a) => a.key === 'teamPay');
    expect(await alerts()).toEqual([]);
    // The section was on already last month.
    await asOwner((c) => c.query("UPDATE tenant_modules SET on_at = on_at - interval '70 days' WHERE tenant_id = $1 AND module = 'team'", [other.tenantId]));
    expect(await alerts()).toEqual([{ key: 'teamPay', count: 1, href: `/people?tab=pay&month=${MONTH}` }]);
    const page = await payMonth(other.owner, MONTH);
    const approved = await approveMonth(other.owner, MONTH, page?.draft?.seen ?? '');
    expect(await alerts()).toHaveLength(1);
    const roll = await payMonth(other.owner, MONTH);
    if ('id' in approved) await payWages(other.owner, approved.id, { slips: roll?.approved?.slips.map((s) => s.id) ?? [], from: 'bank_transfer', day: TODAY });
    expect(await alerts()).toEqual([]);
  });
});

describe('the production line', () => {
  it('counts what each worker finished, and what waits at each stage', async () => {
    const shop = await newShop('T10'), worker = await person(shop, 'tailor', 'سالم', {}, { pieceRate: 25_00 });
    await finish(shop, worker, new Date(NOW.getTime() - 60_000));
    const board = await lineBoard(shop.owner);
    expect(JSON.stringify(board)).toContain(worker);
  });
});
