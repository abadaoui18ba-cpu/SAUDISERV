import 'server-only';
import { riyadhDay } from '@/domain/calendar';
import { OWED_LATE_DAYS } from '@/domain/modules/books/owed';
import { returnSoon } from '@/domain/modules/books/vat';
import type { TenantDb } from '../../tenant';
import type { ModuleAlert } from '../registry';
import { dueAgain, vatPaidAfter } from './expenses';
import { owedOrders } from './owed';
import { waysOf } from './shop';

/** What the accounts ask of the owner on the dashboard: to say what is in the bank, the month's rent, who hasn't paid for a month, and a return that is due. */
export async function attention(tx: TenantDb, now: Date): Promise<ModuleAlert[]> {
  const today = riyadhDay(now), alerts: ModuleAlert[] = [];
  if (!(await tx.booksMove.findFirst({ where: { kind: 'right', account: 'bank', removedAt: null }, select: { id: true } }))) alerts.push({ key: 'booksStart', count: 0, href: '/accounts?tab=boxes' });
  const again = (await dueAgain(tx, today)).filter((a) => a.last.slice(8) <= today.slice(8)).length;
  if (again) alerts.push({ key: 'booksAgain', count: again, href: '/accounts?tab=expenses' });
  const late = (await owedOrders(tx, today)).filter((o) => o.days > OWED_LATE_DAYS).length;
  if (late) alerts.push({ key: 'booksOwed', count: late, href: '/accounts?tab=owed' });
  const quarter = returnSoon(today);
  if (quarter && (await waysOf(tx, now)).vat && !(await vatPaidAfter(tx, quarter.to))) alerts.push({ key: 'booksVat', count: 0, href: '/accounts?tab=vat' });
  return alerts;
}
