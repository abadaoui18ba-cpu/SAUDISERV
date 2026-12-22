/**
 * What an order's piece is, frozen when the order is taken (brief section 5: each item is a
 * design snapshot × quantity): the approved design with its price, or the garment and its
 * add-ons, and the measurements the workshop cuts from. Later changes to the design and the
 * prices don't touch it. Neither does a person measured again, until the shop says so for this
 * order (decision 354).
 */
import { parseSpec, type DesignPrice, type DesignSpec } from './catalog';
import { changedMeasures, MEASURES, SOURCES, type Measure, type Measurements, type Source } from './measurements';
import type { GarmentKind, Stage } from './order';

export interface FrozenMeasurements {
  setId: string;
  /** ISO time */
  takenAt: string;
  source: Source;
  /** Millimetres */
  mm: Measurements;
  /** What the order was taken with, once the shop has changed them on it, and when it did (ISO time) */
  was?: { mm: Measurements; at: string };
  /** The person's newer set that the shop chose not to use for this piece */
  kept?: string;
}

export interface FrozenGarment {
  code: string;
  kind: GarmentKind;
  nameAr: string;
  nameEn: string | null;
}

export interface FrozenAddOn {
  code: string;
  nameAr: string;
  nameEn: string | null;
  /** Halalas, VAT included */
  price: number;
  needsEmbroidery: boolean;
}

export type ItemSnapshot =
  | {
      kind: 'design';
      garment: FrozenGarment;
      design: { id: string; number: number; version: number; approvedAt: string };
      spec: DesignSpec;
      /** The price lines the customer approved */
      price: DesignPrice;
      measurements: FrozenMeasurements | null;
    }
  | {
      kind: 'garment';
      garment: FrozenGarment;
      /** The garment's price when ordered */
      basePrice: number;
      addOns: FrozenAddOn[];
      measurements: FrozenMeasurements | null;
    };

const GARMENT_KINDS: readonly string[] = ['thobe', 'kid_thobe', 'alteration', 'other'];

const isRecord = (v: unknown): v is Record<string, unknown> => !!v && typeof v === 'object' && !Array.isArray(v);
const isString = (v: unknown): v is string => typeof v === 'string';
const isInt = (v: unknown): v is number => typeof v === 'number' && Number.isInteger(v);

function garmentOf(v: unknown): FrozenGarment | null {
  if (!isRecord(v) || !isString(v.code) || !isString(v.nameAr) || !GARMENT_KINDS.includes(v.kind as string)) return null;
  return { code: v.code, kind: v.kind as GarmentKind, nameAr: v.nameAr, nameEn: isString(v.nameEn) ? v.nameEn : null };
}

function mmOf(v: unknown): Measurements | null {
  if (!isRecord(v) || !MEASURES.every((m) => isInt(v[m]))) return null;
  return Object.fromEntries(MEASURES.map((m) => [m, v[m]])) as Measurements;
}

function measurementsOf(v: unknown): FrozenMeasurements | null {
  if (!isRecord(v) || !isString(v.setId) || !isString(v.takenAt) || !(SOURCES as readonly unknown[]).includes(v.source)) return null;
  const mm = mmOf(v.mm);
  if (!mm) return null;
  const before = isRecord(v.was) && isString(v.was.at) ? mmOf(v.was.mm) : null;
  return {
    setId: v.setId,
    takenAt: v.takenAt,
    source: v.source as Source,
    mm,
    ...(before && isRecord(v.was) ? { was: { mm: before, at: v.was.at as string } } : {}),
    ...(isString(v.kept) ? { kept: v.kept } : {}),
  };
}

function priceOf(v: unknown): DesignPrice | null {
  return isRecord(v) && Array.isArray(v.lines) && isInt(v.total) ? (v as unknown as DesignPrice) : null;
}

/** A stored snapshot, checked; null when it isn't one. */
export function parseItemSnapshot(value: unknown): ItemSnapshot | null {
  if (!isRecord(value)) return null;
  const garment = garmentOf(value.garment);
  if (!garment) return null;
  const measurements = value.measurements === null || value.measurements === undefined ? null : measurementsOf(value.measurements);
  if (value.measurements && !measurements) return null;

  if (value.kind === 'design') {
    const d = value.design;
    const spec = parseSpec(value.spec);
    const price = priceOf(value.price);
    if (!isRecord(d) || !isString(d.id) || !isInt(d.number) || !isInt(d.version) || !isString(d.approvedAt) || !spec || !price) return null;
    return { kind: 'design', garment, design: { id: d.id, number: d.number, version: d.version, approvedAt: d.approvedAt }, spec, price, measurements };
  }
  if (value.kind === 'garment') {
    if (!isInt(value.basePrice) || !Array.isArray(value.addOns)) return null;
    const addOns: FrozenAddOn[] = [];
    for (const a of value.addOns) {
      if (!isRecord(a) || !isString(a.code) || !isString(a.nameAr) || !isInt(a.price) || typeof a.needsEmbroidery !== 'boolean') return null;
      addOns.push({ code: a.code, nameAr: a.nameAr, nameEn: isString(a.nameEn) ? a.nameEn : null, price: a.price, needsEmbroidery: a.needsEmbroidery });
    }
    return { kind: 'garment', garment, basePrice: value.basePrice, addOns, measurements };
  }
  return null;
}

// ---------------------------------------------------------------------------
// Measured again after the order was taken (decision 354)

/** A person's latest measurements, as the rules below need them. */
export interface LatestSet {
  id: string;
  takenAt: Date;
  source: Source;
  mm: Measurements;
}

export interface MeasureChange {
  measure: Measure;
  /** Millimetres */
  from: number;
  to: number;
}

/** The person was measured again since, with other values than the piece is made from. */
export interface NewerMeasurements {
  setId: string;
  takenAt: Date;
  changes: MeasureChange[];
  /** The workshop has the piece: it is asked before anything changes */
  started: boolean;
}

export function measureChanges(from: Measurements, to: Measurements): MeasureChange[] {
  return changedMeasures(from, to).map((measure) => ({ measure, from: from[measure], to: to[measure] }));
}

/**
 * Whether a piece still in work is made from measurements that were corrected since. Estimates
 * don't replace real ones, a piece that is ready is past it, and a set the shop chose not to use
 * for this piece isn't asked about again.
 */
export function newerMeasurements(frozen: FrozenMeasurements | null, latest: LatestSet | null, stage: Stage): NewerMeasurements | null {
  if (!frozen || !latest || stage === 'ready' || stage === 'done') return null;
  if (latest.source === 'estimate' || latest.id === frozen.setId || latest.id === frozen.kept) return null;
  if (latest.takenAt.getTime() <= Date.parse(frozen.takenAt)) return null;
  const changes = measureChanges(frozen.mm, latest.mm);
  return changes.length ? { setId: latest.id, takenAt: latest.takenAt, changes, started: stage !== 'new' } : null;
}

/**
 * The piece's measurements once the shop has answered: made from the newer set, with what the order
 * was taken with kept beside it (the workshop may hold a sheet printed before), or as they were.
 */
export function answeredMeasurements(frozen: FrozenMeasurements, latest: LatestSet, use: boolean, now: Date): FrozenMeasurements {
  if (!use) return { ...frozen, kept: latest.id };
  return { setId: latest.id, takenAt: latest.takenAt.toISOString(), source: latest.source, mm: latest.mm, was: { mm: frozen.was?.mm ?? frozen.mm, at: now.toISOString() } };
}
