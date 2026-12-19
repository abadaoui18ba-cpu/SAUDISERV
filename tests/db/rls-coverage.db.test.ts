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
    expect(GLOBAL_MODELS.length).toBe(0);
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
});

describe('app database role', () => {
  it('cannot bypass row-level security', async () => {
    const role = await asOwner(async (client) => {
      const res = await client.query('SELECT rolsuper, rolbypassrls, rolcreaterole, rolcreatedb FROM pg_roles WHERE rolname = $1', [appRole]);
      return res.rows[0];
    });
    expect(role).toEqual({ rolsuper: false, rolbypassrls: false, rolcreaterole: false, rolcreatedb: false });
  });

  it('cannot change or delete the audit log, delete shops, or read migration history', async () => {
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
        migrations: await q('_prisma_migrations', 'SELECT'),
      };
    });
    expect(can).toEqual({
      auditInsert: true,
      auditSelect: true,
      auditUpdate: false,
      auditDelete: false,
      tenantsUpdate: true,
      tenantsDelete: false,
      migrations: false,
    });
  });
});
