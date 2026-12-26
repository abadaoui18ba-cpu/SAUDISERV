import 'server-only';
import { moneyAccount, type LedgerEntry } from '@/domain/ledger';
import { riyadhDay, type Day } from '@/domain/calendar';
import type { EventKind } from '@/domain/modules';
import type { TenantDb } from '../../tenant';
import { moduleRunning } from '../gate';
import { dayOf, loadAccounts, supplierNames } from './load';
import { takesVatOff } from './prices';
import { openBills } from './suppliers';

/* What purchasing's papers mean in the shop's accounts (decision 459), and what the shop has yet to pay. */

const GOODS = { select: { count: true, kind: true, correctsId: true, correctedBy: { select: { id: true } }, line: { select: { kind: true, price: true } } } } as const;
const RECEIPTS = { select: { moves: GOODS } } as const;

/** The part of an invoice's goods that is cloth, which waits in the stock until it is cut; buttons and thread are used up. With no delivery named, all of it. */
function clothPart(receipts: readonly { moves: readonly { count: number; kind: string; correctsId: string | null; correctedBy: { id: string } | null; line: { kind: string; price: number | null } }[] }[]): number {
  const came = receipts.flatMap((r) => r.moves).filter((m) => m.kind === 'in' && !m.correctsId && !m.correctedBy);
  const worth = (moves: typeof came) => moves.reduce((sum, m) => sum + m.count * (m.line.price ?? 0), 0);
  const all = worth(came);
  return all > 0 ? worth(came.filter((m) => m.line.kind === 'cloth')) / all : 1;
}

export async function entryOf(tx: TenantDb, kind: EventKind, id: string): Promise<LedgerEntry | null> {
  if (kind === 'supplier.paid') {
    const p = await tx.buyPayment.findUnique({ where: { id }, select: { amount: true, method: true, branchId: true, paidOn: true, supplier: { select: { nameAr: true, nameEn: true } }, bill: { select: { number: true } } } });
    if (!p) return null;
    return {
      day: dayOf(p.paidOn), ref: p.bill?.number ?? null, ...p.supplier,
      lines: [{ account: 'suppliers', amount: p.amount }, { account: moneyAccount(p.method), amount: -p.amount, branchId: p.method === 'cash' ? p.branchId : null }],
    };
  }
  if (kind !== 'bill.recorded') return null;
  const b = await tx.buyBill.findUnique({
    where: { id },
    select: { kind: true, number: true, day: true, total: true, vat: true, removedAt: true, supplier: { select: { nameAr: true, nameEn: true } }, receipts: RECEIPTS, credits: { select: { receipts: RECEIPTS } } },
  });
  if (!b || b.removedAt) return null;
  const of = { day: dayOf(b.day), ref: b.number, ...b.supplier };
  // What was owed before Khayt was bought before it: the owner's, not a cost of now.
  if (b.kind === 'opening') return { ...of, lines: [{ account: 'owner', amount: b.total }, { account: 'suppliers', amount: -b.total }] };
  const sign = b.kind === 'credit' ? -1 : 1, vat = (await takesVatOff(tx)) ? b.vat : 0, net = b.total - vat;
  const cloth = (await moduleRunning(tx, 'stock')) ? Math.round(net * clothPart(b.receipts.length ? b.receipts : (b.credits?.receipts ?? []))) : 0;
  return {
    ...of,
    lines: [
      { account: 'stock', amount: sign * cloth },
      { account: 'cloth', amount: sign * (net - cloth) },
      { account: 'vatIn', amount: sign * vat, base: vat ? sign * net : 0 },
      { account: 'suppliers', amount: -sign * b.total },
    ],
  };
}

/** What the shop owes its suppliers, and each invoice still to pay, as they fall due. */
export async function owing(tx: TenantDb, now: Date): Promise<{ owed: number; late: number; bills: { id: string; nameAr: string; nameEn: string | null; number: string | null; dueOn: Day; amount: number }[] }> {
  const today = riyadhDay(now), accounts = await loadAccounts(tx), names = await supplierNames(tx, [...accounts.keys()]);
  const bills = [...accounts].flatMap(([supplier, a]) => openBills(a).map((b) => ({ id: b.id, nameAr: names.get(supplier)?.nameAr ?? '', nameEn: names.get(supplier)?.nameEn ?? null, number: b.number, dueOn: b.dueOn, amount: b.open })));
  return { owed: [...accounts.values()].reduce((sum, a) => sum + a.owed, 0), late: bills.filter((b) => b.dueOn < today).length, bills: bills.sort((a, b) => a.dueOn.localeCompare(b.dueOn)) };
}
