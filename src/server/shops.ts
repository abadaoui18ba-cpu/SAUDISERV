import 'server-only';
import { checkLogo, IMAGE_EXTENSION, IMAGE_MIME, type LogoCheck } from '@/domain/image';
import { WORKSHOP_ROLES } from '@/domain/roles';
import { FIRST_BRANCH, hasWebAddress, MAX_SHOPS_PER_PERSON, vatStatus } from '@/domain/shop';
import { trialEndsFrom } from '@/domain/subscription';
import { audit } from './audit';
import { uuidv7 } from './ids';
import { LOCK } from './locks';
import { deleteFile, getFile, newShopFileKey, putFile, type StoredFile } from './storage';
import { withTenant, type TenantDb } from './tenant';
import { assertCanManageShop, type Viewer } from './permissions';

export interface NewShopInput {
  shopNameAr: string;
  shopNameEn: string | null;
  ownerNameAr: string;
  /**
   * How Khayt's team reaches the owner (decision 376), in E.164. Nobody checked it, so it is never
   * their account's: only their contact number in the shop. Null from a page older than the field.
   */
  ownerMobile: string | null;
}

/** A shop name that carries a web address (src/domain/shop.ts), and which of the two. */
export type NameWithLink = { ok: false; reason: 'webAddress'; field: 'nameAr' | 'nameEn' };

/** Checked before an account is made with its shop, so a refused name doesn't leave an account without one. */
export function webAddressIn(nameAr: string, nameEn: string | null): NameWithLink | null {
  if (hasWebAddress(nameAr)) return { ok: false, reason: 'webAddress', field: 'nameAr' };
  if (nameEn && hasWebAddress(nameEn)) return { ok: false, reason: 'webAddress', field: 'nameEn' };
  return null;
}

export type CreateShopResult = { ok: true; tenantId: string } | { ok: false; reason: 'tooManyShops' } | NameWithLink;

/**
 * How many open places as an owner the person has, in any shop. The transaction may see their own
 * places for this one query (staff_own_seat, as listMemberships does), then only its shop's again.
 */
async function shopsOwned(tx: TenantDb, userId: string): Promise<number> {
  await tx.$executeRaw`SELECT set_config('app.user_id', ${userId}, true)`;
  const [row] = await tx.$queryRaw<{ n: number }[]>`SELECT count(*)::int AS n FROM staff WHERE user_id = ${userId}::uuid AND active AND role = 'owner'`;
  await tx.$executeRaw`SELECT set_config('app.user_id', '', true)`;
  return row?.n ?? 0;
}

/**
 * Sign-up: a new shop with its first branch (a showroom) and the person as its owner.
 * `account` is the one just made, or the session's. One at a time per person: the lock is
 * held until the new shop is in, so a second sign-up at the same moment counts it. All on one
 * database connection: one that held a connection while asking for another could, with many at
 * once, leave none for anybody.
 */
export async function createShop(account: { userId: string }, input: NewShopInput): Promise<CreateShopResult> {
  const link = webAddressIn(input.shopNameAr, input.shopNameEn);
  if (link) return link;
  const tenantId = uuidv7();
  return withTenant(tenantId, async (tx): Promise<CreateShopResult> => {
    await tx.$executeRaw`SELECT pg_advisory_xact_lock(${LOCK.signUp}::int, hashtext(${account.userId}))`;
    if ((await shopsOwned(tx, account.userId)) >= MAX_SHOPS_PER_PERSON) return { ok: false, reason: 'tooManyShops' };
    // Its free days start as it is made, on one clock (decision 293).
    const now = new Date();
    await tx.tenant.create({ data: { nameAr: input.shopNameAr, nameEn: input.shopNameEn, createdAt: now, trialStartsAt: now, trialEndsAt: trialEndsFrom(now) } });
    const branch = await tx.branch.create({ data: { ...FIRST_BRANCH } });
    const owner = await tx.staff.create({
      data: { branchId: branch.id, nameAr: input.ownerNameAr, mobile: input.ownerMobile, role: 'owner', userId: account.userId },
    });
    await audit(tx, {
      actorId: owner.id,
      action: 'shop.created',
      entity: 'tenant',
      entityId: tenantId,
      after: { nameAr: input.shopNameAr, nameEn: input.shopNameEn },
    });
    return { ok: true, tenantId };
  });
}

export interface ShopProfile {
  nameAr: string;
  nameEn: string | null;
  crNumber: string | null;
  vatNumber: string | null;
  noVat: boolean;
  logoKey: string | null;
  isDemo: boolean;
}

export async function getShopProfile(viewer: Viewer): Promise<ShopProfile> {
  return withTenant(viewer.tenantId, async (tx) => {
    const shop = await tx.tenant.findUniqueOrThrow({
      where: { id: viewer.tenantId },
      select: { nameAr: true, nameEn: true, crNumber: true, vatNumber: true, noVat: true, logoKey: true, isDemo: true },
    });
    return shop;
  });
}

export interface ShopProfileInput {
  nameAr: string;
  nameEn: string | null;
  crNumber: string | null;
  vatNumber: string | null;
  /** The shop isn't registered for VAT (decision 350): only without a number */
  noVat: boolean;
}

export type UpdateShopResult = { ok: true } | NameWithLink | { ok: false; reason: 'vatBoth' };

/**
 * The shop's names, registration and VAT. A shop that wasn't registered for VAT and gives its
 * number starts issuing tax invoices from then: the orders taken before owe none (decision 351).
 */
export async function updateShopProfile(viewer: Viewer, input: ShopProfileInput): Promise<UpdateShopResult> {
  assertCanManageShop(viewer);
  const link = webAddressIn(input.nameAr, input.nameEn);
  if (link) return link;
  if (input.noVat && input.vatNumber) return { ok: false, reason: 'vatBoth' };
  await withTenant(viewer.tenantId, async (tx) => {
    const before = await tx.tenant.findUniqueOrThrow({
      where: { id: viewer.tenantId },
      select: { nameAr: true, nameEn: true, crNumber: true, vatNumber: true, noVat: true },
    });
    const registers = vatStatus(before) === 'notRegistered' && vatStatus(input) === 'registered';
    await tx.tenant.update({ where: { id: viewer.tenantId }, data: { ...input, ...(registers ? { invoicesFrom: new Date() } : {}) } });
    await audit(tx, { actorId: viewer.staffId, action: 'shop.updated', entity: 'tenant', entityId: viewer.tenantId, before, after: { ...input } });
  });
  return { ok: true };
}

/** Whether the shop's prices include VAT (decision 350), inside its transaction. */
export async function chargesVat(tx: TenantDb): Promise<boolean> {
  const shop = await tx.tenant.findFirstOrThrow({ select: { vatNumber: true } });
  return shop.vatNumber !== null;
}

export type LogoResult = { ok: true } | { ok: false; reason: Extract<LogoCheck, { ok: false }>['reason'] | 'storage' };

/** Points the shop at a new logo (or none) and returns the key it pointed at before. */
async function swapLogoKey(viewer: Viewer, key: string | null): Promise<string | null> {
  return withTenant(viewer.tenantId, async (tx) => {
    const { logoKey } = await tx.tenant.findUniqueOrThrow({ where: { id: viewer.tenantId }, select: { logoKey: true } });
    await tx.tenant.update({ where: { id: viewer.tenantId }, data: { logoKey: key } });
    await audit(tx, {
      actorId: viewer.staffId,
      action: key ? 'shop.logo.changed' : 'shop.logo.removed',
      entity: 'tenant',
      entityId: viewer.tenantId,
    });
    return logoKey;
  });
}

/** An old file nobody points at any more; if deleting it fails, it only takes up space. */
async function discard(key: string | null): Promise<void> {
  if (!key) return;
  await deleteFile(key).catch((err: unknown) => console.error(`[storage] could not delete ${key}`, err));
}

/** Stores the shop's logo, replacing the one before. Owner only; the bytes are checked here. */
export async function setShopLogo(viewer: Viewer, bytes: Uint8Array): Promise<LogoResult> {
  assertCanManageShop(viewer);
  const check = checkLogo(bytes);
  if (!check.ok) return check;

  const key = newShopFileKey(viewer.tenantId, 'logo', IMAGE_EXTENSION[check.image.type]);
  try {
    await putFile(key, bytes, IMAGE_MIME[check.image.type]);
  } catch (err) {
    console.error('[storage] logo upload failed', err);
    return { ok: false, reason: 'storage' };
  }

  let before: string | null;
  try {
    before = await swapLogoKey(viewer, key);
  } catch (err) {
    await discard(key);
    throw err;
  }
  await discard(before);
  return { ok: true };
}

/** Takes the logo off the shop. Owner only. */
export async function removeShopLogo(viewer: Viewer): Promise<void> {
  assertCanManageShop(viewer);
  await discard(await swapLogoKey(viewer, null));
}

/** The shop's logo for anyone who works there, with its key (which changes with every new logo). */
export async function shopLogoFile(viewer: Viewer): Promise<{ key: string; file: StoredFile } | null> {
  const key = await withTenant(viewer.tenantId, async (tx) => {
    const shop = await tx.tenant.findUniqueOrThrow({ where: { id: viewer.tenantId }, select: { logoKey: true } });
    return shop.logoKey;
  });
  if (!key) return null;
  const file = await getFile(key);
  return file ? { key, file } : null;
}

/** What the first-run checklist needs to know (the "Start here" of the prototype, made real). */
export interface SetupProgress {
  profileDone: boolean;
  /** The thobe has a price, so the studio can price designs. */
  pricesDone: boolean;
  /** Every showroom has the address its tax invoices print; null when the shop isn't registered for VAT, so issues none. */
  addressesDone: boolean | null;
  branches: number;
  people: number;
  joined: number;
  /** A worker can take pieces: with a PIN on a workshop tablet, or signed in on their own phone. */
  workshopDone: boolean;
  /** An order was taken. */
  orderDone: boolean;
  /** The owner put the list away. */
  hidden: boolean;
}

const settingsOf = (value: unknown): Record<string, unknown> =>
  value && typeof value === 'object' && !Array.isArray(value) ? (value as Record<string, unknown>) : {};

export async function setupProgress(viewer: Viewer): Promise<SetupProgress> {
  return withTenant(viewer.tenantId, async (tx) => {
    // A transaction is one connection: its queries run one after another.
    const shop = await tx.tenant.findUniqueOrThrow({ where: { id: viewer.tenantId }, select: { crNumber: true, vatNumber: true, noVat: true, settings: true } });
    const thobes = await tx.garmentType.count({ where: { code: 'thobe', active: true } });
    const branches = await tx.branch.count({ where: { active: true } });
    const withoutAddress = await tx.branch.count({ where: { active: true, kind: 'showroom', OR: [{ address: null }, { address: '' }] } });
    const people = await tx.staff.count({ where: { active: true } });
    const joined = await tx.staff.count({ where: { active: true, userId: { not: null } } });
    const workers = { active: true, role: { in: [...WORKSHOP_ROLES] } };
    const signedIn = await tx.staff.count({ where: { ...workers, userId: { not: null } } });
    const withPin = signedIn ? 0 : await tx.staff.count({ where: { ...workers, pinHash: { not: null } } });
    const tablets = withPin ? await tx.workshopDevice.count({ where: { expiresAt: { gt: new Date() } } }) : 0;
    const orders = await tx.order.findFirst({ where: { counter: false }, select: { id: true } });
    return {
      profileDone: !!shop.crNumber && vatStatus(shop) !== 'unsaid',
      pricesDone: thobes > 0,
      addressesDone: vatStatus(shop) === 'notRegistered' ? null : withoutAddress === 0,
      branches,
      people,
      joined,
      workshopDone: signedIn > 0 || tablets > 0,
      orderDone: orders !== null,
      hidden: settingsOf(shop.settings).checklistHidden === true,
    };
  });
}

/** Puts the first-run checklist away for the whole shop. */
export async function hideChecklist(viewer: Viewer): Promise<void> {
  assertCanManageShop(viewer);
  await withTenant(viewer.tenantId, async (tx) => {
    const shop = await tx.tenant.findUniqueOrThrow({ where: { id: viewer.tenantId }, select: { settings: true } });
    await tx.tenant.update({ where: { id: viewer.tenantId }, data: { settings: { ...settingsOf(shop.settings), checklistHidden: true } } });
  });
}
