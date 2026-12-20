import 'server-only';
import type { Prisma } from '@/generated/prisma/client';
import { checkOrderSettings, readSettings, type OrderSettings, type OrderSettingsField, type PercentSetting, type ShopSettings } from '@/domain/settings';
import { audit } from './audit';
import { withTenant, type TenantDb } from './tenant';
import { assertCanManageShop, type Viewer } from './permissions';

/**
 * The shop's settings (src/domain/settings.ts), kept as JSON on the shop. Everyone in the shop
 * works with them; only the owner changes them (Setup).
 */
export async function loadSettings(tx: TenantDb): Promise<ShopSettings> {
  const shop = await tx.tenant.findFirst({ select: { settings: true } });
  return readSettings(shop?.settings);
}

export interface OrderSettingsView {
  orders: OrderSettings;
  /** The tailors whose daily pieces the suggested date counts */
  tailors: { count: number; piecesPerDay: number };
}

export async function getOrderSettings(viewer: Viewer): Promise<OrderSettingsView> {
  assertCanManageShop(viewer);
  return withTenant(viewer.tenantId, async (tx) => {
    const settings = await loadSettings(tx);
    const tailors = await tx.staff.aggregate({ where: { role: 'tailor', active: true }, _count: { _all: true }, _sum: { dailyCapacity: true } });
    return { orders: settings.orders, tailors: { count: tailors._count._all, piecesPerDay: tailors._sum.dailyCapacity ?? 0 } };
  });
}

export type OrderSettingsInput = Record<PercentSetting, string> & { workDays: string[] };
export type SaveOrderSettingsResult = { ok: true; changed: boolean } | { ok: false; problems: Partial<Record<OrderSettingsField, 'percent' | 'workDays'>> };

export async function saveOrderSettings(viewer: Viewer, input: OrderSettingsInput): Promise<SaveOrderSettingsResult> {
  assertCanManageShop(viewer);
  const check = checkOrderSettings(input);
  if (!check.ok) return check;
  return withTenant(viewer.tenantId, async (tx) => {
    const shop = await tx.tenant.findFirstOrThrow({ select: { id: true, settings: true } });
    const before = readSettings(shop.settings).orders;
    if (JSON.stringify(before) === JSON.stringify(check.orders)) return { ok: true, changed: false };
    const stored = shop.settings && typeof shop.settings === 'object' && !Array.isArray(shop.settings) ? shop.settings : {};
    const settings = { ...stored, orders: check.orders } as unknown as Prisma.InputJsonValue;
    await tx.tenant.update({ where: { id: shop.id }, data: { settings } });
    await audit(tx, {
      actorId: viewer.staffId,
      action: 'settings.orders_changed',
      entity: 'tenant',
      entityId: shop.id,
      before: before as unknown as Prisma.InputJsonValue,
      after: check.orders as unknown as Prisma.InputJsonValue,
    });
    return { ok: true, changed: true };
  });
}
