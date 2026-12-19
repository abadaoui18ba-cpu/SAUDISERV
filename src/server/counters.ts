import 'server-only';
import type { TenantDb } from './tenant';

export type CounterName = 'order' | 'invoice' | 'credit_note' | 'design';

/**
 * The next number of a per-shop counter. The row stays locked until the surrounding
 * transaction ends, and a rolled-back transaction gives its number back, so the
 * numbers are sequential and never skipped or reused (needed for tax invoices).
 */
export async function nextNumber(tx: TenantDb, name: CounterName): Promise<number> {
  const rows = await tx.$queryRaw<{ value: number }[]>`
    INSERT INTO counters (tenant_id, name, value, updated_at)
    VALUES (app_current_tenant(), ${name}, 1, now())
    ON CONFLICT (tenant_id, name) DO UPDATE SET value = counters.value + 1, updated_at = now()
    RETURNING value`;
  const value = rows[0]?.value;
  if (value === undefined) throw new Error(`Counter ${name} returned no value`);
  return value;
}
