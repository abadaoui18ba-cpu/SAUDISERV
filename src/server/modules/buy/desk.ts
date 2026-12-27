import 'server-only';
import { addDays, riyadhDay } from '@/domain/calendar';
import { DUE_SOON_DAYS } from '@/domain/modules/buy/bill';
import { isLate } from '@/domain/modules/buy/order';
import type { TenantDb } from '../../tenant';
import type { ModuleAlert } from '../registry';
import { unbilled } from './bills';
import { loadAccounts, loadOrders, STILL_OPEN } from './load';
import { wanting } from './need';
import { openBills } from './suppliers';

/* What purchasing tells the rest of Khayt: the owner's dashboard, the stock's pages, the activity log. */

/** What waits for the owner: orders past their day, invoices to pay, deliveries without their invoice, and what to order. */
export async function attention(tx: TenantDb, now: Date): Promise<ModuleAlert[]> {
  const today = riyadhDay(now);
  const late = (await loadOrders(tx, STILL_OPEN)).filter((o) => isLate(o.state, o.expectedOn, today)).length;
  const due = [...(await loadAccounts(tx)).values()].flatMap(openBills).filter((b) => b.dueOn <= addDays(today, DUE_SOON_DAYS)).length;
  const bills = (await unbilled(tx)).length;
  const need = (await wanting(tx, now))?.length ?? 0;
  const alerts: ModuleAlert[] = [
    { key: 'buyLate', count: late, href: '/purchasing' },
    { key: 'buyDue', count: due, href: '/purchasing?tab=bills' },
    { key: 'buyBill', count: bills, href: '/purchasing?tab=bills' },
    { key: 'buyNeed', count: need, href: '/purchasing?tab=need' },
  ];
  return alerts.filter((a) => a.count > 0);
}

/** The order each of these rolls came with. */
export async function cameWith(tx: TenantDb, rolls: readonly number[]): Promise<Map<number, { number: number; supplierAr: string; supplierEn: string | null }>> {
  const moves = rolls.length
    ? await tx.buyMove.findMany({
        where: { roll: { in: [...rolls] }, kind: 'in', correctsId: null, correctedBy: { is: null } },
        select: { roll: true, receipt: { select: { order: { select: { number: true, supplier: { select: { nameAr: true, nameEn: true } } } } } } },
      })
    : [];
  return new Map(moves.flatMap(({ roll, receipt: { order } }) => (roll === null ? [] : [[roll, { number: order.number, supplierAr: order.supplier.nameAr, supplierEn: order.supplier.nameEn }] as const])));
}

/** The suppliers that the activity log speaks of, as they are called now. */
export async function namesOf(tx: TenantDb, ids: readonly string[]): Promise<Map<string, { nameAr: string; nameEn: string | null }>> {
  const rows = ids.length ? await tx.buySupplier.findMany({ where: { id: { in: [...ids] } }, select: { id: true, nameAr: true, nameEn: true } }) : [];
  return new Map(rows.map(({ id, ...name }) => [id, name]));
}
