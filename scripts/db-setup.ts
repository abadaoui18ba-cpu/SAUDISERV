/**
 * Creates or updates the restricted database role the app connects as, and its grants.
 *
 * Run it once on a new database and after every migration (`pnpm db:migrate` does both).
 * It connects as the owner (DATABASE_OWNER_URL) and reads the app role's name and password
 * from DATABASE_URL. The app role can never bypass row-level security.
 */
import 'dotenv/config';
import pg from 'pg';

/**
 * Tables the app may read and insert into, but never change or delete from. Measurement sets,
 * a design's timeline and its approved versions go when their customer is deleted, by the
 * foreign key's cascade, which runs as the owner. An order's timeline and its payments stay, and
 * so does every cash close, what left a drawer, what a supplier brought and what it was paid, the offer an order took, and what moved of its products.
 */
const APPEND_ONLY_TABLES = ['audit_logs', 'access_logs', 'measurement_sets', 'design_events', 'design_approvals', 'order_events', 'payments', 'cash_closes', 'cash_close_payments', 'invoices', 'admin_notes', 'admin_events', 'shop_events', 'event_takes', 'einv_documents', 'einv_answers', 'stock_moves', 'stock_supply_moves', 'drawer_moves', 'cash_close_moves', 'buy_moves', 'buy_payments', 'team_advances', 'books_lines', 'books_reminders', 'reach_uses', 'retail_moves'];
/** Tables the app may change but never delete from: an order is cancelled, never removed; Khayt's subscription settings are emptied, not removed; a plan is retired (decision 314); a module's time switched on is closed (decision 387); a showroom connected to ZATCA, its counter and its invoices stay (decision 394), and so do the cloths, the rolls and the supplies whose movements are kept (decision 406), and the suppliers, their orders, deliveries and invoices (decision 431), and what a person of the team was paid and when they came in (decisions 448 and 452), what the shop spent (decision 462), its offers and campaigns (decision 476), and what it sells beside its thobes (decision 488). */
const NO_DELETE_TABLES = ['tenants', 'orders', 'order_items', 'subscription_settings', 'packs', 'tenant_modules', 'einv_units', 'einv_invoices', 'stock_cloths', 'stock_rolls', 'stock_items', 'stock_supplies', 'buy_suppliers', 'buy_orders', 'buy_receipts', 'buy_bills', 'team_files', 'team_phones', 'team_marks', 'team_leaves', 'team_asks', 'team_payrolls', 'team_payslips', 'books_expenses', 'books_moves', 'books_closes', 'reach_campaigns', 'reach_offers', 'retail_items', 'retail_sizes', 'retail_shelf'];
/**
 * Reference data the app reads and never changes: the operator corrects it as the owner. And Khayt's
 * admins, whom `pnpm admin` adds as the owner: the app can never make anyone an admin.
 */
const READ_ONLY_TABLES = ['hijri_months', 'admins'];
/** Tables the app has no business reading. */
const HIDDEN_TABLES = ['_prisma_migrations'];
/**
 * Functions that run as the owner: for the retention job (migration "retention"), the shops' ids,
 * and deleting a shop's access-log entries once they are two years old; for the leads screens
 * (migration "visits"), the shops of some accounts and the names of some shops; for Khayt's console,
 * the shops' figures (migration "admin_console") and their owners' numbers ("owner_mobiles").
 */
const APP_FUNCTIONS = [
  'app_shop_ids()',
  'app_forget_old_access_logs()',
  'app_lead_shops(uuid[])',
  'app_shop_names(uuid[])',
  'app_admin_shops(uuid)',
  'app_owner_mobiles(uuid)',
];
/** Schema owned by the app role, where pg-boss keeps its job queue. */
const QUEUE_SCHEMA = 'pgboss';

function required(name: string): string {
  const value = process.env[name];
  if (!value) {
    console.error(`${name} is not set. Copy .env.example to .env and fill it in.`);
    process.exit(1);
  }
  return value;
}

async function main() {
  const ownerUrl = required('DATABASE_OWNER_URL');
  const app = new URL(required('DATABASE_URL'));
  const appRole = decodeURIComponent(app.username);
  const appPassword = decodeURIComponent(app.password);
  const database = decodeURIComponent(app.pathname.replace(/^\//, ''));
  const owner = new URL(ownerUrl);

  if (!appRole || !appPassword) throw new Error('DATABASE_URL must contain the app role and its password.');
  if (appRole === decodeURIComponent(owner.username)) {
    throw new Error('DATABASE_URL must use its own role, not the owner: row-level security would not protect the data.');
  }

  const client = new pg.Client({ connectionString: ownerUrl });
  await client.connect();
  const ident = (name: string) => client.escapeIdentifier(name);
  const role = ident(appRole);

  try {
    const exists = await client.query('SELECT 1 FROM pg_roles WHERE rolname = $1', [appRole]);
    const attrs = `LOGIN PASSWORD ${client.escapeLiteral(appPassword)} NOSUPERUSER NOCREATEDB NOCREATEROLE NOREPLICATION NOBYPASSRLS`;
    await client.query(exists.rowCount ? `ALTER ROLE ${role} WITH ${attrs}` : `CREATE ROLE ${role} WITH ${attrs}`);
    // Compiling a question before asking it takes PostgreSQL longer than any of the app's own takes to answer: half a
    // second each time, once a shop has years of sales.
    await client.query(`ALTER ROLE ${role} SET jit = off`);

    await client.query(`GRANT CONNECT ON DATABASE ${ident(database)} TO ${role}`);
    // Nobody but the owner makes tables, functions or types: PostgreSQL 15 and later already
    // leave CREATE out, a server older or set up otherwise may not.
    await client.query('REVOKE CREATE ON SCHEMA public FROM PUBLIC');
    await client.query(`REVOKE CREATE ON DATABASE ${ident(database)} FROM PUBLIC`);
    await client.query(`GRANT USAGE ON SCHEMA public TO ${role}`);
    await client.query(`GRANT SELECT, INSERT, UPDATE, DELETE ON ALL TABLES IN SCHEMA public TO ${role}`);
    await client.query(`GRANT USAGE, SELECT ON ALL SEQUENCES IN SCHEMA public TO ${role}`);
    // Tables and sequences created by later migrations get the same grants.
    await client.query(`ALTER DEFAULT PRIVILEGES IN SCHEMA public GRANT SELECT, INSERT, UPDATE, DELETE ON TABLES TO ${role}`);
    await client.query(`ALTER DEFAULT PRIVILEGES IN SCHEMA public GRANT USAGE, SELECT ON SEQUENCES TO ${role}`);

    const tables = await client.query<{ tablename: string }>("SELECT tablename FROM pg_tables WHERE schemaname = 'public'");
    const present = new Set(tables.rows.map((r) => r.tablename));
    for (const t of APPEND_ONLY_TABLES.filter((x) => present.has(x))) {
      await client.query(`REVOKE UPDATE, DELETE, TRUNCATE ON TABLE ${ident(t)} FROM ${role}`);
    }
    for (const t of NO_DELETE_TABLES.filter((x) => present.has(x))) {
      await client.query(`REVOKE DELETE, TRUNCATE ON TABLE ${ident(t)} FROM ${role}`);
    }
    for (const t of READ_ONLY_TABLES.filter((x) => present.has(x))) {
      await client.query(`REVOKE INSERT, UPDATE, DELETE, TRUNCATE ON TABLE ${ident(t)} FROM ${role}`);
    }
    for (const t of HIDDEN_TABLES.filter((x) => present.has(x))) {
      await client.query(`REVOKE ALL ON TABLE ${ident(t)} FROM ${role}`);
    }

    for (const fn of APP_FUNCTIONS) {
      // Missing until the migrations have run (db:migrate runs this again after them). Only the app
      // role may call them, also after a restore, which keeps no privileges.
      const found = await client.query('SELECT to_regprocedure($1) IS NOT NULL AS ok', [fn]);
      if (!found.rows[0].ok) continue;
      await client.query(`REVOKE ALL ON FUNCTION ${fn} FROM PUBLIC`);
      await client.query(`GRANT EXECUTE ON FUNCTION ${fn} TO ${role}`);
    }

    await client.query(`CREATE SCHEMA IF NOT EXISTS ${ident(QUEUE_SCHEMA)} AUTHORIZATION ${role}`);

    console.log(`Database role "${appRole}" is ready (no BYPASSRLS; ${present.size} tables granted).`);
  } finally {
    await client.end();
  }
}

main().catch((err: unknown) => {
  console.error(err instanceof Error ? err.message : err);
  process.exit(1);
});
