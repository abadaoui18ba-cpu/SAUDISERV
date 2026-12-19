import 'server-only';
import { FIRST_BRANCH, MAX_SHOPS_PER_PERSON } from '@/domain/shop';
import { audit } from './audit';
import { listMemberships } from './auth/memberships';
import { uuidv7 } from './ids';
import { withTenant } from './tenant';
import { assertCanManageShop, type Viewer } from './viewer';

export interface NewShopInput {
  shopNameAr: string;
  shopNameEn: string | null;
  ownerNameAr: string;
}

export type CreateShopResult = { ok: true; tenantId: string } | { ok: false; reason: 'tooManyShops' };

/**
 * Sign-up: a new shop with its first branch (a showroom) and the person as its owner.
 * `account` is the verified account from the session.
 */
export async function createShop(account: { userId: string; mobile: string }, input: NewShopInput): Promise<CreateShopResult> {
  const memberships = await listMemberships(account);
  const owned = memberships.filter((m) => m.status === 'member' && m.role === 'owner').length;
  if (owned >= MAX_SHOPS_PER_PERSON) return { ok: false, reason: 'tooManyShops' };

  const tenantId = uuidv7();
  await withTenant(tenantId, async (tx) => {
    await tx.tenant.create({ data: { nameAr: input.shopNameAr, nameEn: input.shopNameEn } });
    const branch = await tx.branch.create({ data: { ...FIRST_BRANCH } });
    const owner = await tx.staff.create({
      data: { branchId: branch.id, nameAr: input.ownerNameAr, mobile: account.mobile, role: 'owner', userId: account.userId },
    });
    await audit(tx, {
      actorId: owner.id,
      action: 'shop.created',
      entity: 'tenant',
      entityId: tenantId,
      after: { nameAr: input.shopNameAr, nameEn: input.shopNameEn },
    });
  });
  return { ok: true, tenantId };
}

export interface ShopProfile {
  nameAr: string;
  nameEn: string | null;
  crNumber: string | null;
  vatNumber: string | null;
  logoKey: string | null;
  isDemo: boolean;
}

export async function getShopProfile(viewer: Viewer): Promise<ShopProfile> {
  return withTenant(viewer.tenantId, async (tx) => {
    const shop = await tx.tenant.findUniqueOrThrow({
      where: { id: viewer.tenantId },
      select: { nameAr: true, nameEn: true, crNumber: true, vatNumber: true, logoKey: true, isDemo: true },
    });
    return shop;
  });
}

export interface ShopProfileInput {
  nameAr: string;
  nameEn: string | null;
  crNumber: string | null;
  vatNumber: string | null;
}

export async function updateShopProfile(viewer: Viewer, input: ShopProfileInput): Promise<void> {
  assertCanManageShop(viewer);
  await withTenant(viewer.tenantId, async (tx) => {
    const before = await tx.tenant.findUniqueOrThrow({
      where: { id: viewer.tenantId },
      select: { nameAr: true, nameEn: true, crNumber: true, vatNumber: true },
    });
    await tx.tenant.update({ where: { id: viewer.tenantId }, data: input });
    await audit(tx, { actorId: viewer.staffId, action: 'shop.updated', entity: 'tenant', entityId: viewer.tenantId, before, after: { ...input } });
  });
}

/** What the first-run checklist needs to know (the "Start here" of the prototype, made real). */
export interface SetupProgress {
  profileDone: boolean;
  branches: number;
  people: number;
  joined: number;
  /** The owner put the list away. */
  hidden: boolean;
}

const settingsOf = (value: unknown): Record<string, unknown> =>
  value && typeof value === 'object' && !Array.isArray(value) ? (value as Record<string, unknown>) : {};

export async function setupProgress(viewer: Viewer): Promise<SetupProgress> {
  return withTenant(viewer.tenantId, async (tx) => {
    const [shop, branches, people, joined] = await Promise.all([
      tx.tenant.findUniqueOrThrow({ where: { id: viewer.tenantId }, select: { crNumber: true, vatNumber: true, settings: true } }),
      tx.branch.count({ where: { active: true } }),
      tx.staff.count({ where: { active: true } }),
      tx.staff.count({ where: { active: true, userId: { not: null } } }),
    ]);
    return {
      profileDone: !!shop.crNumber && !!shop.vatNumber,
      branches,
      people,
      joined,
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
