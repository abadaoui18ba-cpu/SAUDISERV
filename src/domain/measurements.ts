/**
 * Body measurements for the thobe: the nine measures of the prototype (MK in core.js),
 * stored in whole millimetres; shown in centimetres or inches with one decimal.
 * A measurement set is never changed: every change is a new, dated set.
 */

/** In the prototype's order; the number before each label on the figure is its index + 1. */
export const MEASURES = ['length', 'shoulder', 'sleeve', 'chest', 'waist', 'hip', 'neck', 'cuff', 'hem'] as const;
export type Measure = (typeof MEASURES)[number];

/** Millimetres for each measure. */
export type Measurements = Record<Measure, number>;

export const UNITS = ['cm', 'in'] as const;
export type Unit = (typeof UNITS)[number];

export function isUnit(value: unknown): value is Unit {
  return value === 'cm' || value === 'in';
}

/** Any measure outside this is a typing mistake (1480 for 148), not a body: refused. */
export const MEASURE_LIMITS_CM = { min: 10, max: 250 } as const;

const round1 = (x: number) => Math.round(x * 10) / 10;

/** A stored value in the unit shown: 1480 mm → 148 cm or 58.3 in. */
export function fromMm(mm: number, unit: Unit): number {
  return unit === 'in' ? round1(mm / 25.4) : round1(mm / 10);
}

/** A value typed in a unit, to millimetres: 58.3 in → 1481 mm. */
export function toMm(value: number, unit: Unit): number {
  return Math.round(unit === 'in' ? value * 25.4 : value * 10);
}

/**
 * A typed measure: Latin or Arabic digits, a point or an Arabic or ordinary comma for the
 * decimal, at most one decimal place. Null when it isn't such a number.
 */
export function parseMeasure(typed: string, toLatin: (s: string) => string): number | null {
  const text = toLatin(typed).trim().replace(/[٫,،]/g, '.');
  if (!/^\d{1,4}(\.\d)?$/.test(text)) return null;
  return Number(text);
}

export type MeasureCheck = { ok: true; mm: number } | { ok: false; reason: 'format' | 'range' };

/**
 * Checks one typed measure. When it shows the same number as the previous set (in this
 * unit), the previous millimetres are kept: saving in inches doesn't move unchanged values.
 */
export function checkMeasure(typed: string, unit: Unit, previousMm: number | null, toLatin: (s: string) => string): MeasureCheck {
  const value = parseMeasure(typed, toLatin);
  if (value === null) return { ok: false, reason: 'format' };
  if (previousMm !== null && value === fromMm(previousMm, unit)) return { ok: true, mm: previousMm };
  const mm = toMm(value, unit);
  if (mm < MEASURE_LIMITS_CM.min * 10 || mm > MEASURE_LIMITS_CM.max * 10) return { ok: false, reason: 'range' };
  return { ok: true, mm };
}

/** What one tap of plus or minus moves a measure by, in the unit shown (the prototype's phone app). */
export const MEASURE_STEP = 0.5;

/**
 * A typed measure moved one step up or down: onto the next half unit, so 41.3 goes to 41.5 or
 * 41, and 41.5 to 42 or 41; never past the limits. Null when the field doesn't read as a measure,
 * so the person types it first.
 */
export function stepMeasure(typed: string, direction: 1 | -1, unit: Unit, toLatin: (s: string) => string): string | null {
  const value = parseMeasure(typed, toLatin);
  if (value === null) return null;
  const halves = value / MEASURE_STEP;
  const onGrid = Math.abs(halves - Math.round(halves)) < 1e-9;
  const next = (direction > 0 ? (onGrid ? Math.round(halves) + 1 : Math.ceil(halves)) : onGrid ? Math.round(halves) - 1 : Math.floor(halves)) * MEASURE_STEP;
  const min = fromMm(MEASURE_LIMITS_CM.min * 10, unit);
  const max = fromMm(MEASURE_LIMITS_CM.max * 10, unit);
  return String(Math.min(max, Math.max(min, next)));
}

/** The measures that differ between two sets. */
export function changedMeasures(before: Measurements, after: Measurements): Measure[] {
  return MEASURES.filter((m) => before[m] !== after[m]);
}

export type Warning = 'sleeve' | 'chestShoulder' | 'neck' | 'hem' | 'cuff' | 'waist';

/** A child's thobe is shorter than this; the adult cuff range doesn't apply to it. */
const CHILD_LENGTH_MM = 1350;

/**
 * The sanity check of the prototype (measWarn in ai.js): proportions that suggest a
 * mistyped or misread measure. They warn before cutting and never block saving. Each check
 * runs once the measures it compares are known, so a sheet warns while it is being filled.
 */
export function measurementWarnings(m: Partial<Measurements>): Warning[] {
  const { length, shoulder, sleeve, chest, waist, hip, neck, cuff, hem } = m;
  const warnings: Warning[] = [];
  if (sleeve !== undefined && length !== undefined && (sleeve / length > 0.5 || sleeve / length < 0.33)) warnings.push('sleeve');
  if (chest !== undefined && shoulder !== undefined && (chest / shoulder < 1.9 || chest / shoulder > 2.9)) warnings.push('chestShoulder');
  if (neck !== undefined && chest !== undefined && (neck / chest < 0.28 || neck / chest > 0.48)) warnings.push('neck');
  if (hem !== undefined && hip !== undefined && hem < hip / 2 - 10) warnings.push('hem');
  // The adult range, once the length says it isn't a child's thobe.
  if (cuff !== undefined && length !== undefined && length >= CHILD_LENGTH_MM && (cuff < 180 || cuff > 340)) warnings.push('cuff');
  if (waist !== undefined && chest !== undefined && waist > chest + 300) warnings.push('waist');
  return warnings;
}

/** How a set was taken. A quick check re-measures three values and keeps the others. */
export const SOURCES = ['body', 'sample', 'quick', 'estimate'] as const;
export type Source = (typeof SOURCES)[number];

/** Sources the full form offers; the quick check has its own form. */
export const FORM_SOURCES = ['body', 'sample', 'estimate'] as const satisfies readonly Source[];

export function isFormSource(value: unknown): value is (typeof FORM_SOURCES)[number] {
  return typeof value === 'string' && (FORM_SOURCES as readonly string[]).includes(value);
}

/** Under this age, by birth year, a profile is a child's. */
export const CHILD_UNDER_YEARS = 18;

/** Days a set stays valid (brief rule 3). */
export const VALID_DAYS = { adult: 365, child: 180 } as const;

const DAY_MS = 24 * 60 * 60 * 1000;

export function isChild(birthYear: number | null, now: Date, yearOf: (d: Date) => number): boolean {
  return birthYear !== null && yearOf(now) - birthYear < CHILD_UNDER_YEARS;
}

export type Freshness =
  | { state: 'none' }
  /** estimated, not measured on the person: an order can't be made from it */
  | { state: 'estimated' }
  | { state: 'stale'; validDays: number }
  | { state: 'valid'; validDays: number };

/**
 * Out of date after 365 days for adults and 180 for children, or when estimated
 * (dzStale in studio.js). An out-of-date set needs a quick check before an order is made.
 */
export function freshness(latest: { takenAt: Date; source: Source } | null, child: boolean, now: Date): Freshness {
  if (!latest) return { state: 'none' };
  if (latest.source === 'estimate') return { state: 'estimated' };
  const validDays = child ? VALID_DAYS.child : VALID_DAYS.adult;
  return now.getTime() - latest.takenAt.getTime() > validDays * DAY_MS ? { state: 'stale', validDays } : { state: 'valid', validDays };
}

/** The three measures a quick check takes again, in centimetres (the prototype's qc form). */
export const QUICK_CHECK = { measures: ['length', 'chest', 'sleeve'] as const, minCm: 20, maxCm: 220, bigChangeMm: 30 };

export type QuickCheckResult =
  | { ok: true; measurements: Measurements; bigChange: boolean }
  | { ok: false; errors: Partial<Record<(typeof QUICK_CHECK.measures)[number], 'format' | 'range'>> };

/**
 * The quick check: the three typed values (cm) replace those of the latest set, the others
 * stay. A change of more than 3 cm suggests measuring everything again.
 */
export function quickCheck(
  latest: Measurements,
  typed: Record<(typeof QUICK_CHECK.measures)[number], string>,
  toLatin: (s: string) => string,
): QuickCheckResult {
  const next = { ...latest };
  const errors: Partial<Record<(typeof QUICK_CHECK.measures)[number], 'format' | 'range'>> = {};
  let bigChange = false;
  for (const measure of QUICK_CHECK.measures) {
    const value = parseMeasure(typed[measure], toLatin);
    if (value === null) {
      errors[measure] = 'format';
      continue;
    }
    if (value < QUICK_CHECK.minCm || value > QUICK_CHECK.maxCm) {
      errors[measure] = 'range';
      continue;
    }
    const mm = value === fromMm(latest[measure], 'cm') ? latest[measure] : toMm(value, 'cm');
    if (Math.abs(mm - latest[measure]) > QUICK_CHECK.bigChangeMm) bigChange = true;
    next[measure] = mm;
  }
  return Object.keys(errors).length ? { ok: false, errors } : { ok: true, measurements: next, bigChange };
}
