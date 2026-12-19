/**
 * What an order's piece is, frozen when the order is taken (brief section 5: each item is a
 * design snapshot × quantity): the approved design with its price, or the garment and its
 * add-ons, and the measurements the workshop cuts from. Later changes to the design, the
 * prices or the measurements don't touch it.
 */
import { parseSpec, type DesignPrice, type DesignSpec } from './catalog';
import { MEASURES, SOURCES, type Measurements, type Source } from './measurements';
import type { GarmentKind } from './order';

export interface FrozenMeasurements {
  setId: string;
  /** ISO time */
  takenAt: string;
  source: Source;
  /** Millimetres */
  mm: Measurements;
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

function measurementsOf(v: unknown): FrozenMeasurements | null {
  if (!isRecord(v) || !isString(v.setId) || !isString(v.takenAt) || !(SOURCES as readonly unknown[]).includes(v.source) || !isRecord(v.mm)) return null;
  const mm = v.mm;
  if (!MEASURES.every((m) => isInt(mm[m]))) return null;
  return { setId: v.setId, takenAt: v.takenAt, source: v.source as Source, mm: Object.fromEntries(MEASURES.map((m) => [m, mm[m]])) as Measurements };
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
