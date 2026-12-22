/**
 * Production through the real services, as the app's database role (brief section 5, rules 4, 5,
 * 7 and 8): sending pieces to cutting, workers taking and finishing pieces, the quality check and
 * rework, moving back, assigning, problems, the board, a worker's screen, and who may do what.
 * Then the workshop tablet: setting it up, the workers' PINs and their limits, the worker signed
 * in on it, and signing it out.
 */
import { randomBytes, randomUUID } from 'node:crypto';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { addDays, riyadhDay } from '@/domain/calendar';
import { specFields, type DesignSpec } from '@/domain/catalog';
import { itemPrice } from '@/domain/order';
import { PIN_STOP_AFTER, PIN_TRIES } from '@/domain/production';
import type { Role } from '@/domain/roles';
import { tokenHash } from '@/server/auth/crypto';
import { saveAddOn, saveDirectGarment } from '@/server/catalog';
import { db } from '@/server/db';
import { createDesign, freezeApproval, getDesign } from '@/server/designs';
import { cancelOrder, createOrder, type NewOrderInput, type OrderSourceInput } from '@/server/orders';
import {
  advancePiece,
  assignStages,
  movePieceBack,
  orderProduction,
  productionBoard,
  reportProblem,
  sendBackForRework,
  takePiece,
  workerQueue,
  type ProductionActor,
} from '@/server/production';
import { listTeam, saveStaff } from '@/server/team';
import { withTenant } from '@/server/tenant';
import { PermissionError, type Viewer } from '@/server/viewer';
import {
  createDevice,
  deviceActor,
  deviceByToken,
  listDevices,
  lockDevice,
  setWorkerPin,
  signOutDevice,
  tabletViewer,
  tabletWorkers,
  unlockWorker,
  type CurrentDevice,
} from '@/server/workshop';
import { createShop, dropShops, TEST_SPEC, type TestShop } from './helpers';

let shop: TestShop;
let other: TestShop;
let owner: Viewer;
let reception: Viewer;
let qc: Viewer;
let cutter: Viewer;
let tailorA: Viewer;
let tailorB: Viewer;
let embroiderer: Viewer;
let finisher: Viewer;
let foreign: Viewer;
let abaya: string;
let embroidery: string;

const today = () => riyadhDay(new Date());

async function viewerAs(s: TestShop, role: Role, dailyCapacity: number | null = null): Promise<Viewer> {
  const staff = await withTenant(s.tenantId, (tx) => tx.staff.create({ data: { branchId: s.branchId, nameAr: `موظف ${role}`, role, dailyCapacity } }));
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

async function newCustomer(name = 'خالد الحربي'): Promise<Person> {
  return withTenant(shop.tenantId, async (tx) => {
    const customer = await tx.customer.create({
      data: { name, nameKey: name, mobile: `+9665${String(Math.floor(Math.random() * 1e8)).padStart(8, '0')}`, homeBranchId: shop.branchId },
    });
    const profile = await tx.customerProfile.create({ data: { customerId: customer.id, name, relation: 'self' } });
    await tx.measurementSet.create({ data: { profileId: profile.id, takenById: shop.staffId, source: 'body', takenAt: new Date(), ...MM } });
    return { customerId: customer.id, profileId: profile.id };
  });
}

function input(person: Person, source: OrderSourceInput, shownTotal: number, quantity: number): NewOrderInput {
  return {
    customerId: person.customerId,
    profileId: person.profileId,
    branchId: shop.branchId,
    source,
    quantity,
    rush: false,
    note: null,
    promisedOn: addDays(today(), 10),
    shownTotal,
    deposit: null,
    fitting: null,
    delivery: null,
  };
}

interface Piece {
  orderId: string;
  itemId: string;
  number: number;
}

async function pieceOf(orderId: string, number: number): Promise<Piece> {
  const item = await withTenant(shop.tenantId, (tx) => tx.orderItem.findFirstOrThrow({ where: { orderId }, select: { id: true } }));
  return { orderId, itemId: item.id, number };
}

/** An abaya order (a direct garment), with hand embroidery when asked. */
async function abayaOrder(quantity = 1, withEmbroidery = false): Promise<Piece> {
  const person = await newCustomer();
  const total = itemPrice({ base: 36_000, addOns: withEmbroidery ? [6_000] : [], quantity, rush: false, rushPercent: 30, free: false }).total;
  const taken = await createOrder(reception, input(person, { kind: 'garment', garmentTypeId: abaya, addOnIds: withEmbroidery ? [embroidery] : [] }, total, quantity));
  if (!taken.ok) throw new Error(`order not taken: ${JSON.stringify(taken)}`);
  return pieceOf(taken.id, taken.number);
}

/** A thobe order from a design approved at the counter. */
async function designOrder(): Promise<Piece> {
  const person = await newCustomer();
  const created = await createDesign(reception, person.customerId, person.profileId, specFields(TEST_SPEC as unknown as DesignSpec));
  if (!created.ok) throw new Error(`design not created: ${JSON.stringify(created)}`);
  const d = await getDesign(reception, created.id);
  if (!d?.price) throw new Error('no price');
  const total = d.price.total;
  await withTenant(shop.tenantId, (tx) =>
    freezeApproval(tx, created.id, { channel: 'counter', staffId: reception.staffId, revision: d.revision }, total, { signatureKey: null, imageKey: null }, new Date()),
  );
  const taken = await createOrder(reception, input(person, { kind: 'design', designId: created.id, version: 1 }, total, 1));
  if (!taken.ok) throw new Error(`order not taken: ${JSON.stringify(taken)}`);
  return pieceOf(taken.id, taken.number);
}

const item = (p: Piece) =>
  withTenant(shop.tenantId, (tx) =>
    tx.orderItem.findUniqueOrThrow({
      where: { id: p.itemId },
      select: { stage: true, problem: true, cutterId: true, tailorId: true, embroidererId: true, finisherId: true, inspectorId: true, order: { select: { stage: true } } },
    }),
  );

const eventsOf = (p: Piece) =>
  withTenant(shop.tenantId, (tx) =>
    tx.orderEvent.findMany({
      where: { itemId: p.itemId, kind: { notIn: ['created', 'created_from_design', 'deposit'] } },
      orderBy: [{ at: 'asc' }, { id: 'asc' }],
      select: { kind: true, stage: true, workerId: true, staffId: true, note: true, data: true },
    }),
  );

/** Finishes the piece's stages until it reaches the stage, each by the actor given for it (the owner otherwise). */
async function moveTo(p: Piece, stage: string, by: Partial<Record<string, ProductionActor>> = {}) {
  for (let i = 0; i < 8; i++) {
    const now = (await item(p)).stage;
    if (now === stage) return;
    const result = await advancePiece(by[now] ?? owner, p.itemId, now);
    if (!result.ok) throw new Error(`could not finish ${now}: ${result.reason}`);
  }
  throw new Error(`never reached ${stage}`);
}

const finishedToday = async (worker: Viewer) => (await workerQueue(worker, worker.staffId))?.finishedToday ?? -1;

beforeAll(async () => {
  [shop, other] = [await createShop('P1'), await createShop('P2')];
  [owner, reception, qc, cutter, tailorA, tailorB, embroiderer, finisher] = [
    await viewerAs(shop, 'owner'),
    await viewerAs(shop, 'reception'),
    await viewerAs(shop, 'qc', 20),
    await viewerAs(shop, 'cutter', 14),
    await viewerAs(shop, 'tailor', 2),
    await viewerAs(shop, 'tailor', 4),
    await viewerAs(shop, 'embroiderer', 6),
    await viewerAs(shop, 'finisher', 16),
  ];
  foreign = await viewerAs(other, 'owner');
  const id = (r: { ok: true; id: string } | { ok: false }) => {
    if (!r.ok) throw new Error(JSON.stringify(r));
    return r.id;
  };
  abaya = id(await saveDirectGarment(owner, null, { kind: 'other', nameAr: 'عباية', nameEn: 'Abaya', price: '360', workDays: '6', active: true }));
  embroidery = id(await saveAddOn(owner, null, { nameAr: 'تطريز يدوي', nameEn: 'Hand embroidery', price: '60', needsEmbroidery: true, active: true }));
});

afterAll(async () => {
  await dropShops([shop.tenantId, other.tenantId]);
});

describe('sending pieces to the workshop', () => {
  it('is for those who assign work; the order follows its piece', async () => {
    const p = await abayaOrder(2);
    expect(await advancePiece(reception, p.itemId, 'new')).toEqual({ ok: false, reason: 'notAllowed' });
    expect(await advancePiece(tailorA, p.itemId, 'new')).toEqual({ ok: false, reason: 'notAllowed' });
    // Sending to cutting finishes nobody's work: it counts no pieces.
    expect(await advancePiece(owner, p.itemId, 'new')).toEqual({ ok: true, number: p.number, stage: 'cut', quantity: 2, counted: 0 });
    // Someone moved it meanwhile: the page showed an older stage.
    expect(await advancePiece(owner, p.itemId, 'new')).toEqual({ ok: false, reason: 'moved' });
    expect(await advancePiece(owner, 'not-an-id', 'cut')).toEqual({ ok: false, reason: 'notFound' });
    expect(await item(p)).toMatchObject({ stage: 'cut', order: { stage: 'cut' } });
    expect(await eventsOf(p)).toEqual([{ kind: 'stage_done', stage: 'new', workerId: null, staffId: owner.staffId, note: null, data: { to: 'cut' } }]);
    // The quality inspector assigns work too.
    const q = await abayaOrder();
    expect(await advancePiece(qc, q.itemId, 'new')).toMatchObject({ ok: true, stage: 'cut' });
  });

  it('never cuts a piece from a design without the approved version it was ordered from (rule 4)', async () => {
    const p = await designOrder();
    const snapshot = await withTenant(shop.tenantId, (tx) => tx.orderItem.findUniqueOrThrow({ where: { id: p.itemId }, select: { snapshot: true } }));
    await withTenant(shop.tenantId, (tx) => tx.orderItem.update({ where: { id: p.itemId }, data: { snapshot: {} } }));
    expect(await advancePiece(owner, p.itemId, 'new')).toEqual({ ok: false, reason: 'unapproved' });
    expect((await item(p)).stage).toBe('new');
    await withTenant(shop.tenantId, (tx) => tx.orderItem.update({ where: { id: p.itemId }, data: { snapshot: snapshot.snapshot ?? {} } }));
    expect(await advancePiece(owner, p.itemId, 'new')).toMatchObject({ ok: true, stage: 'cut' });
  });

  it('moves nothing on a cancelled order', async () => {
    const p = await abayaOrder();
    expect(await cancelOrder(owner, p.orderId, { reason: 'غيّر رأيه', refund: null })).toMatchObject({ ok: true });
    expect(await advancePiece(owner, p.itemId, 'new')).toEqual({ ok: false, reason: 'notAllowed' });
    expect(await assignStages(owner, p.itemId, { sew: tailorA.staffId })).toEqual({ ok: false, reason: 'notAllowed' });
    const board = await productionBoard(owner);
    expect(board.columns.flatMap((c) => c.cards).some((c) => c.itemId === p.itemId)).toBe(false);
  });
});

describe('workers take and finish their pieces', () => {
  it('a worker takes a piece of their stage nobody has, finishes it, and it passes on with their name', async () => {
    const p = await abayaOrder(2);
    await moveTo(p, 'cut');
    const [cutterBefore, tailorBefore] = [await finishedToday(cutter), await finishedToday(tailorA)];

    expect(await takePiece(tailorA, p.itemId, 'cut', tailorA.staffId)).toEqual({ ok: false, reason: 'notAllowed' });
    expect(await advancePiece(cutter, p.itemId, 'cut')).toEqual({ ok: false, reason: 'notAllowed' });
    expect(await takePiece(cutter, p.itemId, 'cut', cutter.staffId)).toMatchObject({ ok: true, stage: 'cut' });
    expect(await advancePiece(tailorA, p.itemId, 'cut')).toEqual({ ok: false, reason: 'notAllowed' });
    expect(await advancePiece(cutter, p.itemId, 'cut')).toMatchObject({ ok: true, stage: 'sew', counted: 2 });

    // Sewing: nobody has it yet. One tailor takes it; the other can't take it or finish it.
    expect(await advancePiece(tailorA, p.itemId, 'sew')).toEqual({ ok: false, reason: 'notAllowed' });
    expect(await takePiece(tailorA, p.itemId, 'sew', tailorA.staffId)).toMatchObject({ ok: true });
    expect(await takePiece(tailorB, p.itemId, 'sew', tailorB.staffId)).toEqual({ ok: false, reason: 'moved' });
    expect(await advancePiece(tailorB, p.itemId, 'sew')).toEqual({ ok: false, reason: 'notAllowed' });
    expect(await advancePiece(tailorA, p.itemId, 'sew')).toMatchObject({ ok: true, stage: 'fin' });

    expect(await item(p)).toMatchObject({ stage: 'fin', cutterId: cutter.staffId, tailorId: tailorA.staffId, finisherId: null, order: { stage: 'fin' } });
    expect((await eventsOf(p)).map((e) => [e.kind, e.stage, e.workerId, e.staffId])).toEqual([
      ['stage_done', 'new', null, owner.staffId],
      ['assigned', 'cut', cutter.staffId, cutter.staffId],
      ['stage_done', 'cut', cutter.staffId, cutter.staffId],
      ['assigned', 'sew', tailorA.staffId, tailorA.staffId],
      ['stage_done', 'sew', tailorA.staffId, tailorA.staffId],
    ]);
    // Each counts the two pieces they finished today.
    expect(await finishedToday(cutter)).toBe(cutterBefore + 2);
    expect(await finishedToday(tailorA)).toBe(tailorBefore + 2);
  });

  it('those who assign work take a piece for the worker whose screen they have open', async () => {
    const p = await abayaOrder();
    await moveTo(p, 'sew');
    expect(await takePiece(tailorB, p.itemId, 'sew', tailorA.staffId)).toEqual({ ok: false, reason: 'notAllowed' });
    expect(await takePiece(owner, p.itemId, 'sew', cutter.staffId)).toEqual({ ok: false, reason: 'invalid' });
    expect(await takePiece(owner, p.itemId, 'sew', tailorB.staffId)).toMatchObject({ ok: true });
    expect((await item(p)).tailorId).toBe(tailorB.staffId);
  });

  it('the order page shows each stage, who works it and who finished it', async () => {
    const p = await abayaOrder();
    await assignStages(owner, p.itemId, { cut: cutter.staffId, sew: tailorB.staffId });
    await moveTo(p, 'fin', { cut: cutter, sew: tailorB });
    const production = await orderProduction(owner, p.orderId);
    const piece = production?.pieces[0];
    expect(piece?.stages.map((s) => [s.stage, s.state, s.assignee?.id ?? null, s.doneBy?.id ?? null])).toEqual([
      ['new', 'done', null, owner.staffId],
      ['cut', 'done', cutter.staffId, cutter.staffId],
      ['sew', 'done', tailorB.staffId, tailorB.staffId],
      ['fin', 'now', null, null],
      ['qc', 'waiting', null, null],
      ['ready', 'waiting', null, null],
      ['done', 'waiting', null, null],
    ]);
    expect(piece).toMatchObject({ reworks: 0, next: 'qc', previous: 'sew', canAdvance: true, canMoveBack: true, canSendBack: false, assignable: ['fin', 'qc'] });
    // Those who don't assign work see it without the choices.
    expect(await orderProduction(reception, p.orderId)).toMatchObject({ workers: null, pieces: [{ canAdvance: false, canMoveBack: false, assignable: [] }] });
    expect(production?.workers?.sew.map((w) => w.id)).toEqual(expect.arrayContaining([tailorA.staffId, tailorB.staffId]));
  });
});

describe('quality check and rework (rules 5 and 8)', () => {
  it('the check passes a piece to Ready, or sends it back with a reason, which counts against that stage’s worker', async () => {
    const p = await abayaOrder(1, true);
    expect(
      await assignStages(owner, p.itemId, { cut: cutter.staffId, sew: tailorA.staffId, emb: embroiderer.staffId, fin: finisher.staffId, qc: qc.staffId }),
    ).toMatchObject({ ok: true });
    await moveTo(p, 'qc', { cut: cutter, sew: tailorA, emb: embroiderer, fin: finisher });
    const [tailorBefore, embroidererBefore] = [await finishedToday(tailorA), await finishedToday(embroiderer)];

    // Only the inspector passes or fails the check.
    expect(await advancePiece(tailorA, p.itemId, 'qc')).toEqual({ ok: false, reason: 'notAllowed' });
    expect(await sendBackForRework(reception, p.itemId, 'sew', 'الياقة مائلة')).toEqual({ ok: false, reason: 'notAllowed' });
    expect(await sendBackForRework(qc, p.itemId, 'sew', '   ')).toEqual({ ok: false, reason: 'required' });
    expect(await sendBackForRework(qc, p.itemId, 'sew', 'x'.repeat(201))).toEqual({ ok: false, reason: 'tooLong' });
    expect(await sendBackForRework(qc, p.itemId, 'qc', 'الياقة مائلة')).toEqual({ ok: false, reason: 'invalid' });
    expect(await sendBackForRework(qc, p.itemId, 'ready', 'الياقة مائلة')).toEqual({ ok: false, reason: 'invalid' });
    expect(await sendBackForRework(qc, p.itemId, 'sew', ' الياقة مائلة ')).toMatchObject({ ok: true, stage: 'sew' });
    expect(await item(p)).toMatchObject({ stage: 'sew', order: { stage: 'sew' } });
    // Whoever has it next reads why: the worker, the board and the order's page, until it is ready.
    const why = { stage: 'sew', note: 'الياقة مائلة', at: expect.any(Date) };
    expect((await workerQueue(tailorA, tailorA.staffId))?.mine.find((c) => c.itemId === p.itemId)).toMatchObject({ reworks: 1, sentBack: why });
    expect((await productionBoard(owner)).columns.find((c) => c.stage === 'sew')?.cards.find((c) => c.itemId === p.itemId)?.sentBack).toEqual(why);
    expect((await orderProduction(owner, p.orderId))?.pieces[0]?.sentBack).toEqual(why);
    expect((await eventsOf(p)).filter((e) => e.kind === 'rework')).toEqual([
      { kind: 'rework', stage: 'sew', workerId: tailorA.staffId, staffId: qc.staffId, note: 'الياقة مائلة', data: { from: 'qc' } },
    ]);
    // Nothing back to the stage it isn't at any more.
    expect(await sendBackForRework(qc, p.itemId, 'cut', 'الياقة مائلة')).toEqual({ ok: false, reason: 'moved' });

    // The same workers redo it; redone stages don't count as finished pieces again.
    await moveTo(p, 'qc', { sew: tailorA, emb: embroiderer, fin: finisher });
    expect((await workerQueue(qc, qc.staffId))?.mine.find((c) => c.itemId === p.itemId)?.sentBack).toEqual(why);
    expect(await advancePiece(qc, p.itemId, 'qc')).toMatchObject({ ok: true, stage: 'ready' });
    const kinds = (await eventsOf(p)).filter((e) => e.kind.startsWith('stage_')).map((e) => [e.kind, e.stage]);
    expect(kinds.slice(-4)).toEqual([
      ['stage_redone', 'sew'],
      ['stage_redone', 'emb'],
      ['stage_redone', 'fin'],
      ['stage_done', 'qc'],
    ]);
    expect(await finishedToday(tailorA)).toBe(tailorBefore);
    expect(await finishedToday(embroiderer)).toBe(embroidererBefore);

    expect((await orderProduction(owner, p.orderId))?.pieces[0]).toMatchObject({ stage: 'ready', reworks: 1, sentBack: null, next: null, canAdvance: false });
    // Handing it over is the counter's, with payments (M6).
    expect(await advancePiece(owner, p.itemId, 'ready')).toEqual({ ok: false, reason: 'notAllowed' });
    const card = (await productionBoard(owner)).columns.find((c) => c.stage === 'ready')?.cards.find((c) => c.itemId === p.itemId);
    expect(card).toMatchObject({ reworks: 1, canAdvance: false });
  });

  it('sends back to embroidery only a piece that has it', async () => {
    const p = await abayaOrder();
    await moveTo(p, 'qc');
    expect(await sendBackForRework(qc, p.itemId, 'emb', 'التطريز')).toEqual({ ok: false, reason: 'invalid' });
    expect(await sendBackForRework(qc, p.itemId, 'cut', 'القص')).toMatchObject({ ok: true, stage: 'cut' });
  });
});

describe('moving back and assigning', () => {
  it('those who assign work move a piece back to put a mistake right, which is not rework', async () => {
    const p = await abayaOrder();
    await moveTo(p, 'sew');
    expect(await movePieceBack(tailorA, p.itemId, 'sew')).toEqual({ ok: false, reason: 'notAllowed' });
    expect(await movePieceBack(owner, p.itemId, 'sew')).toMatchObject({ ok: true, stage: 'cut' });
    expect(await movePieceBack(owner, p.itemId, 'cut')).toMatchObject({ ok: true, stage: 'new' });
    expect(await movePieceBack(owner, p.itemId, 'new')).toEqual({ ok: false, reason: 'notAllowed' });
    const events = await eventsOf(p);
    expect(events.slice(-2)).toEqual([
      { kind: 'stage_back', stage: 'cut', workerId: null, staffId: owner.staffId, note: null, data: { from: 'sew' } },
      { kind: 'stage_back', stage: 'new', workerId: null, staffId: owner.staffId, note: null, data: { from: 'cut' } },
    ]);
    expect((await orderProduction(owner, p.orderId))?.pieces[0]?.reworks).toBe(0);
    expect((await item(p)).order.stage).toBe('new');
  });

  it('checks the stage, the role and that the person still works here', async () => {
    const p = await abayaOrder();
    await moveTo(p, 'sew');
    expect(await assignStages(tailorA, p.itemId, { sew: tailorA.staffId })).toEqual({ ok: false, reason: 'notAllowed' });
    expect(await assignStages(owner, p.itemId, { sew: cutter.staffId })).toEqual({ ok: false, reason: 'invalid' });
    expect(await assignStages(owner, p.itemId, { sew: 'not-an-id' })).toEqual({ ok: false, reason: 'invalid' });
    expect(await assignStages(owner, p.itemId, { sew: foreign.staffId })).toEqual({ ok: false, reason: 'invalid' });
    // Cutting is done: who cut it stays.
    expect(await assignStages(owner, p.itemId, { cut: cutter.staffId })).toEqual({ ok: false, reason: 'moved' });
    // No embroidery on this piece.
    expect(await assignStages(owner, p.itemId, { emb: embroiderer.staffId })).toEqual({ ok: false, reason: 'moved' });

    const leaver = await viewerAs(shop, 'tailor', 3);
    await withTenant(shop.tenantId, (tx) => tx.staff.update({ where: { id: leaver.staffId }, data: { active: false } }));
    expect(await assignStages(owner, p.itemId, { sew: leaver.staffId })).toEqual({ ok: false, reason: 'invalid' });

    expect(await assignStages(owner, p.itemId, { sew: tailorB.staffId, fin: finisher.staffId, qc: qc.staffId })).toMatchObject({ ok: true, stage: 'sew' });
    // The same choice again changes nothing; an empty one frees the stage for anyone of its role.
    expect(await assignStages(owner, p.itemId, { sew: tailorB.staffId, fin: null })).toMatchObject({ ok: true });
    expect(await item(p)).toMatchObject({ tailorId: tailorB.staffId, finisherId: null, inspectorId: qc.staffId });
    expect((await eventsOf(p)).filter((e) => e.kind === 'assigned').map((e) => [e.stage, e.workerId])).toEqual([
      ['sew', tailorB.staffId],
      ['fin', finisher.staffId],
      ['qc', qc.staffId],
      ['fin', null],
    ]);
  });

  it('someone who leaves, or changes jobs, gives their pieces back to everyone of the stage (decision 355)', async () => {
    const leaver = await viewerAs(shop, 'tailor', 3);
    const [here, ahead, past] = [await abayaOrder(2), await abayaOrder(), await abayaOrder()];
    for (const p of [here, ahead, past]) await assignStages(owner, p.itemId, { cut: cutter.staffId, sew: leaver.staffId });
    await moveTo(here, 'sew', { cut: cutter });
    await moveTo(past, 'fin', { cut: cutter, sew: leaver });
    expect((await workerQueue(tailorA, tailorA.staffId))?.waiting.some((c) => c.itemId === here.itemId)).toBe(false);

    // A team changes only while an owner who signs in stays on it.
    const account = await db().user.create({ data: { email: `p-${randomUUID()}@example.com` }, select: { id: true } });
    await withTenant(shop.tenantId, (tx) => tx.staff.update({ where: { id: owner.staffId }, data: { userId: account.id } }));
    const person = { nameAr: 'موظف tailor', nameEn: null, mobile: null, branchId: shop.branchId, dailyCapacity: 3, active: true };
    // A new name changes nothing for their pieces.
    expect(await saveStaff(owner, leaver.staffId, { ...person, nameAr: 'خيّاط', role: 'tailor' })).toEqual({ ok: true, id: leaver.staffId });
    expect((await item(here)).tailorId).toBe(leaver.staffId);

    // Off the team: the two pieces at sewing now, and the one still being ordered, are anyone's.
    expect(await saveStaff(owner, leaver.staffId, { ...person, role: 'tailor', active: false })).toEqual({ ok: true, id: leaver.staffId, released: 2 });
    expect([(await item(here)).tailorId, (await item(ahead)).tailorId]).toEqual([null, null]);
    // What they finished stays theirs, and so does what others have.
    expect(await item(past)).toMatchObject({ tailorId: leaver.staffId, cutterId: cutter.staffId });
    expect((await item(ahead)).cutterId).toBe(cutter.staffId);
    expect((await eventsOf(here)).at(-1)).toMatchObject({ kind: 'assigned', stage: 'sew', workerId: null, staffId: owner.staffId });
    expect((await workerQueue(tailorA, tailorA.staffId))?.waiting.some((c) => c.itemId === here.itemId)).toBe(true);
    expect((await productionBoard(owner)).load.some((l) => l.id === leaver.staffId)).toBe(false);

    // Another job in the workshop: the same.
    const mover = await viewerAs(shop, 'tailor', 3);
    await assignStages(owner, here.itemId, { sew: mover.staffId });
    expect(await saveStaff(owner, mover.staffId, { ...person, role: 'finisher' })).toEqual({ ok: true, id: mover.staffId, released: 2 });
    expect((await item(here)).tailorId).toBeNull();
    await db().user.delete({ where: { id: account.id } });
  });

  it('a problem shows on the piece until it moves on', async () => {
    const p = await abayaOrder();
    await moveTo(p, 'sew');
    await takePiece(tailorA, p.itemId, 'sew', tailorA.staffId);
    expect(await reportProblem(tailorA, p.itemId, 'sew', '  ')).toEqual({ ok: false, reason: 'required' });
    expect(await reportProblem(tailorA, p.itemId, 'sew', 'x'.repeat(201))).toEqual({ ok: false, reason: 'tooLong' });
    expect(await reportProblem(cutter, p.itemId, 'sew', 'القماش ناقص')).toEqual({ ok: false, reason: 'notAllowed' });
    expect(await reportProblem(tailorB, p.itemId, 'sew', 'القماش ناقص')).toEqual({ ok: false, reason: 'notAllowed' });
    expect(await reportProblem(tailorA, p.itemId, 'sew', '  القماش   ناقص ')).toMatchObject({ ok: true });
    expect((await item(p)).problem).toBe('القماش ناقص');
    const card = (await productionBoard(owner)).columns.find((c) => c.stage === 'sew')?.cards.find((c) => c.itemId === p.itemId);
    expect(card?.problem).toBe('القماش ناقص');
    expect((await eventsOf(p)).at(-1)).toMatchObject({ kind: 'problem', stage: 'sew', staffId: tailorA.staffId, note: 'القماش ناقص' });
    await advancePiece(tailorA, p.itemId, 'sew');
    expect((await item(p)).problem).toBeNull();
  });
});

describe('the board and the workers’ screens', () => {
  it('shows every piece not delivered by stage, late ones marked, and each worker’s load against their capacity', async () => {
    const big = await abayaOrder(3);
    await assignStages(owner, big.itemId, { sew: tailorA.staffId });
    await moveTo(big, 'sew');
    const late = await abayaOrder();
    await withTenant(shop.tenantId, (tx) => tx.order.update({ where: { id: late.orderId }, data: { promisedOn: new Date(`${addDays(today(), -1)}T00:00:00.000Z`) } }));

    const board = await productionBoard(owner);
    expect(board.columns.map((c) => c.stage)).toEqual(['new', 'cut', 'sew', 'emb', 'fin', 'qc', 'ready']);
    const sew = board.columns.find((c) => c.stage === 'sew');
    expect(sew?.pieces).toBe(sew?.cards.reduce((n, c) => n + c.quantity, 0));
    expect(sew?.cards.find((c) => c.itemId === big.itemId)).toMatchObject({
      number: big.number,
      quantity: 3,
      assignee: { id: tailorA.staffId },
      garment: { nameAr: 'عباية' },
      canAdvance: true,
      canMoveBack: true,
      next: 'fin',
      previous: 'cut',
    });
    expect(board.columns.find((c) => c.stage === 'new')?.cards.find((c) => c.itemId === late.itemId)?.state).toBe('late');
    // Tailor A has 3 or more pieces at sewing against a capacity of 2: over.
    const load = board.load.find((l) => l.id === tailorA.staffId);
    expect(load).toMatchObject({ stage: 'sew', capacity: 2, level: 'over' });
    expect(load?.pieces).toBeGreaterThanOrEqual(3);
    expect(load?.days).toBe(Math.ceil((load?.pieces ?? 0) / 2));
    expect(board.assigns).toBe(true);

    // Workshop workers see the board without the choices; the front desk doesn't open it.
    const asTailor = await productionBoard(tailorB);
    expect(asTailor.assigns).toBe(false);
    expect(asTailor.columns.find((c) => c.stage === 'sew')?.cards.find((c) => c.itemId === big.itemId)).toMatchObject({ canAdvance: false, canMoveBack: false });
    await expect(productionBoard(reception)).rejects.toThrow(PermissionError);
  });

  it('a worker’s screen lists their pieces, then those nobody has; only those who assign work open another’s', async () => {
    const mine = await abayaOrder(1, true);
    await assignStages(owner, mine.itemId, { emb: embroiderer.staffId });
    await moveTo(mine, 'emb');
    const nobodys = await abayaOrder(1, true);
    await moveTo(nobodys, 'emb');

    const queue = await workerQueue(embroiderer, embroiderer.staffId);
    expect(queue?.worker).toMatchObject({ id: embroiderer.staffId, stage: 'emb' });
    const card = queue?.mine.find((c) => c.itemId === mine.itemId);
    expect(card).toMatchObject({ mine: true, canAdvance: true, canTake: false, canReportProblem: true, next: 'fin', garment: { nameAr: 'عباية' } });
    expect(card?.measurements?.length).toBe(1480);
    expect(card?.addOns.map((a) => a.nameAr)).toEqual(['تطريز يدوي']);
    expect(queue?.waiting.find((c) => c.itemId === nobodys.itemId)).toMatchObject({ mine: false, canAdvance: false, canTake: true });

    await expect(workerQueue(tailorA, embroiderer.staffId)).rejects.toThrow(PermissionError);
    expect((await workerQueue(owner, embroiderer.staffId))?.mine.some((c) => c.itemId === mine.itemId)).toBe(true);
    // Not a workshop worker, or not this shop's.
    expect(await workerQueue(owner, reception.staffId)).toBeNull();
    expect(await workerQueue(owner, foreign.staffId)).toBeNull();
  });
});

describe('isolation', () => {
  it('another shop can’t move, assign or read this shop’s pieces', async () => {
    const p = await abayaOrder();
    expect(await advancePiece(foreign, p.itemId, 'new')).toEqual({ ok: false, reason: 'notFound' });
    expect(await assignStages(foreign, p.itemId, { cut: cutter.staffId })).toEqual({ ok: false, reason: 'notFound' });
    expect(await reportProblem(foreign, p.itemId, 'new', 'x')).toEqual({ ok: false, reason: 'notFound' });
    expect(await orderProduction(foreign, p.orderId)).toBeNull();
    expect(await workerQueue(foreign, tailorA.staffId)).toBeNull();
    const board = await productionBoard(foreign);
    expect(board.columns.flatMap((c) => c.cards).some((c) => c.orderId === p.orderId)).toBe(false);
    expect(board.load.some((l) => l.id === tailorA.staffId)).toBe(false);
  });
});

describe('the workshop tablet', () => {
  let token: string;
  let device: CurrentDevice;

  const refresh = async () => {
    const d = await deviceByToken(token);
    if (!d) throw new Error('tablet gone');
    device = d;
    return d;
  };

  it('is set up by the owner; its token finds it and only it', async () => {
    await expect(createDevice(reception, 'تابلت الورشة')).rejects.toThrow(PermissionError);
    expect(await createDevice(owner, '   ')).toEqual({ ok: false, reason: 'name' });
    expect(await createDevice(owner, 'x'.repeat(41))).toEqual({ ok: false, reason: 'name' });
    const created = await createDevice(owner, '  تابلت   الورشة ');
    if (!created.ok) throw new Error('not created');
    token = created.token;
    expect(await refresh()).toMatchObject({ tenantId: shop.tenantId, name: 'تابلت الورشة', shopNameAr: 'محل P1', isDemo: false, worker: null });

    // Only the token's hash is kept; a wrong or malformed token finds nothing.
    const row = await withTenant(shop.tenantId, (tx) => tx.workshopDevice.findUniqueOrThrow({ where: { id: device.id }, select: { tokenHash: true } }));
    expect(row.tokenHash).toBe(tokenHash(token));
    expect(row.tokenHash).not.toContain(token);
    expect(await deviceByToken(undefined)).toBeNull();
    expect(await deviceByToken('short')).toBeNull();
    expect(await deviceByToken(randomBytes(32).toString('base64url'))).toBeNull();

    // Knowing the hash shows that one tablet, nothing else of any shop.
    const seen = await db().$transaction(async (tx) => {
      await tx.$executeRaw`SELECT set_config('app.device_token_hash', ${tokenHash(token)}, true)`;
      return tx.workshopDevice.findMany({ select: { id: true } });
    });
    expect(seen).toEqual([{ id: device.id }]);

    const list = await listDevices(owner, device.id);
    expect(list.find((d) => d.id === device.id)).toMatchObject({ name: 'تابلت الورشة', current: true });
    expect(list.find((d) => d.id === shop.deviceId)).toMatchObject({ current: false });
    await expect(listDevices(qc, null)).rejects.toThrow(PermissionError);
    expect((await listDevices(foreign, null)).some((d) => d.id === device.id)).toBe(false);
  });

  it('lists the workshop workers; the owner sets their PINs, not obvious ones', async () => {
    await expect(setWorkerPin(reception, tailorA.staffId, '2580')).rejects.toThrow(PermissionError);
    expect(await setWorkerPin(owner, reception.staffId, '2580')).toEqual({ ok: false, reason: 'notWorkshop' });
    expect(await setWorkerPin(owner, foreign.staffId, '2580')).toEqual({ ok: false, reason: 'notFound' });
    expect(await setWorkerPin(owner, tailorA.staffId, '1234')).toEqual({ ok: false, reason: 'obvious' });
    expect(await setWorkerPin(owner, tailorA.staffId, '7777')).toEqual({ ok: false, reason: 'obvious' });
    expect(await setWorkerPin(owner, tailorA.staffId, '12a4')).toEqual({ ok: false, reason: 'invalid' });
    expect(await setWorkerPin(owner, tailorA.staffId, '٢٥٨٠')).toEqual({ ok: true });

    const workers = await tabletWorkers(device);
    expect(workers.map((w) => w.stage)).toEqual([...workers.map((w) => w.stage)].sort((a, b) => ['cut', 'sew', 'emb', 'fin', 'qc'].indexOf(a) - ['cut', 'sew', 'emb', 'fin', 'qc'].indexOf(b)));
    expect(workers.find((w) => w.id === tailorA.staffId)).toMatchObject({ hasPin: true, gate: 'open', stage: 'sew' });
    expect(workers.find((w) => w.id === tailorB.staffId)).toMatchObject({ hasPin: false });
    expect(workers.some((w) => w.id === reception.staffId || w.id === owner.staffId)).toBe(false);
    const team = await listTeam(owner);
    expect(team.find((r) => r.id === tailorA.staffId)?.pin).toBe('set');
    expect(team.find((r) => r.id === tailorB.staffId)?.pin).toBe('none');
    // The PIN itself is nowhere in the audit log.
    const logged = await withTenant(shop.tenantId, (tx) => tx.auditLog.findMany({ where: { entityId: tailorA.staffId, action: 'staff.pin_set' } }));
    expect(logged).toHaveLength(1);
    expect(JSON.stringify(logged)).not.toContain('2580');
  });

  it('a worker signs in with their PIN, waits after five wrong ones, and stops after ten until the owner sets a new one', async () => {
    expect(await unlockWorker(device, tailorB.staffId, '2580')).toEqual({ ok: false, reason: 'noPin' });
    expect(await unlockWorker(device, reception.staffId, '2580')).toEqual({ ok: false, reason: 'notFound' });
    expect(await unlockWorker(device, foreign.staffId, '2580')).toEqual({ ok: false, reason: 'notFound' });
    expect(await unlockWorker(device, tailorA.staffId, '25')).toEqual({ ok: false, reason: 'invalid' });

    for (let i = 1; i < PIN_TRIES; i++) expect(await unlockWorker(device, tailorA.staffId, '0000')).toEqual({ ok: false, reason: 'wrong', triesLeft: PIN_TRIES - i, stopped: false });
    expect(await unlockWorker(device, tailorA.staffId, '0000')).toMatchObject({ ok: false, reason: 'wait' });
    // Waiting: even the right PIN isn't tried.
    expect(await unlockWorker(device, tailorA.staffId, '2580')).toMatchObject({ ok: false, reason: 'wait' });
    expect((await listTeam(owner)).find((r) => r.id === tailorA.staffId)?.pin).toBe('wait');

    // After the wait, the right PIN signs in; the wrong ones still count until a day after the first.
    const pinState = () =>
      withTenant(shop.tenantId, (tx) => tx.staff.findUniqueOrThrow({ where: { id: tailorA.staffId }, select: { pinFailures: true, pinFailedSince: true, pinLockedUntil: true } }));
    await withTenant(shop.tenantId, (tx) => tx.staff.update({ where: { id: tailorA.staffId }, data: { pinLockedUntil: new Date(Date.now() - 1000) } }));
    expect(await unlockWorker(device, tailorA.staffId, '2580')).toEqual({ ok: true });
    expect((await refresh()).worker).toMatchObject({ id: tailorA.staffId, role: 'tailor', stage: 'sew' });
    expect(await unlockWorker(device, tailorA.staffId, '0000')).toEqual({ ok: false, reason: 'wrong', triesLeft: PIN_TRIES - 1, stopped: false });
    expect((await pinState()).pinFailures).toBe(PIN_TRIES + 1);

    // A day after the first, they no longer count, and the right PIN clears them.
    await withTenant(shop.tenantId, (tx) => tx.staff.update({ where: { id: tailorA.staffId }, data: { pinFailedSince: new Date(Date.now() - 25 * 3_600_000) } }));
    expect(await unlockWorker(device, tailorA.staffId, '2580')).toEqual({ ok: true });
    expect(await pinState()).toEqual({ pinFailures: 0, pinFailedSince: null, pinLockedUntil: null });
    expect(await unlockWorker(device, tailorA.staffId, '0000')).toEqual({ ok: false, reason: 'wrong', triesLeft: PIN_TRIES - 1, stopped: false });
    expect(Date.now() - ((await pinState()).pinFailedSince?.getTime() ?? 0)).toBeLessThan(60_000);

    // Ten within a day stop the PIN.
    await withTenant(shop.tenantId, (tx) => tx.staff.update({ where: { id: tailorA.staffId }, data: { pinFailures: PIN_STOP_AFTER - 1 } }));
    expect(await unlockWorker(device, tailorA.staffId, '0000')).toEqual({ ok: false, reason: 'wrong', triesLeft: PIN_TRIES, stopped: true });
    expect(await unlockWorker(device, tailorA.staffId, '2580')).toEqual({ ok: false, reason: 'stopped' });
    expect((await tabletWorkers(device)).find((w) => w.id === tailorA.staffId)?.gate).toBe('stopped');
    expect((await listTeam(owner)).find((r) => r.id === tailorA.staffId)?.pin).toBe('stopped');
    const audits = await withTenant(shop.tenantId, (tx) => tx.auditLog.findMany({ where: { entityId: tailorA.staffId, action: { in: ['staff.pin_locked', 'staff.pin_stopped'] } } }));
    expect(audits.map((a) => a.action).sort()).toEqual(['staff.pin_locked', 'staff.pin_stopped']);
    // Every wrong PIN is in the log, for the owner to see someone trying another worker's.
    const wrong = await withTenant(shop.tenantId, (tx) => tx.auditLog.findMany({ where: { entityId: tailorA.staffId, action: 'staff.pin_wrong' }, select: { after: true } }));
    expect(wrong).toHaveLength(PIN_TRIES - 1 + 2);
    expect(wrong[0]?.after).toEqual({ device: device.id, failures: 1 });

    expect(await setWorkerPin(owner, tailorA.staffId, '3691')).toEqual({ ok: true });
    expect(await unlockWorker(device, tailorA.staffId, '3691')).toEqual({ ok: true });
  });

  it('the worker on it acts as themselves until they lock it, stop using it or lose their PIN', async () => {
    await unlockWorker(device, tailorA.staffId, '3691');
    const actor = await deviceActor(await refresh());
    expect(actor).toEqual({ tenantId: shop.tenantId, staffId: tailorA.staffId, role: 'tailor' });
    expect(await deviceActor({ ...device, worker: null })).toBeNull();

    const p = await abayaOrder();
    await moveTo(p, 'sew');
    if (!actor) return;
    expect(await takePiece(actor, p.itemId, 'sew', actor.staffId)).toMatchObject({ ok: true });
    expect(await advancePiece(actor, p.itemId, 'sew')).toMatchObject({ ok: true, stage: 'fin' });
    expect((await eventsOf(p)).at(-1)).toMatchObject({ kind: 'stage_done', stage: 'sew', workerId: tailorA.staffId, staffId: tailorA.staffId });

    await lockDevice(device);
    expect((await refresh()).worker).toBeNull();

    // Looking at the tablet doesn't keep it theirs; doing something does.
    await unlockWorker(device, tailorA.staffId, '3691');
    const soon = new Date(Date.now() + 60_000);
    await withTenant(shop.tenantId, (tx) => tx.workshopDevice.update({ where: { id: device.id }, data: { workerUntil: soon } }));
    const looking = await refresh();
    expect(tabletViewer(looking)).toEqual({ tenantId: shop.tenantId, staffId: tailorA.staffId, role: 'tailor' });
    expect(looking.worker?.until).toEqual(soon);
    expect((await refresh()).worker?.until).toEqual(soon);
    await deviceActor(looking);
    expect((await refresh()).worker?.until.getTime()).toBeGreaterThan(Date.now() + 4 * 60_000);

    // Five minutes without a tap sign the worker out.
    await unlockWorker(device, tailorA.staffId, '3691');
    await withTenant(shop.tenantId, (tx) => tx.workshopDevice.update({ where: { id: device.id }, data: { workerUntil: new Date(Date.now() - 1000) } }));
    expect((await refresh()).worker).toBeNull();

    // So does losing the PIN, or leaving the shop.
    await unlockWorker(device, tailorA.staffId, '3691');
    expect((await refresh()).worker?.id).toBe(tailorA.staffId);
    expect(await setWorkerPin(owner, tailorA.staffId, null)).toEqual({ ok: true });
    expect((await refresh()).worker).toBeNull();
    await setWorkerPin(owner, tailorA.staffId, '3691');
    await unlockWorker(device, tailorA.staffId, '3691');
    await withTenant(shop.tenantId, (tx) => tx.staff.update({ where: { id: tailorA.staffId }, data: { active: false } }));
    expect((await refresh()).worker).toBeNull();
    expect(await unlockWorker(device, tailorA.staffId, '3691')).toEqual({ ok: false, reason: 'notFound' });
    await withTenant(shop.tenantId, (tx) => tx.staff.update({ where: { id: tailorA.staffId }, data: { active: true } }));
  });

  it('stays signed in while used, up to a year, and the owner signs it out', async () => {
    // In use: the idle time starts again, never past a year from when it was set up.
    const year = 365 * 86_400_000;
    await withTenant(shop.tenantId, (tx) =>
      tx.workshopDevice.update({ where: { id: device.id }, data: { createdAt: new Date(Date.now() - year + 86_400_000), lastSeenAt: new Date(Date.now() - 2 * 3_600_000) } }),
    );
    await refresh();
    const extended = await withTenant(shop.tenantId, (tx) => tx.workshopDevice.findUniqueOrThrow({ where: { id: device.id }, select: { createdAt: true, lastSeenAt: true, expiresAt: true } }));
    expect(Date.now() - extended.lastSeenAt.getTime()).toBeLessThan(60_000);
    expect(extended.expiresAt.getTime()).toBe(extended.createdAt.getTime() + year);

    // Past its time, it is signed out.
    await withTenant(shop.tenantId, (tx) => tx.workshopDevice.update({ where: { id: device.id }, data: { expiresAt: new Date(Date.now() - 1000) } }));
    expect(await deviceByToken(token)).toBeNull();
    expect((await listDevices(owner, null)).some((d) => d.id === device.id)).toBe(false);

    const again = await createDevice(owner, 'تابلت ٢');
    if (!again.ok) throw new Error('not created');
    const second = await deviceByToken(again.token);
    expect(await signOutDevice(foreign, second?.id ?? '')).toBe(false);
    expect(await signOutDevice(owner, second?.id ?? '')).toBe(true);
    expect(await deviceByToken(again.token)).toBeNull();
    expect(await signOutDevice(owner, second?.id ?? '')).toBe(false);
    await expect(signOutDevice(tailorA, randomUUID())).rejects.toThrow(PermissionError);
  });
});
