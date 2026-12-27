/**
 * Guards against a forgotten table: every table holding shop data must have row-level
 * security enabled and forced, with the tenant policy, and the app role must not be able
 * to bypass it. Also checks the privileges db:setup gives the app role.
 */
import { describe, expect, it } from 'vitest';
import { GLOBAL_MODELS, TENANT_MODELS } from '@/server/tenant';
import { asOwner, tenantTables } from './helpers';

const appRole = decodeURIComponent(new URL(process.env.DATABASE_URL ?? 'postgresql://x@localhost/x').username);

describe('row-level security coverage', () => {
  it('protects every table that has a tenant_id column, and the tenants table', async () => {
    const tables = [...(await tenantTables()), 'tenants'];
    expect(tables.length).toBeGreaterThan(1);
    const rows = await asOwner(async (client) => {
      const res = await client.query<{ relname: string; enabled: boolean; forced: boolean; policies: number }>(
        `SELECT c.relname, c.relrowsecurity AS enabled, c.relforcerowsecurity AS forced,
                (SELECT count(*)::int FROM pg_policies p WHERE p.schemaname = 'public' AND p.tablename = c.relname) AS policies
           FROM pg_class c JOIN pg_namespace n ON n.oid = c.relnamespace
          WHERE n.nspname = 'public' AND c.relkind = 'r' AND c.relname = ANY($1)`,
        [tables],
      );
      return res.rows;
    });
    expect(rows.map((r) => r.relname).sort()).toEqual([...tables].sort());
    for (const r of rows) {
      expect(r, r.relname).toMatchObject({ enabled: true, forced: true });
      expect(r.policies, r.relname).toBeGreaterThan(0);
    }
  });

  it('lists every shop table in the scoped layer (one model per table)', async () => {
    const tables = await tenantTables();
    expect(TENANT_MODELS.length).toBe(tables.length);
  });

  it('knows every other table: the shops themselves and the declared account tables', async () => {
    const tables = await asOwner(async (client) => {
      const res = await client.query<{ relname: string }>(
        `SELECT c.relname FROM pg_class c JOIN pg_namespace n ON n.oid = c.relnamespace
          WHERE n.nspname = 'public' AND c.relkind IN ('r', 'p') AND c.relname <> '_prisma_migrations'`,
      );
      return res.rows.map((r) => r.relname);
    });
    const shopTables = await tenantTables();
    const others = tables.filter((t) => !shopTables.includes(t) && t !== 'tenants').sort();
    // A new table without tenant_id must be added here and to GLOBAL_MODELS on purpose.
    expect(others).toEqual(['admin_events', 'admin_notes', 'admins', 'auth_attempts', 'dev_outbox', 'email_codes', 'hijri_months', 'packs', 'page_views', 'sessions', 'sign_in_codes', 'subscription_settings', 'system_beats', 'users', 'visitors']);
    expect(GLOBAL_MODELS).toHaveLength(others.length);
  });

  it('gives tenant_id a default from the shop context on every shop table', async () => {
    const tables = await tenantTables();
    const defaults = await asOwner(async (client) => {
      const res = await client.query<{ table_name: string; column_default: string | null }>(
        `SELECT table_name, column_default FROM information_schema.columns
          WHERE table_schema = 'public' AND column_name = 'tenant_id'`,
      );
      return res.rows;
    });
    expect(defaults).toHaveLength(tables.length);
    for (const d of defaults) expect(d.column_default, d.table_name).toBe('app_current_tenant()');
  });

  it('makes every link between shop tables carry the shop, so a row cannot point at another shop', async () => {
    const tables = await tenantTables();
    const links = await asOwner(async (client) => {
      const res = await client.query<{ name: string; from_table: string; to_table: string; from_cols: string[]; to_cols: string[] }>(
        `SELECT c.conname AS name, src.relname AS from_table, dst.relname AS to_table,
                ARRAY(SELECT a.attname::text FROM unnest(c.conkey) WITH ORDINALITY k(n, i)
                        JOIN pg_attribute a ON a.attrelid = c.conrelid AND a.attnum = k.n ORDER BY k.i) AS from_cols,
                ARRAY(SELECT a.attname::text FROM unnest(c.confkey) WITH ORDINALITY k(n, i)
                        JOIN pg_attribute a ON a.attrelid = c.confrelid AND a.attnum = k.n ORDER BY k.i) AS to_cols
           FROM pg_constraint c
           JOIN pg_class src ON src.oid = c.conrelid
           JOIN pg_class dst ON dst.oid = c.confrelid
          WHERE c.contype = 'f' AND c.connamespace = 'public'::regnamespace`,
      );
      return res.rows;
    });
    const betweenShopTables = links.filter((l) => tables.includes(l.from_table) && tables.includes(l.to_table));
    expect(betweenShopTables.length).toBeGreaterThan(0);
    for (const link of betweenShopTables) {
      const at = link.from_cols.indexOf('tenant_id');
      expect(at, `${link.name}: ${link.from_cols.join(', ')}`).toBeGreaterThanOrEqual(0);
      expect(link.to_cols[at], link.name).toBe('tenant_id');
    }
  });
});

describe('app database role', () => {
  it('cannot bypass row-level security', async () => {
    const role = await asOwner(async (client) => {
      const res = await client.query('SELECT rolsuper, rolbypassrls, rolcreaterole, rolcreatedb FROM pg_roles WHERE rolname = $1', [appRole]);
      return res.rows[0];
    });
    expect(role).toEqual({ rolsuper: false, rolbypassrls: false, rolcreaterole: false, rolcreatedb: false });
  });

  it('cannot make tables, functions or schemas of its own', async () => {
    const rights = await asOwner(async (client) => {
      const res = await client.query(
        "SELECT has_schema_privilege($1, 'public', 'CREATE') AS schema, has_database_privilege($1, current_database(), 'CREATE') AS database",
        [appRole],
      );
      return res.rows[0];
    });
    expect(rights).toEqual({ schema: false, database: false });
  });

  it('can call only the functions that run as the owner on purpose: the two of the retention job, the two of the leads screens and the two of the admin console', async () => {
    const fns = await asOwner(async (client) => {
      const res = await client.query<{ name: string }>(
        `SELECT p.oid::regprocedure::text AS name FROM pg_proc p
          WHERE p.pronamespace = 'public'::regnamespace AND p.prosecdef AND has_function_privilege($1, p.oid, 'EXECUTE')`,
        [appRole],
      );
      return res.rows.map((r) => r.name).sort();
    });
    expect(fns).toEqual([
      'app_admin_shops(uuid)',
      'app_forget_old_access_logs()',
      'app_lead_shops(uuid[])',
      'app_owner_mobiles(uuid)',
      'app_shop_ids()',
      'app_shop_names(uuid[])',
    ]);
  });

  it('can only add to the logs, measurement sets, design history, order timelines, payments and Khayt’s own notes and record, never change or delete them', async () => {
    const tables = ['access_logs', 'measurement_sets', 'design_events', 'design_approvals', 'order_events', 'payments', 'admin_notes', 'admin_events'];
    const can = await asOwner(async (client) => {
      const q = async (table: string, privilege: string) =>
        (await client.query('SELECT has_table_privilege($1, $2, $3) AS ok', [appRole, table, privilege])).rows[0].ok as boolean;
      const out: Record<string, boolean> = {};
      for (const table of tables) {
        for (const privilege of ['SELECT', 'INSERT', 'UPDATE', 'DELETE', 'TRUNCATE']) out[`${table} ${privilege}`] = await q(table, privilege);
      }
      return out;
    });
    const expected: Record<string, boolean> = {};
    for (const table of tables) {
      Object.assign(expected, {
        [`${table} SELECT`]: true,
        [`${table} INSERT`]: true,
        [`${table} UPDATE`]: false,
        [`${table} DELETE`]: false,
        [`${table} TRUNCATE`]: false,
      });
    }
    expect(can).toEqual(expected);
  });

  it('cannot change or delete the audit log, delete shops or orders, read migration history or change the Hijri months', async () => {
    const can = await asOwner(async (client) => {
      const q = async (table: string, privilege: string) =>
        (await client.query('SELECT has_table_privilege($1, $2, $3) AS ok', [appRole, table, privilege])).rows[0].ok as boolean;
      return {
        auditInsert: await q('audit_logs', 'INSERT'),
        auditSelect: await q('audit_logs', 'SELECT'),
        auditUpdate: await q('audit_logs', 'UPDATE'),
        auditDelete: await q('audit_logs', 'DELETE'),
        tenantsUpdate: await q('tenants', 'UPDATE'),
        tenantsDelete: await q('tenants', 'DELETE'),
        ordersUpdate: await q('orders', 'UPDATE'),
        ordersDelete: await q('orders', 'DELETE'),
        itemsUpdate: await q('order_items', 'UPDATE'),
        itemsDelete: await q('order_items', 'DELETE'),
        migrations: await q('_prisma_migrations', 'SELECT'),
        hijriSelect: await q('hijri_months', 'SELECT'),
        hijriInsert: await q('hijri_months', 'INSERT'),
        hijriUpdate: await q('hijri_months', 'UPDATE'),
        hijriDelete: await q('hijri_months', 'DELETE'),
      };
    });
    expect(can).toEqual({
      auditInsert: true,
      auditSelect: true,
      auditUpdate: false,
      auditDelete: false,
      tenantsUpdate: true,
      tenantsDelete: false,
      ordersUpdate: true,
      ordersDelete: false,
      itemsUpdate: true,
      itemsDelete: false,
      migrations: false,
      hijriSelect: true,
      hijriInsert: false,
      hijriUpdate: false,
      hijriDelete: false,
    });
  });
});
