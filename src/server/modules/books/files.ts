import 'server-only';
import { firstOf, isMonth, lastOf, monthAfter, monthOf, riyadhDay, type Day, type Month } from '@/domain/calendar';
import { csvText } from '@/domain/csv';
import { sar } from '@/domain/invoice';
import { ACCOUNTS, isAccount, type Account } from '@/domain/ledger';
import { notWritten, usedLines, usedSum, type UsedAccount } from '@/domain/modules/books/used';
import { audit } from '../../audit';
import { owedInvoices } from '../../invoices';
import type { Viewer } from '../../permissions';
import { withTenant, type TenantDb } from '../../tenant';
import { assertModule } from '../gate';
import { assertRunsBooks } from './access';
import { closedMonth, dateOf, dayOf, lockLedger, post, type Source } from './ledger';
import { liveOf } from './month';
import { withBooks } from './open';
import { waysOf } from './shop';
import { syncBase } from './sync';
import { usedUp } from './used';

/** What the shop's accountant gets (decision 468): a month's entries as a spreadsheet, and a month closed so that it stays as it was given. */

export interface AccountRow {
  account: Account;
  code: string;
  /** What it got and gave in the month, and what it stands at when the month ends */
  debit: number;
  credit: number;
  balance: number;
}

export interface FilesView {
  month: Month;
  today: Day;
  before: Month | null;
  after: Month | null;
  accounts: AccountRow[];
  entries: number;
  /** The last month closed, and whether this one is */
  closedTo: Month | null;
  closed: boolean;
  /** It is over, and those before it are closed or empty: it can be closed */
  closable: boolean;
  /** What it would be better to do first: wages nobody agreed to, orders without their invoice */
  first: { wages: boolean; invoices: number };
  /** What was cut and sold in it cost, while it is open: that is written when it is closed, so the file has it from then */
  usedWaits: { amount: number; what: 'cloth' | 'goods' | 'both' } | null;
  /** Tax invoices are listed in Finance, and suppliers' in Purchasing */
  registered: boolean;
  buy: boolean;
}

export async function filesView(viewer: Viewer, asked: string | null, now: Date = new Date()): Promise<FilesView> {
  return withBooks(viewer, now, async (tx, today) => {
    const current = monthOf(today), oldest = monthAfter(current, -24), month = asked && isMonth(asked) && asked <= current && asked >= oldest ? asked : monthAfter(current, -1);
    const from = dateOf(firstOf(month)), to = dateOf(lastOf(month)), closed = await closedMonth(tx), ways = await waysOf(tx, now);
    const rows = await tx.$queryRaw<{ account: string; debit: number; credit: number; balance: number }[]>`
      SELECT account, COALESCE(SUM(amount) FILTER (WHERE day >= ${from} AND amount > 0), 0)::float8 AS debit, COALESCE(-SUM(amount) FILTER (WHERE day >= ${from} AND amount < 0), 0)::float8 AS credit,
        SUM(amount)::float8 AS balance
      FROM books_lines WHERE day <= ${to} GROUP BY account`;
    const live = await liveOf(tx, closed, now), used = live.used.get(month) ?? [], has = (...accounts: UsedAccount[]) => used.some((u) => accounts.includes(u.account));
    const [{ entries } = { entries: 0 }] = await tx.$queryRaw<{ entries: number }[]>`SELECT COUNT(DISTINCT (source, source_id, day))::int AS entries FROM books_lines WHERE day >= ${from} AND day <= ${to}`;
    return {
      month, today, before: month > oldest ? monthAfter(month, -1) : null, after: month < current ? monthAfter(month) : null,
      accounts: rows.flatMap((r) => (isAccount(r.account) && (r.debit || r.credit || r.balance) ? [{ ...r, account: r.account, code: ACCOUNTS[r.account] }] : [])).sort((a, b) => a.code.localeCompare(b.code)),
      entries, closedTo: closed, closed: closed !== null && month <= closed, closable: month < current && (closed === null || month > closed),
      first: { wages: live.wages.has(month) && month < current, invoices: (await owedInvoices(tx))?.count ?? 0 }, registered: ways.vat, buy: ways.buy,
      usedWaits: used.length ? { amount: usedSum(used), what: !has('goods', 'loss') ? 'cloth' : has('cloth') ? 'both' : 'goods' } : null,
    };
  });
}

export interface EntryRow {
  day: Day;
  /** The same for the lines of one entry */
  entry: number;
  source: Source;
  account: Account;
  branch: { nameAr: string; nameEn: string | null } | null;
  amount: number;
  ref: string | null;
  nameAr: string | null;
  nameEn: string | null;
}

/** A month's entries, by their day: each one's lines together, what it gave first to what it took from. */
export async function monthEntries(tx: TenantDb, month: Month): Promise<EntryRow[]> {
  const rows = await tx.booksLine.findMany({
    where: { day: { gte: dateOf(firstOf(month)), lte: dateOf(lastOf(month)) } },
    select: { day: true, source: true, sourceId: true, account: true, amount: true, ref: true, nameAr: true, nameEn: true, branch: { select: { nameAr: true, nameEn: true } } },
  });
  const key = (r: (typeof rows)[number]) => `${r.day.toISOString()}|${r.source}|${r.sourceId}`;
  // What was put right on the same day is one entry, as it stands: a line that comes to nothing isn't there.
  const entries = new Map<string, Map<string, (typeof rows)[number]>>();
  for (const r of rows) {
    if (!r.amount) continue;
    const lines = entries.get(key(r)) ?? new Map<string, (typeof rows)[number]>(), at = `${r.account}|${r.branch?.nameAr ?? ''}`, have = lines.get(at);
    lines.set(at, have ? { ...have, amount: have.amount + r.amount } : r);
    entries.set(key(r), lines);
  }
  return [...entries]
    .sort(([a], [b]) => a.localeCompare(b))
    .map(([, lines]) => [...lines.values()].filter((l) => l.amount).sort((a, b) => b.amount - a.amount))
    .filter((lines) => lines.length)
    .flatMap((lines, i) => lines.map(({ day, sourceId: _, source, account, ...l }) => ({ ...l, day: dayOf(day), entry: i + 1, source: source as Source, account: account as Account })));
}

export interface EntryWords {
  head: { day: string; entry: string; code: string; account: string; debit: string; credit: string; note: string; branch: string };
  account: (account: Account, drawer: boolean) => string;
  note: (row: EntryRow) => string;
  name: (n: { nameAr: string; nameEn: string | null }) => string;
}

/** The spreadsheet: a line an account, debit and credit in riyals. Null for a month that isn't one. */
export async function entriesFile(viewer: Viewer, month: string, words: EntryWords, now: Date = new Date()): Promise<string | null> {
  if (!isMonth(month)) return null;
  return withBooks(viewer, now, async (tx) => {
    const h = words.head, rows = await monthEntries(tx, month);
    return csvText([
      [h.day, h.entry, h.code, h.account, h.debit, h.credit, h.note, h.branch],
      ...rows.map((r) => [r.day, r.entry, ACCOUNTS[r.account], words.account(r.account, r.branch !== null), r.amount > 0 ? sar(r.amount) : '', r.amount < 0 ? sar(-r.amount) : '', words.note(r), r.branch ? words.name(r.branch) : '']),
    ]);
  });
}

export type CloseResult = { ok: true; month: Month } | { ok: false; reason: 'notOver' | 'closed' };

/** How far back the months before the one asked for are closed one by one: anything older goes with the first of them. */
const CLOSED_AT_ONCE = 36;

/** The first month that is open: the one after the last closed, or the first that has anything in it. */
async function firstOpen(tx: TenantDb, closed: Month | null, used: ReadonlyMap<Month, unknown>, month: Month): Promise<Month> {
  if (closed) return monthAfter(closed);
  const line = await tx.booksLine.findFirst({ orderBy: { day: 'asc' }, select: { day: true } });
  const first = [...used.keys(), ...(line ? [monthOf(dayOf(line.day))] : []), month].sort()[0] ?? month, oldest = monthAfter(month, 1 - CLOSED_AT_ONCE);
  return first > oldest ? first : oldest;
}

/**
 * Closes a month, and each before it that is still open, one after the other: what was cut and sold in each is written
 * in it, and nothing is added to them from now on. Each is opened again by itself, the last one first.
 */
export async function closeMonth(viewer: Viewer, month: string, now: Date = new Date()): Promise<CloseResult> {
  assertRunsBooks(viewer);
  if (!isMonth(month) || month >= monthOf(riyadhDay(now))) return { ok: false, reason: 'notOver' };
  return withBooks(viewer, now, async (tx): Promise<CloseResult> => {
    await lockLedger(tx);
    const closed = await closedMonth(tx);
    if (closed && month <= closed) return { ok: false, reason: 'closed' };
    // What was used before them and isn't written yet, such as a cut told late, is in the first.
    const up = await usedUp(tx), first = await firstOpen(tx, closed, up.used, month), waits = notWritten(up.used, up.written, first);
    let id = '';
    for (let m = first; m <= month; m = monthAfter(m)) {
      const used = waits.get(m);
      id = crypto.randomUUID();
      await post(tx, 'used', id, used ? { day: lastOf(m), ref: m, nameAr: null, nameEn: null, lines: usedLines(used) } : null, now);
      await tx.booksClose.create({ data: { id, month: m, staffId: viewer.staffId, at: now } });
    }
    await audit(tx, { actorId: viewer.staffId, action: 'books.closed', entity: 'books_close', entityId: id, after: { month } });
    return { ok: true, month };
  });
}

/** Opens the last month closed again: what its close wrote is taken back. */
export async function reopenMonth(viewer: Viewer, now: Date = new Date()): Promise<{ ok: true; month: Month } | { ok: false }> {
  assertRunsBooks(viewer);
  return withTenant(viewer.tenantId, async (tx): Promise<{ ok: true; month: Month } | { ok: false }> => {
    await assertModule(tx, 'books', now);
    await lockLedger(tx);
    const last = await tx.booksClose.findFirst({ where: { reopenedAt: null }, orderBy: { month: 'desc' }, select: { id: true, month: true } });
    if (!last) return { ok: false };
    await tx.booksClose.update({ where: { id: last.id }, data: { reopenedAt: now } });
    await post(tx, 'used', last.id, null, now);
    await syncBase(tx, now);
    await audit(tx, { actorId: viewer.staffId, action: 'books.reopened', entity: 'books_close', entityId: last.id, after: { month: last.month } });
    return { ok: true, month: last.month };
  });
}
