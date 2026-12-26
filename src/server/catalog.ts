import 'server-only';
import { randomBytes } from 'node:crypto';
import {
  emptyLists,
  parsePrice,
  PRICED_KEYS,
  PRICE_MAX,
  SWITCHABLE_KEYS,
  type CatalogList,
  type ShopCatalog,
} from '@/domain/catalog';
import { COUNTER_GARMENT } from '@/domain/order';
import { toLatinDigits } from '@/domain/phone';
import { can, canOpen } from '@/domain/roles';
import { audit } from './audit';
import { isUuid } from './ids';
import { saveOnce, type SavedBefore, type Send } from './once';
import { withTenant, type TenantDb } from './tenant';
import { assertCanManageShop, PermissionError, type Viewer } from './permissions';

/**
 * The shop's catalog for the design studio (brief rule 4 and section 5: "each shop can edit
 * prices and switch options off"). The choices themselves are product data in
 * src/domain/catalog.ts; a shop keeps only its extra charges and what it doesn't offer, one
 * row per choice it changed. The thobe's and the boy's thobe's prices are their garment types.
 */

/** The garment types the studio prices, by code. */
export const STUDIO_GARMENTS = ['thobe', 'kid_thobe'] as const;
export type StudioGarment = (typeof STUDIO_GARMENTS)[number];

const PRICED = new Set(PRICED_KEYS);
const SWITCHABLE = new Set(SWITCHABLE_KEYS);

/** The catalog as the studio and the link page price a design, inside a shop's transaction. */
export async function loadCatalog(tx: TenantDb): Promise<ShopCatalog> {
  const garments = await tx.garmentType.findMany({
    where: { code: { in: [...STUDIO_GARMENTS] }, active: true },
    select: { code: true, basePrice: true },
  });
  const choices = await tx.catalogChoice.findMany({ select: { key: true, price: true, offered: true } });
  const shop = await tx.tenant.findFirst({ select: { vatNumber: true } });
  const prices: Record<string, number> = {};
  const off: string[] = [];
  for (const c of choices) {
    // A key the product no longer has is ignored rather than trusted.
    if (!SWITCHABLE.has(c.key)) continue;
    if (c.price > 0 && PRICED.has(c.key)) prices[c.key] = c.price;
    if (!c.offered) off.push(c.key);
  }
  return {
    vat: !!shop?.vatNumber,
    thobe: garments.find((g) => g.code === 'thobe')?.basePrice ?? null,
    kidThobe: garments.find((g) => g.code === 'kid_thobe')?.basePrice ?? null,
    prices,
    off,
  };
}

function assertEditPrices(viewer: Viewer): void {
  assertCanManageShop(viewer);
  if (!can(viewer.role, 'editPrices')) throw new PermissionError('This role does not edit prices');
}

/** For the studio: who designs (the owner and the front desk) reads the catalog. */
export async function getShopCatalog(viewer: Viewer): Promise<ShopCatalog> {
  if (!canOpen(viewer.role, 'studio')) throw new PermissionError('This role does not open the studio');
  return withTenant(viewer.tenantId, loadCatalog);
}

/* ---------- settings ---------- */

export interface StudioGarmentRow {
  code: StudioGarment;
  /** Halalas; null until set */
  price: number | null;
  workDays: number | null;
}

export interface CatalogSettings {
  garments: StudioGarmentRow[];
  catalog: ShopCatalog;
}

export async function getCatalogSettings(viewer: Viewer): Promise<CatalogSettings> {
  assertEditPrices(viewer);
  return withTenant(viewer.tenantId, async (tx) => {
    const rows = await tx.garmentType.findMany({
      where: { code: { in: [...STUDIO_GARMENTS] }, active: true },
      select: { code: true, basePrice: true, workDays: true },
    });
    const garments = STUDIO_GARMENTS.map((code) => {
      const row = rows.find((r) => r.code === code);
      return { code, price: row?.basePrice ?? null, workDays: row?.workDays ?? null };
    });
    return { garments, catalog: await loadCatalog(tx) };
  });
}

/** Longest time a garment may take, in working days. */
export const WORK_DAYS_MAX = 90;

export interface GarmentInput {
  /** As typed, in riyals */
  price: string;
  /** As typed */
  workDays: string;
}

export type GarmentField = `${StudioGarment}.${'price' | 'workDays'}`;
export type GarmentProblem = 'required' | 'price' | 'workDays' | 'both';

export type SaveGarmentsResult = { ok: true; changed: boolean } | { ok: false; problems: Partial<Record<GarmentField, GarmentProblem>> };

const GARMENT_NAMES: Record<StudioGarment, { kind: 'thobe' | 'kid_thobe'; nameAr: string; nameEn: string }> = {
  thobe: { kind: 'thobe', nameAr: 'ثوب', nameEn: 'Thobe' },
  kid_thobe: { kind: 'kid_thobe', nameAr: 'ثوب ولادي', nameEn: 'Boy’s thobe' },
};

function readWorkDays(typed: string): number | null {
  const text = toLatinDigits(typed).trim();
  if (!/^\d{1,3}$/.test(text)) return null;
  const n = Number(text);
  return n >= 1 && n <= WORK_DAYS_MAX ? n : null;
}

/**
 * The thobe's and the boy's thobe's price and working days. The thobe needs both; the boy's
 * thobe has both or neither (none: boys pay the thobe price). Clearing the boy's thobe stops
 * offering it; its row is kept, switched off, for the orders that used it.
 */
export async function saveGarments(viewer: Viewer, input: Record<StudioGarment, GarmentInput>): Promise<SaveGarmentsResult> {
  assertEditPrices(viewer);
  const problems: Partial<Record<GarmentField, GarmentProblem>> = {};
  const wanted: Partial<Record<StudioGarment, { price: number; workDays: number } | null>> = {};

  for (const code of STUDIO_GARMENTS) {
    const typed = input[code];
    const priceText = typed.price.trim();
    const daysText = typed.workDays.trim();
    if (!priceText && !daysText) {
      if (code === 'thobe') Object.assign(problems, { 'thobe.price': 'required', 'thobe.workDays': 'required' });
      else wanted[code] = null;
      continue;
    }
    const price = priceText ? parsePrice(priceText) : null;
    const workDays = daysText ? readWorkDays(daysText) : null;
    if (!priceText) problems[`${code}.price`] = code === 'thobe' ? 'required' : 'both';
    else if (price === null || price <= 0 || price > PRICE_MAX) problems[`${code}.price`] = 'price';
    if (!daysText) problems[`${code}.workDays`] = code === 'thobe' ? 'required' : 'both';
    else if (workDays === null) problems[`${code}.workDays`] = 'workDays';
    if (price !== null && workDays !== null) wanted[code] = { price, workDays };
  }
  if (Object.keys(problems).length) return { ok: false, problems };

  return withTenant(viewer.tenantId, async (tx): Promise<SaveGarmentsResult> => {
    let changed = false;
    for (const code of STUDIO_GARMENTS) {
      const want = wanted[code];
      const row = await tx.garmentType.findFirst({ where: { code }, select: { id: true, basePrice: true, workDays: true, active: true } });
      const before = row?.active ? { price: row.basePrice, workDays: row.workDays } : null;
      if (want === undefined) continue;
      if (want === null) {
        if (!row?.active) continue;
        await tx.garmentType.update({ where: { id: row.id }, data: { active: false } });
      } else if (!row) {
        await tx.garmentType.create({
          data: { code, ...GARMENT_NAMES[code], basePrice: want.price, workDays: want.workDays, sortOrder: STUDIO_GARMENTS.indexOf(code) },
        });
      } else if (!row.active || row.basePrice !== want.price || row.workDays !== want.workDays) {
        await tx.garmentType.update({ where: { id: row.id }, data: { basePrice: want.price, workDays: want.workDays, active: true } });
      } else continue;
      changed = true;
      await audit(tx, {
        actorId: viewer.staffId,
        action: 'price.garment_changed',
        entity: 'garment_type',
        entityId: code,
        ...(before ? { before } : {}),
        ...(want ? { after: want } : {}),
      });
    }
    return { ok: true, changed };
  });
}

/** The parts of the catalog settings, each saved with its own button. */
export const CATALOG_SECTIONS = {
  cloth: ['cloth', 'pattern'],
  options: ['collar', 'placket', 'ptip', 'cuff', 'pocket', 'side', 'hem', 'fit', 'trim'],
  colours: ['colour', 'button', 'trimColour'],
} as const satisfies Record<string, readonly CatalogList[]>;
export type CatalogSection = keyof typeof CATALOG_SECTIONS | 'monogram' | 'presets';

/** A section the settings page has: the page binds it into its forms, so a changed request could send another. */
export function isCatalogSection(value: unknown): value is CatalogSection {
  return value === 'monogram' || value === 'presets' || (typeof value === 'string' && Object.hasOwn(CATALOG_SECTIONS, value));
}

/** The keys a section of the settings saves. */
export function sectionKeys(section: CatalogSection): string[] {
  if (!isCatalogSection(section)) return [];
  if (section === 'monogram') return ['monogram'];
  if (section === 'presets') return SWITCHABLE_KEYS.filter((k) => k.startsWith('preset.'));
  return CATALOG_SECTIONS[section].flatMap((list) => SWITCHABLE_KEYS.filter((k) => k.startsWith(`${list}.`)));
}

export interface ChoicesInput {
  /** Extra charge as typed in riyals, per priced key of the section; empty means none */
  prices: Record<string, string>;
  /** Keys of the section the shop offers */
  offered: ReadonlySet<string>;
}

export type SaveChoicesResult =
  | { ok: true; changed: number }
  /** Not a section of the settings. */
  | { ok: false; reason: 'section' }
  | { ok: false; reason: 'invalid'; problems: Record<string, 'price'> }
  /** Switching these off would leave nothing to choose in a list. */
  | { ok: false; reason: 'emptyList'; lists: CatalogList[] };

/** Saves one section of the catalog settings: extra charges and what is offered. */
export async function saveChoices(viewer: Viewer, section: CatalogSection, input: ChoicesInput): Promise<SaveChoicesResult> {
  assertEditPrices(viewer);
  if (!isCatalogSection(section)) return { ok: false, reason: 'section' };
  const keys = sectionKeys(section);
  const problems: Record<string, 'price'> = {};
  const wanted = new Map<string, { price: number; offered: boolean }>();
  for (const k of keys) {
    const typed = (input.prices[k] ?? '').trim();
    let price = 0;
    if (PRICED.has(k) && typed) {
      const parsed = parsePrice(typed);
      if (parsed === null || parsed > PRICE_MAX) problems[k] = 'price';
      else price = parsed;
    }
    wanted.set(k, { price, offered: input.offered.has(k) });
  }
  if (Object.keys(problems).length) return { ok: false, reason: 'invalid', problems };

  return withTenant(viewer.tenantId, async (tx): Promise<SaveChoicesResult> => {
    const rows = await tx.catalogChoice.findMany({ select: { id: true, key: true, price: true, offered: true } });
    const current = new Map(rows.map((r) => [r.key, r]));
    const off = rows.filter((r) => !r.offered && !keys.includes(r.key)).map((r) => r.key);
    for (const [k, w] of wanted) if (!w.offered) off.push(k);
    const empty = emptyLists(off);
    if (empty.length) return { ok: false, reason: 'emptyList', lists: empty };

    const before: Record<string, { price: number; offered: boolean }> = {};
    const after: Record<string, { price: number; offered: boolean }> = {};
    for (const [k, w] of wanted) {
      const row = current.get(k);
      const was = { price: row?.price ?? 0, offered: row?.offered ?? true };
      if (was.price === w.price && was.offered === w.offered) continue;
      before[k] = was;
      after[k] = w;
      // No row means "offered, no extra charge": a choice back to that loses its row.
      if (w.price === 0 && w.offered) {
        if (row) await tx.catalogChoice.delete({ where: { id: row.id } });
      } else if (row) {
        await tx.catalogChoice.update({ where: { id: row.id }, data: w });
      } else {
        await tx.catalogChoice.create({ data: { key: k, ...w } });
      }
    }
    const changed = Object.keys(after).length;
    if (changed) await audit(tx, { actorId: viewer.staffId, action: 'price.catalog_changed', entity: 'catalog', entityId: section, before, after });
    return { ok: true, changed };
  });
}

/* ---------- garments ordered directly, and add-ons ---------- */

/**
 * Garments other than the thobe (an abaya, a bisht, a uniform) and alterations, which are
 * ordered directly with a price and working days; and the add-ons such orders can have
 * (brief section 5; decision 70: a design's own extras are in its price, so add-ons are for
 * these orders only). Neither is deleted: orders keep pointing at them. They are switched off.
 */
export type DirectKind = 'other' | 'alteration';
export const DIRECT_KINDS = ['other', 'alteration'] as const satisfies readonly DirectKind[];

/** Longest name of a garment or an add-on. */
export const ITEM_NAME_MAX = 60;

export interface DirectGarmentRow {
  id: string;
  kind: DirectKind;
  nameAr: string;
  nameEn: string | null;
  /** Halalas */
  price: number;
  workDays: number;
  active: boolean;
}

export interface AddOnRow {
  id: string;
  nameAr: string;
  nameEn: string | null;
  /** Halalas */
  price: number;
  needsEmbroidery: boolean;
  active: boolean;
}

export interface OrderCatalog {
  garments: DirectGarmentRow[];
  addOns: AddOnRow[];
}

export async function getOrderCatalog(viewer: Viewer): Promise<OrderCatalog> {
  assertEditPrices(viewer);
  return withTenant(viewer.tenantId, async (tx) => {
    const garments = await tx.garmentType.findMany({
      where: { kind: { in: [...DIRECT_KINDS] }, code: { not: COUNTER_GARMENT } },
      orderBy: [{ active: 'desc' }, { sortOrder: 'asc' }, { createdAt: 'asc' }],
      select: { id: true, kind: true, nameAr: true, nameEn: true, basePrice: true, workDays: true, active: true },
    });
    const addOns = await tx.addOn.findMany({
      orderBy: [{ active: 'desc' }, { sortOrder: 'asc' }, { createdAt: 'asc' }],
      select: { id: true, nameAr: true, nameEn: true, price: true, needsEmbroidery: true, active: true },
    });
    return {
      garments: garments.map(({ basePrice, kind, ...g }) => ({ ...g, kind: kind as DirectKind, price: basePrice })),
      addOns,
    };
  });
}

export type ItemProblem = 'required' | 'tooLong' | 'price' | 'workDays';

export interface DirectGarmentInput {
  kind: DirectKind;
  nameAr: string;
  nameEn: string | null;
  /** As typed, in riyals */
  price: string;
  /** As typed */
  workDays: string;
  active: boolean;
}

export type SaveItemResult<F extends string> =
  | { ok: true; id: string; changed: boolean }
  | { ok: false; reason: 'notFound' }
  | { ok: false; reason: 'invalid'; problems: Partial<Record<F, ItemProblem>> }
  | SavedBefore<{ ok: true; id: string; changed: boolean }>;

function checkNames(nameAr: string, nameEn: string | null, problems: Partial<Record<'nameAr' | 'nameEn', ItemProblem>>) {
  const ar = nameAr.trim();
  const en = nameEn?.trim() || null;
  if (!ar) problems.nameAr = 'required';
  else if (ar.length > ITEM_NAME_MAX) problems.nameAr = 'tooLong';
  if (en && en.length > ITEM_NAME_MAX) problems.nameEn = 'tooLong';
  return { nameAr: ar, nameEn: en };
}

/** Whether a row already holds every value wanted. */
const holds = <T extends object>(row: T, want: T) => (Object.keys(want) as (keyof T)[]).every((k) => row[k] === want[k]);

/** A new row's code: stable and unique in the shop, never shown. */
const newCode = (prefix: string) => `${prefix}-${randomBytes(4).toString('hex')}`;

/** Adds a garment ordered directly (id null) or changes one. */
export async function saveDirectGarment(
  viewer: Viewer,
  id: string | null,
  input: DirectGarmentInput,
  send: Send | null = null,
): Promise<SaveItemResult<'nameAr' | 'nameEn' | 'price' | 'workDays'>> {
  assertEditPrices(viewer);
  if (id !== null && !isUuid(id)) return { ok: false, reason: 'notFound' };
  const problems: Partial<Record<'nameAr' | 'nameEn' | 'price' | 'workDays', ItemProblem>> = {};
  const names = checkNames(input.nameAr, input.nameEn, problems);
  const price = input.price.trim() ? parsePrice(input.price) : null;
  if (!input.price.trim()) problems.price = 'required';
  else if (price === null || price <= 0 || price > PRICE_MAX) problems.price = 'price';
  const workDays = input.workDays.trim() ? readWorkDays(input.workDays) : null;
  if (!input.workDays.trim()) problems.workDays = 'required';
  else if (workDays === null) problems.workDays = 'workDays';
  if (Object.keys(problems).length || price === null || workDays === null) return { ok: false, reason: 'invalid', problems };

  const want = { kind: input.kind, ...names, basePrice: price, workDays, active: input.active };
  return saveOnce(viewer.tenantId, send, `garment:${id ?? 'new'}`, async (tx): Promise<SaveItemResult<'nameAr' | 'nameEn' | 'price' | 'workDays'>> => {
    if (id === null) {
      const last = await tx.garmentType.aggregate({ _max: { sortOrder: true } });
      const created = await tx.garmentType.create({
        data: { ...want, code: newCode(input.kind === 'alteration' ? 'alt' : 'g'), sortOrder: (last._max.sortOrder ?? 0) + 1 },
        select: { id: true },
      });
      await audit(tx, { actorId: viewer.staffId, action: 'price.garment_changed', entity: 'garment_type', entityId: created.id, after: want });
      return { ok: true, id: created.id, changed: true };
    }
    const row = await tx.garmentType.findFirst({
      where: { id, kind: { in: [...DIRECT_KINDS] }, code: { not: COUNTER_GARMENT } },
      select: { kind: true, nameAr: true, nameEn: true, basePrice: true, workDays: true, active: true },
    });
    if (!row) return { ok: false, reason: 'notFound' };
    if (holds(row, want)) return { ok: true, id, changed: false };
    await tx.garmentType.update({ where: { id }, data: want });
    await audit(tx, { actorId: viewer.staffId, action: 'price.garment_changed', entity: 'garment_type', entityId: id, before: row, after: want });
    return { ok: true, id, changed: true };
  });
}

export interface AddOnInput {
  nameAr: string;
  nameEn: string | null;
  /** As typed, in riyals */
  price: string;
  needsEmbroidery: boolean;
  active: boolean;
}

/** Adds an add-on (id null) or changes one. */
export async function saveAddOn(viewer: Viewer, id: string | null, input: AddOnInput, send: Send | null = null): Promise<SaveItemResult<'nameAr' | 'nameEn' | 'price'>> {
  assertEditPrices(viewer);
  if (id !== null && !isUuid(id)) return { ok: false, reason: 'notFound' };
  const problems: Partial<Record<'nameAr' | 'nameEn' | 'price', ItemProblem>> = {};
  const names = checkNames(input.nameAr, input.nameEn, problems);
  const price = input.price.trim() ? parsePrice(input.price) : null;
  if (!input.price.trim()) problems.price = 'required';
  else if (price === null || price <= 0 || price > PRICE_MAX) problems.price = 'price';
  if (Object.keys(problems).length || price === null) return { ok: false, reason: 'invalid', problems };

  const want = { nameAr: names.nameAr, nameEn: names.nameEn, price, needsEmbroidery: input.needsEmbroidery, active: input.active };
  return saveOnce(viewer.tenantId, send, `addOn:${id ?? 'new'}`, async (tx): Promise<SaveItemResult<'nameAr' | 'nameEn' | 'price'>> => {
    if (id === null) {
      const last = await tx.addOn.aggregate({ _max: { sortOrder: true } });
      const created = await tx.addOn.create({ data: { ...want, code: newCode('a'), sortOrder: (last._max.sortOrder ?? 0) + 1 }, select: { id: true } });
      await audit(tx, { actorId: viewer.staffId, action: 'price.addon_changed', entity: 'add_on', entityId: created.id, after: want });
      return { ok: true, id: created.id, changed: true };
    }
    const row = await tx.addOn.findUnique({ where: { id }, select: { nameAr: true, nameEn: true, price: true, needsEmbroidery: true, active: true } });
    if (!row) return { ok: false, reason: 'notFound' };
    if (holds(row, want)) return { ok: true, id, changed: false };
    await tx.addOn.update({ where: { id }, data: want });
    await audit(tx, { actorId: viewer.staffId, action: 'price.addon_changed', entity: 'add_on', entityId: id, before: row, after: want });
    return { ok: true, id, changed: true };
  });
}
