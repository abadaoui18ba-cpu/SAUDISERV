import 'server-only';
import type { Prisma } from '@/generated/prisma/client';
import {
  checkSpec,
  designPrice,
  parseSpec,
  sameSpec,
  specFields,
  type DesignPrice,
  type DesignSpec,
  type Garment,
  type ShopCatalog,
  type SpecField,
  type SpecProblem,
} from '@/domain/catalog';
import type { Channel, Relation } from '@/domain/customer';
import { approvalLinkState, canApprove, canSend, designNumber, editStartsNewVersion, linkExpiry, type ApprovalLinkState, type DesignStatus } from '@/domain/design';
import { DESIGN_IMAGE, IMAGE_MIME, SIGNATURE, SIGNATURE_MIN_INK } from '@/domain/image';
import { freshness, isChild, MEASURES, type Freshness, type Measure, type Measurements, type Source } from '@/domain/measurements';
import { canDesign } from '@/domain/roles';
import { riyadhYear } from '@/i18n/format';
import { logAccess } from './access-log';
import { audit } from './audit';
import { loadCatalog } from './catalog';
import { nextNumber } from './counters';
import { isUuid, uuidv7 } from './ids';
import { linkHashFor, linkToken, linkUrl } from './link-tokens';
import { approvalByHand, approvalMessage, type MessageRowView } from './messages';
import { once, saveOnce, type SavedBefore, type Send } from './once';
import { inkPixels, readDrawn, writePng } from './png';
import { deleteFile, newShopFileKey, putFile } from './storage';
import { withTenant, type TenantDb } from './tenant';
import { PermissionError, type Viewer } from './permissions';

/**
 * The design studio (brief rule 4): a thobe designed with the customer for one of their
 * people, priced from the shop's catalog, shown on the customer screen or sent as a private
 * link, approved with a signature or sent back with a change request. Approval freezes the
 * version in design_approvals; any later edit starts the next version. Its timeline is
 * design_events, which the app can only add to.
 *
 * The owner and the front desk design (the "take orders" permission).
 */

export function assertStudio(viewer: Viewer): void {
  if (!canDesign(viewer.role)) throw new PermissionError('This role does not design');
}

/** Approval links a shop may send per day (each is a text message). */
export const LINKS_PER_DAY = 100;
/** Wait before the same version of a design can be sent again: the customer gets one message at a time. */
export const RESEND_AFTER_SECONDS = 60;

const MEASURE_SELECT = Object.fromEntries(MEASURES.map((m) => [m, true])) as Record<Measure, true>;
const measuresOf = (row: Measurements): Measurements => Object.fromEntries(MEASURES.map((m) => [m, row[m]])) as Measurements;
const childNow = (birthYear: number | null, now: Date) => isChild(birthYear, now, riyadhYear);

/** Thrown inside a transaction to undo its writes and answer with a refusal. */
class Refusal<R> extends Error {
  constructor(readonly result: R) {
    super('refused');
  }
}

async function refusable<R>(run: () => Promise<R>): Promise<R> {
  try {
    return await run();
  } catch (err) {
    if (err instanceof Refusal) return err.result as R;
    throw err;
  }
}

/** Holds the design's row until the transaction ends, so two people can't act on it at once. */
async function lockDesign(tx: TenantDb, id: string): Promise<void> {
  await tx.$queryRaw`SELECT id FROM designs WHERE id = ${id}::uuid FOR UPDATE`;
}

/* ---------- lists ---------- */

export interface DesignListItem {
  id: string;
  number: number;
  status: DesignStatus;
  version: number;
  updatedAt: Date;
  customerId: string;
  customerName: string;
  profileId: string;
  profileName: string;
  /** Null only if the stored design can't be read */
  spec: DesignSpec | null;
}

const LIST_SELECT = {
  id: true,
  number: true,
  status: true,
  version: true,
  updatedAt: true,
  spec: true,
  customer: { select: { id: true, name: true } },
  profile: { select: { id: true, name: true } },
} as const satisfies Prisma.DesignSelect;

type ListRow = Prisma.DesignGetPayload<{ select: typeof LIST_SELECT }>;

const listItem = (d: ListRow): DesignListItem => ({
  id: d.id,
  number: d.number,
  status: d.status,
  version: d.version,
  updatedAt: d.updatedAt,
  customerId: d.customer.id,
  customerName: d.customer.name,
  profileId: d.profile.id,
  profileName: d.profile.name,
  spec: parseSpec(d.spec),
});

/** Designs shown at most in one list of the studio. */
export const DESIGN_LIST_LIMIT = 50;

export interface StudioLists {
  /** Drafts, sent and sent back, the latest change first */
  open: DesignListItem[];
  /** The latest approvals */
  approved: DesignListItem[];
}

export async function studioLists(viewer: Viewer): Promise<StudioLists> {
  assertStudio(viewer);
  return withTenant(viewer.tenantId, async (tx) => {
    const open = await tx.design.findMany({
      where: { status: { in: ['draft', 'sent', 'changes'] } },
      orderBy: [{ updatedAt: 'desc' }, { id: 'desc' }],
      take: DESIGN_LIST_LIMIT,
      select: LIST_SELECT,
    });
    const approved = await tx.design.findMany({
      where: { status: 'approved' },
      orderBy: [{ updatedAt: 'desc' }, { id: 'desc' }],
      take: 12,
      select: LIST_SELECT,
    });
    return { open: open.map(listItem), approved: approved.map(listItem) };
  });
}

/** A customer's designs, the latest change first. */
export async function customerDesigns(viewer: Viewer, customerId: string): Promise<DesignListItem[]> {
  assertStudio(viewer);
  if (!isUuid(customerId)) return [];
  const rows = await withTenant(viewer.tenantId, (tx) =>
    tx.design.findMany({ where: { customerId }, orderBy: [{ updatedAt: 'desc' }, { id: 'desc' }], take: 100, select: LIST_SELECT }),
  );
  return rows.map(listItem);
}

/** Designs with the customer (sent, or sent back with a change), the latest change first: the home's "Designs waiting" (mbHome). */
export async function designsWaiting(tx: TenantDb, limit: number): Promise<DesignListItem[]> {
  const rows = await tx.design.findMany({ where: { status: { in: ['sent', 'changes'] } }, orderBy: [{ updatedAt: 'desc' }, { id: 'desc' }], take: limit, select: LIST_SELECT });
  return rows.map(listItem);
}

/** Designs sent for approval with no answer since a link went before `sentBefore`, and the one waiting longest. */
export async function unanswered(tx: TenantDb, sentBefore: Date): Promise<{ count: number; oldest: { id: string; personName: string } | null }> {
  // A link the shop hasn't sent itself (decision 342) has no answer to wait for.
  const unsent = { kind: 'approval' as const, byHand: true, status: { not: 'sent' as const }, designLink: { revokedAt: null } };
  const where = { status: 'sent' as const, links: { some: {}, none: { createdAt: { gt: sentBefore } } }, messages: { none: unsent } };
  const count = await tx.design.count({ where });
  const oldest = count ? await tx.design.findFirst({ where, orderBy: [{ updatedAt: 'asc' }, { id: 'asc' }], select: { id: true, profile: { select: { name: true } } } }) : null;
  return { count, oldest: oldest ? { id: oldest.id, personName: oldest.profile.name } : null };
}

/**
 * Designs changed since `changedSince` and not approved yet whose person's measurements would stop
 * the order (rule 3: out of date, estimated or none), the latest change first.
 */
export async function designsToMeasure(tx: TenantDb, changedSince: Date, now: Date): Promise<{ id: string; personName: string; freshness: 'stale' | 'estimated' | 'none' }[]> {
  const rows = await tx.design.findMany({
    where: { status: { not: 'approved' }, updatedAt: { gte: changedSince } },
    orderBy: [{ updatedAt: 'desc' }, { id: 'desc' }],
    take: DESIGN_LIST_LIMIT,
    select: { id: true, customer: { select: CUSTOMER_SELECT }, profile: { select: PROFILE_SELECT } },
  });
  return rows.flatMap((r) => {
    const { freshness } = personOf(r.customer, r.profile, now);
    return freshness.state === 'valid' ? [] : [{ id: r.id, personName: r.profile.name, freshness: freshness.state }];
  });
}

/** The person's latest design that is not approved yet: an order on the phone continues it (M8). */
export async function openDesignId(viewer: Viewer, customerId: string, profileId: string): Promise<string | null> {
  assertStudio(viewer);
  if (!isUuid(customerId) || !isUuid(profileId)) return null;
  const row = await withTenant(viewer.tenantId, (tx) =>
    tx.design.findFirst({
      where: { customerId, profileId, status: { not: 'approved' } },
      orderBy: [{ updatedAt: 'desc' }, { id: 'desc' }],
      select: { id: true },
    }),
  );
  return row?.id ?? null;
}

/* ---------- the person a design is for ---------- */

export interface DesignMeasurements {
  setId: string;
  takenAt: Date;
  source: Source;
  takenByAr: string;
  takenByEn: string | null;
  /** Millimetres */
  values: Measurements;
}

export interface DesignPerson {
  customerId: string;
  customerName: string;
  /** E.164 */
  mobile: string | null;
  channel: Channel;
  profileId: string;
  profileName: string;
  relation: Relation;
  birthYear: number | null;
  child: boolean;
  measurements: DesignMeasurements | null;
  freshness: Freshness;
}

/** The person and their latest measurements, as the studio and orders load them. */
export const PROFILE_SELECT = {
  id: true,
  name: true,
  relation: true,
  birthYear: true,
  measurementSets: {
    orderBy: [{ takenAt: 'desc' }, { id: 'desc' }],
    take: 1,
    select: { id: true, takenAt: true, source: true, ...MEASURE_SELECT, takenBy: { select: { nameAr: true, nameEn: true } } },
  },
} as const satisfies Prisma.CustomerProfileSelect;

export const CUSTOMER_SELECT = { id: true, name: true, mobile: true, channel: true } as const satisfies Prisma.CustomerSelect;

export type ProfileRow = Prisma.CustomerProfileGetPayload<{ select: typeof PROFILE_SELECT }>;
export type CustomerRow = Prisma.CustomerGetPayload<{ select: typeof CUSTOMER_SELECT }>;

export function personOf(customer: CustomerRow, profile: ProfileRow, now: Date): DesignPerson {
  const child = childNow(profile.birthYear, now);
  const set = profile.measurementSets[0] ?? null;
  return {
    customerId: customer.id,
    customerName: customer.name,
    mobile: customer.mobile,
    channel: customer.channel,
    profileId: profile.id,
    profileName: profile.name,
    relation: profile.relation,
    birthYear: profile.birthYear,
    child,
    measurements: set
      ? { setId: set.id, takenAt: set.takenAt, source: set.source, takenByAr: set.takenBy.nameAr, takenByEn: set.takenBy.nameEn, values: measuresOf(set) }
      : null,
    freshness: freshness(set, child, now),
  };
}

export interface NewDesignContext {
  person: DesignPerson;
  catalog: ShopCatalog;
  /** The customer's people, to start a design for another of them */
  profiles: { id: string; name: string }[];
  designs: DesignListItem[];
}

/** What the studio needs to start a design for a customer's person; nothing is saved yet. */
export async function newDesignContext(viewer: Viewer, customerId: string, profileId: string | null): Promise<NewDesignContext | null> {
  assertStudio(viewer);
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
    const designs = await tx.design.findMany({ where: { customerId }, orderBy: [{ updatedAt: 'desc' }, { id: 'desc' }], take: 100, select: LIST_SELECT });
    // The studio shows the person's measurements: opening it is logged like the customer's page.
    await logAccess(tx, viewer, customerId, 'customer.view', now);
    return { person: personOf(customer, profile, now), catalog: await loadCatalog(tx), profiles: customer.profiles, designs: designs.map(listItem) };
  });
}

/* ---------- one design ---------- */

export type DesignEventKind =
  | 'created'
  | 'copied'
  | 'new_version'
  | 'sent'
  | 'approved_counter'
  | 'approved_link'
  | 'change_requested'
  | 'link_stopped';

export interface DesignEventView {
  at: Date;
  version: number;
  kind: DesignEventKind;
  /** Who did it at the shop; none when the customer acted on the link */
  staffNameAr: string | null;
  staffNameEn: string | null;
  note: string | null;
  channel: Channel | null;
}

export interface DesignApprovalView {
  version: number;
  approvedAt: Date;
  channel: 'counter' | 'link';
  staffNameAr: string | null;
  staffNameEn: string | null;
  total: number;
  hasSignature: boolean;
  hasImage: boolean;
}

export interface DesignLinkView {
  version: number;
  createdAt: Date;
  expiresAt: Date;
  openedAt: Date | null;
  revokedAt: Date | null;
  state: ApprovalLinkState;
}

export interface DesignView {
  id: string;
  number: number;
  status: DesignStatus;
  version: number;
  revision: number;
  spec: DesignSpec;
  /** The customer's change request, while the status is "changes" */
  changeNote: string | null;
  createdAt: Date;
  updatedAt: Date;
  person: DesignPerson;
  profiles: { id: string; name: string }[];
  catalog: ShopCatalog;
  /** Today's price; for an approved version, the price it was approved at */
  price: DesignPrice | null;
  /** The approval of the current version, once approved */
  approval: DesignApprovalView | null;
  /** The latest approval link of the current version */
  link: DesignLinkView | null;
  /** The message with that link, when the shop sends it itself (decision 342) */
  message: MessageRowView | null;
  /** Newest first */
  events: DesignEventView[];
  /** The customer's designs, this one included */
  designs: DesignListItem[];
}

/** Stored in design_approvals.snapshot: everything the customer approved, as it was. */
export interface ApprovalSnapshot {
  number: number;
  version: number;
  spec: DesignSpec;
  garment: Garment;
  price: DesignPrice;
  person: { profileId: string; name: string; relation: Relation; birthYear: number | null; child: boolean };
  /** The latest measurements when it was approved, and whether they were still valid */
  measurements: { setId: string; takenAt: string; source: Source; mm: Measurements; state: Freshness['state'] } | null;
}

function snapshotPrice(snapshot: unknown): DesignPrice | null {
  const price = (snapshot as Partial<ApprovalSnapshot> | null)?.price;
  return price && Array.isArray(price.lines) && typeof price.total === 'number' ? price : null;
}

export async function getDesign(viewer: Viewer, id: string): Promise<DesignView | null> {
  assertStudio(viewer);
  if (!isUuid(id)) return null;
  const now = new Date();
  return withTenant(viewer.tenantId, async (tx) => {
    const d = await tx.design.findUnique({
      where: { id },
      select: {
        id: true,
        number: true,
        status: true,
        version: true,
        revision: true,
        spec: true,
        changeNote: true,
        createdAt: true,
        updatedAt: true,
        customer: { select: { ...CUSTOMER_SELECT, profiles: { orderBy: [{ sortOrder: 'asc' }, { createdAt: 'asc' }], select: { id: true, name: true } } } },
        profile: { select: PROFILE_SELECT },
        events: { orderBy: [{ at: 'desc' }, { id: 'desc' }], take: 100, select: { at: true, version: true, kind: true, staffId: true, note: true, channel: true } },
        approvals: {
          orderBy: { version: 'desc' },
          take: 1,
          select: { version: true, approvedAt: true, channel: true, staffId: true, total: true, snapshot: true, signatureKey: true, imageKey: true },
        },
        links: { orderBy: [{ createdAt: 'desc' }, { id: 'desc' }], take: 1, select: { version: true, createdAt: true, expiresAt: true, openedAt: true, revokedAt: true } },
      },
    });
    const spec = d ? parseSpec(d.spec) : null;
    if (!d || !spec) return null;

    const staffIds = [...new Set([...d.events.map((e) => e.staffId), d.approvals[0]?.staffId].filter((s): s is string => !!s))];
    const staff = staffIds.length ? await tx.staff.findMany({ where: { id: { in: staffIds } }, select: { id: true, nameAr: true, nameEn: true } }) : [];
    const nameOf = (sid: string | null) => staff.find((s) => s.id === sid) ?? null;

    const catalog = await loadCatalog(tx);
    const person = personOf(d.customer, d.profile, now);
    const approvalRow = d.status === 'approved' && d.approvals[0]?.version === d.version ? d.approvals[0] : null;
    const link = d.links[0]?.version === d.version ? d.links[0] : null;
    const designs = await tx.design.findMany({ where: { customerId: d.customer.id }, orderBy: [{ updatedAt: 'desc' }, { id: 'desc' }], take: 100, select: LIST_SELECT });
    await logAccess(tx, viewer, d.customer.id, 'customer.view', now);

    return {
      id: d.id,
      number: d.number,
      status: d.status,
      version: d.version,
      revision: d.revision,
      spec,
      changeNote: d.status === 'changes' ? d.changeNote : null,
      createdAt: d.createdAt,
      updatedAt: d.updatedAt,
      person,
      profiles: d.customer.profiles,
      catalog,
      price: approvalRow ? snapshotPrice(approvalRow.snapshot) : designPrice(spec, catalog, person.child),
      approval: approvalRow
        ? {
            version: approvalRow.version,
            approvedAt: approvalRow.approvedAt,
            channel: approvalRow.channel,
            staffNameAr: nameOf(approvalRow.staffId)?.nameAr ?? null,
            staffNameEn: nameOf(approvalRow.staffId)?.nameEn ?? null,
            total: approvalRow.total,
            hasSignature: !!approvalRow.signatureKey,
            hasImage: !!approvalRow.imageKey,
          }
        : null,
      link: link ? { ...link, state: approvalLinkState(link, d, now) } : null,
      message: link ? await approvalByHand(tx, d.id, now) : null,
      events: d.events.map((e) => ({
        at: e.at,
        version: e.version,
        kind: e.kind,
        staffNameAr: nameOf(e.staffId)?.nameAr ?? null,
        staffNameEn: nameOf(e.staffId)?.nameEn ?? null,
        note: e.note,
        channel: e.channel,
      })),
      designs: designs.map(listItem),
    };
  });
}

/* ---------- saving ---------- */

export type SpecInput = Partial<Record<SpecField, string>>;

/** newVersion: the change started the next version; revision: the design's, after the change */
type SavedDesign = { ok: true; id: string; version: number; revision: number; newVersion: boolean };

type SaveDesignAnswer =
  | SavedDesign
  /** stale: someone changed the design since it was opened; unchanged: nothing to save */
  | { ok: false; reason: 'notFound' | 'stale' | 'unchanged' }
  | { ok: false; reason: 'invalid'; problems: Partial<Record<SpecField, SpecProblem>> };

export type SaveDesignResult = SaveDesignAnswer | SavedBefore<SavedDesign>;

/** Starts a design for one of the customer's people (studio.js dzMake), as chosen in the studio. */
export async function createDesign(viewer: Viewer, customerId: string, profileId: string, input: SpecInput, send: Send | null = null): Promise<SaveDesignResult> {
  assertStudio(viewer);
  if (!isUuid(customerId) || !isUuid(profileId)) return { ok: false, reason: 'notFound' };
  return saveOnce(viewer.tenantId, send, `design:${profileId}`, (tx) => createIn(tx, viewer, customerId, profileId, input));
}

async function createIn(tx: TenantDb, viewer: Viewer, customerId: string, profileId: string, input: SpecInput): Promise<SaveDesignAnswer> {
  const profile = await tx.customerProfile.findFirst({ where: { id: profileId, customerId, customer: { deletedAt: null } }, select: { id: true } });
  if (!profile) return { ok: false, reason: 'notFound' };
  const check = checkSpec(input, await loadCatalog(tx));
  if (!check.ok) return { ok: false, reason: 'invalid', problems: check.problems };
  const design = await tx.design.create({
    data: { number: await nextNumber(tx, 'design'), customerId, profileId, spec: { ...check.spec }, createdById: viewer.staffId },
    select: { id: true, revision: true },
  });
  await tx.designEvent.create({ data: { designId: design.id, version: 1, kind: 'created', staffId: viewer.staffId } });
  await tx.customer.update({ where: { id: customerId }, data: { updatedAt: new Date() } });
  return { ok: true, id: design.id, version: 1, revision: design.revision, newVersion: false };
}

/**
 * Saves the studio's choices. A draft keeps its version; once the customer has seen the
 * version (sent, change requested) or approved it, the version stays as it was and the
 * changes start the next one, which needs approval again (brief rule 4).
 */
export async function saveDesign(viewer: Viewer, id: string, revision: number, input: SpecInput, send: Send | null = null): Promise<SaveDesignResult> {
  assertStudio(viewer);
  if (!isUuid(id)) return { ok: false, reason: 'notFound' };
  return saveOnce(viewer.tenantId, send, `design:${id}`, (tx) => saveIn(tx, viewer, id, revision, input));
}

async function saveIn(tx: TenantDb, viewer: Viewer, id: string, revision: number, input: SpecInput): Promise<SaveDesignAnswer> {
  await lockDesign(tx, id);
  const d = await tx.design.findUnique({ where: { id }, select: { status: true, version: true, revision: true, spec: true, customerId: true } });
  if (!d) return { ok: false, reason: 'notFound' };
  if (d.revision !== revision) return { ok: false, reason: 'stale' };
  const check = checkSpec(input, await loadCatalog(tx));
  if (!check.ok) return { ok: false, reason: 'invalid', problems: check.problems };
  const before = parseSpec(d.spec);
  if (before && sameSpec(before, check.spec)) return { ok: false, reason: 'unchanged' };

  const newVersion = editStartsNewVersion(d.status);
  const version = newVersion ? d.version + 1 : d.version;
  await tx.design.update({
    where: { id },
    data: { spec: { ...check.spec }, revision: d.revision + 1, ...(newVersion ? { version, status: 'draft', changeNote: null } : {}) },
  });
  if (newVersion) await tx.designEvent.create({ data: { designId: id, version, kind: 'new_version', staffId: viewer.staffId } });
  await tx.customer.update({ where: { id: d.customerId }, data: { updatedAt: new Date() } });
  return { ok: true, id, version, revision: d.revision + 1, newVersion };
}

export type CopyDesignResult = { ok: true; id: string } | { ok: false; reason: 'notFound' } | SavedBefore<{ ok: true; id: string }>;

/** A new draft with the same choices for the same person (the prototype's "copy in another colour"). */
export async function copyDesign(viewer: Viewer, id: string, send: Send | null = null): Promise<CopyDesignResult> {
  assertStudio(viewer);
  if (!isUuid(id)) return { ok: false, reason: 'notFound' };
  return saveOnce(viewer.tenantId, send, `copy:${id}`, async (tx): Promise<CopyDesignResult> => {
    const d = await tx.design.findUnique({ where: { id }, select: { number: true, customerId: true, profileId: true, spec: true } });
    const spec = d ? parseSpec(d.spec) : null;
    if (!d || !spec) return { ok: false, reason: 'notFound' };
    const copy = await tx.design.create({
      data: { number: await nextNumber(tx, 'design'), customerId: d.customerId, profileId: d.profileId, spec: { ...spec }, createdById: viewer.staffId },
      select: { id: true },
    });
    await tx.designEvent.create({ data: { designId: copy.id, version: 1, kind: 'copied', staffId: viewer.staffId, note: designNumber(d.number) } });
    await tx.customer.update({ where: { id: d.customerId }, data: { updatedAt: new Date() } });
    return { ok: true, id: copy.id };
  });
}

/* ---------- the approval link ---------- */

/** Why a design can't be shown to the customer as it stands. */
type PriceProblem = 'noPrice' | 'notOffered';

/** The design priced from today's catalog, if every choice is still on offer. */
function priceNow(spec: DesignSpec, catalog: ShopCatalog, child: boolean): { ok: true; price: DesignPrice } | { ok: false; reason: PriceProblem } {
  if (!checkSpec(specFields(spec), catalog).ok) return { ok: false, reason: 'notOffered' };
  const price = designPrice(spec, catalog, child);
  return price ? { ok: true, price } : { ok: false, reason: 'noPrice' };
}

export type SendDesignResult =
  /** The link, which can also be copied; its message is on its way, or (byHand) written out for the shop to send */
  | { ok: true; url: string; mobile: string; byHand: boolean }
  | { ok: false; reason: 'notFound' | 'stale' | 'approved' | 'noMobile' | 'noMessages' | 'dailyLimit' | PriceProblem }
  | { ok: false; reason: 'tooSoon'; seconds: number };

/** What sending it saves: the link's id, from which the link itself is made again, and never the link. */
type SentLink = { ok: true; linkId: string; byHand: boolean };

/**
 * Sends the design for approval: a private link, in a message in the customer's language on the
 * channel they chose (src/server/messages.ts). A newer link replaces the one before.
 */
export async function sendDesign(viewer: Viewer, id: string, revision: number, send: Send | null = null): Promise<SendDesignResult> {
  assertStudio(viewer);
  if (!isUuid(id)) return { ok: false, reason: 'notFound' };
  return withTenant(viewer.tenantId, async (tx): Promise<SendDesignResult> => {
    const sent = await once(tx, send, `link:${id}`, () => sendIn(tx, viewer, id, revision, new Date()));
    if (!sent.ok && sent.reason !== 'savedBefore') return sent;
    // The form holds only the revision it showed: whatever changed since, that send made the link.
    const link = sent.ok ? sent : sent.saved;
    const d = await tx.design.findUnique({ where: { id }, select: { customer: { select: { mobile: true } } } });
    return { ok: true, url: linkUrl('design', linkToken('design', link.linkId)), mobile: d?.customer.mobile ?? '', byHand: link.byHand };
  });
}

type SendRefusal = Extract<SendDesignResult, { ok: false }>;

async function sendIn(tx: TenantDb, viewer: Viewer, id: string, revision: number, now: Date): Promise<SentLink | SendRefusal> {
  const linkId = uuidv7();
  await lockDesign(tx, id);
  const d = await tx.design.findUnique({
    where: { id },
    select: {
      number: true,
      status: true,
      version: true,
      revision: true,
      spec: true,
      customer: { select: { mobile: true, channel: true } },
      profile: { select: { birthYear: true } },
    },
  });
  const spec = d ? parseSpec(d.spec) : null;
  if (!d || !spec) return { ok: false, reason: 'notFound' };
  if (d.revision !== revision) return { ok: false, reason: 'stale' };
  if (!canSend(d.status)) return { ok: false, reason: 'approved' };
  if (!d.customer.mobile) return { ok: false, reason: 'noMobile' };
  if (d.customer.channel === 'receipt') return { ok: false, reason: 'noMessages' };
  const priced = priceNow(spec, await loadCatalog(tx), childNow(d.profile.birthYear, now));
  if (!priced.ok) return priced;

  // A double tap is already stale (sending moves the revision on). This wait is for sending the
  // same version again; a new version, after a change, can go at once.
  const last = await tx.designEvent.findFirst({ where: { designId: id, version: d.version, kind: 'sent' }, orderBy: { at: 'desc' }, select: { at: true } });
  const waitMs = last ? last.at.getTime() + RESEND_AFTER_SECONDS * 1000 - now.getTime() : 0;
  if (waitMs > 0) return { ok: false, reason: 'tooSoon', seconds: Math.ceil(waitMs / 1000) };
  const sentToday = await tx.designEvent.count({ where: { kind: 'sent', at: { gt: new Date(now.getTime() - 86_400_000) } } });
  if (sentToday >= LINKS_PER_DAY) return { ok: false, reason: 'dailyLimit' };

  await tx.designLink.updateMany({ where: { designId: id, revokedAt: null }, data: { revokedAt: now } });
  await tx.designLink.create({
    data: { id: linkId, tokenHash: linkHashFor('design', linkId), designId: id, version: d.version, createdById: viewer.staffId, createdAt: now, expiresAt: linkExpiry(now) },
  });
  await tx.design.update({ where: { id }, data: { status: 'sent', revision: d.revision + 1, changeNote: null } });
  const message = await approvalMessage(tx, viewer.tenantId, { designId: id, designLinkId: linkId, designNumber: designNumber(d.number), actorId: viewer.staffId, now });
  const byHand = message.ok && message.byHand;
  // The channel says how the link went: one the shop sends itself hasn't gone yet.
  await tx.designEvent.create({ data: { designId: id, version: d.version, kind: 'sent', staffId: viewer.staffId, channel: byHand ? null : d.customer.channel, at: now } });
  return { ok: true, linkId, byHand };
}

export type StopLinkResult = { ok: true } | { ok: false; reason: 'notFound' | 'noLink' };

/** Stops the design's approval link, e.g. sent to the wrong number. The customer sees it stopped. */
export async function stopLink(viewer: Viewer, id: string): Promise<StopLinkResult> {
  assertStudio(viewer);
  if (!isUuid(id)) return { ok: false, reason: 'notFound' };
  const now = new Date();
  return withTenant(viewer.tenantId, async (tx): Promise<StopLinkResult> => {
    await lockDesign(tx, id);
    const d = await tx.design.findUnique({ where: { id }, select: { version: true, revision: true } });
    if (!d) return { ok: false, reason: 'notFound' };
    const stopped = await tx.designLink.updateMany({ where: { designId: id, revokedAt: null, expiresAt: { gt: now } }, data: { revokedAt: now } });
    if (!stopped.count) return { ok: false, reason: 'noLink' };
    await tx.design.update({ where: { id }, data: { revision: d.revision + 1 } });
    await tx.designEvent.create({ data: { designId: id, version: d.version, kind: 'link_stopped', staffId: viewer.staffId, at: now } });
    return { ok: true };
  });
}

/* ---------- approval ---------- */

export interface ApprovalFiles {
  /** The signature, PNG 640 × 200 with transparency */
  signature: Uint8Array;
  /** The front view the customer saw, PNG 384 × 576 */
  image: Uint8Array;
}

/** closed: the link was stopped, replaced or ran out while the customer had it open */
export type ApproveProblem = 'notFound' | 'stale' | 'closed' | 'approved' | 'priceChanged' | 'signature' | 'image' | PriceProblem;
export type ApproveResult = { ok: true } | { ok: false; reason: ApproveProblem };

/** How the approval came: the counter screen (a staff member) or the customer's link. */
export type ApprovalVia = { channel: 'counter'; staffId: string; revision: number } | { channel: 'link'; linkId: string };

type CheckedFiles = { signature: Uint8Array; image: Uint8Array };

/**
 * The signature and picture, read by content (a PNG of the exact size, and ink in the signature
 * box) and written again here: what is stored is a PNG this server made from the pixels, never
 * the bytes that were sent (src/server/png.ts). A signature that can't be read is refused.
 */
export function checkApprovalFiles(files: ApprovalFiles): { ok: true; files: CheckedFiles } | { ok: false; reason: 'signature' | 'image' } {
  const signature = readDrawn(files.signature, SIGNATURE);
  if (!signature?.alpha || inkPixels(signature) < SIGNATURE_MIN_INK) return { ok: false, reason: 'signature' };
  const image = readDrawn(files.image, DESIGN_IMAGE);
  if (!image) return { ok: false, reason: 'image' };
  return { ok: true, files: { signature: writePng(signature), image: writePng(image) } };
}

/** Deletes stored files, logging rather than failing: a leftover file is found by its key prefix. */
export async function deleteFiles(keys: (string | null | undefined)[]): Promise<void> {
  const results = await Promise.allSettled(keys.filter((k): k is string => !!k).map((k) => deleteFile(k)));
  for (const r of results) if (r.status === 'rejected') console.error('[storage] file not deleted', r.reason);
}

/**
 * Approves the design's current version with the customer's signature: stores the signature
 * and the picture, then freezes the version, its price, the person and their measurements.
 * The total the customer was shown must still be the price; if the shop changed a price in
 * between, the customer sees the new one first.
 */
export async function approveDesign(tenantId: string, designId: string, via: ApprovalVia, shownTotal: number, files: ApprovalFiles): Promise<ApproveResult> {
  return withApprovalFiles(tenantId, files, async (tx, keys): Promise<ApproveResult> => {
    await freezeApproval(tx, designId, via, shownTotal, keys, new Date());
    return { ok: true };
  });
}

/**
 * Stores the signature and the picture, then runs the approval in one transaction of the
 * shop. A refusal (thrown as Refusal) undoes the transaction, and the files are removed.
 */
async function withApprovalFiles<R extends { ok: boolean }>(
  tenantId: string,
  files: ApprovalFiles,
  approve: (tx: TenantDb, keys: { signatureKey: string; imageKey: string }) => Promise<R>,
): Promise<R | { ok: false; reason: 'signature' | 'image' }> {
  const checked = checkApprovalFiles(files);
  if (!checked.ok) return checked;

  const signatureKey = newShopFileKey(tenantId, 'signature', 'png');
  const imageKey = newShopFileKey(tenantId, 'design', 'png');
  try {
    await putFile(signatureKey, checked.files.signature, IMAGE_MIME.png);
    await putFile(imageKey, checked.files.image, IMAGE_MIME.png);
  } catch (err) {
    await deleteFiles([signatureKey, imageKey]);
    throw err;
  }

  let result: R;
  try {
    result = await refusable(() => withTenant(tenantId, (tx) => approve(tx, { signatureKey, imageKey })));
  } catch (err) {
    await deleteFiles([signatureKey, imageKey]);
    throw err;
  }
  if (!result.ok) await deleteFiles([signatureKey, imageKey]);
  return result;
}

/** The approval itself, inside the shop's transaction; refusals undo it. */
export async function freezeApproval(
  tx: TenantDb,
  designId: string,
  via: ApprovalVia,
  shownTotal: number,
  keys: { signatureKey: string | null; imageKey: string | null },
  now: Date,
): Promise<void> {
  const refuse = (reason: ApproveProblem): never => {
    throw new Refusal<ApproveResult>({ ok: false, reason });
  };
  await lockDesign(tx, designId);
  const d = await tx.design.findUnique({
    where: { id: designId },
    select: { number: true, status: true, version: true, revision: true, spec: true, customerId: true, profile: { select: PROFILE_SELECT } },
  });
  const spec = d ? parseSpec(d.spec) : null;
  if (!d || !spec) return refuse('notFound');
  if (!canApprove(d.status)) return refuse('approved');
  if (via.channel === 'counter' && d.revision !== via.revision) return refuse('stale');
  if (via.channel === 'link') {
    const link = await tx.designLink.findUnique({ where: { id: via.linkId }, select: { designId: true, version: true, expiresAt: true, revokedAt: true } });
    if (!link || link.designId !== designId || approvalLinkState(link, d, now) !== 'open') return refuse('closed');
  }

  const child = childNow(d.profile.birthYear, now);
  const priced = priceNow(spec, await loadCatalog(tx), child);
  if (!priced.ok) return refuse(priced.reason);
  if (priced.price.total !== shownTotal) return refuse('priceChanged');

  const set = d.profile.measurementSets[0] ?? null;
  const garmentLine = priced.price.lines.find((l) => l.kind === 'garment');
  const snapshot: ApprovalSnapshot = {
    number: d.number,
    version: d.version,
    spec,
    garment: garmentLine?.kind === 'garment' ? garmentLine.garment : 'thobe',
    price: priced.price,
    person: { profileId: d.profile.id, name: d.profile.name, relation: d.profile.relation, birthYear: d.profile.birthYear, child },
    measurements: set
      ? { setId: set.id, takenAt: set.takenAt.toISOString(), source: set.source, mm: measuresOf(set), state: freshness(set, child, now).state }
      : null,
  };

  await tx.design.update({ where: { id: designId }, data: { status: 'approved', revision: d.revision + 1, changeNote: null } });
  await tx.designApproval.create({
    data: {
      designId,
      version: d.version,
      approvedAt: now,
      channel: via.channel,
      staffId: via.channel === 'counter' ? via.staffId : null,
      linkId: via.channel === 'link' ? via.linkId : null,
      snapshot: snapshot as unknown as Prisma.InputJsonValue,
      total: priced.price.total,
      ...keys,
    },
  });
  await tx.designEvent.create({
    data: {
      designId,
      version: d.version,
      at: now,
      kind: via.channel === 'counter' ? 'approved_counter' : 'approved_link',
      staffId: via.channel === 'counter' ? via.staffId : null,
      linkId: via.channel === 'link' ? via.linkId : null,
    },
  });
  // Through the link nobody of the shop did it: the customer approved on their own phone.
  await audit(tx, {
    actorId: via.channel === 'counter' ? via.staffId : null,
    action: 'design.approved',
    entity: 'design',
    entityId: designId,
    after: { number: d.number, version: d.version, channel: via.channel, total: priced.price.total, customerId: d.customerId },
  });
  await tx.customer.update({ where: { id: d.customerId }, data: { updatedAt: now } });
}

/**
 * What the customer approves on the shop's screen: a saved design, with the choices as the
 * screen showed them (saved first if they changed, which may start the next version), or a
 * design not saved yet, created and approved together.
 */
export type CounterApproval = { id: string; revision: number; input?: SpecInput } | { customerId: string; profileId: string; input: SpecInput };

/** The design, or the customer and profile, a counter approval is for: bound into the page's form, so checked as sent. */
export function isCounterTarget(target: unknown): target is { id: string } | { customerId: string; profileId: string } {
  if (typeof target !== 'object' || target === null) return false;
  return 'id' in target ? isUuid(target.id) : 'customerId' in target && 'profileId' in target && isUuid(target.customerId) && isUuid(target.profileId);
}

export type CounterApproveResult =
  | { ok: true; id: string; number: number; version: number }
  | { ok: false; reason: ApproveProblem }
  | { ok: false; reason: 'invalid'; problems: Partial<Record<SpecField, SpecProblem>> };

/**
 * Approval on the shop's customer screen: the customer signs at the counter. Saving the
 * choices and approving them happen in one transaction: either both or neither.
 */
export async function approveAtCounter(
  viewer: Viewer,
  target: CounterApproval,
  shownTotal: number,
  files: ApprovalFiles,
  send: Send | null = null,
): Promise<CounterApproveResult> {
  assertStudio(viewer);
  if (!isCounterTarget(target)) return { ok: false, reason: 'notFound' };
  return withApprovalFiles(viewer.tenantId, files, async (tx, keys): Promise<CounterApproveResult> => {
    const about = 'id' in target ? target.id : target.profileId;
    let approvedNow = false;
    const result = await once(tx, send, `approval:${about}`, async () => {
      const approved = await approveIn(tx, viewer, target, shownTotal, keys);
      approvedNow = true;
      return approved;
    });
    // Approved the first time this was sent: the files sent with it then are the ones kept.
    if (!approvedNow) await deleteFiles([keys.signatureKey, keys.imageKey]);
    return result.ok ? result : result.saved;
  });
}

type CounterApproved = Extract<CounterApproveResult, { ok: true }>;

/** Saves the choices and approves them, inside the shop's transaction; a refusal undoes both. */
async function approveIn(
  tx: TenantDb,
  viewer: Viewer,
  target: CounterApproval,
  shownTotal: number,
  keys: { signatureKey: string; imageKey: string },
): Promise<CounterApproved> {
  const refuse = (result: Exclude<SaveDesignAnswer, { ok: true }>): never => {
    // "unchanged" is not a refusal here (the choices are approved as saved); it can't reach this.
    throw new Refusal<CounterApproveResult>(result.reason === 'invalid' ? result : { ok: false, reason: result.reason === 'unchanged' ? 'stale' : result.reason });
  };
  let id: string;
  let revision: number;
  if ('id' in target) {
    id = target.id;
    revision = target.revision;
    if (target.input) {
      const saved = await saveIn(tx, viewer, id, revision, target.input);
      if (saved.ok) revision = saved.revision;
      else if (saved.reason !== 'unchanged') refuse(saved);
    }
  } else {
    const created = await createIn(tx, viewer, target.customerId, target.profileId, target.input);
    if (!created.ok) return refuse(created);
    id = created.id;
    revision = created.revision;
  }
  await freezeApproval(tx, id, { channel: 'counter', staffId: viewer.staffId, revision }, shownTotal, keys, new Date());
  const d = await tx.design.findUniqueOrThrow({ where: { id }, select: { number: true, version: true } });
  return { ok: true, id, number: d.number, version: d.version };
}

/* ---------- files ---------- */

export type ApprovalFileKind = 'signature' | 'image';

/** The stored signature or picture of a design's approval, for the shop. */
export async function approvalFileKey(viewer: Viewer, id: string, version: number, kind: ApprovalFileKind): Promise<string | null> {
  assertStudio(viewer);
  if (!isUuid(id) || !Number.isInteger(version) || version < 1) return null;
  const row = await withTenant(viewer.tenantId, (tx) =>
    tx.designApproval.findFirst({ where: { designId: id, version }, select: { signatureKey: true, imageKey: true } }),
  );
  return (kind === 'signature' ? row?.signatureKey : row?.imageKey) ?? null;
}

/** Keys of the files of a customer's approvals, to delete with the customer. */
export async function customerApprovalFiles(tx: TenantDb, customerId: string): Promise<string[]> {
  const rows = await tx.designApproval.findMany({ where: { design: { customerId } }, select: { signatureKey: true, imageKey: true } });
  return rows.flatMap((r) => [r.signatureKey, r.imageKey]).filter((k): k is string => !!k);
}

/** A customer's designs and approvals, for the export of their data. */
export interface DesignExport {
  number: string;
  person: string;
  status: DesignStatus;
  version: number;
  spec: DesignSpec | null;
  createdAt: string;
  approvals: {
    version: number;
    approvedAt: string;
    channel: 'counter' | 'link';
    total: number;
    snapshot: unknown;
    signatureKey: string | null;
    imageKey: string | null;
  }[];
}

export async function customerDesignsForExport(tx: TenantDb, customerId: string): Promise<DesignExport[]> {
  const rows = await tx.design.findMany({
    where: { customerId },
    orderBy: { number: 'asc' },
    select: {
      number: true,
      status: true,
      version: true,
      spec: true,
      createdAt: true,
      profile: { select: { name: true } },
      approvals: {
        orderBy: { version: 'asc' },
        select: { version: true, approvedAt: true, channel: true, total: true, snapshot: true, signatureKey: true, imageKey: true },
      },
    },
  });
  return rows.map((d) => ({
    number: designNumber(d.number),
    person: d.profile.name,
    status: d.status,
    version: d.version,
    spec: parseSpec(d.spec),
    createdAt: d.createdAt.toISOString(),
    approvals: d.approvals.map((a) => ({ ...a, approvedAt: a.approvedAt.toISOString() })),
  }));
}
