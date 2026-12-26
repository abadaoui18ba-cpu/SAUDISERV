import 'server-only';
import { firstOf, monthAfter, riyadhDay } from '@/domain/calendar';
import { vatStatus } from '@/domain/shop';
import type { TenantDb } from '../../tenant';
import { closedMonth, dateOf, lockLedger } from './ledger';

/*
 * The base's papers in the ledger (decision 460): tax invoices and credit notes, orders where the shop issues none,
 * customers' payments, and the drawers' closes. They never change once written, so the ledger takes those it doesn't
 * have yet: whatever was taken before the accounts were switched on is there too, and nothing depends on a job.
 * Every page of the accounts starts with it.
 */
export async function syncBase(tx: TenantDb, now: Date = new Date()): Promise<void> {
  await lockLedger(tx);
  const shop = await tx.tenant.findFirstOrThrow({ select: { vatNumber: true, noVat: true, invoicesFrom: true } });
  const closed = await closedMonth(tx), today = dateOf(riyadhDay(now));
  // Everything of a closed month is in already; what turns up later counts from the first day that is open.
  const open = dateOf(closed ? firstOf(monthAfter(closed)) : '2000-01-01');

  // Sales, and the VAT in them, by the invoices issued; a credit note takes them back.
  await tx.$executeRaw`
    INSERT INTO books_lines (id, source, source_id, day, account, branch_id, amount, base, ref, at)
    SELECT gen_random_uuid(), 'invoice', i.id, GREATEST((i.issued_at AT TIME ZONE 'Asia/Riyadh')::date, ${open}::date), l.account, l.branch, l.amount, l.base,
      CASE i.type WHEN 'credit_note' THEN 'CN-' ELSE 'INV-' END || i.number, ${now}
    FROM invoices i
    CROSS JOIN LATERAL (SELECT CASE i.type WHEN 'credit_note' THEN -1 ELSE 1 END AS sign) s
    CROSS JOIN LATERAL (VALUES ('customers', NULL::uuid, s.sign * i.total, 0), ('sales', i.branch_id, -s.sign * i.net, 0), ('vatOut', NULL::uuid, -s.sign * i.vat, -s.sign * i.net)) AS l(account, branch, amount, base)
    WHERE (l.amount <> 0 OR l.base <> 0) AND NOT EXISTS (SELECT 1 FROM books_lines b WHERE b.tenant_id = i.tenant_id AND b.source = 'invoice' AND b.source_id = i.id)`;

  // An order without an invoice is a sale of its own, unless it owes one: then it counts once that is issued.
  const registered = vatStatus(shop) !== 'notRegistered';
  const owesFrom = registered ? (shop.invoicesFrom ?? new Date(0)) : null;
  await tx.$executeRaw`
    INSERT INTO books_lines (id, source, source_id, day, account, branch_id, amount, ref, at)
    SELECT gen_random_uuid(), 'order', o.id, GREATEST((o.created_at AT TIME ZONE 'Asia/Riyadh')::date, ${open}::date), l.account, l.branch, l.amount, 'A-' || o.number, ${now}
    FROM orders o
    CROSS JOIN LATERAL (VALUES ('customers', NULL::uuid, o.total), ('sales', o.branch_id, -o.total)) AS l(account, branch, amount)
    WHERE o.total > 0 AND NOT EXISTS (SELECT 1 FROM invoices i WHERE i.tenant_id = o.tenant_id AND i.order_id = o.id)
      AND NOT COALESCE(o.created_at >= ${owesFrom}::timestamptz, false)
      AND NOT EXISTS (SELECT 1 FROM books_lines b WHERE b.tenant_id = o.tenant_id AND b.source = 'order' AND b.source_id = o.id)`;
  // It was cancelled since, or got its invoice: the sale it was is taken back, once.
  await tx.$executeRaw`
    INSERT INTO books_lines (id, source, source_id, day, account, branch_id, amount, ref, at)
    SELECT gen_random_uuid(), 'order_off', o.id, GREATEST(COALESCE((o.cancelled_at AT TIME ZONE 'Asia/Riyadh')::date, ${today}::date), ${open}::date), b.account, b.branch_id, -b.amount, b.ref, ${now}
    FROM orders o JOIN books_lines b ON b.tenant_id = o.tenant_id AND b.source = 'order' AND b.source_id = o.id
    WHERE (o.cancelled_at IS NOT NULL OR EXISTS (SELECT 1 FROM invoices i WHERE i.tenant_id = o.tenant_id AND i.order_id = o.id))
      AND NOT EXISTS (SELECT 1 FROM books_lines x WHERE x.tenant_id = o.tenant_id AND x.source = 'order_off' AND x.source_id = o.id)`;

  await tx.$executeRaw`
    INSERT INTO books_lines (id, source, source_id, day, account, branch_id, amount, ref, at)
    SELECT gen_random_uuid(), 'payment', p.id, GREATEST((p.at AT TIME ZONE 'Asia/Riyadh')::date, ${open}::date), l.account, l.branch, l.amount, 'A-' || o.number, ${now}
    FROM payments p JOIN orders o ON o.tenant_id = p.tenant_id AND o.id = p.order_id
    CROSS JOIN LATERAL (VALUES (CASE p.method WHEN 'cash' THEN 'cash' ELSE 'bank' END, CASE p.method WHEN 'cash' THEN p.branch_id END, p.amount), ('customers', NULL::uuid, -p.amount)) AS l(account, branch, amount)
    WHERE p.amount <> 0 AND NOT EXISTS (SELECT 1 FROM books_lines b WHERE b.tenant_id = p.tenant_id AND b.source = 'payment' AND b.source_id = p.id)`;

  // A close leaves in the drawer what was kept: the rest is cash outside the drawers. What the count found less, or more, is the
  // drawers' difference; and what a drawer started with, before its first close, was the owner's.
  await tx.$executeRaw`
    INSERT INTO books_lines (id, source, source_id, day, account, branch_id, amount, at)
    SELECT gen_random_uuid(), 'close', c.id, GREATEST(c.day, ${open}::date), l.account, l.branch, l.amount, ${now}
    FROM cash_closes c
    CROSS JOIN LATERAL (SELECT CASE WHEN EXISTS (SELECT 1 FROM cash_closes e WHERE e.tenant_id = c.tenant_id AND e.branch_id = c.branch_id AND (e.at, e.id) < (c.at, c.id)) THEN 0 ELSE c.opening_float END AS first) f
    CROSS JOIN LATERAL (VALUES ('cash', c.branch_id, c.kept - c.expected + f.first), ('cash', NULL::uuid, c.counted - c.kept), ('till', c.branch_id, c.expected - c.counted), ('owner', NULL::uuid, -f.first)) AS l(account, branch, amount)
    WHERE l.amount <> 0 AND NOT EXISTS (SELECT 1 FROM books_lines b WHERE b.tenant_id = c.tenant_id AND b.source = 'close' AND b.source_id = c.id)`;
}
