/**
 * Before the browser tests: remove what earlier runs left (their shops, accounts, codes and
 * texts, and the customers they added to the demo shop, all under the test numbers), so a run starts clean and the per-address limit on
 * sign-in codes isn't used up by earlier runs. Then check that the demo owner can sign in.
 */
import { asOwner, DEMO_TENANT_ID, demoOwnerMobile, TEST_MOBILE_PREFIX, TEST_USER_AGENT } from './support/db';

export default async function globalSetup(): Promise<void> {
  await asOwner(async (c) => {
    const role = await c.query<{ ok: boolean }>('SELECT rolsuper OR rolbypassrls AS ok FROM pg_roles WHERE rolname = current_user');
    if (!role.rows[0]?.ok) {
      throw new Error('The browser tests clean up across shops: DATABASE_OWNER_URL must be a role that bypasses row-level security.');
    }

    const prefix = `${TEST_MOBILE_PREFIX}%`;
    const shops = await c.query<{ tenant_id: string }>(
      `SELECT DISTINCT tenant_id FROM staff WHERE role = 'owner' AND mobile LIKE $1 AND tenant_id <> $2`,
      [prefix, DEMO_TENANT_ID],
    );
    for (const { tenant_id: tenantId } of shops.rows) {
      await c.query('BEGIN');
      await c.query(`SELECT set_config('app.tenant_id', $1, true)`, [tenantId]);
      await c.query('DELETE FROM tenants WHERE id = $1', [tenantId]);
      await c.query('COMMIT');
    }
    // Customers the tests added to the demo shop; their people and measurements go with them.
    await c.query('DELETE FROM access_logs WHERE tenant_id = $1 AND customer_id IN (SELECT id FROM customers WHERE tenant_id = $1 AND mobile LIKE $2)', [
      DEMO_TENANT_ID,
      prefix,
    ]);
    await c.query('DELETE FROM customers WHERE tenant_id = $1 AND mobile LIKE $2', [DEMO_TENANT_ID, prefix]);
    await c.query('DELETE FROM users WHERE mobile LIKE $1', [prefix]);
    await c.query('DELETE FROM sign_in_codes WHERE mobile LIKE $1', [prefix]);
    await c.query('DELETE FROM dev_outbox WHERE to_number LIKE $1', [prefix]);
    await c.query('DELETE FROM sessions WHERE user_agent = $1', [TEST_USER_AGENT]);

    const owner = await c.query(
      `SELECT 1 FROM staff s JOIN users u ON u.id = s.user_id
        WHERE s.tenant_id = $1 AND s.role = 'owner' AND s.active AND u.mobile = $2`,
      [DEMO_TENANT_ID, demoOwnerMobile()],
    );
    if (owner.rowCount === 0) {
      throw new Error('The demo shop has no owner who can sign in: run `pnpm db:seed` with DEMO_OWNER_MOBILE set (see .env.example).');
    }
  });
}
