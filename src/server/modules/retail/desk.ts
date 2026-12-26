import 'server-only';
import type { ModuleAlert } from '../registry';
import type { TenantDb } from '../../tenant';
import { loadItems } from './items';

/** What the products ask of the owner, on their dashboard: to add some, to buy more, and to count what was sold beyond what there was. */
export async function attention(tx: TenantDb): Promise<ModuleAlert[]> {
  const items = await loadItems(tx);
  if (!items.length) return (await tx.retailItem.count()) ? [] : [{ key: 'retailStart', count: 1, href: '/products/new' }];
  const low = items.filter((i) => i.low).length, under = items.filter((i) => i.sizes.some((s) => s.state === 'under')).length;
  return [
    ...(under ? [{ key: 'retailUnder' as const, count: under, href: '/products?show=under' }] : []),
    ...(low ? [{ key: 'retailLow' as const, count: low, href: '/products?show=low' }] : []),
  ];
}

/** The items the activity log points at, as they are called now. */
export async function namesOf(tx: TenantDb, ids: readonly string[]): Promise<Map<string, { nameAr: string; nameEn: string | null }>> {
  const rows = await tx.retailItem.findMany({ where: { id: { in: [...ids] } }, select: { id: true, nameAr: true, nameEn: true } });
  return new Map(rows.map(({ id, ...name }) => [id, name]));
}
