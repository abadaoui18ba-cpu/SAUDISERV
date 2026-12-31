import 'server-only';
import { randomInt } from 'node:crypto';
import { Prisma } from '@/generated/prisma/client';
import { addDays, addWorkDays, isDay, riyadhDay, riyadhMoment, riyadhTime, weekdayOf, type Day } from '@/domain/calendar';
import { parseSpec, type DesignPrice, type DesignSpec, type Garment } from '@/domain/catalog';
import { mobileTail, type Channel, type Relation } from '@/domain/customer';
import { MEASURES, type Freshness, type Measurements, type Source } from '@/domain/measurements';
import {
  canCancel,
  CANCEL_REASON_MAX,
  checkDeposit,
  checkFitting,
  checkPromisedDay,
  DEFAULT_FITTING_TIME,
  DELIVERY_NOTE_MAX,
  designNeedsEmbroidery,
  fittingDayFor,
  isPaymentMethod,
  itemPrice,
  needsNote,
  NOTE_MAX,
  orderedDirectly,
  orderNumber,
  orderState,
  orderType,
  pickupCode,
  parseOrderNumber,
  QUANTITY_MAX,
  stagesFor,
  type GarmentKind,
  type OrderFilter,
  type OrderSort,
  type OrderSource,
  type OrderState,
  type OrderType,
  type PaymentMethod,
  type Stage,
  type Workload,
} from '@/domain/order';
import { orderLinkExpiry, type InvoiceGap, type InvoiceKind } from '@/domain/invoice';
import { isDelay } from '@/domain/messages';
import { opensModule } from '@/domain/modules';
import { discountOf, offerCut, offerPieces, type Discount, type DiscountName, type Offer } from '@/domain/offer';
import { correctionLimit, drawerDay, isCorrectable, mayCorrect, paidOf, type PaymentKind } from '@/domain/payment';
import { parseItemSnapshot, type FrozenAddOn, type FrozenGarment, type FrozenMeasurements, type ItemSnapshot, type NewerMeasurements } from '@/domain/order-item';
import { can, canManageShop, canOpen, delivers } from '@/domain/roles';
import { parseCustomerQuery } from '@/domain/search';
import type { OrderSettings } from '@/domain/settings';
import { logAccess } from './access-log';
import { audit } from './audit';
import { nextNumber } from './counters';
import { CUSTOMER_SELECT, personOf, PROFILE_SELECT, type ApprovalSnapshot, type DesignPerson, type ProfileRow } from './designs';
import { isUuid } from './ids';
import { creditInvoiceTx, invoiceGapsOf, issueInvoiceTx, orderInvoices, type InvoiceSummary, type IssueResult } from './invoices';
import { lockOrder } from './locks';
import { fittingReminder, orderMessage, orderMessagesOf, refreshOrderMessages, shopSendsByHand, stopOrderMessages, type MessageRowView } from './messages';
import { emit } from './modules/events';
import { askModule, keptAbout, moduleRunning } from './modules/gate';
import type { ClothChoice, ClothField, ClothOffer, EidOrders, PieceCloth, PieceKept } from './modules/registry';
import { saveOnce, type SavedBefore, type Send } from './once';
import { receiptLinkOf, type ReceiptLinkInfo } from './receipts';
import { latestSets, newerForOrder } from './remeasured';
import { loadSettings } from './settings';
import { chargesVat } from './shops';
import { getFile } from './storage';
import { withTenant, type TenantDb } from './tenant';
import { PermissionError, type Viewer } from './permissions';

/**
 * Orders (brief section 5, rules 3 to 7 and 9): taken at the counter from an approved design,
 * or directly for other garments, alterations and rework; their price, deposit, promised date,
 * fitting and pickup code; the list with its filters; the order page with its timeline.
 *
 * The owner and the front desk take and change orders ("take orders"); the driver opens them
 * to deliver. Production is in ./production, payments and the handover in ./payments, and the
 * customer's messages in ./messages.
 */

function assertOrders(viewer: Viewer): void {
  if (!canOpen(viewer.role, 'orders')) throw new PermissionError('This role does not open orders');
}

function assertTakeOrders(viewer: Viewer): void {
  assertOrders(viewer);
  if (!can(viewer.role, 'takeOrders')) throw new PermissionError('This role does not take orders');
}

function assertFittings(viewer: Viewer): void {
  if (!canOpen(viewer.role, 'fittings')) throw new PermissionError('This role does not open fittings');
}

/** Measurements are shown to those who open customers; the driver does not need them. */
const seesMeasurements = (viewer: Viewer) => canOpen(viewer.role, 'customers');

/** A day as stored in a date column, and back. */
const dateOf = (day: Day) => new Date(`${day}T00:00:00.000Z`);
const dayOf = (date: Date): Day => date.toISOString().slice(0, 10);

const TIME = /^([01]\d|2[0-3]):[0-5]\d$/;

const measuresOf = (row: Measurements): Measurements => Object.fromEntries(MEASURES.map((m) => [m, row[m]])) as Measurements;

type LatestSet = ProfileRow['measurementSets'][number];
const frozenSet = (set: LatestSet): FrozenMeasurements => ({ setId: set.id, takenAt: set.takenAt.toISOString(), source: set.source, mm: measuresOf(set) });

/**
 * The workshop's load for the suggested date (rule 6): pieces of open orders waiting for or
 * in cutting and sewing, and the daily pieces of the active tailors.
 */
export async function loadWorkload(tx: TenantDb): Promise<Workload> {
  const queued = await tx.orderItem.aggregate({ where: { stage: { in: ['new', 'cut', 'sew'] }, order: { cancelledAt: null } }, _sum: { quantity: true } });
  const tailors = await tx.staff.aggregate({ where: { role: 'tailor', active: true }, _sum: { dailyCapacity: true } });
  return { queuedPieces: queued._sum.quantity ?? 0, tailorPiecesPerDay: tailors._sum.dailyCapacity ?? 0 };
}

export interface BranchOption {
  id: string;
  nameAr: string;
  nameEn: string | null;
}

/** Orders are taken and collected at the shop's active showrooms. */
export async function showrooms(tx: TenantDb): Promise<BranchOption[]> {
  return tx.branch.findMany({ where: { kind: 'showroom', active: true }, orderBy: [{ sortOrder: 'asc' }, { createdAt: 'asc' }], select: { id: true, nameAr: true, nameEn: true } });
}

/** The garment's names as frozen in an item, read without checking the whole snapshot. */
function frozenNames(snapshot: unknown, fallback: { nameAr: string; nameEn: string | null }): { nameAr: string; nameEn: string | null } {
  const g = (snapshot as { garment?: { nameAr?: unknown; nameEn?: unknown } } | null)?.garment;
  return typeof g?.nameAr === 'string' ? { nameAr: g.nameAr, nameEn: typeof g.nameEn === 'string' ? g.nameEn : null } : fallback;
}

/* ---------- a new order ---------- */

export interface OrderableDesign {
  id: string;
  number: number;
  version: number;
  approvedAt: Date;
  /** One piece at the approved price, halalas */
  price: number;
  garment: Garment;
  workDays: number;
  needsEmbroidery: boolean;
  spec: DesignSpec;
  /** Orders already taken from this version, not cancelled, the first one first */
  orderNumbers: number[];
}

export interface OrderableGarment {
  id: string;
  kind: 'other' | 'alteration';
  nameAr: string;
  nameEn: string | null;
  /** Halalas */
  price: number;
  workDays: number;
}

export interface OrderableAddOn {
  id: string;
  nameAr: string;
  nameEn: string | null;
  price: number;
  needsEmbroidery: boolean;
}

/** A delivered piece that can be made again at no charge. */
export interface ReworkablePiece {
  itemId: string;
  orderNumber: number;
  orderedAt: Date;
  garment: FrozenGarment;
  design: { number: number; version: number } | null;
  quantity: number;
  /** The pieces that can still be made again: those delivered, less any already ordered as rework */
  left: number;
  workDays: number;
}

/**
 * The pieces already ordered again as rework of each of these orders, cancelled orders aside.
 * An order has one line, so its rework orders' lines are what was remade of it.
 */
async function reworkedPieces(tx: TenantDb, orderIds: string[]): Promise<Map<string, number>> {
  const reworks = orderIds.length
    ? await tx.order.findMany({ where: { reworkOfId: { in: orderIds }, cancelledAt: null }, select: { reworkOfId: true, items: { select: { quantity: true } } } })
    : [];
  const pieces = new Map<string, number>();
  for (const r of reworks) {
    if (!r.reworkOfId) continue;
    pieces.set(r.reworkOfId, (pieces.get(r.reworkOfId) ?? 0) + r.items.reduce((sum, i) => sum + i.quantity, 0));
  }
  return pieces;
}

export interface NewOrderContext {
  today: Day;
  settings: OrderSettings;
  workload: Workload;
  /** Its prices include VAT (decision 350) */
  vat: boolean;
  person: DesignPerson;
  /** The customer's people, to order for another of them */
  profiles: { id: string; name: string }[];
  /** The cloths each piece may be ordered in, by its design, garment or delivered piece; none while the stock is off (decision 408) */
  cloths: Map<string, ClothOffer>;
  /** The offers that hold for this person's order now (decision 476), and the coming Eid's last day; none while the marketing section is off */
  offers: Offer[];
  eid: EidOrders | null;
  /** The person's approved designs, the latest first */
  designs: OrderableDesign[];
  /** Other garments and alterations, ordered directly */
  garments: OrderableGarment[];
  addOns: OrderableAddOn[];
  rework: ReworkablePiece[];
  branches: BranchOption[];
  /** Where the order is taken unless changed: the viewer's showroom, else the first */
  branchId: string | null;
}

/** What the counter needs to take an order for one of a customer's people; nothing is saved. */
export async function newOrderContext(viewer: Viewer, customerId: string, profileId: string | null): Promise<NewOrderContext | null> {
  assertTakeOrders(viewer);
  if (!isUuid(customerId) || (profileId !== null && !isUuid(profileId))) return null;
  const now = new Date();
  return withTenant(viewer.tenantId, async (tx) => {
    const customer = await tx.customer.findFirst({
      where: { id: customerId, deletedAt: null },
      select: { ...CUSTOMER_SELECT, profiles: { orderBy: [{ sortOrder: 'asc' }, { createdAt: 'asc' }], select: { id: true, name: true } } },
    });
    if (!customer) return null;
    const chosen = profileId ?? customer.profiles[0]?.id;
    if (!chosen) return null;
    const profile = await tx.customerProfile.findFirst({ where: { id: chosen, customerId }, select: PROFILE_SELECT });
    if (!profile) return null;

    const garmentRows = await tx.garmentType.findMany({
      orderBy: [{ sortOrder: 'asc' }, { createdAt: 'asc' }],
      select: { id: true, code: true, kind: true, nameAr: true, nameEn: true, basePrice: true, workDays: true, active: true },
    });
    const studioDays = (code: Garment) => garmentRows.find((g) => g.code === code)?.workDays ?? null;

    const designRows = await tx.design.findMany({
      where: { customerId, profileId: profile.id, status: 'approved' },
      orderBy: [{ updatedAt: 'desc' }, { id: 'desc' }],
      take: 20,
      select: { id: true, number: true, version: true, approvals: { orderBy: { version: 'desc' }, take: 1, select: { version: true, approvedAt: true, total: true, snapshot: true } } },
    });
    const ordered = designRows.length
      ? await tx.orderItem.findMany({
          where: { designId: { in: designRows.map((d) => d.id) }, order: { cancelledAt: null } },
          orderBy: { order: { number: 'asc' } },
          select: { designId: true, designVersion: true, order: { select: { number: true } } },
        })
      : [];
    const designs: OrderableDesign[] = [];
    for (const d of designRows) {
      const a = d.approvals[0];
      const snap = a?.version === d.version ? (a.snapshot as Partial<ApprovalSnapshot> | null) : null;
      const spec = parseSpec(snap?.spec);
      const garment: Garment = snap?.garment === 'kid_thobe' ? 'kid_thobe' : 'thobe';
      const workDays = studioDays(garment);
      if (!a || !spec || workDays === null) continue;
      designs.push({
        id: d.id,
        number: d.number,
        version: d.version,
        approvedAt: a.approvedAt,
        price: a.total,
        garment,
        workDays,
        needsEmbroidery: designNeedsEmbroidery(spec),
        spec,
        orderNumbers: ordered.filter((o) => o.designId === d.id && o.designVersion === d.version).map((o) => o.order.number),
      });
    }

    const garments: OrderableGarment[] = garmentRows
      .filter((g): g is typeof g & { kind: 'other' | 'alteration' } => g.active && orderedDirectly(g.kind))
      .map((g) => ({ id: g.id, kind: g.kind, nameAr: g.nameAr, nameEn: g.nameEn, price: g.basePrice, workDays: g.workDays }));
    const addOns = await tx.addOn.findMany({
      where: { active: true },
      orderBy: [{ sortOrder: 'asc' }, { createdAt: 'asc' }],
      select: { id: true, nameAr: true, nameEn: true, price: true, needsEmbroidery: true },
    });

    const delivered = await tx.orderItem.findMany({
      where: { stage: 'done', order: { customerId, profileId: profile.id, cancelledAt: null, counter: false } },
      orderBy: [{ order: { createdAt: 'desc' } }, { position: 'asc' }],
      take: 20,
      select: {
        id: true,
        quantity: true,
        snapshot: true,
        designVersion: true,
        garmentTypeId: true,
        garmentType: { select: { workDays: true } },
        design: { select: { number: true } },
        order: { select: { id: true, number: true, createdAt: true } },
      },
    });
    const reworked = await reworkedPieces(tx, [...new Set(delivered.map((i) => i.order.id))]);
    const rework: ReworkablePiece[] = [];
    for (const i of delivered) {
      const snap = parseItemSnapshot(i.snapshot);
      const left = i.quantity - (reworked.get(i.order.id) ?? 0);
      if (!snap || left < 1) continue;
      rework.push({
        itemId: i.id,
        orderNumber: i.order.number,
        orderedAt: i.order.createdAt,
        garment: snap.garment,
        design: i.design && i.designVersion !== null ? { number: i.design.number, version: i.designVersion } : null,
        quantity: i.quantity,
        left,
        workDays: i.garmentType.workDays,
      });
    }

    const lengthMm = profile.measurementSets[0]?.length ?? null;
    const toCut = [
      ...designs.map((d) => ({ key: d.id, garmentTypeId: garmentRows.find((g) => g.code === d.garment)?.id ?? '', design: d.spec, lengthMm, rework: false })),
      ...garments.map((g) => ({ key: g.id, garmentTypeId: g.id, design: null, lengthMm, rework: false })),
      ...rework.map((r) => {
        const i = delivered.find((d) => d.id === r.itemId);
        const snap = parseItemSnapshot(i?.snapshot);
        return { key: r.itemId, garmentTypeId: i?.garmentTypeId ?? '', design: snap?.kind === 'design' ? snap.spec : null, lengthMm: lengthMm ?? snap?.measurements?.mm.length ?? null, rework: true };
      }),
    ];
    const offers = await askModule(tx, 'stock', (p) => p.clothOffers?.(tx, toCut), now);

    const cuts = await askModule(tx, 'reach', (p) => p.offersFor?.(tx, { customerId, profileId: profile.id }, now), now);
    const eid = await askModule(tx, 'reach', (p) => p.eidOrders?.(tx, riyadhDay(now)), now);

    const branches = await showrooms(tx);
    const settings = (await loadSettings(tx)).orders;
    const workload = await loadWorkload(tx);
    // The form shows the person's measurements: opening it is logged like the customer's page.
    await logAccess(tx, viewer, customerId, 'customer.view', now);
    return {
      today: riyadhDay(now),
      settings,
      workload,
      vat: await chargesVat(tx),
      person: personOf(customer, profile, now),
      profiles: customer.profiles,
      cloths: new Map(toCut.flatMap((c, i) => { const offer = offers?.[i]; return offer ? [[c.key, offer] as const] : []; })),
      offers: cuts ?? [],
      eid,
      designs,
      garments,
      addOns,
      rework,
      branches,
      branchId: branches.find((b) => b.id === viewer.branchId)?.id ?? branches[0]?.id ?? null,
    };
  });
}

export type OrderSourceInput =
  | { kind: 'design'; designId: string; version: number }
  | { kind: 'garment'; garmentTypeId: string; addOnIds: string[] }
  | { kind: 'rework'; itemId: string };

export interface NewOrderInput {
  customerId: string;
  profileId: string;
  branchId: string;
  source: OrderSourceInput;
  quantity: number;
  rush: boolean;
  /** What to make or change, for the workshop */
  note: string | null;
  promisedOn: string;
  /** The total the counter showed, halalas */
  shownTotal: number;
  deposit: { amount: number; method: string } | null;
  fitting: { day: string; time: string } | null;
  delivery: { note: string | null } | null;
  /** What it is made from, where the form asked for it (decision 408) */
  cloth?: ClothChoice | null;
  /** The offer it takes, by its id; none otherwise (decision 476) */
  offer?: string | null;
}

export type NewOrderField = 'quantity' | 'note' | 'promisedOn' | 'deposit' | 'method' | 'fitting' | 'deliveryNote' | 'branch' | ClothField;
export type NewOrderProblem = 'invalid' | 'required' | 'tooLong' | 'tooMany' | 'past' | 'far' | 'tooMuch' | 'afterPromised' | 'eidClosed';

export type CreateOrderResult =
  | { ok: true; id: string; number: number }
  | { ok: false; reason: 'invalid'; problems: Partial<Record<NewOrderField, NewOrderProblem>> }
  /** The prices changed since the form was opened: the total is now this */
  | { ok: false; reason: 'priceChanged'; total: number }
  /** Made to measure, and the person's measurements are missing, estimated or out of date (rule 3) */
  | { ok: false; reason: 'measurements'; state: Freshness['state'] }
  /**
   * notApproved: the design is not approved as it was shown (a new version, or not yet);
   * notOffered: the garment or an add-on was switched off; notDelivered: only a delivered
   * piece is made again as rework
   */
  | { ok: false; reason: 'notFound' | 'notApproved' | 'notOffered' | 'notDelivered' }
  | SavedBefore<{ ok: true; id: string; number: number }>;

/** What is being ordered, resolved from the source and frozen into the item. */
interface Piece {
  source: OrderSource;
  garmentTypeId: string;
  garmentKind: GarmentKind;
  workDays: number;
  design: { id: string; number: number; version: number } | null;
  base: number;
  addOns: number[];
  needsEmbroidery: boolean;
  free: boolean;
  /** Made to measure: needs measurements that are still valid */
  measured: boolean;
  maxQuantity: number;
  reworkOfId: string | null;
  snapshot: ItemSnapshot;
}

/** An offer is for what the shop makes to measure: never for an alteration, or a piece made again at no charge. */
const takesOffers = (piece: Pick<Piece, 'measured' | 'free'>) => piece.measured && !piece.free;

type Resolved = { ok: true; piece: Piece } | Extract<CreateOrderResult, { reason: 'notFound' | 'notApproved' | 'notOffered' | 'notDelivered' }>;

const GARMENT_SELECT = { id: true, code: true, kind: true, nameAr: true, nameEn: true, workDays: true } as const satisfies Prisma.GarmentTypeSelect;
const frozenGarment = (g: { code: string; kind: GarmentKind; nameAr: string; nameEn: string | null }): FrozenGarment => ({
  code: g.code,
  kind: g.kind,
  nameAr: g.nameAr,
  nameEn: g.nameEn,
});

async function resolvePiece(tx: TenantDb, input: NewOrderInput, profile: ProfileRow): Promise<Resolved> {
  const s = input.source;
  const latest = profile.measurementSets[0] ?? null;

  if (s.kind === 'design') {
    if (!isUuid(s.designId)) return { ok: false, reason: 'notFound' };
    const d = await tx.design.findUnique({
      where: { id: s.designId },
      select: {
        id: true,
        number: true,
        status: true,
        version: true,
        customerId: true,
        profileId: true,
        approvals: { orderBy: { version: 'desc' }, take: 1, select: { version: true, approvedAt: true, total: true, snapshot: true } },
      },
    });
    if (!d || d.customerId !== input.customerId || d.profileId !== input.profileId) return { ok: false, reason: 'notFound' };
    const a = d.approvals[0];
    if (d.status !== 'approved' || d.version !== s.version || a?.version !== d.version) return { ok: false, reason: 'notApproved' };
    const snap = a.snapshot as Partial<ApprovalSnapshot> | null;
    const spec = parseSpec(snap?.spec);
    const price = snap?.price;
    if (!spec || !price || !Array.isArray(price.lines) || typeof price.total !== 'number') return { ok: false, reason: 'notFound' };
    // The garment it was priced as; kept even when switched off since, for the work days.
    const g = await tx.garmentType.findFirst({ where: { code: snap?.garment === 'kid_thobe' ? 'kid_thobe' : 'thobe' }, select: GARMENT_SELECT });
    if (!g) return { ok: false, reason: 'notFound' };
    return {
      ok: true,
      piece: {
        source: 'design',
        garmentTypeId: g.id,
        garmentKind: g.kind,
        workDays: g.workDays,
        design: { id: d.id, number: d.number, version: d.version },
        base: a.total,
        addOns: [],
        needsEmbroidery: designNeedsEmbroidery(spec),
        free: false,
        measured: true,
        maxQuantity: QUANTITY_MAX,
        reworkOfId: null,
        snapshot: {
          kind: 'design',
          garment: frozenGarment(g),
          design: { id: d.id, number: d.number, version: d.version, approvedAt: a.approvedAt.toISOString() },
          spec,
          price: price as DesignPrice,
          measurements: latest ? frozenSet(latest) : null,
        },
      },
    };
  }

  if (s.kind === 'garment') {
    if (!isUuid(s.garmentTypeId) || !Array.isArray(s.addOnIds) || !s.addOnIds.every(isUuid)) return { ok: false, reason: 'notFound' };
    const g = await tx.garmentType.findUnique({ where: { id: s.garmentTypeId }, select: { ...GARMENT_SELECT, basePrice: true, active: true } });
    if (!g) return { ok: false, reason: 'notFound' };
    if (!g.active || !orderedDirectly(g.kind)) return { ok: false, reason: 'notOffered' };
    const ids = [...new Set(s.addOnIds)];
    const addOns = ids.length
      ? await tx.addOn.findMany({
          where: { id: { in: ids } },
          orderBy: [{ sortOrder: 'asc' }, { createdAt: 'asc' }],
          select: { code: true, nameAr: true, nameEn: true, price: true, needsEmbroidery: true, active: true },
        })
      : [];
    if (addOns.length !== ids.length) return { ok: false, reason: 'notFound' };
    if (addOns.some((a) => !a.active)) return { ok: false, reason: 'notOffered' };
    const frozenAddOns: FrozenAddOn[] = addOns.map(({ active: _active, ...a }) => a);
    const measured = g.kind === 'other';
    return {
      ok: true,
      piece: {
        source: 'garment',
        garmentTypeId: g.id,
        garmentKind: g.kind,
        workDays: g.workDays,
        design: null,
        base: g.basePrice,
        addOns: addOns.map((a) => a.price),
        needsEmbroidery: addOns.some((a) => a.needsEmbroidery),
        free: false,
        measured,
        maxQuantity: QUANTITY_MAX,
        reworkOfId: null,
        snapshot: {
          kind: 'garment',
          garment: frozenGarment(g),
          basePrice: g.basePrice,
          addOns: frozenAddOns,
          // An alteration changes a garment the customer brings: it is not cut from measurements.
          measurements: measured && latest ? frozenSet(latest) : null,
        },
      },
    };
  }

  if (!isUuid(s.itemId)) return { ok: false, reason: 'notFound' };
  const it = await tx.orderItem.findUnique({
    where: { id: s.itemId },
    select: {
      quantity: true,
      stage: true,
      needsEmbroidery: true,
      garmentTypeId: true,
      designId: true,
      designVersion: true,
      snapshot: true,
      garmentType: { select: { kind: true, workDays: true } },
      design: { select: { number: true } },
      order: { select: { id: true, customerId: true, profileId: true, cancelledAt: true, counter: true } },
    },
  });
  if (!it || it.order.counter || it.order.customerId !== input.customerId || it.order.profileId !== input.profileId) return { ok: false, reason: 'notFound' };
  if (it.stage !== 'done' || it.order.cancelledAt) return { ok: false, reason: 'notDelivered' };
  const snap = parseItemSnapshot(it.snapshot);
  if (!snap) return { ok: false, reason: 'notFound' };
  // Decision 92: rework takes at most the pieces delivered, counting those already ordered again,
  // so the delivered order is locked while this one is taken.
  await lockOrder(tx, it.order.id);
  const left = it.quantity - ((await reworkedPieces(tx, [it.order.id])).get(it.order.id) ?? 0);
  // Made again from the person's latest real measurements: they may have been taken again to fix it.
  const measurements = snap.measurements && latest && latest.source !== 'estimate' ? frozenSet(latest) : snap.measurements;
  return {
    ok: true,
    piece: {
      source: 'rework',
      garmentTypeId: it.garmentTypeId,
      garmentKind: it.garmentType.kind,
      workDays: it.garmentType.workDays,
      design: it.designId && it.design && it.designVersion !== null ? { id: it.designId, number: it.design.number, version: it.designVersion } : null,
      base: 0,
      addOns: [],
      needsEmbroidery: it.needsEmbroidery,
      free: true,
      measured: false,
      maxQuantity: Math.max(0, left),
      reworkOfId: it.order.id,
      snapshot: { ...snap, measurements },
    },
  };
}

/**
 * Takes an order (rule 5): checks what is ordered, the price the counter showed, the deposit,
 * the promised date and the fitting, then creates the order with its pickup code, the deposit
 * as a payment, the fitting, and the first entries of its timeline. Sent again for want of an
 * answer, the same form gives back the order it took (`send`, decision 347).
 */
export async function createOrder(viewer: Viewer, input: NewOrderInput, send: Send | null = null): Promise<CreateOrderResult> {
  assertTakeOrders(viewer);
  if (!isUuid(input.customerId) || !isUuid(input.profileId)) return { ok: false, reason: 'notFound' };
  const now = new Date();
  const today = riyadhDay(now);

  const problems: Partial<Record<NewOrderField, NewOrderProblem>> = {};
  const quantityOk = Number.isInteger(input.quantity) && input.quantity >= 1 && input.quantity <= QUANTITY_MAX;
  if (!quantityOk) problems.quantity = 'invalid';
  const note = input.note?.trim() || null;
  if (note && note.length > NOTE_MAX) problems.note = 'tooLong';
  const promisedOk = isDay(input.promisedOn);
  if (!promisedOk) problems.promisedOn = 'invalid';
  else {
    const check = checkPromisedDay(input.promisedOn, today);
    if (check !== 'ok') problems.promisedOn = check;
  }
  if (input.deposit && !isPaymentMethod(input.deposit.method)) problems.method = 'invalid';
  if (input.fitting) {
    const { day, time } = input.fitting;
    if (!isDay(day) || !TIME.test(time)) problems.fitting = 'invalid';
    else if (promisedOk) {
      const check = checkFitting(day, time, input.promisedOn, now);
      if (check !== 'ok') problems.fitting = check;
    }
  }
  const deliveryNote = input.delivery?.note?.trim() || null;
  if (deliveryNote && deliveryNote.length > DELIVERY_NOTE_MAX) problems.deliveryNote = 'tooLong';
  if (!isUuid(input.branchId)) problems.branch = 'invalid';

  return saveOnce(viewer.tenantId, send, 'order', async (tx): Promise<CreateOrderResult> => {
    const customer = await tx.customer.findFirst({ where: { id: input.customerId, deletedAt: null }, select: CUSTOMER_SELECT });
    const profile = customer ? await tx.customerProfile.findFirst({ where: { id: input.profileId, customerId: customer.id }, select: PROFILE_SELECT }) : null;
    if (!customer || !profile) return { ok: false, reason: 'notFound' };
    if (!problems.branch && !(await tx.branch.findFirst({ where: { id: input.branchId, kind: 'showroom', active: true }, select: { id: true } }))) {
      problems.branch = 'invalid';
    }

    const resolved = await resolvePiece(tx, input, profile);
    if (!resolved.ok) return resolved;
    const piece = resolved.piece;
    if (piece.measured) {
      // Rule 3: nothing is cut from missing, estimated or out-of-date measurements.
      const state = personOf(customer, profile, now).freshness.state;
      if (state !== 'valid') return { ok: false, reason: 'measurements', state };
    }
    if (quantityOk && input.quantity > piece.maxQuantity) problems.quantity = 'tooMany';
    if (!note && needsNote(piece.source, piece.garmentKind)) problems.note = 'required';

    const settings = (await loadSettings(tx)).orders;
    const plain = itemPrice({ base: piece.base, addOns: piece.addOns, quantity: input.quantity, rush: input.rush, rushPercent: settings.rushPercent, free: piece.free });
    // The offer it takes, if it still holds: worked out here again, so the total says when it doesn't.
    const holding = input.offer && takesOffers(piece) && quantityOk ? await askModule(tx, 'reach', (p) => p.offersFor?.(tx, { customerId: customer.id, profileId: profile.id }, now, true), now) : null;
    const offer = holding?.find((o) => o.id === input.offer) ?? null;
    const cut = offer ? offerCut(offer, plain.unit, input.quantity) : 0;
    const price = { unit: plain.unit, total: plain.total - cut };
    if (!problems.quantity && price.total !== input.shownTotal) return { ok: false, reason: 'priceChanged', total: price.total };
    if (input.deposit && !problems.quantity) {
      const check = checkDeposit(input.deposit.amount, price.total);
      if (check !== 'ok') problems.deposit = check === 'amount' ? 'invalid' : 'tooMuch';
    }
    // After the last day for Eid, only the owner promises a day before it (decision 473).
    if (promisedOk && !problems.promisedOn && viewer.role !== 'owner') {
      const eid = await askModule(tx, 'reach', (p) => p.eidOrders?.(tx, today), now);
      if (eid && today > eid.lastDay && input.promisedOn < eid.eid) problems.promisedOn = 'eidClosed';
    }
    // The stock's part: a cloth left out is said beside it, and nothing else of it can keep an order from being taken (decision 410).
    const { snapshot } = piece;
    const toCut = { garmentTypeId: piece.garmentTypeId, design: snapshot.kind === 'design' ? snapshot.spec : null, lengthMm: snapshot.measurements?.mm.length ?? null, rework: piece.source === 'rework' };
    const { cloth: choice } = input;
    const cloth = choice ? await askModule(tx, 'stock', (p) => p.readCloth?.(tx, toCut, choice), now) : null;
    if (cloth && !cloth.ok) Object.assign(problems, cloth.problems);
    if (Object.keys(problems).length) return { ok: false, reason: 'invalid', problems };

    const number = await nextNumber(tx, 'order');
    const type: OrderType = orderType(piece.source, piece.garmentKind, input.quantity);
    const order = await tx.order.create({
      data: {
        number,
        customerId: customer.id,
        profileId: profile.id,
        branchId: input.branchId,
        type,
        rush: input.rush,
        promisedOn: dateOf(input.promisedOn),
        total: price.total,
        pickupCode: pickupCode(randomInt),
        delivery: !!input.delivery,
        deliveryNote: input.delivery ? deliveryNote : null,
        reworkOfId: piece.reworkOfId,
        createdById: viewer.staffId,
        createdAt: now,
      },
      select: { id: true },
    });
    const item = await tx.orderItem.create({
      data: {
        orderId: order.id,
        position: 1,
        garmentTypeId: piece.garmentTypeId,
        designId: piece.design?.id ?? null,
        designVersion: piece.design?.version ?? null,
        quantity: input.quantity,
        unitPrice: price.unit,
        discount: cut,
        discountName: offer && cut > 0 ? ({ ar: offer.nameAr, en: offer.nameEn } satisfies DiscountName) : Prisma.DbNull,
        total: price.total,
        needsEmbroidery: piece.needsEmbroidery,
        note,
        snapshot: piece.snapshot as unknown as Prisma.InputJsonValue,
      },
      select: { id: true },
    });
    await tx.orderEvent.create({
      data: {
        orderId: order.id,
        itemId: item.id,
        at: now,
        kind: piece.source === 'design' ? 'created_from_design' : 'created',
        staffId: viewer.staffId,
        data: piece.source === 'design' && piece.design ? { design: piece.design.number, version: piece.design.version } : Prisma.DbNull,
      },
    });
    if (cloth?.ok) await askModule(tx, 'stock', () => cloth.keep(item.id), now);
    if (offer && cut > 0) await askModule(tx, 'reach', (p) => p.tookOffer?.(tx, { offerId: offer.id, orderId: order.id, pieces: offerPieces(offer, input.quantity), amount: cut }, now), now);
    await emit(tx, 'order.taken', order.id, now);
    if (input.deposit) {
      const method = input.deposit.method as PaymentMethod;
      const deposit = await tx.payment.create({ data: { orderId: order.id, branchId: input.branchId, at: now, kind: 'deposit', method, amount: input.deposit.amount, staffId: viewer.staffId }, select: { id: true } });
      await emit(tx, 'payment.recorded', deposit.id, now);
      await tx.orderEvent.create({ data: { orderId: order.id, at: now, kind: 'deposit', staffId: viewer.staffId, data: { amount: input.deposit.amount, method } } });
      await audit(tx, { actorId: viewer.staffId, action: 'payment.created', entity: 'order', entityId: order.id, after: { number, kind: 'deposit', method, amount: input.deposit.amount } });
    }
    if (input.fitting) {
      const at = riyadhMoment(input.fitting.day, input.fitting.time);
      await tx.fitting.create({ data: { orderId: order.id, at } });
      await tx.orderEvent.create({ data: { orderId: order.id, at: now, kind: 'fitting_booked', staffId: viewer.staffId, data: { at: at.toISOString() } } });
    }
    await audit(tx, { actorId: viewer.staffId, action: 'order.created', entity: 'order', entityId: order.id, after: { number, type, total: price.total, quantity: input.quantity } });
    // Rule 10: the invoice is issued with the order, unless the shop has yet to give what it needs
    // (the order page then says what), or the order costs nothing.
    await issueInvoiceTx(tx, order.id, viewer.staffId, now);
    await tx.customer.update({ where: { id: customer.id }, data: { updatedAt: now } });
    // The customer's confirmation with the order's link, and the fitting's reminder (M7).
    await orderMessage(tx, viewer.tenantId, 'confirmed', order.id, { actorId: viewer.staffId, now });
    if (input.fitting) await fittingReminder(tx, viewer.tenantId, order.id, { actorId: viewer.staffId, now });
    return { ok: true, id: order.id, number };
  });
}

/* ---------- the list ---------- */

export interface OrderListItem {
  id: string;
  number: number;
  type: OrderType;
  rush: boolean;
  promisedOn: Day;
  state: OrderState;
  stage: Stage;
  /** 0 to 1, for the progress bar */
  progress: number;
  total: number;
  paid: number;
  /** Still to pay; nothing for a cancelled order */
  balance: number;
  createdAt: Date;
  delivery: boolean;
  /** Where to, while a delivery is ready to go */
  deliveryNote: string | null;
  /** Things sold at the counter, not made (decision 491) */
  counter: boolean;
  customerId: string;
  customerName: string;
  /** The shop's cash customer: nobody gave a name */
  walkIn: boolean;
  /** The person it is for, when not the customer */
  profileName: string | null;
  mobileTail: string | null;
  branchAr: string;
  branchEn: string | null;
  items: { quantity: number; nameAr: string; nameEn: string | null }[];
}

interface ListRow {
  id: string;
  number: number;
  type: OrderType;
  rush: boolean;
  promisedOn: string;
  stage: Stage;
  total: number;
  createdAt: Date;
  cancelledAt: Date | null;
  delivery: boolean;
  deliveryNote: string | null;
  counter: boolean;
  customerId: string;
  customerName: string;
  walkIn: boolean;
  mobile: string | null;
  profileName: string;
  relation: Relation;
  branchAr: string;
  branchEn: string | null;
  paid: number;
  balance: number;
  items: unknown;
}

interface ListItemJson {
  stage: Stage;
  needsEmbroidery: boolean;
  quantity: number;
  nameAr: string | null;
  nameEn: string | null;
}

const LIST_SQL = Prisma.sql`
  SELECT o.id, o.number, o.type::text AS type, o.rush, to_char(o.promised_on, 'YYYY-MM-DD') AS "promisedOn", o.stage::text AS stage, o.total,
         o.created_at AS "createdAt", o.cancelled_at AS "cancelledAt", o.delivery, o.delivery_note AS "deliveryNote", o.counter,
         c.id AS "customerId", c.name AS "customerName", c.walk_in AS "walkIn", c.mobile, p.name AS "profileName", p.relation::text AS relation,
         b.name_ar AS "branchAr", b.name_en AS "branchEn",
         pay.paid, (CASE WHEN o.cancelled_at IS NULL THEN o.total ELSE 0 END - pay.paid) AS balance,
         (SELECT json_agg(json_build_object('stage', i.stage, 'needsEmbroidery', i.needs_embroidery, 'quantity', i.quantity,
                                            'nameAr', COALESCE(i.snapshot->'garment'->>'nameAr', g.name_ar), 'nameEn', COALESCE(i.snapshot->'garment'->>'nameEn', g.name_en))
                          ORDER BY i.position)
            FROM order_items i JOIN garment_types g ON g.tenant_id = i.tenant_id AND g.id = i.garment_type_id
           WHERE i.tenant_id = o.tenant_id AND i.order_id = o.id) AS items
    FROM orders o
    JOIN customers c ON c.tenant_id = o.tenant_id AND c.id = o.customer_id
    JOIN customer_profiles p ON p.tenant_id = o.tenant_id AND p.id = o.profile_id
    JOIN branches b ON b.tenant_id = o.tenant_id AND b.id = o.branch_id
    CROSS JOIN LATERAL (SELECT COALESCE(sum(y.amount), 0)::int AS paid FROM payments y WHERE y.tenant_id = o.tenant_id AND y.order_id = o.id) pay`;

function listItem(row: ListRow, today: Day): OrderListItem {
  const raw = typeof row.items === 'string' ? (JSON.parse(row.items) as unknown) : row.items;
  const items = (Array.isArray(raw) ? raw : []) as ListItemJson[];
  const pieces = items.length ? items.map((i) => ({ stage: i.stage, needsEmbroidery: i.needsEmbroidery })) : [{ stage: row.stage, needsEmbroidery: false }];
  const seq = stagesFor(pieces.some((p) => p.needsEmbroidery));
  return {
    id: row.id,
    number: row.number,
    type: row.type,
    rush: row.rush,
    promisedOn: row.promisedOn,
    state: orderState({ cancelled: row.cancelledAt !== null, promised: row.promisedOn, items: pieces }, today),
    stage: row.stage,
    progress: Math.max(0, seq.indexOf(row.stage)) / (seq.length - 1),
    total: row.total,
    paid: row.paid,
    balance: row.balance,
    createdAt: row.createdAt,
    delivery: row.delivery,
    deliveryNote: row.delivery && row.stage === 'ready' && !row.cancelledAt ? row.deliveryNote : null,
    counter: row.counter,
    customerId: row.customerId,
    customerName: row.customerName,
    walkIn: row.walkIn,
    profileName: row.relation === 'self' ? null : row.profileName,
    mobileTail: mobileTail(row.mobile),
    branchAr: row.branchAr,
    branchEn: row.branchEn,
    items: items.map((i) => ({ quantity: i.quantity, nameAr: i.nameAr ?? '', nameEn: i.nameEn })),
  };
}

/** Which orders a filter of the list shows (rule 7 for late); cancelled ones only under All. */
function filterSql(filter: OrderFilter, today: Day): Prisma.Sql {
  switch (filter) {
    case 'open':
      return Prisma.sql`o.cancelled_at IS NULL AND o.stage <> 'done'`;
    case 'late':
      return Prisma.sql`o.cancelled_at IS NULL AND o.stage NOT IN ('ready', 'done') AND o.promised_on < ${today}::date`;
    case 'ready':
      return Prisma.sql`o.cancelled_at IS NULL AND o.stage = 'ready'`;
    case 'delivered':
      return Prisma.sql`o.cancelled_at IS NULL AND o.stage = 'done'`;
    case 'all':
      return Prisma.sql`TRUE`;
  }
}

/** The list is of what is made: what was sold at the counter is in it only for a search by its number (decision 491). */
function listedSql(typed: string): Prisma.Sql {
  const number = parseOrderNumber(typed);
  return number === null ? Prisma.sql`NOT o.counter` : Prisma.sql`(NOT o.counter OR o.number = ${number})`;
}

/** LIKE takes % and _ as patterns: typed ones are letters. */
const literal = (text: string) => text.replace(/[\\%_]/g, (ch) => `\\${ch}`);

/** The list's search: an order number (A-1049 or 1049), the customer's name, or their mobile number. */
function searchSql(typed: string): Prisma.Sql {
  const query = parseCustomerQuery(typed);
  const number = parseOrderNumber(typed);
  switch (query.kind) {
    case 'all':
      return Prisma.sql`TRUE`;
    case 'mobile':
      return Prisma.sql`c.mobile = ${query.mobile}`;
    case 'digits':
      return number !== null ? Prisma.sql`(o.number = ${number} OR c.mobile LIKE ${`%${query.digits}%`})` : Prisma.sql`c.mobile LIKE ${`%${query.digits}%`}`;
    case 'name':
      if (number !== null) return Prisma.sql`o.number = ${number}`;
      return Prisma.join(
        query.words.map((w) => Prisma.sql`c.name_key LIKE ${`%${literal(w)}%`}`),
        ' AND ',
      );
  }
}

const SORT_SQL: Record<OrderSort, Prisma.Sql> = {
  promised: Prisma.sql`o.promised_on ASC, o.number ASC`,
  newest: Prisma.sql`o.created_at DESC, o.number DESC`,
  balance: Prisma.sql`balance DESC, o.promised_on ASC, o.number ASC`,
};

async function selectOrders(tx: TenantDb, where: Prisma.Sql[], sort: OrderSort | Prisma.Sql, limit: number, today: Day): Promise<OrderListItem[]> {
  const order = typeof sort === 'string' ? SORT_SQL[sort] : sort;
  const rows = await tx.$queryRaw<ListRow[]>`${LIST_SQL} WHERE o.tenant_id = app_current_tenant() AND ${Prisma.join(where, ' AND ')} ORDER BY ${order} LIMIT ${limit}`;
  return rows.map((r) => listItem(r, today));
}

/** Open orders the dashboard counts at most: far more than a shop has at once. */
export const OPEN_ORDERS_MAX = 2000;

/** Every order not cancelled and not handed over, the earliest promised first: the dashboard counts them (rule 7 for late and at risk). */
export async function openOrders(tx: TenantDb, today: Day): Promise<OrderListItem[]> {
  return selectOrders(tx, [filterSql('open', today)], 'promised', OPEN_ORDERS_MAX, today);
}

/** Orders a list shows at most; more means searching or filtering. */
export const ORDER_LIST_LIMIT = 100;

export interface OrderListQuery {
  filter: OrderFilter;
  sort: OrderSort;
  /** The search as typed */
  q: string;
  /** One showroom's orders, or all */
  branchId: string | null;
}

export interface OrderList {
  today: Day;
  items: OrderListItem[];
  /** More orders match than the list shows */
  more: boolean;
  /** Orders per filter, for the branch chosen and without the search */
  counts: Record<OrderFilter, number>;
  branches: BranchOption[];
}

export async function listOrders(viewer: Viewer, query: OrderListQuery): Promise<OrderList> {
  assertOrders(viewer);
  const today = riyadhDay(new Date());
  return withTenant(viewer.tenantId, async (tx) => {
    const branches = await showrooms(tx);
    const branchId = query.branchId && isUuid(query.branchId) ? query.branchId : null;
    const branch = branchId ? Prisma.sql`o.branch_id = ${branchId}::uuid` : Prisma.sql`TRUE`;
    const sort = delivers(viewer.role) && query.filter === 'ready' ? Prisma.sql`o.delivery DESC, ${SORT_SQL[query.sort]}` : query.sort;
    const items = await selectOrders(tx, [branch, filterSql(query.filter, today), listedSql(query.q), searchSql(query.q)], sort, ORDER_LIST_LIMIT + 1, today);
    const [c] = await tx.$queryRaw<Record<OrderFilter, number>[]>`
      SELECT count(*) FILTER (WHERE ${filterSql('open', today)})::int AS open,
             count(*) FILTER (WHERE ${filterSql('late', today)})::int AS late,
             count(*) FILTER (WHERE ${filterSql('ready', today)})::int AS ready,
             count(*) FILTER (WHERE ${filterSql('delivered', today)})::int AS delivered,
             count(*)::int AS "all"
        FROM orders o WHERE o.tenant_id = app_current_tenant() AND NOT o.counter AND ${branch}`;
    return {
      today,
      items: items.slice(0, ORDER_LIST_LIMIT),
      more: items.length > ORDER_LIST_LIMIT,
      counts: c ?? { open: 0, late: 0, ready: 0, delivered: 0, all: 0 },
      branches,
    };
  });
}

/** Money still to pay on an order that isn't cancelled (the list's balance). */
const OWES_SQL = Prisma.sql`o.cancelled_at IS NULL AND o.total > pay.paid`;

export interface OpenBalances {
  today: Day;
  /** Delivered orders the customer still owes on first (decision 1), then the open ones by promised date */
  items: OrderListItem[];
  more: boolean;
  /** Delivered and still owed: how many, and how much */
  owed: { count: number; amount: number };
  /** Not delivered yet, with a balance due at pickup */
  due: { count: number; amount: number };
  branches: BranchOption[];
}

/**
 * Finance's open balances (the prototype's receivables, without the ageing, which is outside
 * release 1): every order with money still to pay, those already handed over first.
 */
export async function openBalances(viewer: Viewer, branchId: string | null): Promise<OpenBalances> {
  if (!canOpen(viewer.role, 'finance')) throw new PermissionError('This role does not open finance');
  const today = riyadhDay(new Date());
  return withTenant(viewer.tenantId, async (tx) => {
    const branches = await showrooms(tx);
    const id = branchId && isUuid(branchId) ? branchId : null;
    const branch = id ? Prisma.sql`o.branch_id = ${id}::uuid` : Prisma.sql`TRUE`;
    const items = await selectOrders(tx, [branch, OWES_SQL], Prisma.sql`(o.stage = 'done') DESC, o.promised_on ASC, o.number ASC`, ORDER_LIST_LIMIT + 1, today);
    const [sums] = await tx.$queryRaw<{ owedCount: number; owed: number; dueCount: number; due: number }[]>`
      SELECT count(*) FILTER (WHERE o.stage = 'done')::int AS "owedCount", COALESCE(sum(o.total - pay.paid) FILTER (WHERE o.stage = 'done'), 0)::int AS owed,
             count(*) FILTER (WHERE o.stage <> 'done')::int AS "dueCount", COALESCE(sum(o.total - pay.paid) FILTER (WHERE o.stage <> 'done'), 0)::int AS due
        FROM orders o
        CROSS JOIN LATERAL (SELECT COALESCE(sum(y.amount), 0)::int AS paid FROM payments y WHERE y.tenant_id = o.tenant_id AND y.order_id = o.id) pay
       WHERE o.tenant_id = app_current_tenant() AND ${branch} AND ${OWES_SQL}`;
    return {
      today,
      items: items.slice(0, ORDER_LIST_LIMIT),
      more: items.length > ORDER_LIST_LIMIT,
      owed: { count: sums?.owedCount ?? 0, amount: sums?.owed ?? 0 },
      due: { count: sums?.dueCount ?? 0, amount: sums?.due ?? 0 },
      branches,
    };
  });
}

export interface CustomerOrders {
  items: OrderListItem[];
  /** Still to pay on all their orders: before the pickup, and on those handed over already (decision 1) */
  due: number;
  owed: number;
}

/** A customer's orders, the latest first, for their page, and what they still have to pay. */
export async function customerOrders(viewer: Viewer, customerId: string): Promise<CustomerOrders> {
  assertOrders(viewer);
  if (!isUuid(customerId)) return { items: [], due: 0, owed: 0 };
  const today = riyadhDay(new Date());
  return withTenant(viewer.tenantId, async (tx) => {
    const items = await selectOrders(tx, [Prisma.sql`o.customer_id = ${customerId}::uuid`], 'newest', 50, today);
    const [sum] = await tx.$queryRaw<{ due: number; owed: number }[]>`
      SELECT COALESCE(sum(o.total - pay.paid) FILTER (WHERE o.stage <> 'done'), 0)::int AS due,
             COALESCE(sum(o.total - pay.paid) FILTER (WHERE o.stage = 'done'), 0)::int AS owed
        FROM orders o
        CROSS JOIN LATERAL (SELECT COALESCE(sum(y.amount), 0)::int AS paid FROM payments y WHERE y.tenant_id = o.tenant_id AND y.order_id = o.id) pay
       WHERE o.tenant_id = app_current_tenant() AND o.customer_id = ${customerId}::uuid AND ${OWES_SQL}`;
    return { items, due: sum?.due ?? 0, owed: sum?.owed ?? 0 };
  });
}

export interface DesignOrder {
  id: string;
  number: number;
  version: number;
  state: OrderState;
  promisedOn: Day;
}

/** Orders taken from a design, the latest first, for the studio. */
export async function designOrders(viewer: Viewer, designId: string): Promise<DesignOrder[]> {
  assertOrders(viewer);
  if (!isUuid(designId)) return [];
  const today = riyadhDay(new Date());
  const rows = await withTenant(viewer.tenantId, (tx) =>
    tx.orderItem.findMany({
      where: { designId },
      orderBy: { order: { number: 'desc' } },
      take: 20,
      select: {
        designVersion: true,
        order: { select: { id: true, number: true, promisedOn: true, cancelledAt: true, items: { select: { stage: true, needsEmbroidery: true } } } },
      },
    }),
  );
  return rows.map((r) => ({
    id: r.order.id,
    number: r.order.number,
    version: r.designVersion ?? 0,
    promisedOn: dayOf(r.order.promisedOn),
    state: orderState({ cancelled: r.order.cancelledAt !== null, promised: dayOf(r.order.promisedOn), items: r.order.items }, today),
  }));
}

/* ---------- one order ---------- */

export type OrderEventKind =
  | 'created'
  | 'created_from_design'
  | 'deposit'
  | 'paid'
  | 'handed_over'
  | 'promised_changed'
  | 'fitting_booked'
  | 'fitting_moved'
  | 'fitting_cancelled'
  | 'fitting_done'
  | 'delivery_changed'
  | 'cancelled'
  | 'refunded'
  | 'payment_corrected'
  | 'invoiced'
  | 'credited'
  | 'receipt_sent'
  | 'receipt_stopped'
  | 'stage_done'
  | 'stage_redone'
  | 'stage_back'
  | 'rework'
  | 'assigned'
  | 'problem'
  | 'measurements_changed';

/** Who an entry is about, by name. */
export interface NamedPerson {
  nameAr: string;
  nameEn: string | null;
}

/** An amount and how it was paid, as an entry of the timeline keeps them. */
interface EventMoney {
  amount: number | null;
  method: PaymentMethod | null;
}

/** What an entry of the timeline says, read from what was stored with it. `piece` is the item's position when the order has several. */
export type OrderEventDetail =
  | { kind: 'created' }
  | { kind: 'created_from_design'; design: number | null; version: number | null }
  | { kind: 'deposit' | 'paid' | 'refunded'; amount: number | null; method: PaymentMethod | null }
  /** to: what was really received; none when nothing was */
  | { kind: 'payment_corrected'; from: EventMoney; to: EventMoney | null; reason: string | null }
  | { kind: 'handed_over'; owed: number; delivery: boolean }
  | { kind: 'promised_changed'; from: Day | null; to: Day | null }
  | { kind: 'fitting_booked' | 'fitting_cancelled' | 'fitting_done'; at: string | null }
  | { kind: 'fitting_moved'; from: string | null; to: string | null }
  | { kind: 'delivery_changed'; delivery: boolean; note: string | null }
  | { kind: 'cancelled'; reason: string | null }
  | { kind: 'invoiced'; number: number | null; invoiceKind: InvoiceKind | null }
  | { kind: 'credited'; number: number | null; invoice: number | null }
  /** message: the customer's link sent again from the order page (M7); before it, delivered: whether the text went */
  | { kind: 'receipt_sent'; delivered: boolean; message: 'confirmed' | 'delivered' | null; byHand: boolean }
  | { kind: 'receipt_stopped' }
  | { kind: 'stage_done' | 'stage_redone'; stage: Stage | null; worker: NamedPerson | null; piece: number | null }
  | { kind: 'stage_back'; stage: Stage | null; piece: number | null }
  | { kind: 'rework' | 'problem'; stage: Stage | null; note: string | null; piece: number | null }
  | { kind: 'assigned'; stage: Stage | null; worker: NamedPerson | null; piece: number | null }
  /** takenAt: when the person was measured again; use: whether the order is made from those */
  | { kind: 'measurements_changed'; takenAt: string | null; use: boolean };

export interface OrderEventView {
  id: string;
  at: Date;
  staffNameAr: string | null;
  staffNameEn: string | null;
  detail: OrderEventDetail;
}

/** About a piece in production: its stage, the worker, and the piece's position when the order has several. */
interface EventAbout {
  stage: Stage | null;
  worker: NamedPerson | null;
  piece: number | null;
}

function eventDetail(kind: OrderEventKind, data: unknown, note: string | null, about: EventAbout): OrderEventDetail {
  const record = (v: unknown) => (v && typeof v === 'object' && !Array.isArray(v) ? v : {}) as Record<string, unknown>;
  const d = record(data);
  const num = (v: unknown) => (typeof v === 'number' && Number.isInteger(v) ? v : null);
  const str = (v: unknown) => (typeof v === 'string' ? v : null);
  const money = (v: Record<string, unknown>): EventMoney => ({ amount: num(v.amount), method: isPaymentMethod(v.method) ? v.method : null });
  switch (kind) {
    case 'created':
      return { kind };
    case 'created_from_design':
      return { kind, design: num(d.design), version: num(d.version) };
    case 'deposit':
    case 'paid':
    case 'refunded':
      return { kind, ...money(d) };
    case 'payment_corrected':
      return { kind, from: money(record(d.from)), to: d.to ? money(record(d.to)) : null, reason: note };
    case 'handed_over':
      return { kind, owed: num(d.owed) ?? 0, delivery: d.delivery === true };
    case 'promised_changed':
      return { kind, from: str(d.from), to: str(d.to) };
    case 'fitting_booked':
    case 'fitting_cancelled':
    case 'fitting_done':
      return { kind, at: str(d.at) };
    case 'fitting_moved':
      return { kind, from: str(d.from), to: str(d.to) };
    case 'delivery_changed':
      return { kind, delivery: d.delivery === true, note: str(d.note) };
    case 'cancelled':
      return { kind, reason: note };
    case 'invoiced':
      return { kind, number: num(d.number), invoiceKind: d.kind === 'simplified' || d.kind === 'standard' ? d.kind : null };
    case 'credited':
      return { kind, number: num(d.number), invoice: num(d.invoice) };
    case 'receipt_sent':
      return { kind, delivered: d.delivered !== false, message: d.message === 'confirmed' || d.message === 'delivered' ? d.message : null, byHand: d.byHand === true };
    case 'receipt_stopped':
      return { kind };
    case 'stage_done':
    case 'stage_redone':
      return { kind, stage: about.stage, worker: about.worker, piece: about.piece };
    case 'stage_back':
      return { kind, stage: about.stage, piece: about.piece };
    case 'rework':
    case 'problem':
      return { kind, stage: about.stage, note, piece: about.piece };
    case 'assigned':
      return { kind, stage: about.stage, worker: about.worker, piece: about.piece };
    case 'measurements_changed':
      return { kind, takenAt: str(d.takenAt), use: d.use === true };
  }
}

export interface ItemMeasurements {
  setId: string;
  takenAt: Date;
  source: Source;
  takenByAr: string | null;
  takenByEn: string | null;
  /** Millimetres */
  values: Measurements;
  /** What the order was taken with, when the shop has changed them on it since (decision 354), and when */
  was: { values: Measurements; at: Date } | null;
}

export interface OrderItemView {
  id: string;
  position: number;
  quantity: number;
  unitPrice: number;
  /** What an offer took off it, and the offer's name (decision 476) */
  discount: Discount | null;
  total: number;
  needsEmbroidery: boolean;
  stage: Stage;
  /** The stages this piece goes through */
  stages: Stage[];
  note: string | null;
  garment: FrozenGarment;
  /** From an approved design: its choices and the price lines the customer approved */
  design: { id: string; number: number; version: number; approvedAt: Date; spec: DesignSpec; price: DesignPrice } | null;
  /** Ordered directly: the garment's price and the add-ons, when ordered */
  basePrice: number | null;
  addOns: FrozenAddOn[];
  /** The measurements it is made from; only for those who open customers */
  measurements: ItemMeasurements | null;
  /** What the stock knows of its cloth; null while the shop hasn't switched it on, or it has nothing to say */
  cloth: PieceCloth | null;
}

export interface PaymentView {
  id: string;
  at: Date;
  kind: PaymentKind;
  method: PaymentMethod;
  /** Halalas; negative for a refund and for a correction */
  amount: number;
  staffNameAr: string;
  staffNameEn: string | null;
  /** Taken back by a correction since (decision 348) */
  corrected: boolean;
  /** On a correction, why */
  note: string | null;
  /** The viewer may correct it: the most that can have been received instead, and the day of the cash close that counted it */
  correction: { limit: number; closedOn: Day | null } | null;
}

export interface FittingView {
  id: string;
  at: Date;
  status: 'booked' | 'done' | 'cancelled';
}

export interface OrderView {
  id: string;
  number: number;
  type: OrderType;
  rush: boolean;
  promisedOn: Day;
  today: Day;
  state: OrderState;
  stage: Stage;
  progress: number;
  total: number;
  paid: number;
  balance: number;
  pickupCode: string;
  delivery: boolean;
  deliveryNote: string | null;
  createdAt: Date;
  createdByAr: string;
  createdByEn: string | null;
  cancelledAt: Date | null;
  cancelReason: string | null;
  /** Handed over to the customer */
  deliveredAt: Date | null;
  branch: BranchOption;
  /**
   * notes: the customer's preferences, for those who open customers. call: their number, for the same
   * people, and for the driver while the order is ready to be delivered.
   */
  customer: { id: string; name: string; mobile: string | null; call: string | null; channel: Channel; notes: string | null; deleted: boolean; walkIn: boolean };
  profile: { id: string; name: string; relation: Relation };
  items: OrderItemView[];
  /** The person was measured again since, and the shop hasn't said whether the order uses it (decision 354); only for those who open customers */
  newer: NewerMeasurements | null;
  payments: PaymentView[];
  /** The fitting booked, else the last one done */
  fitting: FittingView | null;
  /** The day offered for booking a fitting */
  fittingDay: Day;
  events: OrderEventView[];
  reworkOf: { number: number } | null;
  reworks: { number: number }[];
  /** Things sold at the counter (decision 491), with the numbers of the order it was sold with, of the sale it is in place of, and of the one in its own place; null for an order that is made */
  sale: { withOrder: number | null; insteadOf: number | null; soldAgain: number | null } | null;
  /** The viewer sells products, and takes them back: that section works, and it is theirs to open */
  products: boolean;
  /** What was sold with this order, and stands */
  soldWith: { number: number; total: number; items: { quantity: number; nameAr: string; nameEn: string | null }[] }[];
  /** Whether the viewer may change it (take orders) */
  canEdit: boolean;
  /** Whether the viewer takes payments, and hands orders over */
  canTakePayment: boolean;
  canHandOver: boolean;
  /** Nothing cut yet: it can still be cancelled, and what was paid given back */
  cancellable: boolean;
  /** Pieces delivered: one can be made again at no charge */
  reworkable: boolean;
  /** Its total includes VAT: the shop is registered for it, or it has an invoice (decision 350) */
  vat: boolean;
  /** Its invoices and credit notes, oldest first */
  invoices: InvoiceSummary[];
  /** What stops its invoice, when it owes one and has none (empty: it can be issued now); else null */
  invoiceGaps: InvoiceGap[] | null;
  /** The customer's latest link: the order's status, then its receipt */
  receiptLink: ReceiptLinkInfo | null;
  /** The order's messages to the customer, newest first */
  messages: MessageRowView[];
  /** The shop sends its messages itself (decision 342) */
  byHand: boolean;
}

const ORDER_SELECT = {
  id: true,
  number: true,
  type: true,
  rush: true,
  promisedOn: true,
  stage: true,
  total: true,
  pickupCode: true,
  delivery: true,
  deliveryNote: true,
  createdAt: true,
  cancelledAt: true,
  cancelReason: true,
  deliveredAt: true,
  customer: { select: { id: true, name: true, mobile: true, channel: true, notes: true, deletedAt: true, walkIn: true } },
  profile: { select: { id: true, name: true, relation: true } },
  branch: { select: { id: true, nameAr: true, nameEn: true } },
  createdBy: { select: { nameAr: true, nameEn: true } },
  reworkOf: { select: { number: true } },
  reworks: { orderBy: { number: 'asc' }, select: { number: true } },
  counter: true,
  withOrder: { select: { number: true } },
  insteadOf: { select: { number: true } },
  soldAgain: { orderBy: { number: 'desc' }, take: 1, select: { number: true } },
  soldWith: { where: { cancelledAt: null }, orderBy: { number: 'asc' }, select: { number: true, total: true, items: { orderBy: { position: 'asc' }, select: { quantity: true, snapshot: true, garmentType: { select: { nameAr: true, nameEn: true } } } } } },
  items: {
    orderBy: { position: 'asc' },
    select: {
      id: true,
      position: true,
      quantity: true,
      unitPrice: true,
      discount: true,
      discountName: true,
      total: true,
      needsEmbroidery: true,
      stage: true,
      note: true,
      snapshot: true,
      garmentType: { select: { code: true, kind: true, nameAr: true, nameEn: true } },
    },
  },
  payments: {
    orderBy: [{ at: 'asc' }, { id: 'asc' }],
    select: {
      id: true,
      at: true,
      kind: true,
      method: true,
      amount: true,
      note: true,
      staffId: true,
      staff: { select: { nameAr: true, nameEn: true } },
      correctedBy: { select: { id: true } },
      closes: { take: 1, select: { close: { select: { day: true } } } },
    },
  },
  fittings: { orderBy: [{ at: 'desc' }, { id: 'desc' }], select: { id: true, at: true, status: true } },
  events: {
    orderBy: [{ at: 'desc' }, { id: 'desc' }],
    take: 200,
    select: { id: true, at: true, kind: true, staffId: true, data: true, note: true, itemId: true, stage: true, workerId: true, worker: { select: { nameAr: true, nameEn: true } } },
  },
} as const satisfies Prisma.OrderSelect;

/** An order by its number in the shop (A-1049 or 1049), with everything its page shows. */
export async function getOrder(viewer: Viewer, typedNumber: string): Promise<OrderView | null> {
  assertOrders(viewer);
  const number = parseOrderNumber(typedNumber);
  if (number === null || number > 2_147_483_647) return null;
  const now = new Date();
  const today = riyadhDay(now);
  return withTenant(viewer.tenantId, async (tx) => {
    const o = await tx.order.findFirst({ where: { number }, select: ORDER_SELECT });
    if (!o) return null;

    const staffIds = [...new Set(o.events.map((e) => e.staffId).filter((s): s is string => !!s))];
    const staff = staffIds.length ? await tx.staff.findMany({ where: { id: { in: staffIds } }, select: { id: true, nameAr: true, nameEn: true } }) : [];
    const nameOf = (id: string | null) => staff.find((s) => s.id === id) ?? null;

    const showMeasurements = seesMeasurements(viewer);
    const snapshots = o.items.map((i) => parseItemSnapshot(i.snapshot));
    const setIds = showMeasurements ? [...new Set(snapshots.map((s) => s?.measurements?.setId).filter((s): s is string => !!s && isUuid(s)))] : [];
    const sets = setIds.length
      ? await tx.measurementSet.findMany({ where: { id: { in: setIds } }, select: { id: true, takenBy: { select: { nameAr: true, nameEn: true } } } })
      : [];

    // A driver opens the order, and nothing of the stock.
    const cloths = opensModule(viewer.role, 'stock') ? await askModule(tx, 'stock', (p) => p.clothOf?.(tx, o.items.map((i) => i.id)), now) : null;

    const items: OrderItemView[] = o.items.map((i, n) => {
      const snap = snapshots[n] ?? null;
      const m = showMeasurements ? (snap?.measurements ?? null) : null;
      const by = m ? sets.find((s) => s.id === m.setId)?.takenBy : undefined;
      return {
        id: i.id,
        position: i.position,
        quantity: i.quantity,
        unitPrice: i.unitPrice,
        discount: discountOf(i),
        total: i.total,
        needsEmbroidery: i.needsEmbroidery,
        stage: i.stage,
        stages: stagesFor(i.needsEmbroidery),
        note: i.note,
        garment: snap?.garment ?? frozenGarment(i.garmentType),
        design:
          snap?.kind === 'design'
            ? { id: snap.design.id, number: snap.design.number, version: snap.design.version, approvedAt: new Date(snap.design.approvedAt), spec: snap.spec, price: snap.price }
            : null,
        basePrice: snap?.kind === 'garment' ? snap.basePrice : null,
        addOns: snap?.kind === 'garment' ? snap.addOns : [],
        measurements: m
          ? {
              setId: m.setId,
              takenAt: new Date(m.takenAt),
              source: m.source,
              takenByAr: by?.nameAr ?? null,
              takenByEn: by?.nameEn ?? null,
              values: m.mm,
              was: m.was ? { values: m.was.mm, at: new Date(m.was.at) } : null,
            }
          : null,
        cloth: cloths?.get(i.id) ?? null,
      };
    });

    const promisedOn = dayOf(o.promisedOn);
    const pieces = o.items.map((i) => ({ stage: i.stage, needsEmbroidery: i.needsEmbroidery }));
    const paid = paidOf(o.payments);
    const seq = stagesFor(pieces.some((p) => p.needsEmbroidery));
    const fitting = o.fittings.find((f) => f.status === 'booked') ?? o.fittings.find((f) => f.status === 'done') ?? null;
    const cancelled = o.cancelledAt !== null;
    const onItsWay = o.delivery && o.stage === 'ready' && !cancelled;
    const callsCustomer = showMeasurements || (delivers(viewer.role) && onItsWay);
    const inWork = !cancelled && o.stage !== 'ready' && o.stage !== 'done';
    const newer = showMeasurements && inWork ? newerForOrder(o.items, (await latestSets(tx, [o.profile.id])).get(o.profile.id) ?? null) : null;
    const settings = (await loadSettings(tx)).orders;
    const invoices = await orderInvoices(tx, o.id);
    const invoiced = invoices.some((i) => i.type === 'invoice' && !i.creditedBy);
    const invoiceGaps = invoiced ? null : await invoiceGapsOf(tx, { branchId: o.branch.id, customerId: o.customer.id, total: o.total, cancelled, takenAt: o.createdAt });
    const vat = invoices.length > 0 || (await chargesVat(tx));
    // The page shows the customer's details and measurements: opening it is logged.
    if (!o.customer.walkIn) await logAccess(tx, viewer, o.customer.id, 'customer.view', now);

    return {
      id: o.id,
      number: o.number,
      type: o.type,
      rush: o.rush,
      promisedOn,
      today,
      state: pieces.length ? orderState({ cancelled, promised: promisedOn, items: pieces }, today) : 'notStarted',
      stage: o.stage,
      progress: Math.max(0, seq.indexOf(o.stage)) / (seq.length - 1),
      total: o.total,
      paid,
      balance: (cancelled ? 0 : o.total) - paid,
      pickupCode: o.pickupCode,
      delivery: o.delivery,
      deliveryNote: o.deliveryNote,
      createdAt: o.createdAt,
      createdByAr: o.createdBy.nameAr,
      createdByEn: o.createdBy.nameEn,
      cancelledAt: o.cancelledAt,
      cancelReason: o.cancelReason,
      deliveredAt: o.deliveredAt,
      branch: o.branch,
      customer: {
        id: o.customer.id,
        name: o.customer.name,
        mobile: o.customer.mobile,
        call: callsCustomer ? o.customer.mobile : null,
        channel: o.customer.channel,
        notes: showMeasurements ? o.customer.notes : null,
        // Nobody was deleted: the cash customer never gave a name.
        deleted: o.customer.deletedAt !== null && !o.customer.walkIn,
        walkIn: o.customer.walkIn,
      },
      profile: o.profile,
      items,
      newer,
      payments: o.payments.map((p): PaymentView => {
        const corrected = p.correctedBy !== null;
        const close = p.closes[0]?.close ?? null;
        const may =
          can(viewer.role, 'takePayment') &&
          isCorrectable({ kind: p.kind, corrected }, { cancelled }) &&
          mayCorrect({ owner: canManageShop(viewer.role), own: p.staffId === viewer.staffId }, { day: drawerDay(p.at), closed: close !== null }, drawerDay(now));
        return {
          id: p.id,
          at: p.at,
          kind: p.kind,
          method: p.method,
          amount: p.amount,
          staffNameAr: p.staff.nameAr,
          staffNameEn: p.staff.nameEn,
          corrected,
          note: p.note,
          correction: may ? { limit: correctionLimit(o.total, paid, p.amount), closedOn: close ? dayOf(close.day) : null } : null,
        };
      }),
      fitting,
      fittingDay: fittingDayFor(today, promisedOn, settings.workDays),
      events: o.events.map((e) => ({
        id: e.id,
        at: e.at,
        staffNameAr: nameOf(e.staffId)?.nameAr ?? null,
        staffNameEn: nameOf(e.staffId)?.nameEn ?? null,
        detail: eventDetail(e.kind, e.data, e.note, {
          stage: e.stage,
          // Each entry ends with who recorded it: a finished stage names its worker only when that is someone else.
          worker: e.kind === 'assigned' || e.workerId !== e.staffId ? e.worker : null,
          piece: o.items.length > 1 ? (o.items.find((i) => i.id === e.itemId)?.position ?? null) : null,
        }),
      })),
      reworkOf: o.reworkOf,
      reworks: o.reworks,
      sale: o.counter ? { withOrder: o.withOrder?.number ?? null, insteadOf: o.insteadOf?.number ?? null, soldAgain: o.soldAgain[0]?.number ?? null } : null,
      products: opensModule(viewer.role, 'retail') && (await moduleRunning(tx, 'retail', now)),
      soldWith: o.soldWith.map((s) => ({ number: s.number, total: s.total, items: s.items.map((i) => ({ quantity: i.quantity, ...frozenNames(i.snapshot, i.garmentType) })) })),
      canEdit: can(viewer.role, 'takeOrders'),
      canTakePayment: can(viewer.role, 'takePayment'),
      canHandOver: can(viewer.role, 'handOver'),
      cancellable: pieces.length > 0 && canCancel({ cancelled, items: pieces }),
      reworkable: !cancelled && !o.counter && o.items.some((i) => i.stage === 'done'),
      vat,
      invoices,
      invoiceGaps,
      receiptLink: await receiptLinkOf(tx, o.id, now),
      messages: await orderMessagesOf(tx, o.id, now),
      byHand: await shopSendsByHand(tx),
    };
  });
}

/* ---------- changes ---------- */

/** The order as a change needs it, locked; null when it isn't the shop's. */
async function lockedOrder(tx: TenantDb, id: string) {
  await lockOrder(tx, id);
  return tx.order.findUnique({
    where: { id },
    select: {
      id: true,
      number: true,
      branchId: true,
      stage: true,
      promisedOn: true,
      cancelledAt: true,
      delivery: true,
      deliveryNote: true,
      items: { select: { stage: true, needsEmbroidery: true } },
      fittings: { where: { status: 'booked' }, select: { id: true, at: true } },
    },
  });
}

type Locked = NonNullable<Awaited<ReturnType<typeof lockedOrder>>>;

/** Still at the shop and not ready: its date, fitting and delivery can change. */
const inProgress = (o: Locked) => o.cancelledAt === null && o.stage !== 'ready' && o.stage !== 'done';

export type ChangePromisedResult =
  | { ok: true }
  /** closed: cancelled, ready or delivered; fittingAfter: the booked fitting would come after it; eidClosed: only the owner moves it to before Eid now */
  | { ok: false; reason: 'notFound' | 'closed' | 'invalid' | 'past' | 'far' | 'unchanged' | 'fittingAfter' | 'eidClosed' };

/** The counter can always change the promised date (rule 6), while the order is in production. */
export async function changePromisedDate(viewer: Viewer, orderId: string, day: string): Promise<ChangePromisedResult> {
  assertTakeOrders(viewer);
  if (!isUuid(orderId)) return { ok: false, reason: 'notFound' };
  if (!isDay(day)) return { ok: false, reason: 'invalid' };
  const now = new Date(), today = riyadhDay(now);
  const check = checkPromisedDay(day, today);
  if (check !== 'ok') return { ok: false, reason: check };
  return withTenant(viewer.tenantId, async (tx): Promise<ChangePromisedResult> => {
    const o = await lockedOrder(tx, orderId);
    if (!o) return { ok: false, reason: 'notFound' };
    if (!inProgress(o)) return { ok: false, reason: 'closed' };
    const from = dayOf(o.promisedOn);
    if (from === day) return { ok: false, reason: 'unchanged' };
    const booked = o.fittings[0];
    if (booked && riyadhDay(booked.at) > day) return { ok: false, reason: 'fittingAfter' };
    // One for after Eid doesn't become one for Eid past its last day (decision 473); one already promised before it may move among those days.
    if (viewer.role !== 'owner') {
      const eid = await askModule(tx, 'reach', (p) => p.eidOrders?.(tx, today), now);
      if (eid && today > eid.lastDay && day < eid.eid && from >= eid.eid) return { ok: false, reason: 'eidClosed' };
    }
    await tx.order.update({ where: { id: o.id }, data: { promisedOn: dateOf(day) } });
    await tx.orderEvent.create({ data: { orderId: o.id, at: now, kind: 'promised_changed', staffId: viewer.staffId, data: { from, to: day } } });
    // A later date is a delay, which the customer is told about (the prototype's "Delayed"); a
    // delay message still waiting no longer says the right date. The order's link lasts past the new date.
    await stopOrderMessages(tx, o.id, ['delayed']);
    if (isDelay(from, day)) await orderMessage(tx, viewer.tenantId, 'delayed', o.id, { actorId: viewer.staffId, now });
    // So does a confirmation nobody sent yet.
    await refreshOrderMessages(tx, viewer.tenantId, o.id, { actorId: viewer.staffId, now });
    const until = orderLinkExpiry(now, day);
    await tx.orderLink.updateMany({ where: { orderId: o.id, revokedAt: null, expiresAt: { gt: now, lt: until } }, data: { expiresAt: until } });
    return { ok: true };
  });
}

export type BookFittingResult = { ok: true } | { ok: false; reason: 'notFound' | 'closed' | 'invalid' | 'past' | 'afterPromised' | 'unchanged' };

/** Books the order's fitting, or moves the one booked: on or before the promised date. */
export async function bookFitting(viewer: Viewer, orderId: string, day: string, time: string): Promise<BookFittingResult> {
  assertTakeOrders(viewer);
  if (!isUuid(orderId)) return { ok: false, reason: 'notFound' };
  if (!isDay(day) || !TIME.test(time)) return { ok: false, reason: 'invalid' };
  const now = new Date();
  return withTenant(viewer.tenantId, async (tx): Promise<BookFittingResult> => {
    const o = await lockedOrder(tx, orderId);
    if (!o) return { ok: false, reason: 'notFound' };
    if (!inProgress(o)) return { ok: false, reason: 'closed' };
    const check = checkFitting(day, time, dayOf(o.promisedOn), now);
    if (check !== 'ok') return { ok: false, reason: check };
    const at = riyadhMoment(day, time);
    const booked = o.fittings[0];
    if (booked) {
      if (booked.at.getTime() === at.getTime()) return { ok: false, reason: 'unchanged' };
      await tx.fitting.update({ where: { id: booked.id }, data: { at } });
      await tx.orderEvent.create({
        data: { orderId: o.id, at: now, kind: 'fitting_moved', staffId: viewer.staffId, data: { from: booked.at.toISOString(), to: at.toISOString() } },
      });
    } else {
      await tx.fitting.create({ data: { orderId: o.id, at } });
      await tx.orderEvent.create({ data: { orderId: o.id, at: now, kind: 'fitting_booked', staffId: viewer.staffId, data: { at: at.toISOString() } } });
    }
    await fittingReminder(tx, viewer.tenantId, o.id, { actorId: viewer.staffId, now });
    return { ok: true };
  });
}

export type FittingDoneResult = { ok: true } | { ok: false; reason: 'notFound' | 'closed' | 'noFitting' };

/** The fitting took place (done) or won't (cancelled). */
export async function closeFitting(viewer: Viewer, orderId: string, outcome: 'done' | 'cancelled'): Promise<FittingDoneResult> {
  assertTakeOrders(viewer);
  // The outcome is bound into the page's form, so a changed request could send anything.
  if (!isUuid(orderId) || (outcome !== 'done' && outcome !== 'cancelled')) return { ok: false, reason: 'notFound' };
  const now = new Date();
  return withTenant(viewer.tenantId, async (tx): Promise<FittingDoneResult> => {
    const o = await lockedOrder(tx, orderId);
    if (!o) return { ok: false, reason: 'notFound' };
    if (o.cancelledAt) return { ok: false, reason: 'closed' };
    const booked = o.fittings[0];
    if (!booked) return { ok: false, reason: 'noFitting' };
    await tx.fitting.update({ where: { id: booked.id }, data: { status: outcome } });
    await tx.orderEvent.create({
      data: { orderId: o.id, at: now, kind: outcome === 'done' ? 'fitting_done' : 'fitting_cancelled', staffId: viewer.staffId, data: { at: booked.at.toISOString() } },
    });
    await stopOrderMessages(tx, o.id, ['fitting_reminder']);
    return { ok: true };
  });
}

export type ChangeDeliveryResult = { ok: true } | { ok: false; reason: 'notFound' | 'closed' | 'tooLong' | 'unchanged' };

/** Whether the shop's driver takes the order to the customer, and where. */
export async function changeDelivery(viewer: Viewer, orderId: string, delivery: boolean, typedNote: string | null): Promise<ChangeDeliveryResult> {
  assertTakeOrders(viewer);
  if (!isUuid(orderId)) return { ok: false, reason: 'notFound' };
  const note = delivery ? typedNote?.trim() || null : null;
  if (note && note.length > DELIVERY_NOTE_MAX) return { ok: false, reason: 'tooLong' };
  const now = new Date();
  return withTenant(viewer.tenantId, async (tx): Promise<ChangeDeliveryResult> => {
    const o = await lockedOrder(tx, orderId);
    if (!o) return { ok: false, reason: 'notFound' };
    if (o.cancelledAt || o.stage === 'done') return { ok: false, reason: 'closed' };
    if (o.delivery === delivery && o.deliveryNote === note) return { ok: false, reason: 'unchanged' };
    await tx.order.update({ where: { id: o.id }, data: { delivery, deliveryNote: note } });
    await tx.orderEvent.create({ data: { orderId: o.id, at: now, kind: 'delivery_changed', staffId: viewer.staffId, data: { delivery, note } } });
    return { ok: true };
  });
}

export interface CancelOrderInput {
  reason: string;
  /** What the page showed as paid, to give back in full, and how: none when nothing was paid */
  refund: { amount: number; method: string | null } | null;
}

export type CancelOrderResult =
  /** refunded: what was given back; creditNote: the credit note issued for its invoice */
  | { ok: true; refunded: number; creditNote: number | null }
  /**
   * closed: already cancelled; started: a piece went to cutting; method: money was paid and the
   * way to give it back is missing; changed: a payment came in since the page showed the amount
   */
  | { ok: false; reason: 'notFound' | 'closed' | 'started' | 'reason' | 'method' | 'changed' }
  | SavedBefore<{ ok: true; refunded: number; creditNote: number | null }>;

/**
 * Cancels an order taken by mistake or that the customer called off, before anything is cut.
 * Whatever was paid is given back in full, in one refund of the counter's chosen method, and the
 * order's invoice is cancelled with a credit note (rule 10, decision 104). The order stays,
 * marked cancelled, with its timeline; its booked fitting is called off.
 */
export async function cancelOrder(viewer: Viewer, orderId: string, input: CancelOrderInput, send: Send | null = null): Promise<CancelOrderResult> {
  assertTakeOrders(viewer);
  if (!isUuid(orderId)) return { ok: false, reason: 'notFound' };
  const reason = input.reason.trim();
  if (!reason || reason.length > CANCEL_REASON_MAX) return { ok: false, reason: 'reason' };
  const now = new Date();
  return saveOnce(viewer.tenantId, send, `cancel:${orderId}`, async (tx): Promise<CancelOrderResult> => {
    const o = await lockedOrder(tx, orderId);
    if (!o) return { ok: false, reason: 'notFound' };
    if (o.cancelledAt) return { ok: false, reason: 'closed' };
    if (!canCancel({ cancelled: false, items: o.items })) return { ok: false, reason: 'started' };
    const sum = await tx.payment.aggregate({ where: { orderId: o.id }, _sum: { amount: true } });
    const paid = sum._sum.amount ?? 0;
    if (paid !== (input.refund?.amount ?? 0)) return { ok: false, reason: 'changed' };
    if (paid > 0) {
      const method = input.refund?.method;
      if (!isPaymentMethod(method)) return { ok: false, reason: 'method' };
      const refund = await tx.payment.create({ data: { orderId: o.id, branchId: o.branchId, at: now, kind: 'refund', method, amount: -paid, staffId: viewer.staffId }, select: { id: true } });
      await emit(tx, 'payment.recorded', refund.id, now);
      await tx.orderEvent.create({ data: { orderId: o.id, at: now, kind: 'refunded', staffId: viewer.staffId, data: { amount: paid, method } } });
      await audit(tx, { actorId: viewer.staffId, action: 'payment.refunded', entity: 'order', entityId: o.id, after: { number: o.number, kind: 'refund', method, amount: -paid } });
    }
    const credit = await creditInvoiceTx(tx, o.id, reason, viewer.staffId, now);
    await tx.order.update({ where: { id: o.id }, data: { cancelledAt: now, cancelReason: reason } });
    await tx.fitting.updateMany({ where: { orderId: o.id, status: 'booked' }, data: { status: 'cancelled' } });
    await stopOrderMessages(tx, o.id, null);
    await tx.orderEvent.create({ data: { orderId: o.id, at: now, kind: 'cancelled', staffId: viewer.staffId, note: reason } });
    await emit(tx, 'order.cancelled', o.id, now);
    await audit(tx, { actorId: viewer.staffId, action: 'order.cancelled', entity: 'order', entityId: o.id, after: { number: o.number, reason } });
    return { ok: true, refunded: Math.max(0, paid), creditNote: credit?.number ?? null };
  });
}

export type IssueInvoiceResult = { ok: true; number: number } | { ok: false; reason: Exclude<IssueResult, { ok: true }>['reason']; gaps?: InvoiceGap[] };

/**
 * Issues the invoice of an order taken before the shop had what an invoice needs (its VAT
 * number, the showroom's address, a company's address), from the order page.
 */
export async function issueOrderInvoice(viewer: Viewer, orderId: string): Promise<IssueInvoiceResult> {
  assertTakeOrders(viewer);
  if (!isUuid(orderId)) return { ok: false, reason: 'notFound' };
  const now = new Date();
  return withTenant(viewer.tenantId, async (tx): Promise<IssueInvoiceResult> => {
    await lockOrder(tx, orderId);
    const issued = await issueInvoiceTx(tx, orderId, viewer.staffId, now);
    if (issued.ok) return { ok: true, number: issued.number };
    return issued.reason === 'gaps' ? { ok: false, reason: 'gaps', gaps: issued.gaps } : { ok: false, reason: issued.reason };
  });
}

/* ---------- fittings ---------- */

export interface FittingCard {
  orderId: string;
  number: number;
  at: Date;
  /** HH:MM in Riyadh */
  time: string;
  status: 'booked' | 'done';
  customerName: string;
  profileName: string | null;
  items: { quantity: number; nameAr: string; nameEn: string | null }[];
  stage: Stage;
  branchId: string;
}

export interface WithoutFitting {
  orderId: string;
  number: number;
  customerName: string;
  profileName: string | null;
  items: { quantity: number; nameAr: string; nameEn: string | null }[];
  stage: Stage;
  promisedOn: Day;
  /** The next working day at 5 pm, if that is on or before the promised date */
  bookOn: Day | null;
  branchId: string;
}

export interface FittingsWeek {
  today: Day;
  /** Today and the six days after it */
  days: { day: Day; working: boolean; fittings: FittingCard[] }[];
  /** Booked for a day that has passed, and nobody has said whether they took place: the order is still at the shop */
  missed: FittingCard[];
  /** Orders in cutting, sewing or embroidery that have no fitting (new garments only) */
  without: WithoutFitting[];
  branches: BranchOption[];
}

const CARD_ORDER_SELECT = {
  id: true,
  number: true,
  stage: true,
  promisedOn: true,
  branchId: true,
  customer: { select: { name: true } },
  profile: { select: { name: true, relation: true } },
  items: { orderBy: { position: 'asc' }, select: { quantity: true, snapshot: true, garmentType: { select: { nameAr: true, nameEn: true } } } },
} as const satisfies Prisma.OrderSelect;

type CardOrder = Prisma.OrderGetPayload<{ select: typeof CARD_ORDER_SELECT }>;
const cardItems = (o: CardOrder) => o.items.map((i) => ({ quantity: i.quantity, ...frozenNames(i.snapshot, i.garmentType) }));

function fittingCard(f: { at: Date; status: 'booked' | 'done' | 'cancelled'; order: CardOrder }): FittingCard {
  return {
    orderId: f.order.id,
    number: f.order.number,
    at: f.at,
    time: riyadhTime(f.at),
    status: f.status === 'done' ? 'done' : 'booked',
    customerName: f.order.customer.name,
    profileName: f.order.profile.relation === 'self' ? null : f.order.profile.name,
    items: cardItems(f.order),
    stage: f.order.stage,
    branchId: f.order.branchId,
  };
}

/** A day's fittings, booked or done, the earliest first (the dashboard's "Today's fittings"). */
export async function fittingsOn(tx: TenantDb, day: Day): Promise<FittingCard[]> {
  const rows = await tx.fitting.findMany({
    where: { status: { in: ['booked', 'done'] }, at: { gte: riyadhMoment(day), lt: riyadhMoment(addDays(day, 1)) }, order: { cancelledAt: null } },
    orderBy: [{ at: 'asc' }, { id: 'asc' }],
    select: { at: true, status: true, order: { select: CARD_ORDER_SELECT } },
  });
  return rows.map(fittingCard);
}

/** The next seven days of fittings (the prototype's Fittings view), for one showroom or all. */
export async function fittingsWeek(viewer: Viewer, branchId: string | null): Promise<FittingsWeek> {
  assertFittings(viewer);
  const now = new Date();
  const today = riyadhDay(now);
  const branch = branchId && isUuid(branchId) ? { branchId } : {};
  return withTenant(viewer.tenantId, async (tx) => {
    const settings = (await loadSettings(tx)).orders;
    const rows = await tx.fitting.findMany({
      where: { status: { in: ['booked', 'done'] }, at: { gte: riyadhMoment(today), lt: riyadhMoment(addDays(today, 7)) }, order: { cancelledAt: null, ...branch } },
      orderBy: [{ at: 'asc' }, { id: 'asc' }],
      select: { at: true, status: true, order: { select: CARD_ORDER_SELECT } },
    });
    const days = Array.from({ length: 7 }, (_, n) => {
      const day = addDays(today, n);
      const fittings = rows.filter((f) => riyadhDay(f.at) === day).map(fittingCard);
      return { day, working: settings.workDays.includes(weekdayOf(day)), fittings };
    });

    const missed = await tx.fitting.findMany({
      where: { status: 'booked', at: { lt: riyadhMoment(today) }, order: { cancelledAt: null, stage: { not: 'done' }, ...branch } },
      orderBy: [{ at: 'desc' }, { id: 'desc' }],
      take: 50,
      select: { at: true, status: true, order: { select: CARD_ORDER_SELECT } },
    });

    const open = await tx.order.findMany({
      where: { cancelledAt: null, type: 'new', stage: { in: ['cut', 'sew', 'emb'] }, fittings: { none: { status: { in: ['booked', 'done'] } } }, ...branch },
      orderBy: [{ promisedOn: 'asc' }, { number: 'asc' }],
      take: 50,
      select: CARD_ORDER_SELECT,
    });
    const next = addWorkDays(today, 1, settings.workDays);
    const without = open.map((o): WithoutFitting => {
      const promisedOn = dayOf(o.promisedOn);
      return {
        orderId: o.id,
        number: o.number,
        customerName: o.customer.name,
        profileName: o.profile.relation === 'self' ? null : o.profile.name,
        items: cardItems(o),
        stage: o.stage,
        promisedOn,
        bookOn: checkFitting(next, DEFAULT_FITTING_TIME, promisedOn, now) === 'ok' ? next : null,
        branchId: o.branchId,
      };
    });
    return { today, days, missed: missed.map(fittingCard), without, branches: await showrooms(tx) };
  });
}

/* ---------- the customer's data ---------- */

/** Whether a customer, or one of their people, has orders: those are kept (M6 decides how). */
export async function hasOrders(tx: TenantDb, where: { customerId: string } | { profileId: string }): Promise<boolean> {
  return (await tx.order.count({ where })) > 0;
}

/** Picture types an approval's front view is stored as (src/server/designs.ts). */
const PICTURE_TYPES = new Set(['image/png', 'image/webp']);

/**
 * The front view the customer approved, for each piece made from a design, as a data: address
 * for the workshop sheet. Drawn to the person's measurements, so only for those who see them.
 * The demo shop's approvals have none.
 */
export async function approvedPictures(viewer: Viewer, items: readonly Pick<OrderItemView, 'id' | 'design'>[]): Promise<Map<string, string>> {
  assertOrders(viewer);
  const out = new Map<string, string>();
  const wanted = seesMeasurements(viewer) ? items.flatMap((i) => (i.design ? [{ id: i.id, designId: i.design.id, version: i.design.version }] : [])) : [];
  if (!wanted.length) return out;
  const rows = await withTenant(viewer.tenantId, (tx) =>
    tx.designApproval.findMany({ where: { OR: wanted.map((w) => ({ designId: w.designId, version: w.version })) }, select: { designId: true, version: true, imageKey: true } }),
  );
  for (const w of wanted) {
    const key = rows.find((r) => r.designId === w.designId && r.version === w.version)?.imageKey;
    const file = key ? await getFile(key) : null;
    if (!file) continue;
    if (!file.contentType || !PICTURE_TYPES.has(file.contentType)) {
      await file.body.cancel();
      continue;
    }
    const bytes = Buffer.from(await new Response(file.body).arrayBuffer());
    out.set(w.id, `data:${file.contentType};base64,${bytes.toString('base64')}`);
  }
  return out;
}

export interface OrderExport {
  number: string;
  person: string;
  type: OrderType;
  rush: boolean;
  promisedOn: Day;
  total: number;
  createdAt: string;
  cancelledAt: string | null;
  cancelReason: string | null;
  delivery: boolean;
  deliveryNote: string | null;
  /** `cloth`: what the stock wrote about it, also while it is off */
  items: { quantity: number; unitPrice: number; discount: number; discountName: unknown; total: number; stage: Stage; note: string | null; snapshot: unknown; cloth: PieceKept | null }[];
  payments: { at: string; kind: string; method: PaymentMethod; amount: number }[];
  fittings: { at: string; status: string }[];
}

/** A customer's orders, for the export of their data. */
export async function customerOrdersForExport(tx: TenantDb, customerId: string): Promise<OrderExport[]> {
  const rows = await tx.order.findMany({
    where: { customerId },
    orderBy: { number: 'asc' },
    select: {
      number: true,
      type: true,
      rush: true,
      promisedOn: true,
      total: true,
      createdAt: true,
      cancelledAt: true,
      cancelReason: true,
      delivery: true,
      deliveryNote: true,
      profile: { select: { name: true } },
      items: { orderBy: { position: 'asc' }, select: { id: true, quantity: true, unitPrice: true, discount: true, discountName: true, total: true, stage: true, note: true, snapshot: true } },
      payments: { orderBy: { at: 'asc' }, select: { at: true, kind: true, method: true, amount: true } },
      fittings: { orderBy: { at: 'asc' }, select: { at: true, status: true } },
    },
  });
  const cloths = await keptAbout(tx, rows.flatMap((o) => o.items.map((i) => i.id)));
  return rows.map((o) => ({
    number: orderNumber(o.number),
    person: o.profile.name,
    type: o.type,
    rush: o.rush,
    promisedOn: dayOf(o.promisedOn),
    total: o.total,
    createdAt: o.createdAt.toISOString(),
    cancelledAt: o.cancelledAt?.toISOString() ?? null,
    cancelReason: o.cancelReason,
    delivery: o.delivery,
    deliveryNote: o.deliveryNote,
    items: o.items.map(({ id, ...i }) => ({ ...i, cloth: cloths.get(id) ?? null })),
    payments: o.payments.map((p) => ({ ...p, at: p.at.toISOString() })),
    fittings: o.fittings.map((f) => ({ ...f, at: f.at.toISOString() })),
  }));
}
