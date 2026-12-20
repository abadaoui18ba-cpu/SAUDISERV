/**
 * How long a shop keeps what it no longer needs (PDPL article 18: personal data is destroyed once
 * the purpose it was collected for has ended, unless a law asks to keep it). The worker applies it
 * every night (src/server/retention.ts).
 *
 * Kept on purpose: the orders, payments, tax invoices and credit notes of a deleted customer, under
 * the stand-in without a name (VAT records, decision 147), and the audit log, which holds only ids.
 */
import type { MessageStatus } from './messages';

export const RETENTION = {
  /**
   * A customer with nothing at the shop for this long is deleted as if they had asked: no order or
   * payment, no design, measurement or change to their details. Not while an order is open or
   * anything is owed.
   */
  customerYears: 5,
  /** Messages to customers, from when they were made, once they have gone, failed or were stopped. */
  messageMonths: 12,
  /**
   * Who opened or downloaded a customer's data. The period is fixed in the database, in the one
   * function allowed to delete from the access log (app_forget_old_access_logs); this says it.
   */
  accessLogYears: 2,
  /**
   * Backups of the whole system (scripts/backup.ts removes its own older ones; docs/operations.md
   * for copies kept elsewhere). What is deleted from the system is gone from every backup after this.
   */
  backupDays: 30,
  /**
   * Khayt's own record of the pages each browser opened and for how long (src/domain/tracking.ts),
   * from when each page was opened; a browser with no page left in it goes too.
   */
  visitMonths: 13,
} as const;

/** Messages that will not change again. A queued or sending message is never deleted. */
export const FINISHED_MESSAGE_STATUSES = ['sent', 'delivered', 'failed', 'cancelled'] as const satisfies readonly MessageStatus[];

/**
 * The same moment `months` calendar months earlier (UTC). A day the earlier month doesn't have
 * becomes its last day: 31 March less one month is 28 or 29 February.
 */
export function monthsBefore(now: Date, months: number): Date {
  const total = now.getUTCFullYear() * 12 + now.getUTCMonth() - months;
  const year = Math.floor(total / 12);
  const month = total - year * 12;
  const lastDay = new Date(Date.UTC(year, month + 1, 0)).getUTCDate();
  const day = Math.min(now.getUTCDate(), lastDay);
  return new Date(Date.UTC(year, month, day, now.getUTCHours(), now.getUTCMinutes(), now.getUTCSeconds(), now.getUTCMilliseconds()));
}

/** Before these moments, what the rule covers goes. */
export type RetentionCutoffs = { customers: Date; messages: Date };

export function retentionCutoffs(now: Date): RetentionCutoffs {
  return { customers: monthsBefore(now, RETENTION.customerYears * 12), messages: monthsBefore(now, RETENTION.messageMonths) };
}

/** The backups past RETENTION.backupDays, by when each was made; never the newest, whatever the clock says. */
export function expiredBackups<T extends { createdAt: Date }>(backups: readonly T[], now: Date): T[] {
  const cutoff = now.getTime() - RETENTION.backupDays * 86_400_000;
  const newest = Math.max(...backups.map((b) => b.createdAt.getTime()));
  return backups.filter((b) => b.createdAt.getTime() < cutoff && b.createdAt.getTime() !== newest);
}
