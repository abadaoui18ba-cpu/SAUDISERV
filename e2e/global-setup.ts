/**
 * Before the browser tests: remove what earlier runs left (their shops, accounts, codes, texts and
 * emails, and the customers they added to the demo shop, all under the test numbers and email
 * addresses, with their stored files, and the browsers the visit tests recorded), so a run starts
 * clean and the limits per network address (sign-in codes, new accounts, wrong passwords) aren't
 * used up by earlier runs. Then check that the demo owner can sign in.
 */
import {
  asOwner,
  DEMO_TENANT_ID,
  demoOwnerMobile,
  keyedHash,
  TEST_ADDRESSES,
  TEST_EMAIL_PATTERN,
  TEST_MOBILE_PREFIX,
  TEST_PLAN_PATTERN,
  TEST_USER_AGENT,
  TEST_VISIT_SOURCE,
} from './support/db';
import { removeStoredFiles, shopFiles, warnFilesLeft } from '../scripts/files';

export default async function globalSetup(): Promise<void> {
  const files = await asOwner(async (c) => {
    const role = await c.query<{ ok: boolean }>('SELECT rolsuper OR rolbypassrls AS ok FROM pg_roles WHERE rolname = current_user');
    if (!role.rows[0]?.ok) {
      throw new Error('The browser tests clean up across shops: DATABASE_OWNER_URL must be a role that bypasses row-level security.');
    }

    const prefix = `${TEST_MOBILE_PREFIX}%`;
    const shops = await c.query<{ tenant_id: string }>(
      `SELECT DISTINCT s.tenant_id FROM staff s LEFT JOIN users u ON u.id = s.user_id
        WHERE s.role = 'owner' AND (s.mobile LIKE $1 OR u.email LIKE $3) AND s.tenant_id <> $2`,
      [prefix, DEMO_TENANT_ID, TEST_EMAIL_PATTERN],
    );
    // Their files: everything a test shop stored, and the approvals of the demo shop's test customers.
    const approvals = await c.query<{ key: string }>(
      `SELECT k AS key FROM design_approvals a
         JOIN designs d ON d.tenant_id = a.tenant_id AND d.id = a.design_id
         JOIN customers cu ON cu.tenant_id = d.tenant_id AND cu.id = d.customer_id
         CROSS JOIN LATERAL unnest(ARRAY[a.signature_key, a.image_key]) AS k
        WHERE a.tenant_id = $1 AND cu.mobile LIKE $2 AND k IS NOT NULL`,
      [DEMO_TENANT_ID, prefix],
    );
    const stored = { keys: approvals.rows.map((r) => r.key), prefixes: shops.rows.map((r) => shopFiles(r.tenant_id)) };

    for (const { tenant_id: tenantId } of shops.rows) {
      await c.query('BEGIN');
      await c.query(`SELECT set_config('app.tenant_id', $1, true)`, [tenantId]);
      await c.query('DELETE FROM tenants WHERE id = $1', [tenantId]);
      await c.query('COMMIT');
    }
    // Customers the tests added to the demo shop; their people and measurements go with them. A
    // customer deleted with orders leaves them to a nameless stand-in (src/server/customers.ts), and
    // the tests delete such customers: the demo shop's stand-ins go too. The cash customer isn't one of
    // them, though it is kept the same way: the demo shop's sales at the counter are its.
    // Their orders first, which keep their customer (pieces, events, fittings and links go with an
    // order), with their payments and invoices. A cash close of the demo shop may have counted their
    // payments: it keeps its figures.
    const tested = 'SELECT id FROM customers WHERE tenant_id = $1 AND (mobile LIKE $2 OR (deleted_at IS NOT NULL AND NOT walk_in))';
    const orders = `SELECT id FROM orders WHERE tenant_id = $1 AND customer_id IN (${tested})`;
    const payments = `SELECT id FROM payments WHERE tenant_id = $1 AND order_id IN (${orders})`;
    await c.query(`DELETE FROM cash_close_payments WHERE tenant_id = $1 AND payment_id IN (${payments})`, [DEMO_TENANT_ID, prefix]);
    await c.query(`DELETE FROM payments WHERE tenant_id = $1 AND id IN (${payments})`, [DEMO_TENANT_ID, prefix]);
    await c.query(`DELETE FROM invoices WHERE tenant_id = $1 AND order_id IN (${orders})`, [DEMO_TENANT_ID, prefix]);
    // Their messages, some of which name an order without its link (a ready message).
    await c.query(`DELETE FROM outbound_messages WHERE tenant_id = $1 AND customer_id IN (${tested})`, [DEMO_TENANT_ID, prefix]);
    // What was cut for them goes back on its roll or its shelf, then both movements are forgotten: the
    // demo shop has the cloth and the supplies it was seeded with, and a log without the tests.
    const pieces = `SELECT id FROM order_items WHERE tenant_id = $1 AND order_id IN (${orders})`;
    for (const { table, of, amount } of [
      { table: 'stock_moves', of: 'roll_id', amount: 'cm' },
      { table: 'stock_supply_moves', of: 'supply_id', amount: 'quantity' },
    ]) {
      await c.query(
        `INSERT INTO ${table} (id, tenant_id, ${of}, kind, ${amount}, item_id)
         SELECT gen_random_uuid(), tenant_id, ${of}, 'back', -sum(${amount}), item_id FROM ${table}
          WHERE tenant_id = $1 AND item_id IN (${pieces}) GROUP BY tenant_id, ${of}, item_id HAVING sum(${amount}) < 0`,
        [DEMO_TENANT_ID, prefix],
      );
      await c.query(`DELETE FROM ${table} WHERE tenant_id = $1 AND item_id IN (${pieces})`, [DEMO_TENANT_ID, prefix]);
    }
    // The offers they took.
    await c.query(`DELETE FROM reach_uses WHERE tenant_id = $1 AND order_id IN (${orders})`, [DEMO_TENANT_ID, prefix]);
    await c.query(`UPDATE orders SET rework_of_id = NULL WHERE tenant_id = $1 AND customer_id IN (${tested})`, [DEMO_TENANT_ID, prefix]);
    await c.query(`DELETE FROM orders WHERE tenant_id = $1 AND customer_id IN (${tested})`, [DEMO_TENANT_ID, prefix]);
    await c.query(`DELETE FROM access_logs WHERE tenant_id = $1 AND customer_id IN (${tested})`, [DEMO_TENANT_ID, prefix]);
    await c.query(`DELETE FROM customers WHERE id IN (${tested})`, [DEMO_TENANT_ID, prefix]);
    // What the test admins did in the console (admin.spec.ts): Khayt's own record keeps no test.
    await c.query('DELETE FROM admin_events WHERE admin_id IN (SELECT id FROM users WHERE mobile LIKE $1 OR email LIKE $2)', [prefix, TEST_EMAIL_PATTERN]);
    await c.query('DELETE FROM users WHERE mobile LIKE $1 OR email LIKE $2', [prefix, TEST_EMAIL_PATTERN]);
    await c.query('DELETE FROM auth_attempts WHERE address_hash = ANY($1)', [TEST_ADDRESSES.map((a) => keyedHash('address', a))]);
    await c.query('DELETE FROM sign_in_codes WHERE mobile LIKE $1', [prefix]);
    await c.query('DELETE FROM dev_outbox WHERE to_number LIKE $1 OR to_number LIKE $2', [prefix, TEST_EMAIL_PATTERN]);
    await c.query('DELETE FROM sessions WHERE user_agent = $1', [TEST_USER_AGENT]);
    // The browsers the visit tests recorded (with their pages), and the test accounts they made admins.
    await c.query('DELETE FROM visitors WHERE utm_source = $1', [TEST_VISIT_SOURCE]);
    await c.query('DELETE FROM admins WHERE mobile LIKE $1', [prefix]);
    // The plans the tests made (subscription.spec.ts), once no shop is on them: the demo shop never is.
    await c.query('DELETE FROM packs WHERE name_en LIKE $1 AND NOT EXISTS (SELECT 1 FROM tenants t WHERE t.pack_id = packs.id)', [TEST_PLAN_PATTERN]);

    const owner = await c.query(
      `SELECT 1 FROM staff s JOIN users u ON u.id = s.user_id
        WHERE s.tenant_id = $1 AND s.role = 'owner' AND s.active AND u.mobile = $2`,
      [DEMO_TENANT_ID, demoOwnerMobile()],
    );
    if (owner.rowCount === 0) {
      throw new Error('The demo shop has no owner who can sign in: run `pnpm db:seed` with DEMO_OWNER_MOBILE set (see .env.example).');
    }
    return stored;
  });
  await removeStoredFiles(files).catch(warnFilesLeft);
}
