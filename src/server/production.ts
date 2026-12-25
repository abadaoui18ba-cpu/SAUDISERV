import 'server-only';
import type { Prisma } from '@/generated/prisma/client';
import { riyadhDay, riyadhMoment, type Day } from '@/domain/calendar';
import type { DesignSpec } from '@/domain/catalog';
import type { Measurements } from '@/domain/measurements';
import { furthestBehind, orderState, STAGES, stagesFor, type OrderState, type Stage } from '@/domain/order';
import { newerMeasurements, parseItemSnapshot, type FrozenAddOn, type FrozenGarment } from '@/domain/order-item';
import {
  assignableStages,
  BOARD_STAGES,
  byUrgency,
  canAdvance,
  canAssign,
  canMoveBack,
  canReportProblem,
  canSendBack,
  canTake,
  isWorkStage,
  loadDays,
  loadLevel,
  mayCut,
  nextStage,
  previousStage,
  PROBLEM_NOTE_MAX,
  REWORK_REASON_MAX,
  reworkStages,
  STAGE_ROLE,
  stageOfRole,
  WORK_STAGES,
  worksStage,
  type Actor,
  type Assignees,
  type LoadLevel,
  type ProductionPiece,
  type WorkStage,
} from '@/domain/production';
import { can, canOpen, type Role } from '@/domain/roles';
import { isUuid } from './ids';
import { orderMessage, stopOrderMessages } from './messages';
import { emit } from './modules/events';
import { askModule } from './modules/gate';
import type { CutterRefusal, CutterSays, PieceCloth } from './modules/registry';
import { latestSets } from './remeasured';
import { withTenant, type TenantDb } from './tenant';
import { PermissionError } from './permissions';

/**
 * Production (M5): where every piece is, who works each stage, the moves between stages, the
 * quality check and rework, and the load against each worker's daily capacity. Every move goes
 * into the order's timeline (order_events) with who did it and whose work it was.
 *
 * The actor is a signed-in person, or a worker signed in on the workshop tablet with their PIN
 * (src/server/workshop.ts). The rules are the domain's (src/domain/production.ts), checked here
 * on every change, whatever the page showed.
 */

/** Who acts, in which shop. A Viewer is one; so is a worker on the workshop tablet. */
export interface ProductionActor extends Actor {
  tenantId: string;
}

export interface StaffName {
  id: string;
  nameAr: string;
  nameEn: string | null;
}

/** The assignee columns of order_items, per stage. */
const COLUMN = { cut: 'cutterId', sew: 'tailorId', emb: 'embroidererId', fin: 'finisherId', qc: 'inspectorId' } as const satisfies Record<WorkStage, string>;

const ASSIGNEE_SELECT = { cutterId: true, tailorId: true, embroidererId: true, finisherId: true, inspectorId: true } as const;

type AssigneeRow = { [K in (typeof COLUMN)[WorkStage]]: string | null };

const assigneesOf = (row: AssigneeRow): Assignees => Object.fromEntries(WORK_STAGES.map((s) => [s, row[COLUMN[s]]])) as Assignees;

const dayOf = (date: Date): Day => date.toISOString().slice(0, 10);

/** The garment's names as frozen in a piece, or the garment type's. */
function garmentOf(snapshot: unknown, fallback: { code: string; kind: FrozenGarment['kind']; nameAr: string; nameEn: string | null }): FrozenGarment {
  return parseItemSnapshot(snapshot)?.garment ?? fallback;
}

/** Holds the order's row until the transaction ends, so two people can't move its pieces at once. */
async function lockOrderOf(tx: TenantDb, itemId: string): Promise<string | null> {
  const rows = await tx.$queryRaw<{ id: string }[]>`
    SELECT o.id FROM orders o JOIN order_items i ON i.tenant_id = o.tenant_id AND i.order_id = o.id
     WHERE i.id = ${itemId}::uuid FOR UPDATE OF o`;
  return rows[0]?.id ?? null;
}

/**
 * The order's stage is where its piece furthest behind is. When that makes the order ready, the
 * customer is told, with the pickup code and the balance (rule 9); when a piece leaves ready
 * again, a ready message still waiting is stopped.
 */
async function syncOrderStage(tx: TenantDb, actor: ProductionActor, orderId: string): Promise<void> {
  const items = await tx.orderItem.findMany({ where: { orderId }, select: { stage: true, needsEmbroidery: true } });
  if (!items.length) return;
  const stage = furthestBehind(items).stage;
  const before = await tx.order.findUniqueOrThrow({ where: { id: orderId }, select: { stage: true, cancelledAt: true } });
  if (before.stage === stage) return;
  await tx.order.update({ where: { id: orderId }, data: { stage } });
  if (stage === 'ready' && !before.cancelledAt) await orderMessage(tx, actor.tenantId, 'ready', orderId, { actorId: actor.staffId, now: new Date() });
  else if (before.stage === 'ready') await stopOrderMessages(tx, orderId, ['ready']);
}

/** Why the quality check sent a piece back, the last time: said on it until it is ready. */
export interface SentBack {
  /** The stage to redo */
  stage: Stage | null;
  note: string;
  at: Date;
}

type Rework = { stage: Stage | null; note: string | null; at: Date };

/** The times the quality check sent each of these pieces back, the oldest first. Asked apart from the pieces: as part of them, it reads the shop's whole history. */
async function reworksOf(tx: TenantDb, itemIds: string[]): Promise<Map<string, Rework[]>> {
  const rows = itemIds.length
    ? await tx.orderEvent.findMany({
        where: { kind: 'rework', itemId: { in: itemIds } },
        orderBy: [{ at: 'asc' }, { id: 'asc' }],
        select: { itemId: true, stage: true, note: true, at: true },
      })
    : [];
  const found = new Map<string, Rework[]>();
  for (const { itemId, ...rework } of rows) if (itemId) found.set(itemId, [...(found.get(itemId) ?? []), rework]);
  return found;
}

function sentBackOf(stage: Stage, last: Rework | undefined): SentBack | null {
  if (!last?.note || stage === 'ready' || stage === 'done') return null;
  return { stage: last.stage, note: last.note, at: last.at };
}

/* ---------- workers ---------- */

export interface WorkerOption extends StaffName {
  active: boolean;
  /** Pieces at this stage now assigned to them */
  pieces: number;
  /** Pieces a day, as the shop entered it */
  capacity: number | null;
}

/** Each work stage's workers: the active ones of its role, and any other already assigned to a piece there. */
export type StageWorkers = Record<WorkStage, WorkerOption[]>;

interface WorkerRow {
  id: string;
  nameAr: string;
  nameEn: string | null;
  role: Role;
  active: boolean;
  dailyCapacity: number | null;
}

async function workshopStaff(tx: TenantDb): Promise<WorkerRow[]> {
  return tx.staff.findMany({
    where: { role: { in: WORK_STAGES.map((s) => STAGE_ROLE[s]) } },
    orderBy: [{ createdAt: 'asc' }, { id: 'asc' }],
    select: { id: true, nameAr: true, nameEn: true, role: true, active: true, dailyCapacity: true },
  });
}

/** Pieces now at each stage per worker assigned to it, in open orders. */
async function piecesNow(tx: TenantDb): Promise<Map<string, number>> {
  const rows = await tx.orderItem.findMany({
    where: { stage: { in: [...WORK_STAGES] }, order: { cancelledAt: null } },
    select: { stage: true, quantity: true, ...ASSIGNEE_SELECT },
  });
  const load = new Map<string, number>();
  for (const r of rows) {
    if (!isWorkStage(r.stage)) continue;
    const id = r[COLUMN[r.stage]];
    if (id) load.set(`${r.stage}:${id}`, (load.get(`${r.stage}:${id}`) ?? 0) + r.quantity);
  }
  return load;
}

function stageWorkers(staff: readonly WorkerRow[], load: ReadonlyMap<string, number>): StageWorkers {
  return Object.fromEntries(
    WORK_STAGES.map((stage) => [
      stage,
      staff
        .filter((s) => worksStage(s.role, stage) && (s.active || (load.get(`${stage}:${s.id}`) ?? 0) > 0))
        .map((s) => ({ id: s.id, nameAr: s.nameAr, nameEn: s.nameEn, active: s.active, pieces: load.get(`${stage}:${s.id}`) ?? 0, capacity: s.dailyCapacity })),
    ]),
  ) as StageWorkers;
}

/* ---------- the board ---------- */

export interface BoardCard {
  itemId: string;
  orderId: string;
  number: number;
  position: number;
  /** Pieces of the order: a card per piece */
  pieces: number;
  stage: Stage;
  needsEmbroidery: boolean;
  rush: boolean;
  promisedOn: Day;
  state: OrderState;
  customerName: string;
  /** The person it is for, when not the customer */
  profileName: string | null;
  quantity: number;
  garment: FrozenGarment;
  /** Who works the current stage */
  assignee: StaffName | null;
  /** Times the quality check sent it back, and why the last time */
  reworks: number;
  sentBack: SentBack | null;
  problem: string | null;
  canAdvance: boolean;
  canMoveBack: boolean;
  next: Stage | null;
  previous: Stage | null;
}

export interface BoardColumn {
  stage: Stage;
  /** Pieces in it, not cards */
  pieces: number;
  cards: BoardCard[];
}

export interface WorkerLoad extends StaffName {
  role: Role;
  stage: WorkStage;
  /** Still on the team: someone who left shows while pieces are still on their name */
  active: boolean;
  pieces: number;
  capacity: number | null;
  level: LoadLevel | null;
  /** Working days the pieces take at the daily capacity */
  days: number;
}

export interface Board {
  today: Day;
  columns: BoardColumn[];
  /** The workers of each stage, with their load now (V.dashboard's bars) */
  load: WorkerLoad[];
  /** The viewer assigns work: they move any piece (rule 4 still holds) */
  assigns: boolean;
}

function assertBoard(actor: Actor): void {
  if (!canOpen(actor.role, 'board')) throw new PermissionError('This role does not open the production board');
}

const BOARD_ITEM_SELECT = {
  id: true,
  position: true,
  quantity: true,
  stage: true,
  needsEmbroidery: true,
  problem: true,
  snapshot: true,
  ...ASSIGNEE_SELECT,
  garmentType: { select: { code: true, kind: true, nameAr: true, nameEn: true } },
  order: {
    select: {
      id: true,
      number: true,
      rush: true,
      promisedOn: true,
      customer: { select: { name: true } },
      profile: { select: { name: true, relation: true } },
      _count: { select: { items: true } },
    },
  },
} as const satisfies Prisma.OrderItemSelect;

/** Every piece not yet delivered, by stage (V.board), and the workers' load against their capacity. */
export async function productionBoard(actor: ProductionActor): Promise<Board> {
  assertBoard(actor);
  const today = riyadhDay(new Date());
  return withTenant(actor.tenantId, async (tx) => {
    // A transaction is one connection: its queries run one after another.
    const rows = await tx.orderItem.findMany({ where: { stage: { not: 'done' }, order: { cancelledAt: null } }, select: BOARD_ITEM_SELECT });
    const reworks = await reworksOf(
      tx,
      rows.map((r) => r.id),
    );
    const staff = await workshopStaff(tx);
    const load = await piecesNow(tx);
    const names = new Map(staff.map((s) => [s.id, { id: s.id, nameAr: s.nameAr, nameEn: s.nameEn }]));
    const byOrder = new Map<string, { stage: Stage; needsEmbroidery: boolean }[]>();
    for (const r of rows) byOrder.set(r.order.id, [...(byOrder.get(r.order.id) ?? []), { stage: r.stage, needsEmbroidery: r.needsEmbroidery }]);

    const cards: BoardCard[] = rows.map((r) => {
      const promisedOn = dayOf(r.order.promisedOn);
      const assignees = assigneesOf(r);
      const piece: ProductionPiece = { stage: r.stage, needsEmbroidery: r.needsEmbroidery, assignees, cancelled: false };
      const assigneeId = isWorkStage(r.stage) ? (assignees[r.stage] ?? null) : null;
      return {
        itemId: r.id,
        orderId: r.order.id,
        number: r.order.number,
        position: r.position,
        pieces: r.order._count.items,
        stage: r.stage,
        needsEmbroidery: r.needsEmbroidery,
        rush: r.order.rush,
        promisedOn,
        state: orderState({ cancelled: false, promised: promisedOn, items: byOrder.get(r.order.id) ?? [] }, today),
        customerName: r.order.customer.name,
        profileName: r.order.profile.relation === 'self' ? null : r.order.profile.name,
        quantity: r.quantity,
        garment: garmentOf(r.snapshot, r.garmentType),
        assignee: assigneeId ? (names.get(assigneeId) ?? null) : null,
        reworks: reworks.get(r.id)?.length ?? 0,
        sentBack: sentBackOf(r.stage, reworks.get(r.id)?.at(-1)),
        problem: r.problem,
        canAdvance: canAdvance(actor, piece),
        canMoveBack: canMoveBack(actor, piece),
        next: nextStage(piece),
        previous: previousStage(piece),
      };
    });
    const order = (a: BoardCard, b: BoardCard) => byUrgency({ promised: a.promisedOn, ...a }, { promised: b.promisedOn, ...b });
    const columns = BOARD_STAGES.map((stage) => {
      const here = cards.filter((c) => c.stage === stage).sort(order);
      return { stage, pieces: here.reduce((sum, c) => sum + c.quantity, 0), cards: here };
    });

    const workers = stageWorkers(staff, load);
    const loads: WorkerLoad[] = WORK_STAGES.flatMap((stage) =>
      workers[stage].map((w) => ({
        id: w.id,
        nameAr: w.nameAr,
        nameEn: w.nameEn,
        role: STAGE_ROLE[stage],
        stage,
        active: w.active,
        pieces: w.pieces,
        capacity: w.capacity,
        level: w.capacity ? loadLevel(w.pieces, w.capacity) : null,
        days: w.capacity ? loadDays(w.pieces, w.capacity) : 0,
      })),
    );
    return { today, columns, load: loads, assigns: canAssign(actor.role) };
  });
}

/* ---------- one order's production (the order page's tab) ---------- */

export interface StageView {
  stage: Stage;
  state: 'done' | 'now' | 'waiting';
  /** Who works it; for work stages only */
  assignee: StaffName | null;
  /** The last time it was finished, and by whom (the worker, else who recorded it) */
  doneAt: Date | null;
  doneBy: StaffName | null;
}

export interface PieceProduction {
  itemId: string;
  position: number;
  quantity: number;
  stage: Stage;
  stages: StageView[];
  reworks: number;
  sentBack: SentBack | null;
  problem: string | null;
  next: Stage | null;
  previous: Stage | null;
  canAdvance: boolean;
  canMoveBack: boolean;
  canSendBack: boolean;
  /** Where the quality check can send it back to */
  reworkStages: WorkStage[];
  /** Stages whose worker the viewer can choose now; empty without "assign work" */
  assignable: WorkStage[];
  /** The order was cancelled */
  cancelled: boolean;
}

export interface OrderProduction {
  pieces: PieceProduction[];
  workers: StageWorkers | null;
}

/** Each piece of an order: its stages with who works and who finished them, and what the viewer may do. */
export async function orderProduction(actor: ProductionActor, orderId: string): Promise<OrderProduction | null> {
  if (!isUuid(orderId)) return null;
  return withTenant(actor.tenantId, async (tx) => {
    const order = await tx.order.findUnique({
      where: { id: orderId },
      select: {
        cancelledAt: true,
        items: {
          orderBy: { position: 'asc' },
          select: { id: true, position: true, quantity: true, stage: true, needsEmbroidery: true, problem: true, ...ASSIGNEE_SELECT },
        },
        events: {
          where: { kind: { in: ['stage_done', 'stage_redone', 'rework'] } },
          orderBy: [{ at: 'asc' }, { id: 'asc' }],
          select: { kind: true, at: true, itemId: true, stage: true, staffId: true, workerId: true, note: true },
        },
      },
    });
    if (!order) return null;
    const staff = await workshopStaff(tx);
    const load = await piecesNow(tx);
    const people = new Map<string, StaffName>(staff.map((s) => [s.id, { id: s.id, nameAr: s.nameAr, nameEn: s.nameEn }]));
    const others = [...new Set(order.events.map((e) => e.staffId).filter((id): id is string => !!id && !people.has(id)))];
    if (others.length) {
      for (const s of await tx.staff.findMany({ where: { id: { in: others } }, select: { id: true, nameAr: true, nameEn: true } })) people.set(s.id, s);
    }
    const cancelled = order.cancelledAt !== null;

    const pieces = order.items.map((item): PieceProduction => {
      const assignees = assigneesOf(item);
      const piece: ProductionPiece = { stage: item.stage, needsEmbroidery: item.needsEmbroidery, assignees, cancelled };
      const seq = stagesFor(item.needsEmbroidery);
      const at = seq.indexOf(item.stage);
      const events = order.events.filter((e) => e.itemId === item.id);
      const stages = seq.map((stage, i): StageView => {
        const done = [...events].reverse().find((e) => e.kind !== 'rework' && e.stage === stage);
        const by = done ? (done.workerId ?? done.staffId) : null;
        return {
          stage,
          state: item.stage === 'done' || i < at ? 'done' : i === at ? 'now' : 'waiting',
          assignee: isWorkStage(stage) && assignees[stage] ? (people.get(assignees[stage] as string) ?? null) : null,
          doneAt: i < at && done ? done.at : null,
          doneBy: i < at && by ? (people.get(by) ?? null) : null,
        };
      });
      return {
        itemId: item.id,
        position: item.position,
        quantity: item.quantity,
        stage: item.stage,
        stages,
        reworks: events.filter((e) => e.kind === 'rework').length,
        sentBack: sentBackOf(
          item.stage,
          events.findLast((e) => e.kind === 'rework'),
        ),
        problem: item.problem,
        next: nextStage(piece),
        previous: previousStage(piece),
        canAdvance: canAdvance(actor, piece),
        canMoveBack: canMoveBack(actor, piece),
        canSendBack: canSendBack(actor, piece),
        reworkStages: reworkStages(piece),
        assignable: !cancelled && canAssign(actor.role) ? assignableStages(piece) : [],
        cancelled,
      };
    });
    return { pieces, workers: canAssign(actor.role) ? stageWorkers(staff, load) : null };
  });
}

/* ---------- the workshop screen ---------- */

export interface QueueCard {
  itemId: string;
  orderId: string;
  number: number;
  position: number;
  pieces: number;
  stage: Stage;
  needsEmbroidery: boolean;
  rush: boolean;
  promisedOn: Day;
  state: OrderState;
  /** Who it is for: the person's name, and the customer's when it is for someone else */
  personName: string;
  customerName: string | null;
  quantity: number;
  garment: FrozenGarment;
  /** Made from an approved design: its number, version and choices */
  design: { number: number; version: number; spec: DesignSpec } | null;
  addOns: FrozenAddOn[];
  /** What to make or change */
  note: string | null;
  /** The customer's preferences */
  preferences: string | null;
  /** Millimetres, as frozen when ordered or changed on the order since */
  measurements: Measurements | null;
  /** What they were before the shop changed them on the order, and when (decision 354) */
  was: { mm: Measurements; at: Date } | null;
  /** When the person was measured again with other values, while the shop hasn't said whether the order uses them */
  measuredAgainAt: Date | null;
  reworks: number;
  sentBack: SentBack | null;
  problem: string | null;
  /** The stage it goes to when finished */
  next: Stage | null;
  /** Assigned to the worker whose queue this is */
  mine: boolean;
  canAdvance: boolean;
  canTake: boolean;
  canSendBack: boolean;
  canReportProblem: boolean;
  reworkStages: WorkStage[];
  /** What to cut it from, for a piece on the cutter's table while the stock is on (decision 411) */
  cloth: PieceCloth | null;
}

export interface WorkerQueue {
  today: Day;
  worker: StaffName & { role: Role; stage: WorkStage };
  /** The worker's pieces, most urgent first (V.station) */
  mine: QueueCard[];
  /** Pieces at the worker's stage that nobody has yet */
  waiting: QueueCard[];
  /** Pieces whose stage the worker finished today, rework not counted again */
  finishedToday: number;
}

export interface WorkshopWorker extends StaffName {
  role: Role;
  stage: WorkStage;
  active: boolean;
}

/** The workers whose screens can be opened: active people of the workshop roles. */
export async function workshopWorkers(tenantId: string): Promise<WorkshopWorker[]> {
  return withTenant(tenantId, async (tx) =>
    (await workshopStaff(tx))
      .filter((s) => s.active)
      .map((s) => ({ id: s.id, nameAr: s.nameAr, nameEn: s.nameEn, role: s.role, stage: stageOfRole(s.role) as WorkStage, active: s.active })),
  );
}

const QUEUE_ITEM_SELECT = {
  id: true,
  position: true,
  quantity: true,
  stage: true,
  needsEmbroidery: true,
  note: true,
  problem: true,
  snapshot: true,
  ...ASSIGNEE_SELECT,
  garmentType: { select: { code: true, kind: true, nameAr: true, nameEn: true } },
  order: {
    select: {
      id: true,
      number: true,
      rush: true,
      promisedOn: true,
      customer: { select: { name: true, notes: true } },
      profile: { select: { id: true, name: true, relation: true } },
      items: { select: { stage: true, needsEmbroidery: true } },
    },
  },
} as const satisfies Prisma.OrderItemSelect;

/**
 * A worker's screen (V.station): the pieces of their stage that are theirs, then those nobody has,
 * each with everything needed to make it, and the pieces they finished today. Opened by the worker
 * (signed in or with their PIN on the tablet) or by those who assign work, to see it as they do.
 */
export async function workerQueue(actor: ProductionActor, workerId: string): Promise<WorkerQueue | null> {
  if (!isUuid(workerId)) return null;
  if (actor.staffId !== workerId && !canAssign(actor.role)) throw new PermissionError('Only those who assign work open another worker’s screen');
  const now = new Date();
  const today = riyadhDay(now);
  return withTenant(actor.tenantId, async (tx) => {
    const worker = await tx.staff.findUnique({ where: { id: workerId }, select: { id: true, nameAr: true, nameEn: true, role: true, active: true } });
    const stage = worker ? stageOfRole(worker.role) : null;
    if (!worker || !stage) return null;

    const rows = await tx.orderItem.findMany({
      where: { stage, order: { cancelledAt: null }, OR: [{ [COLUMN[stage]]: workerId }, { [COLUMN[stage]]: null }] },
      select: QUEUE_ITEM_SELECT,
    });
    const latest = await latestSets(
      tx,
      rows.map((r) => r.order.profile.id),
    );
    const reworks = await reworksOf(
      tx,
      rows.map((r) => r.id),
    );
    // Whoever assigns work may look at the cutter's screen; what it says of the cloth is for those who keep the stock.
    const cloths = stage === 'cut' && rows.length && can(actor.role, 'stock') ? await askModule(tx, 'stock', (p) => p.clothOf?.(tx, rows.map((r) => r.id)), now) : null;
    const cards = rows.map((r): QueueCard => {
      const snap = parseItemSnapshot(r.snapshot);
      const was = snap?.measurements?.was;
      const promisedOn = dayOf(r.order.promisedOn);
      const assignees = assigneesOf(r);
      const piece: ProductionPiece = { stage: r.stage, needsEmbroidery: r.needsEmbroidery, assignees, cancelled: false };
      const self = r.order.profile.relation === 'self';
      return {
        itemId: r.id,
        orderId: r.order.id,
        number: r.order.number,
        position: r.position,
        pieces: r.order.items.length,
        stage: r.stage,
        needsEmbroidery: r.needsEmbroidery,
        rush: r.order.rush,
        promisedOn,
        state: orderState({ cancelled: false, promised: promisedOn, items: r.order.items }, today),
        personName: self ? r.order.customer.name : r.order.profile.name,
        customerName: self ? null : r.order.customer.name,
        quantity: r.quantity,
        garment: snap?.garment ?? r.garmentType,
        design: snap?.kind === 'design' ? { number: snap.design.number, version: snap.design.version, spec: snap.spec } : null,
        addOns: snap?.kind === 'garment' ? snap.addOns : [],
        note: r.note,
        preferences: r.order.customer.notes,
        measurements: snap?.measurements?.mm ?? null,
        was: was ? { mm: was.mm, at: new Date(was.at) } : null,
        measuredAgainAt: newerMeasurements(snap?.measurements ?? null, latest.get(r.order.profile.id) ?? null, r.stage)?.takenAt ?? null,
        reworks: reworks.get(r.id)?.length ?? 0,
        sentBack: sentBackOf(r.stage, reworks.get(r.id)?.at(-1)),
        problem: r.problem,
        next: nextStage(piece),
        mine: assignees[stage] === workerId,
        canAdvance: canAdvance(actor, piece),
        canTake: canTake(actor, piece) || (canAssign(actor.role) && !assignees[stage]),
        canSendBack: canSendBack(actor, piece),
        canReportProblem: canReportProblem(actor, piece),
        reworkStages: reworkStages(piece),
        cloth: cloths?.get(r.id) ?? null,
      };
    });
    const order = (a: QueueCard, b: QueueCard) => byUrgency({ promised: a.promisedOn, ...a }, { promised: b.promisedOn, ...b });

    const finished = await tx.orderEvent.findMany({
      where: { kind: 'stage_done', workerId, at: { gte: riyadhMoment(today) } },
      select: { item: { select: { quantity: true } } },
    });
    return {
      today,
      worker: { id: worker.id, nameAr: worker.nameAr, nameEn: worker.nameEn, role: worker.role, stage },
      mine: cards.filter((c) => c.mine).sort(order),
      waiting: cards.filter((c) => !c.mine).sort(order),
      finishedToday: finished.reduce((sum, e) => sum + (e.item?.quantity ?? 0), 0),
    };
  });
}

/* ---------- changes ---------- */

export type ProductionRefusal = 'notFound' | 'moved' | 'notAllowed' | 'unapproved' | 'required' | 'tooLong' | 'invalid';
/**
 * A change made: the order's number, the stage the piece is at now and its pieces; the worker
 * given a stage (take, assign one stage); the pieces added to the actor's own count of finished
 * pieces (a first finish of their own stage).
 */
export type ProductionResult =
  | { ok: true; number: number; stage: Stage; quantity: number; worker?: StaffName | null; counted?: number }
  | { ok: false; reason: ProductionRefusal };

/** The cutter named another roll than the one shown, and it can't be that one. */
export type AdvanceResult = ProductionResult | { ok: false; reason: 'roll'; refusal: CutterRefusal };

/** A piece as a change needs it, its order locked. */
async function lockedPiece(tx: TenantDb, itemId: string) {
  const orderId = await lockOrderOf(tx, itemId);
  if (!orderId) return null;
  return tx.orderItem.findUnique({
    where: { id: itemId },
    select: {
      id: true,
      orderId: true,
      stage: true,
      needsEmbroidery: true,
      quantity: true,
      designId: true,
      snapshot: true,
      ...ASSIGNEE_SELECT,
      order: { select: { number: true, cancelledAt: true } },
    },
  });
}

type Locked = NonNullable<Awaited<ReturnType<typeof lockedPiece>>>;

const pieceOf = (row: Locked): ProductionPiece => ({
  stage: row.stage,
  needsEmbroidery: row.needsEmbroidery,
  assignees: assigneesOf(row),
  cancelled: row.order.cancelledAt !== null,
});

const done = (row: Locked, stage: Stage): ProductionResult => ({ ok: true, number: row.order.number, stage, quantity: row.quantity });

/**
 * Runs a change on one piece: finds and locks it, and refuses when it isn't the shop's or no
 * longer at the stage the page showed (someone moved it meanwhile).
 */
async function onPiece<R = ProductionResult>(
  actor: ProductionActor,
  itemId: string,
  from: Stage,
  change: (tx: TenantDb, row: Locked, piece: ProductionPiece) => Promise<R | ProductionResult>,
): Promise<R | ProductionResult> {
  if (!isUuid(itemId)) return { ok: false, reason: 'notFound' };
  return withTenant(actor.tenantId, async (tx) => {
    const row = await lockedPiece(tx, itemId);
    if (!row) return { ok: false, reason: 'notFound' };
    if (row.stage !== from) return { ok: false, reason: 'moved' };
    return change(tx, row, pieceOf(row));
  });
}

/**
 * Finishes the piece's stage and passes it to the next (a worker's Done, the board's arrow, the
 * quality check's pass). From Order taken it goes to cutting, only with an approved design
 * (rule 4). A stage finished before (after rework or a move back) is recorded as redone, so the
 * worker's count of finished pieces doesn't take it twice. `cut`: what the cutter's card said of the
 * cloth, for the stock (decision 411).
 */
export async function advancePiece(actor: ProductionActor, itemId: string, from: Stage, cut: CutterSays | null = null): Promise<AdvanceResult> {
  return onPiece<AdvanceResult>(actor, itemId, from, async (tx, row, piece) => {
    if (!canAdvance(actor, piece)) return { ok: false, reason: 'notAllowed' };
    const to = nextStage(piece);
    if (!to) return { ok: false, reason: 'notAllowed' };
    const recorded = cut && from === 'cut' && can(actor.role, 'stock') ? await askModule(tx, 'stock', (p) => p.cutterDone?.(tx, itemId, cut, actor.staffId, new Date())) : null;
    if (recorded && !recorded.ok) return { ok: false, reason: 'roll', refusal: recorded };
    if (from === 'new' && !mayCut({ fromDesign: row.designId !== null, approved: parseItemSnapshot(row.snapshot)?.kind === 'design' })) {
      return { ok: false, reason: 'unapproved' };
    }
    const worker = isWorkStage(from) ? (piece.assignees[from] ?? null) : null;
    const before = isWorkStage(from) ? await tx.orderEvent.count({ where: { itemId, kind: { in: ['stage_done', 'stage_redone'] }, stage: from } }) : 0;
    await tx.orderItem.update({ where: { id: itemId }, data: { stage: to, problem: null } });
    const now = new Date();
    const entry = await tx.orderEvent.create({
      data: { orderId: row.orderId, itemId, at: now, kind: before > 0 ? 'stage_redone' : 'stage_done', stage: from, workerId: worker, staffId: actor.staffId, data: { to } },
      select: { id: true },
    });
    if (before === 0 && isWorkStage(from)) await emit(tx, 'piece.stage_done', entry.id, now);
    await syncOrderStage(tx, actor, row.orderId);
    return { ...done(row, to), counted: before === 0 && worker !== null && worker === actor.staffId ? row.quantity : 0 };
  });
}

/** Moves the piece back a stage to put a mistake right. Not rework: nothing counts against anyone. */
export async function movePieceBack(actor: ProductionActor, itemId: string, from: Stage): Promise<ProductionResult> {
  return onPiece(actor, itemId, from, async (tx, row, piece) => {
    if (!canMoveBack(actor, piece)) return { ok: false, reason: 'notAllowed' };
    const to = previousStage(piece);
    if (!to) return { ok: false, reason: 'notAllowed' };
    await tx.orderItem.update({ where: { id: itemId }, data: { stage: to, problem: null } });
    await tx.orderEvent.create({ data: { orderId: row.orderId, itemId, kind: 'stage_back', stage: to, staffId: actor.staffId, data: { from } } });
    await syncOrderStage(tx, actor, row.orderId);
    return done(row, to);
  });
}

/**
 * The quality check sends the piece back to an earlier stage with the reason (rule 8). It
 * counts as rework against the worker of that stage (rule 5); the same workers redo it.
 */
export async function sendBackForRework(actor: ProductionActor, itemId: string, to: string, typedReason: string): Promise<ProductionResult> {
  const reason = typedReason.trim();
  if (!reason) return { ok: false, reason: 'required' };
  if (reason.length > REWORK_REASON_MAX) return { ok: false, reason: 'tooLong' };
  return onPiece(actor, itemId, 'qc', async (tx, row, piece) => {
    if (!canSendBack(actor, piece)) return { ok: false, reason: 'notAllowed' };
    const target = reworkStages(piece).find((s) => s === to);
    if (!target) return { ok: false, reason: 'invalid' };
    await tx.orderItem.update({ where: { id: itemId }, data: { stage: target, problem: null } });
    await tx.orderEvent.create({
      data: { orderId: row.orderId, itemId, kind: 'rework', stage: target, workerId: piece.assignees[target] ?? null, staffId: actor.staffId, note: reason, data: { from: 'qc' } },
    });
    await syncOrderStage(tx, actor, row.orderId);
    return done(row, target);
  });
}

async function setAssignee(tx: TenantDb, row: Locked, actor: ProductionActor, stage: WorkStage, workerId: string | null): Promise<boolean> {
  if ((assigneesOf(row)[stage] ?? null) === workerId) return false;
  await tx.orderItem.update({ where: { id: row.id }, data: { [COLUMN[stage]]: workerId } });
  await tx.orderEvent.create({ data: { orderId: row.orderId, itemId: row.id, kind: 'assigned', stage, workerId, staffId: actor.staffId } });
  return true;
}

/**
 * Someone left the team, or does another job now (decision 355): the stages waiting for them, where
 * their pieces are now or still have to come, go back to whoever has that role. A stage they
 * finished keeps their name. Returns the pieces at their stage now, for the page to say. The person's
 * row is already changed in this transaction, so nobody gives them a piece meanwhile.
 */
export async function releaseStages(tx: TenantDb, person: { id: string; role: Role; active: boolean }, actorId: string): Promise<number> {
  let now = 0;
  for (const stage of WORK_STAGES) {
    if (person.active && worksStage(person.role, stage)) continue;
    const items = await tx.orderItem.findMany({
      where: { [COLUMN[stage]]: person.id, stage: { in: STAGES.slice(0, STAGES.indexOf(stage) + 1) }, order: { cancelledAt: null } },
      select: { id: true, orderId: true, stage: true, quantity: true },
    });
    if (!items.length) continue;
    await tx.orderItem.updateMany({ where: { id: { in: items.map((i) => i.id) } }, data: { [COLUMN[stage]]: null } });
    await tx.orderEvent.createMany({ data: items.map((i) => ({ orderId: i.orderId, itemId: i.id, kind: 'assigned' as const, stage, staffId: actorId })) });
    now += items.filter((i) => i.stage === stage).reduce((sum, i) => sum + i.quantity, 0);
  }
  return now;
}

/** The person who can be given the stage: active, of its role. Their row is held, so they don't leave the team meanwhile. */
async function workerFor(tx: TenantDb, workerId: string, stage: WorkStage): Promise<StaffName | null> {
  if (!isUuid(workerId)) return null;
  await tx.$queryRaw`SELECT id FROM staff WHERE id = ${workerId}::uuid FOR SHARE`;
  const worker = await tx.staff.findUnique({ where: { id: workerId }, select: { id: true, nameAr: true, nameEn: true, role: true, active: true } });
  return worker && worker.active && worksStage(worker.role, stage) ? { id: worker.id, nameAr: worker.nameAr, nameEn: worker.nameEn } : null;
}

/**
 * Takes the piece waiting at its stage: a worker for themselves, or those who assign work for the
 * worker whose screen they have open.
 */
export async function takePiece(actor: ProductionActor, itemId: string, from: Stage, workerId: string): Promise<ProductionResult> {
  return onPiece(actor, itemId, from, async (tx, row, piece) => {
    if (!isWorkStage(from) || piece.assignees[from]) return { ok: false, reason: 'moved' };
    const allowed = workerId === actor.staffId ? canTake(actor, piece) : canAssign(actor.role);
    if (!allowed) return { ok: false, reason: 'notAllowed' };
    const worker = await workerFor(tx, workerId, from);
    if (!worker) return { ok: false, reason: 'invalid' };
    await setAssignee(tx, row, actor, from, workerId);
    return { ...done(row, from), worker };
  });
}

/**
 * Chooses who works the piece's stages ("assign work"): the current stage and those ahead. A
 * stage left empty waits for anyone of its role. Only the stages given change.
 */
export async function assignStages(actor: ProductionActor, itemId: string, choices: Partial<Record<WorkStage, string | null>>): Promise<ProductionResult> {
  if (!canAssign(actor.role)) return { ok: false, reason: 'notAllowed' };
  if (!isUuid(itemId)) return { ok: false, reason: 'notFound' };
  return withTenant(actor.tenantId, async (tx) => {
    const row = await lockedPiece(tx, itemId);
    if (!row) return { ok: false, reason: 'notFound' };
    const piece = pieceOf(row);
    if (piece.cancelled) return { ok: false, reason: 'notAllowed' };
    const open = assignableStages(piece);
    const given = WORK_STAGES.filter((s) => choices[s] !== undefined);
    if (given.some((s) => !open.includes(s))) return { ok: false, reason: 'moved' };
    const people = new Map<string, StaffName>();
    for (const stage of given) {
      const id = choices[stage] ?? null;
      if (id === null) continue;
      const worker = await workerFor(tx, id, stage);
      // Someone already on the stage stays, even after leaving the role (the board shows them).
      if (worker) people.set(id, worker);
      else if ((piece.assignees[stage] ?? null) !== id) return { ok: false, reason: 'invalid' };
    }
    for (const stage of given) await setAssignee(tx, row, actor, stage, choices[stage] ?? null);
    const only = given.length === 1 ? (choices[given[0] as WorkStage] ?? null) : undefined;
    return { ...done(row, row.stage), ...(only === undefined ? {} : { worker: only === null ? null : (people.get(only) ?? null) }) };
  });
}

/** Reports a problem with the piece at its stage; it shows on the board and the order until the piece moves on. */
export async function reportProblem(actor: ProductionActor, itemId: string, from: Stage, typedNote: string): Promise<ProductionResult> {
  const note = typedNote.trim().replace(/\s+/g, ' ');
  if (!note) return { ok: false, reason: 'required' };
  if (note.length > PROBLEM_NOTE_MAX) return { ok: false, reason: 'tooLong' };
  return onPiece(actor, itemId, from, async (tx, row, piece) => {
    if (!canReportProblem(actor, piece)) return { ok: false, reason: 'notAllowed' };
    await tx.orderItem.update({ where: { id: itemId }, data: { problem: note } });
    await tx.orderEvent.create({ data: { orderId: row.orderId, itemId, kind: 'problem', stage: from, staffId: actor.staffId, note } });
    return done(row, from);
  });
}
