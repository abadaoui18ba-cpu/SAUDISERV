/**
 * The retention rule (src/domain/retention.ts) as the worker runs it, as the app's database role:
 * what goes after how long, what stays, and that one shop's run never touches another shop.
 */
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { nextNumber } from '@/server/counters';
import { applyRetention, applyShopRetention } from '@/server/retention';
import { withTenant } from '@/server/tenant';
import { asAppRole, asOwner, createShop, dropShops, type TestShop } from './helpers';

let shop: TestShop;
let other: TestShop;

beforeAll(async () => {
  shop = await createShop('retention');
  other = await createShop('retention-other');
});

afterAll(async () => {
  await dropShops([shop.tenantId, other.tenantId]);
});

/** Moves a customer's history back in time, as the owner (the app can't change these rows). */
async function age(customerId: string, years: number) {
  await asOwner(async (c) => {
    const back = `${years} years`;
    await c.query(`UPDATE customers SET created_at = created_at - $2::interval, updated_at = updated_at - $2::interval WHERE id = $1`, [customerId, back]);
    await c.query(`UPDATE orders SET created_at = created_at - $2::interval, updated_at = updated_at - $2::interval WHERE customer_id = $1`, [customerId, back]);
    await c.query(`UPDATE payments SET at = at - $2::interval WHERE order_id IN (SELECT id FROM orders WHERE customer_id = $1)`, [customerId, back]);
  });
}

/** A customer with a person and their measurements, and an order: open, handed over and paid, or handed over and owed. */
async function customer(s: TestShop, name: string, order: 'none' | 'open' | 'paid' | 'owed' = 'none') {
  return withTenant(s.tenantId, async (tx) => {
    const c = await tx.customer.create({ data: { name, nameKey: name, mobile: null, homeBranchId: s.branchId } });
    const p = await tx.customerProfile.create({ data: { customerId: c.id, name, relation: 'self' } });
    await tx.measurementSet.create({
      data: { profileId: p.id, takenById: s.staffId, source: 'body', length: 1480, shoulder: 470, sleeve: 620, chest: 1120, waist: 1040, hip: 1100, neck: 410, cuff: 240, hem: 620 },
    });
    let orderId: string | null = null;
    if (order !== 'none') {
      const o = await tx.order.create({
        data: {
          number: await nextNumber(tx, 'order'),
          customerId: c.id,
          profileId: p.id,
          branchId: s.branchId,
          type: 'new',
          promisedOn: new Date(),
          total: 28_000,
          pickupCode: '1234',
          createdById: s.staffId,
          deliveredAt: order === 'open' ? null : new Date(),
        },
      });
      await tx.payment.create({ data: { orderId: o.id, branchId: s.branchId, kind: 'deposit', method: 'cash', amount: order === 'owed' ? 10_000 : 28_000, staffId: s.staffId } });
      orderId = o.id;
    }
    return { id: c.id, profileId: p.id, orderId };
  });
}

async function exists(table: string, id: string) {
  return asOwner(async (c) => (await c.query(`SELECT 1 FROM ${table} WHERE id = $1`, [id])).rowCount === 1);
}

describe('the retention rule', () => {
  it('deletes customers after five quiet years, keeping their orders under the stand-in', async () => {
    const quiet = await customer(shop, 'هادئ');
    const handed = await customer(shop, 'استلم', 'paid');
    const open = await customer(shop, 'طلب مفتوح', 'open');
    const owes = await customer(shop, 'عليه مبلغ', 'owed');
    const recent = await customer(shop, 'قريب');
    const almost = await customer(shop, 'أربع سنوات');
    for (const c of [quiet, handed, open, owes]) await age(c.id, 6);
    await age(almost.id, 4);
    // A payment last year on an old order keeps its customer.
    const paidLately = await customer(shop, 'دفع مؤخراً', 'paid');
    await age(paidLately.id, 6);
    await asOwner((c) => c.query(`UPDATE payments SET at = now() - interval '1 year' WHERE order_id = $1`, [paidLately.orderId]));

    const result = await applyShopRetention(shop.tenantId);
    expect(result).toMatchObject({ customers: 2, kept: 1 });

    expect(await exists('customers', quiet.id)).toBe(false);
    expect(await exists('customer_profiles', quiet.profileId)).toBe(false);
    expect(await exists('customers', handed.id)).toBe(false);
    for (const c of [open, owes, recent, almost, paidLately]) expect(await exists('customers', c.id)).toBe(true);
    expect(await exists('customers', shop.customerId)).toBe(true);

    // The handed-over order stays, under a stand-in without a name; the audit says why, by nobody.
    const kept = await asOwner(async (c) => (await c.query(`SELECT c.name, c.deleted_at IS NOT NULL AS deleted FROM orders o JOIN customers c ON c.id = o.customer_id WHERE o.id = $1`, [handed.orderId])).rows[0]);
    expect(kept).toEqual({ name: '—', deleted: true });
    const logged = await asOwner(async (c) => (await c.query(`SELECT actor_id, after FROM audit_logs WHERE action = 'customer.deleted' AND entity_id = ANY($1) ORDER BY after->>'ordersKept'`, [[quiet.id, handed.id]])).rows);
    expect(logged).toEqual([
      { actor_id: null, after: { ordersKept: 0, reason: 'retention', years: 5 } },
      { actor_id: null, after: { ordersKept: 1, reason: 'retention', years: 5 } },
    ]);

    // Run again: nothing more goes, and the owed customer is still kept.
    expect(await applyShopRetention(shop.tenantId)).toMatchObject({ customers: 0, kept: 1 });
  });

  it('deletes messages a year after they were made, once they can no longer change', async () => {
    const made = (status: 'sent' | 'failed' | 'queued', label: string) =>
      withTenant(shop.tenantId, async (tx) =>
        (await tx.outboundMessage.create({
          data: { kind: 'ready', customerId: shop.customerId, orderId: shop.orderId, channel: 'sms', to: '+966551234821', language: 'ar', body: label, status, sendAt: new Date(), createdById: shop.staffId },
        })).id,
      );
    const old = await made('sent', 'old');
    const oldFailed = await made('failed', 'old failed');
    const oldQueued = await made('queued', 'old queued');
    const young = await made('sent', 'young');
    await asOwner((c) => c.query(`UPDATE outbound_messages SET created_at = now() - interval '13 months' WHERE id = ANY($1)`, [[old, oldFailed, oldQueued]]));
    await asOwner((c) => c.query(`UPDATE outbound_messages SET created_at = now() - interval '11 months' WHERE id = $1`, [young]));

    expect(await applyShopRetention(shop.tenantId)).toMatchObject({ messages: 2 });
    expect(await exists('outbound_messages', old)).toBe(false);
    expect(await exists('outbound_messages', oldFailed)).toBe(false);
    expect(await exists('outbound_messages', oldQueued)).toBe(true);
    expect(await exists('outbound_messages', young)).toBe(true);
    expect(await exists('outbound_messages', shop.messageId)).toBe(true);
  });

  it('deletes access-log entries after two years, through the one function allowed to', async () => {
    const add = (s: TestShop, back: string) =>
      asAppRole(async (c) => {
        await c.query('BEGIN');
        await c.query(`SELECT set_config('app.tenant_id', $1, true)`, [s.tenantId]);
        const row = await c.query<{ id: string }>(
          `INSERT INTO access_logs (id, staff_id, action, customer_id, at) VALUES (gen_random_uuid(), $1, 'customer.view', $2, now() - $3::interval) RETURNING id`,
          [s.staffId, s.customerId, back],
        );
        await c.query('COMMIT');
        return row.rows[0]!.id;
      });
    const old = await add(shop, '25 months');
    const young = await add(shop, '23 months');
    const otherOld = await add(other, '25 months');

    expect(await applyShopRetention(shop.tenantId)).toMatchObject({ accessLogs: 1 });
    expect(await exists('access_logs', old)).toBe(false);
    expect(await exists('access_logs', young)).toBe(true);
    // Another shop's entry waits for that shop's own run.
    expect(await exists('access_logs', otherOld)).toBe(true);

    // The app itself still can't delete from the log, nor list the shops.
    await expect(asAppRole((c) => c.query('DELETE FROM access_logs WHERE id = $1', [young]))).rejects.toThrow(/permission denied/);
    const seen = await asAppRole(async (c) => ({
      direct: (await c.query('SELECT id FROM tenants')).rowCount,
      listed: (await c.query<{ id: string }>('SELECT app_shop_ids() AS id')).rows.map((r) => r.id),
    }));
    expect(seen.direct).toBe(0);
    expect(seen.listed).toEqual(expect.arrayContaining([shop.tenantId, other.tenantId]));
    // Without a shop's context, the function deletes nothing.
    expect(await asAppRole(async (c) => (await c.query<{ n: number }>('SELECT app_forget_old_access_logs() AS n')).rows[0]?.n)).toBe(0);
    expect(await exists('access_logs', otherOld)).toBe(true);
  });

  it('runs over every shop', async () => {
    const quiet = await customer(other, 'هادئ آخر');
    await age(quiet.id, 6);
    const run = await applyRetention();
    expect(run.failedShops).toBe(0);
    expect(run.shops).toBeGreaterThanOrEqual(2);
    expect(await exists('customers', quiet.id)).toBe(false);
  });
});
