import 'server-only';
import { addressLine, type NationalAddress } from '@/domain/address';
import { Prisma, type Language } from '@/generated/prisma/client';
import { contactRules, mobileTail, type Channel, type Relation } from '@/domain/customer';
import {
  changedMeasures,
  checkMeasure,
  freshness,
  isChild,
  MEASURES,
  measurementWarnings,
  quickCheck,
  type FORM_SOURCES,
  type Freshness,
  type Measure,
  type Measurements,
  type QUICK_CHECK,
  type Source,
  type Unit,
  type Warning,
} from '@/domain/measurements';
import { normalizeSaudiMobile, toLatinDigits } from '@/domain/phone';
import { can, canOpen } from '@/domain/roles';
import { nameKey, parseCustomerQuery, type CustomerQuery } from '@/domain/search';
import { riyadhYear } from '@/i18n/format';
import { logAccess, type AccessAction } from './access-log';
import { audit } from './audit';
import { customerApprovalFiles, customerDesignsForExport, deleteFiles, type DesignExport } from './designs';
import { isUuid } from './ids';
import { closeLinksSentTo, customerMessagesForExport, shopSendsByHand, stopCustomerMessages, tellNewNumber, type MessageExport } from './messages';
import { askModule, forgetCustomer, occasionsKept } from './modules/gate';
import type { CustomerReach, OccasionKept } from './modules/registry';
import { saveOnce, type SavedBefore, type Send } from './once';
import { customerOrdersForExport, hasOrders, type OrderExport } from './orders';
import { getFile } from './storage';
import { withTenant, type TenantDb } from './tenant';
import { assertCanManageShop, PermissionError, type Viewer } from './permissions';

/**
 * Customers, the people they order for (profiles), and their measurements. The owner and the
 * front desk open customers; taking measurements needs the "measure" permission; exporting
 * and deleting a customer's data is the owner's (brief section 7).
 */

function assertCustomers(viewer: Viewer): void {
  if (!canOpen(viewer.role, 'customers')) throw new PermissionError('This role does not open customers');
}

function assertMeasure(viewer: Viewer): void {
  assertCustomers(viewer);
  if (!can(viewer.role, 'measure')) throw new PermissionError('This role does not take measurements');
}

/** Customers a list shows at most; more means typing more of the name or number. */
export const LIST_LIMIT = 50;
/** Sets shown per person; older ones stay in the database and in the export. */
const SETS_SHOWN = 30;
/** Profiles one customer may have: a family, or a company's standard sizes. */
export const PROFILES_MAX = 20;

const MEASURE_SELECT = Object.fromEntries(MEASURES.map((m) => [m, true])) as Record<Measure, true>;

function measuresOf(row: Measurements): Measurements {
  return Object.fromEntries(MEASURES.map((m) => [m, row[m]])) as Measurements;
}

const childNow = (birthYear: number | null, now: Date) => isChild(birthYear, now, riyadhYear);

/* ---------- search ---------- */

export interface CustomerListItem {
  id: string;
  name: string;
  /** The last four digits: lists never show a whole number. */
  mobileTail: string | null;
  vip: boolean;
  isCompany: boolean;
}

export interface CustomerSearch {
  query: CustomerQuery;
  items: CustomerListItem[];
  /** More customers match than the list shows. */
  more: boolean;
  /** A whole mobile number was typed: the customer who has it, if any. */
  exactId: string | null;
}

/** Prisma hands `contains` to LIKE as it is: % and _ typed in the search are letters, not patterns. */
const literal = (text: string) => text.replace(/[\\%_]/g, (ch) => `\\${ch}`);

function whereFor(query: CustomerQuery): Prisma.CustomerWhereInput {
  switch (query.kind) {
    case 'all':
      return {};
    case 'mobile':
      return { mobile: query.mobile };
    case 'digits':
      return { mobile: { contains: query.digits } };
    case 'name':
      return { AND: query.words.map((word) => ({ nameKey: { contains: literal(word) } })) };
  }
}

/** The counter's search: by name or number, the most recently active customers first. */
export async function searchCustomers(viewer: Viewer, typed: string): Promise<CustomerSearch> {
  assertCustomers(viewer);
  const query = parseCustomerQuery(typed);
  const rows = await withTenant(viewer.tenantId, (tx) =>
    tx.customer.findMany({
      where: { ...whereFor(query), deletedAt: null },
      orderBy: [{ updatedAt: 'desc' }, { id: 'desc' }],
      take: LIST_LIMIT + 1,
      select: { id: true, name: true, mobile: true, vip: true, isCompany: true },
    }),
  );
  return {
    query,
    items: rows.slice(0, LIST_LIMIT).map(({ mobile, ...c }) => ({ ...c, mobileTail: mobileTail(mobile) })),
    more: rows.length > LIST_LIMIT,
    exactId: query.kind === 'mobile' ? (rows[0]?.id ?? null) : null,
  };
}

export type MobileLookup =
  | { kind: 'found'; id: string }
  /** A whole number that no customer of the shop has: a new customer, in E.164 */
  | { kind: 'new'; mobile: string }
  /** Not a Saudi mobile number (yet) */
  | { kind: 'invalid' };

/** The counter types a customer's mobile number (rule 1): the customer who has it, or a new one. */
export async function findByMobile(viewer: Viewer, typed: string): Promise<MobileLookup> {
  assertCustomers(viewer);
  const mobile = normalizeSaudiMobile(typed.slice(0, 40));
  if (!mobile) return { kind: 'invalid' };
  const found = await withTenant(viewer.tenantId, (tx) => tx.customer.findFirst({ where: { mobile, deletedAt: null }, select: { id: true } }));
  return found ? { kind: 'found', id: found.id } : { kind: 'new', mobile };
}

/* ---------- one customer ---------- */

export interface MeasurementSetView {
  id: string;
  takenAt: Date;
  source: Source;
  takenByAr: string;
  takenByEn: string | null;
  /** Millimetres */
  values: Measurements;
}

export interface ProfileView {
  id: string;
  name: string;
  relation: Relation;
  birthYear: number | null;
  child: boolean;
  /** Newest first */
  sets: MeasurementSetView[];
  freshness: Freshness;
}

export interface CustomerView {
  id: string;
  name: string;
  /** E.164 */
  mobile: string | null;
  homeBranchId: string;
  homeBranchAr: string;
  homeBranchEn: string | null;
  vip: boolean;
  channel: Channel;
  /** The language of the messages they get */
  language: Language;
  marketingConsent: boolean;
  marketingConsentAt: Date | null;
  notes: string | null;
  isCompany: boolean;
  vatNumber: string | null;
  poNumber: string | null;
  address: string | null;
  createdAt: Date;
  profiles: ProfileView[];
  /** Their loyalty card and the days their family needs thobes by, from the marketing; null in a shop without it */
  reach: CustomerReach | null;
}

/** A customer with their profiles and measurement history. Opening it is logged. */
export async function getCustomer(viewer: Viewer, id: string): Promise<CustomerView | null> {
  assertCustomers(viewer);
  if (!isUuid(id)) return null;
  const now = new Date();
  return withTenant(viewer.tenantId, async (tx) => {
    const c = await tx.customer.findFirst({
      where: { id, deletedAt: null },
      select: {
        id: true,
        name: true,
        mobile: true,
        homeBranchId: true,
        vip: true,
        channel: true,
        language: true,
        marketingConsent: true,
        marketingConsentAt: true,
        notes: true,
        isCompany: true,
        vatNumber: true,
        poNumber: true,
        address: true,
        createdAt: true,
        homeBranch: { select: { nameAr: true, nameEn: true } },
        profiles: {
          orderBy: [{ sortOrder: 'asc' }, { createdAt: 'asc' }],
          select: {
            id: true,
            name: true,
            relation: true,
            birthYear: true,
            measurementSets: {
              orderBy: [{ takenAt: 'desc' }, { id: 'desc' }],
              take: SETS_SHOWN,
              select: { id: true, takenAt: true, source: true, ...MEASURE_SELECT, takenBy: { select: { nameAr: true, nameEn: true } } },
            },
          },
        },
      },
    });
    if (!c) return null;
    await logAccess(tx, viewer, c.id, 'customer.view', now);

    const { homeBranch, profiles, ...customer } = c;
    return {
      ...customer,
      homeBranchAr: homeBranch.nameAr,
      homeBranchEn: homeBranch.nameEn,
      reach: await askModule(tx, 'reach', async (port) => (await port.ofCustomer?.(tx, c.id, now)) ?? null, now),
      profiles: profiles.map(({ measurementSets, ...p }) => {
        const child = childNow(p.birthYear, now);
        const sets = measurementSets.map((s) => ({
          id: s.id,
          takenAt: s.takenAt,
          source: s.source,
          takenByAr: s.takenBy.nameAr,
          takenByEn: s.takenBy.nameEn,
          values: measuresOf(s),
        }));
        return { ...p, child, sets, freshness: freshness(sets[0] ?? null, child, now) };
      }),
    };
  });
}

export interface AccessEntry {
  at: Date;
  action: AccessAction;
  staffNameAr: string;
  staffNameEn: string | null;
}

/** The latest entries of a customer's access log, for the owner. */
export async function customerAccessLog(viewer: Viewer, customerId: string, limit = 20): Promise<AccessEntry[]> {
  assertCanManageShop(viewer);
  if (!isUuid(customerId)) return [];
  const rows = await withTenant(viewer.tenantId, (tx) =>
    tx.accessLog.findMany({
      where: { customerId },
      orderBy: [{ at: 'desc' }, { id: 'desc' }],
      take: limit,
      select: { at: true, action: true, staff: { select: { nameAr: true, nameEn: true } } },
    }),
  );
  return rows.map((r) => ({ at: r.at, action: r.action as AccessAction, staffNameAr: r.staff.nameAr, staffNameEn: r.staff.nameEn }));
}

/* ---------- saving a customer ---------- */

export interface CustomerInput {
  name: string;
  /** E.164 */
  mobile: string | null;
  homeBranchId: string;
  vip: boolean;
  channel: Channel;
  language: Language;
  marketingConsent: boolean;
  notes: string | null;
  isCompany: boolean;
  vatNumber: string | null;
  poNumber: string | null;
  /** A company's address, for its tax invoices */
  address: string | null;
}

/** What a changed number did to the links that went to the one before (decision 368). */
export interface NumberMoved {
  /** Orders with a message for the new number */
  orders: number;
  /** The shop sends those messages itself */
  byHand: boolean;
  /** Designs to send for approval again */
  designs: number;
}

/** profileId: the person made for a new customer who isn't a company. moved: links that went to the number before were closed. */
type SavedCustomer = { ok: true; id: string; profileId?: string; moved?: NumberMoved };

export type SaveCustomerResult =
  | SavedCustomer
  | { ok: false; reason: 'notFound' | 'branchInvalid' }
  /** Another customer of the shop has this number. */
  | { ok: false; reason: 'mobileTaken'; holderId: string }
  | SavedBefore<SavedCustomer>;

/** Fields whose change is written to the audit log, by name only: the log keeps no personal data. */
const CUSTOMER_FIELDS = ['name', 'mobile', 'homeBranchId', 'vip', 'channel', 'language', 'marketingConsent', 'notes', 'isCompany', 'vatNumber', 'poNumber', 'address'] as const;

/**
 * Creates a customer (id null) with a first profile for themselves (a company starts with
 * none: it adds people or standard sizes), or changes one. Giving or withdrawing marketing
 * consent records when. A changed number closes the links that went to the one before.
 */
export async function saveCustomer(viewer: Viewer, id: string | null, input: CustomerInput, send: Send | null = null): Promise<SaveCustomerResult> {
  assertCustomers(viewer);
  if (id !== null && !isUuid(id)) return { ok: false, reason: 'notFound' };
  if (!isUuid(input.homeBranchId)) return { ok: false, reason: 'branchInvalid' };
  const contact = contactRules(input);
  const now = new Date();

  return saveOnce(viewer.tenantId, send, `customer:${id ?? 'new'}`, async (tx): Promise<SaveCustomerResult> => {
    const existing = id
      ? await tx.customer.findFirst({
          where: { id, deletedAt: null },
          select: { ...(Object.fromEntries(CUSTOMER_FIELDS.map((f) => [f, true])) as Record<(typeof CUSTOMER_FIELDS)[number], true>) },
        })
      : null;
    if (id && !existing) return { ok: false, reason: 'notFound' };

    // Customers belong to a showroom that is open; one kept from before may stay where it is.
    if (existing?.homeBranchId !== input.homeBranchId) {
      const branch = await tx.branch.findUnique({ where: { id: input.homeBranchId }, select: { active: true, kind: true } });
      if (!branch?.active || branch.kind !== 'showroom') return { ok: false, reason: 'branchInvalid' };
    }

    if (input.mobile) {
      const holder = await tx.customer.findFirst({ where: { mobile: input.mobile, ...(id ? { id: { not: id } } : {}) }, select: { id: true } });
      if (holder) return { ok: false, reason: 'mobileTaken', holderId: holder.id };
    }

    const data = {
      name: input.name,
      nameKey: nameKey(input.name),
      mobile: input.mobile,
      homeBranchId: input.homeBranchId,
      vip: input.vip,
      channel: contact.channel,
      language: input.language,
      marketingConsent: contact.marketingConsent,
      notes: input.notes,
      isCompany: input.isCompany,
      vatNumber: input.isCompany ? input.vatNumber : null,
      poNumber: input.isCompany ? input.poNumber : null,
      address: input.isCompany ? input.address : null,
    };
    const consentChanged = (existing?.marketingConsent ?? false) !== data.marketingConsent;
    const consent = consentChanged ? { marketingConsentAt: now } : {};

    if (!id || !existing) {
      const created = await tx.customer.create({ data: { ...data, ...consent }, select: { id: true } });
      const self = input.isCompany ? null : await tx.customerProfile.create({ data: { customerId: created.id, name: input.name, relation: 'self' }, select: { id: true } });
      await audit(tx, {
        actorId: viewer.staffId,
        action: 'customer.created',
        entity: 'customer',
        entityId: created.id,
        after: { homeBranchId: data.homeBranchId, channel: data.channel, marketingConsent: data.marketingConsent, isCompany: data.isCompany },
      });
      return self ? { ok: true, id: created.id, profileId: self.id } : { ok: true, id: created.id };
    }

    const changed = CUSTOMER_FIELDS.filter((f) => existing[f] !== data[f]);
    if (!changed.length) return { ok: true, id };
    // The address in parts says the same as the line: another line, and it is asked for again.
    const parts = changed.includes('address') || !input.isCompany ? { nationalAddress: Prisma.DbNull, ...(input.isCompany ? {} : { crNumber: null }) } : {};
    const who = { staffId: viewer.staffId, now };
    const closed = existing.mobile && data.mobile !== existing.mobile ? await closeLinksSentTo(tx, id, existing.mobile, who) : null;
    await tx.customer.update({ where: { id }, data: { ...data, ...consent, ...parts } });
    await audit(tx, { actorId: viewer.staffId, action: 'customer.updated', entity: 'customer', entityId: id, after: { changed } });
    // Messages waiting for a customer who can no longer get them, or stopped offers, don't go.
    if (!data.mobile && existing.mobile) await stopCustomerMessages(tx, id, null, 'noMobile');
    else if (data.channel === 'receipt' && existing.channel !== 'receipt') await stopCustomerMessages(tx, id, null, 'printedReceipt');
    else if (consentChanged && !data.marketingConsent) await stopCustomerMessages(tx, id, ['marketing'], 'optedOut');
    if (consentChanged) {
      await audit(tx, {
        actorId: viewer.staffId,
        action: data.marketingConsent ? 'customer.consent_given' : 'customer.consent_withdrawn',
        entity: 'customer',
        entityId: id,
      });
    }
    if (!closed?.count) return { ok: true, id };
    const moved = { orders: await tellNewNumber(tx, viewer.tenantId, closed.orderIds, who), byHand: await shopSendsByHand(tx), designs: closed.designIds.length };
    return { ok: true, id, moved };
  });
}

/** What a company's tax invoice needs in the integration phase, in the transaction of the service that asked for it. */
export async function setCompanyDetails(tx: TenantDb, viewer: Viewer, id: string, details: { vatNumber: string | null; crNumber: string | null; address: NationalAddress }): Promise<void> {
  assertCustomers(viewer);
  const { vatNumber, crNumber, address } = details;
  await tx.customer.update({ where: { id }, data: { vatNumber, crNumber, nationalAddress: { ...address }, address: addressLine(address) } });
  await audit(tx, { actorId: viewer.staffId, action: 'customer.updated', entity: 'customer', entityId: id, after: { changed: ['vatNumber', 'address'] } });
}

/* ---------- profiles ---------- */

export interface ProfileInput {
  name: string;
  relation: Relation;
  birthYear: number | null;
}

export type SaveProfileResult = { ok: true; id: string } | { ok: false; reason: 'notFound' | 'tooMany' } | SavedBefore<{ ok: true; id: string }>;

/** Adds a person to a customer (profileId null) or changes one. */
export async function saveProfile(viewer: Viewer, customerId: string, profileId: string | null, input: ProfileInput, send: Send | null = null): Promise<SaveProfileResult> {
  assertCustomers(viewer);
  if (!isUuid(customerId) || (profileId !== null && !isUuid(profileId))) return { ok: false, reason: 'notFound' };
  const now = new Date();

  return saveOnce(viewer.tenantId, send, `person:${profileId ?? customerId}`, async (tx): Promise<SaveProfileResult> => {
    const customer = await tx.customer.findFirst({ where: { id: customerId, deletedAt: null }, select: { _count: { select: { profiles: true } } } });
    if (!customer) return { ok: false, reason: 'notFound' };

    if (profileId) {
      const existing = await tx.customerProfile.findFirst({
        where: { id: profileId, customerId, customer: { deletedAt: null } },
        select: { name: true, relation: true, birthYear: true },
      });
      if (!existing) return { ok: false, reason: 'notFound' };
      const changed = (['name', 'relation', 'birthYear'] as const).filter((f) => existing[f] !== input[f]);
      if (!changed.length) return { ok: true, id: profileId };
      await tx.customerProfile.update({ where: { id: profileId }, data: input });
      await audit(tx, { actorId: viewer.staffId, action: 'profile.updated', entity: 'customer_profile', entityId: profileId, after: { customerId, changed } });
      await tx.customer.update({ where: { id: customerId }, data: { updatedAt: now } });
      return { ok: true, id: profileId };
    }

    if (customer._count.profiles >= PROFILES_MAX) return { ok: false, reason: 'tooMany' };
    const created = await tx.customerProfile.create({
      data: { ...input, customerId, sortOrder: customer._count.profiles },
      select: { id: true },
    });
    await audit(tx, { actorId: viewer.staffId, action: 'profile.created', entity: 'customer_profile', entityId: created.id, after: { customerId } });
    await tx.customer.update({ where: { id: customerId }, data: { updatedAt: now } });
    return { ok: true, id: created.id };
  });
}

export type RemoveProfileResult = { ok: true } | { ok: false; reason: 'notFound' | 'hasMeasurements' | 'hasDesigns' | 'hasOrders' };

/** Removes a person added by mistake. One with measurements, designs or orders stays: their history is kept. */
export async function removeProfile(viewer: Viewer, customerId: string, profileId: string): Promise<RemoveProfileResult> {
  assertCustomers(viewer);
  if (!isUuid(customerId) || !isUuid(profileId)) return { ok: false, reason: 'notFound' };
  return withTenant(viewer.tenantId, async (tx): Promise<RemoveProfileResult> => {
    const profile = await tx.customerProfile.findFirst({
      where: { id: profileId, customerId, customer: { deletedAt: null } },
      select: { _count: { select: { measurementSets: true, designs: true } } },
    });
    if (!profile) return { ok: false, reason: 'notFound' };
    if (profile._count.measurementSets > 0) return { ok: false, reason: 'hasMeasurements' };
    if (profile._count.designs > 0) return { ok: false, reason: 'hasDesigns' };
    if (await hasOrders(tx, { profileId })) return { ok: false, reason: 'hasOrders' };
    await tx.customerProfile.delete({ where: { id: profileId } });
    await audit(tx, { actorId: viewer.staffId, action: 'profile.removed', entity: 'customer_profile', entityId: profileId, after: { customerId } });
    return { ok: true };
  });
}

/* ---------- measurements ---------- */

export type MeasureError = 'format' | 'range';

type SavedSet = { ok: true; setId: string; changed: Measure[]; warnings: Warning[]; first: boolean };

export type SaveMeasurementsResult =
  | SavedSet
  | SavedBefore<SavedSet>
  /** Same values and source as the latest set (or any source, with confirmsValid), which is still valid: nothing to save. */
  | { ok: false; reason: 'notFound' | 'unchanged' }
  | { ok: false; reason: 'invalid'; errors: Partial<Record<Measure, MeasureError>> };

export interface MeasurementsInput {
  /** As typed, per measure */
  typed: Record<Measure, string>;
  unit: Unit;
  source: (typeof FORM_SOURCES)[number];
  /**
   * The set the form showed (the latest, or an earlier one being viewed). A value that still
   * reads as that set's keeps its exact millimetres, so saving in inches moves nothing untouched.
   */
  basedOn: string | null;
  /**
   * The phone's steps: values equal to the latest set's, while it is still valid, are only
   * confirmed, whatever its source, and nothing is saved (the prototype: "You only confirm them").
   */
  confirmsValid?: boolean;
}

const SET_SELECT = { id: true, takenAt: true, source: true, ...MEASURE_SELECT } as const;

/** A profile's birth year and latest set, and the set a form showed when it isn't the latest. */
async function profileSets(tx: TenantDb, customerId: string, profileId: string, basedOn: string | null) {
  const profile = await tx.customerProfile.findFirst({
    where: { id: profileId, customerId, customer: { deletedAt: null } },
    select: { birthYear: true, measurementSets: { orderBy: [{ takenAt: 'desc' }, { id: 'desc' }], take: 1, select: SET_SELECT } },
  });
  if (!profile) return null;
  const latest = profile.measurementSets[0] ?? null;
  const shown =
    basedOn && isUuid(basedOn) && basedOn !== latest?.id
      ? await tx.measurementSet.findFirst({ where: { id: basedOn, profileId }, select: SET_SELECT })
      : null;
  return { birthYear: profile.birthYear, latest, shown: shown ?? latest };
}

async function addSet(
  tx: TenantDb,
  viewer: Viewer,
  customerId: string,
  profileId: string,
  source: Source,
  values: Measurements,
  changed: Measure[],
  now: Date,
): Promise<string> {
  const set = await tx.measurementSet.create({
    data: { profileId, takenById: viewer.staffId, takenAt: now, source, ...values },
    select: { id: true },
  });
  // The values themselves are in the set, which can't be changed; the log says what moved.
  await audit(tx, {
    actorId: viewer.staffId,
    action: 'measurement.created',
    entity: 'measurement_set',
    entityId: set.id,
    after: { customerId, profileId, source, changed },
  });
  await tx.customer.update({ where: { id: customerId }, data: { updatedAt: now } });
  return set.id;
}

/**
 * Saves the nine measures, as typed in centimetres or inches, as a new dated set: a set is
 * never changed. The sanity warnings come back with the result; they never block (brief rule 2).
 */
export async function saveMeasurements(
  viewer: Viewer,
  customerId: string,
  profileId: string,
  input: MeasurementsInput,
  send: Send | null = null,
): Promise<SaveMeasurementsResult> {
  assertMeasure(viewer);
  if (!isUuid(customerId) || !isUuid(profileId)) return { ok: false, reason: 'notFound' };
  const now = new Date();

  return saveOnce(viewer.tenantId, send, `measurements:${profileId}`, async (tx): Promise<SaveMeasurementsResult> => {
    const profile = await profileSets(tx, customerId, profileId, input.basedOn);
    if (!profile) return { ok: false, reason: 'notFound' };
    const { latest, shown } = profile;

    const values = {} as Measurements;
    const errors: Partial<Record<Measure, MeasureError>> = {};
    for (const m of MEASURES) {
      const check = checkMeasure(input.typed[m], input.unit, shown?.[m] ?? null, toLatinDigits);
      if (check.ok) values[m] = check.mm;
      else errors[m] = check.reason;
    }
    if (Object.keys(errors).length) return { ok: false, reason: 'invalid', errors };

    const changed = latest ? changedMeasures(measuresOf(latest), values) : [...MEASURES];
    const sameSource = latest?.source === input.source || input.confirmsValid === true;
    if (latest && !changed.length && sameSource && freshness(latest, childNow(profile.birthYear, now), now).state === 'valid') {
      return { ok: false, reason: 'unchanged' };
    }
    const setId = await addSet(tx, viewer, customerId, profileId, input.source, values, changed, now);
    return { ok: true, setId, changed, warnings: measurementWarnings(values), first: !latest };
  });
}

type QuickMeasure = (typeof QUICK_CHECK.measures)[number];

type SavedCheck = { ok: true; setId: string; bigChange: boolean; warnings: Warning[] };

export type QuickCheckSaveResult =
  | SavedCheck
  | SavedBefore<SavedCheck>
  /** No real measurements to check: take all of them instead. */
  | { ok: false; reason: 'notFound' | 'notMeasured' }
  | { ok: false; reason: 'invalid'; errors: Partial<Record<QuickMeasure, 'format' | 'range'>> };

/**
 * The quick check of out-of-date measurements: length, chest and sleeve are measured again
 * and saved with the other six as a new set dated today (studio.js dzquick).
 */
export async function saveQuickCheck(
  viewer: Viewer,
  customerId: string,
  profileId: string,
  typed: Record<QuickMeasure, string>,
  send: Send | null = null,
): Promise<QuickCheckSaveResult> {
  assertMeasure(viewer);
  if (!isUuid(customerId) || !isUuid(profileId)) return { ok: false, reason: 'notFound' };
  const now = new Date();

  return saveOnce(viewer.tenantId, send, `check:${profileId}`, async (tx): Promise<QuickCheckSaveResult> => {
    const profile = await profileSets(tx, customerId, profileId, null);
    if (!profile) return { ok: false, reason: 'notFound' };
    const { latest } = profile;
    if (!latest || latest.source === 'estimate') return { ok: false, reason: 'notMeasured' };
    const before = measuresOf(latest);
    const result = quickCheck(before, typed, toLatinDigits);
    if (!result.ok) return { ok: false, reason: 'invalid', errors: result.errors };
    const changed = changedMeasures(before, result.measurements);
    const setId = await addSet(tx, viewer, customerId, profileId, 'quick', result.measurements, changed, now);
    return { ok: true, setId, bigChange: result.bigChange, warnings: measurementWarnings(result.measurements) };
  });
}

/* ---------- the customer's rights: export and deletion ---------- */

export interface CustomerExport {
  exportedAt: string;
  shop: string;
  customer: {
    name: string;
    mobile: string | null;
    homeBranch: string;
    vip: boolean;
    channel: Channel;
    /** The language of the messages they get */
    language: Language;
    marketingConsent: boolean;
    marketingConsentAt: string | null;
    notes: string | null;
    company: { vatNumber: string | null; poNumber: string | null; address: string | null } | null;
    createdAt: string;
  };
  profiles: {
    name: string;
    relation: Relation;
    birthYear: number | null;
    /** Newest first; values in centimetres */
    measurements: { takenAt: string; source: Source; recordedBy: string; cm: Record<Measure, number> }[];
  }[];
  /** Thobe designs and their approvals; each signature and picture as a data URL */
  designs: (Omit<DesignExport, 'approvals'> & {
    approvals: (Omit<DesignExport['approvals'][number], 'signatureKey' | 'imageKey'> & { signature: string | null; image: string | null })[];
  })[];
  /** Orders, with what each piece was made from (measurements in millimetres), payments and fittings */
  orders: OrderExport[];
  /** The messages the shop sent them or will send, with their text */
  messages: MessageExport[];
  /** The occasions written down for their family (decision 478) */
  occasions: OccasionKept[];
}

/** A stored file as a data URL, for the export; null when it is gone. */
async function dataUrl(key: string | null): Promise<string | null> {
  if (!key) return null;
  const file = await getFile(key);
  if (!file) return null;
  const bytes = Buffer.from(await new Response(file.body).arrayBuffer());
  return `data:${file.contentType ?? 'application/octet-stream'};base64,${bytes.toString('base64')}`;
}

/**
 * Everything the shop holds about a customer, for a request to see their data (PDPL).
 * The owner's; logged in the access log and the audit log.
 */
export async function exportCustomer(viewer: Viewer, id: string): Promise<CustomerExport | null> {
  assertCanManageShop(viewer);
  if (!isUuid(id)) return null;
  const now = new Date();
  const found = await withTenant(viewer.tenantId, async (tx) => {
    const c = await tx.customer.findFirst({
      where: { id, deletedAt: null },
      select: {
        id: true,
        name: true,
        mobile: true,
        vip: true,
        channel: true,
        language: true,
        marketingConsent: true,
        marketingConsentAt: true,
        notes: true,
        isCompany: true,
        vatNumber: true,
        poNumber: true,
        address: true,
        createdAt: true,
        tenant: { select: { nameAr: true } },
        homeBranch: { select: { nameAr: true } },
        profiles: {
          orderBy: [{ sortOrder: 'asc' }, { createdAt: 'asc' }],
          select: {
            name: true,
            relation: true,
            birthYear: true,
            measurementSets: {
              orderBy: [{ takenAt: 'desc' }, { id: 'desc' }],
              select: { takenAt: true, source: true, ...MEASURE_SELECT, takenBy: { select: { nameAr: true } } },
            },
          },
        },
      },
    });
    if (!c) return null;
    await logAccess(tx, viewer, c.id, 'customer.export', now);
    await audit(tx, { actorId: viewer.staffId, action: 'customer.exported', entity: 'customer', entityId: c.id });
    const designs = await customerDesignsForExport(tx, c.id);
    const orders = await customerOrdersForExport(tx, c.id);
    const messages = await customerMessagesForExport(tx, c.id);
    const occasions = await occasionsKept(tx, c.id);
    const data: Omit<CustomerExport, 'designs' | 'orders' | 'messages' | 'occasions'> = {
      exportedAt: now.toISOString(),
      shop: c.tenant.nameAr,
      customer: {
        name: c.name,
        mobile: c.mobile,
        homeBranch: c.homeBranch.nameAr,
        vip: c.vip,
        channel: c.channel,
        language: c.language,
        marketingConsent: c.marketingConsent,
        marketingConsentAt: c.marketingConsentAt?.toISOString() ?? null,
        notes: c.notes,
        company: c.isCompany ? { vatNumber: c.vatNumber, poNumber: c.poNumber, address: c.address } : null,
        createdAt: c.createdAt.toISOString(),
      },
      profiles: c.profiles.map((p) => ({
        name: p.name,
        relation: p.relation,
        birthYear: p.birthYear,
        measurements: p.measurementSets.map((s) => ({
          takenAt: s.takenAt.toISOString(),
          source: s.source,
          recordedBy: s.takenBy.nameAr,
          cm: Object.fromEntries(MEASURES.map((m) => [m, s[m] / 10])) as Record<Measure, number>,
        })),
      })),
    };
    return { data, designs, orders, messages, occasions };
  });
  if (!found) return null;

  // The files are read once the transaction is over.
  const designs: CustomerExport['designs'] = [];
  for (const d of found.designs) {
    const approvals = [];
    for (const { signatureKey, imageKey, ...a } of d.approvals) {
      approvals.push({ ...a, signature: await dataUrl(signatureKey), image: await dataUrl(imageKey) });
    }
    designs.push({ ...d, approvals });
  }
  return { ...found.data, designs, orders: found.orders, messages: found.messages, occasions: found.occasions };
}

/** What deleting a customer would keep, or what stops it, for the page that asks to confirm. */
export interface CustomerDeletion {
  /** Orders the shop keeps without the customer's data */
  orders: number;
  /** Orders not yet handed over or cancelled */
  open: number;
  /** Still owed after handovers */
  owed: number;
}

export async function customerDeletion(viewer: Viewer, id: string): Promise<CustomerDeletion | null> {
  assertCanManageShop(viewer);
  if (!isUuid(id)) return null;
  return withTenant(viewer.tenantId, async (tx) => {
    const c = await tx.customer.findFirst({
      where: { id, deletedAt: null },
      select: { orders: { select: { total: true, cancelledAt: true, deliveredAt: true, payments: { select: { amount: true } } } } },
    });
    if (!c) return null;
    const live = c.orders.filter((o) => !o.cancelledAt);
    return {
      orders: c.orders.length,
      open: live.filter((o) => !o.deliveredAt).length,
      owed: live.filter((o) => o.deliveredAt).reduce((sum, o) => sum + Math.max(0, o.total - o.payments.reduce((paid, p) => paid + p.amount, 0)), 0),
    };
  });
}

export type DeleteCustomerResult =
  /** kept: orders the shop keeps, without the customer's data */
  | { ok: true; kept: number }
  | { ok: false; reason: 'notFound' }
  /** Orders not yet handed over or cancelled */
  | { ok: false; reason: 'openOrders'; count: number }
  /** Still owed after a handover (decision 1): the shop keeps the details it needs to collect */
  | { ok: false; reason: 'owed'; amount: number };

/** What stands in for a deleted customer's name on the orders the shop keeps. */
export const DELETED_NAME = '—';

/**
 * Deletes a customer with their profiles, measurement history and designs, on their request
 * (PDPL), then the signatures and pictures of their approvals. The owner's. The audit and
 * access logs keep only ids, so nothing personal stays behind.
 *
 * The shop keeps the orders, payments, invoices and credit notes of a customer who has some
 * (the VAT records, kept six years): they move to a stand-in customer without a name, a number
 * or notes, and their pieces lose their measurements, notes and the designs they came from (the
 * order keeps what was made and its price), and whatever a module wrote about the person (decision 426). A company's tax invoices keep its name, VAT number
 * and address, as the law asks. Not while an order is open or anything is owed.
 */
export async function deleteCustomer(viewer: Viewer, id: string): Promise<DeleteCustomerResult> {
  assertCanManageShop(viewer);
  if (!isUuid(id)) return { ok: false, reason: 'notFound' };
  const deleted = await withTenant(viewer.tenantId, (tx) => deleteCustomerTx(tx, id, { reason: 'request', actorId: viewer.staffId, now: new Date() }));
  // "active" is the retention rule's alone.
  if (!deleted.ok) return deleted.reason === 'active' ? { ok: false, reason: 'notFound' } : deleted;
  await deleteFiles(deleted.keys);
  return { ok: true, kept: deleted.kept };
}

/**
 * Why a customer is deleted: the owner, on the customer's request, or the retention rule, which
 * nobody of the shop runs. The rule's check is made again once the customer is locked: false keeps
 * them (something happened since the job looked, such as an order taken meanwhile).
 */
export type DeletionCause =
  | { reason: 'request'; actorId: string; now: Date }
  | { reason: 'retention'; now: Date; years: number; stillDue: (tx: TenantDb) => Promise<boolean> };

type DeletedInTx = { ok: true; keys: string[]; kept: number } | Exclude<DeleteCustomerResult, { ok: true }> | { ok: false; reason: 'active' };

/**
 * The deletion inside the shop's transaction (deleteCustomer). Returns the stored files to delete
 * once it has committed.
 */
export async function deleteCustomerTx(tx: TenantDb, id: string, by: DeletionCause): Promise<DeletedInTx> {
  // Held until the end, so that no order is taken for them meanwhile.
  const found = await tx.$queryRaw<{ id: string; home_branch_id: string }[]>`SELECT id, home_branch_id FROM customers WHERE id = ${id}::uuid AND deleted_at IS NULL FOR UPDATE`;
  const customer = found[0];
  if (!customer) return { ok: false, reason: 'notFound' };
  if (by.reason === 'retention' && !(await by.stillDue(tx))) return { ok: false, reason: 'active' };
  const orders = await tx.order.findMany({
    where: { customerId: id },
    select: { id: true, total: true, cancelledAt: true, deliveredAt: true, payments: { select: { amount: true } }, items: { select: { id: true } } },
  });
  const open = orders.filter((o) => !o.cancelledAt && !o.deliveredAt).length;
  if (open) return { ok: false, reason: 'openOrders', count: open };
  const owed = orders.reduce((sum, o) => (o.cancelledAt ? sum : sum + Math.max(0, o.total - o.payments.reduce((paid, p) => paid + p.amount, 0))), 0);
  if (owed > 0) return { ok: false, reason: 'owed', amount: owed };

  const keys = await customerApprovalFiles(tx, id);
  if (orders.length) {
    const ids = orders.map((o) => o.id);
    const keeper = await tx.customer.create({
      data: { name: DELETED_NAME, nameKey: '', homeBranchId: customer.home_branch_id, channel: 'receipt', deletedAt: by.now },
      select: { id: true },
    });
    const person = await tx.customerProfile.create({ data: { customerId: keeper.id, name: DELETED_NAME, relation: 'self' }, select: { id: true } });
    await tx.$executeRaw`UPDATE order_items SET snapshot = snapshot - 'measurements', design_id = NULL, design_version = NULL, note = NULL WHERE order_id = ANY(${ids}::uuid[])`;
    await forgetCustomer(tx, orders.flatMap((o) => o.items.map((i) => i.id)));
    await tx.order.updateMany({ where: { id: { in: ids } }, data: { customerId: keeper.id, profileId: person.id, deliveryNote: null } });
    await tx.orderLink.deleteMany({ where: { orderId: { in: ids } } });
  }
  await tx.customer.delete({ where: { id } });
  const after = by.reason === 'retention' ? { ordersKept: orders.length, reason: by.reason, years: by.years } : { ordersKept: orders.length };
  await audit(tx, { actorId: by.reason === 'request' ? by.actorId : null, action: 'customer.deleted', entity: 'customer', entityId: id, after });
  return { ok: true, keys, kept: orders.length };
}
