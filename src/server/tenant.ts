import 'server-only';
import { AsyncLocalStorage } from 'node:async_hooks';
import type { Prisma, PrismaClient } from '@/generated/prisma/client';
import { db, MAX_WAIT_MS } from './db';

/**
 * The scoped data layer. Every read and write of a shop's data runs inside
 * withTenant(tenantId, fn): one transaction in which
 *   1. the database knows the tenant (`app.tenant_id`), so row-level security only
 *      shows and accepts that shop's rows, and new rows default to that shop; and
 *   2. every model query is narrowed to the tenant here as well, before it reaches
 *      the database. Row-level security is the second guard, not the only one.
 */

/** Models that belong to one shop and carry `tenantId`. Every new model is listed here or in GLOBAL_MODELS. */
export const TENANT_MODELS = [
  'Branch',
  'Staff',
  'GarmentType',
  'AddOn',
  'MessageTemplate',
  'Counter',
  'AuditLog',
  'Customer',
  'CustomerProfile',
  'MeasurementSet',
  'AccessLog',
  'CatalogChoice',
  'Design',
  'DesignEvent',
  'DesignApproval',
  'DesignLink',
  'Order',
  'OrderItem',
  'OrderEvent',
  'Payment',
  'Fitting',
  'WorkshopDevice',
  'CashClose',
  'CashClosePayment',
  'Invoice',
  'OrderLink',
  'OutboundMessage',
  'SavedSend',
  'TenantModule',
  'ShopEvent',
  'EventTake',
  'EinvUnit',
  'EinvInvoice',
  'EinvDocument',
  'EinvAnswer',
  'StockCloth',
  'StockRoll',
  'StockItem',
  'StockMove',
  'StockNeed',
  'StockSupply',
  'StockSupplyMove',
  'DrawerMove',
  'CashCloseMove',
  'BuySupplier',
  'BuyOrder',
  'BuyLine',
  'BuyReceipt',
  'BuyMove',
  'BuyBill',
  'BuyPayment',
  'TeamFile',
  'TeamPaper',
  'TeamPlace',
  'TeamOldHours',
  'TeamOldPay',
  'TeamClosure',
  'TeamPhone',
  'TeamMark',
  'TeamLeave',
  'TeamAsk',
  'TeamAdvance',
  'TeamAdjust',
  'TeamPayroll',
  'TeamPayslip',
  'BooksLine',
  'BooksExpense',
  'BooksMove',
  'BooksClose',
  'BooksReminder',
  'BooksFigures',
  'ReachSeason',
  'ReachCampaign',
  'ReachOffer',
  'ReachUse',
  'ReachOccasion',
  'RetailItem',
  'RetailSize',
  'RetailCost',
  'RetailShelf',
  'RetailMove',
] as const satisfies readonly Prisma.ModelName[];

/**
 * Models shared by all shops, with no tenant_id: accounts, sessions, sign-in codes, the counted
 * password tries and sign-ups, and the development SMS outbox, which only src/server/auth (and the
 * outbox, src/server/sms.ts) reads and
 * writes through db(); the Hijri months, which src/server/seasons.ts only reads; and Khayt's own
 * visits data (admins, visitors, page views), which only src/server/tracking.ts and leads.ts use.
 */
export const GLOBAL_MODELS = ['User', 'Session', 'SignInCode', 'EmailCode', 'AuthAttempt', 'DevOutboxMessage', 'HijriMonth', 'Admin', 'Visitor', 'PageView', 'AdminNote', 'AdminEvent', 'SubscriptionSettings', 'Pack', 'SystemBeat'] as const satisfies readonly Prisma.ModelName[];

const TENANT_MODEL_SET = new Set<string>(TENANT_MODELS);

export class TenantScopeError extends Error {
  override name = 'TenantScopeError';
}

/**
 * Which shop the current withTenant() call is for. Shared through globalThis, like the client
 * below: Next.js loads route handlers and pages as separate copies of this module, and every
 * copy must see the marker that any copy sets.
 */
const globalForStore = globalThis as typeof globalThis & { __khaytTenantScope?: AsyncLocalStorage<{ tenantId: string }> };
const scope = (globalForStore.__khaytTenantScope ??= new AsyncLocalStorage<{ tenantId: string }>());

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

/** Operations whose `where` is narrowed to the tenant. */
const WHERE_OPERATIONS = new Set([
  'findUnique',
  'findUniqueOrThrow',
  'findFirst',
  'findFirstOrThrow',
  'findMany',
  'count',
  'aggregate',
  'groupBy',
  'update',
  'updateMany',
  'updateManyAndReturn',
  'delete',
  'deleteMany',
  'upsert',
]);

type Args = Record<string, unknown>;

function narrowWhere(where: unknown, key: string, tenantId: string): Args {
  const w = (where ?? {}) as Args;
  const and = w.AND === undefined ? [] : Array.isArray(w.AND) ? w.AND : [w.AND];
  return { ...w, AND: [...and, { [key]: tenantId }] };
}

/** A row being created may name its tenant only if it is the current one. */
function checkCreate(model: string, data: unknown, key: string, tenantId: string): Args {
  const row = (data ?? {}) as Args;
  const given = row[key];
  if (given !== undefined && given !== tenantId) {
    throw new TenantScopeError(`${model}: cannot write a row of another shop`);
  }
  // A new shop takes the id of the context it is created in; other rows get it from the database default.
  return model === 'Tenant' ? { ...row, id: tenantId } : row;
}

/** Adds the tenant narrowing to a client. Exported for tests; the app uses withTenant(). */
export function scopeClient(base: PrismaClient) {
  return base.$extends({
    name: 'tenant-scope',
    query: {
      $allModels: {
        async $allOperations({ model, operation, args, query }) {
          const ctx = scope.getStore();
          if (!ctx) throw new TenantScopeError(`${model}.${operation} called outside withTenant()`);
          if (model !== 'Tenant' && !TENANT_MODEL_SET.has(model)) {
            throw new TenantScopeError(`${model} is not a shop table; use its own module`);
          }
          const key = model === 'Tenant' ? 'id' : 'tenantId';
          const a = { ...(args as Args) };

          if (WHERE_OPERATIONS.has(operation)) a.where = narrowWhere(a.where, key, ctx.tenantId);
          if (operation === 'create') a.data = checkCreate(model, a.data, key, ctx.tenantId);
          if (operation === 'upsert') a.create = checkCreate(model, a.create, key, ctx.tenantId);
          if (operation === 'createMany' || operation === 'createManyAndReturn') {
            const rows = Array.isArray(a.data) ? a.data : [a.data];
            a.data = rows.map((r) => checkCreate(model, r, key, ctx.tenantId));
          }
          return query(a as typeof args);
        },
      },
    },
  });
}

type ScopedClient = ReturnType<typeof scopeClient>;
/** The client handed to withTenant() callbacks. */
export type TenantDb = Parameters<Parameters<ScopedClient['$transaction']>[0]>[0];

const globalForScope = globalThis as typeof globalThis & { __khaytScoped?: ScopedClient };

export interface WithTenantOptions {
  /** Milliseconds the transaction may run (default 10 s). */
  timeout?: number;
}

/** Runs fn in one transaction that can only see and change the given shop's data. */
export async function withTenant<T>(tenantId: string, fn: (tx: TenantDb) => Promise<T>, options: WithTenantOptions = {}): Promise<T> {
  globalForScope.__khaytScoped ??= scopeClient(db());
  return runScoped(globalForScope.__khaytScoped, tenantId, fn, options);
}

/** withTenant() on a given scoped client. Exported for tests. */
export async function runScoped<T>(
  client: ScopedClient,
  tenantId: string,
  fn: (tx: TenantDb) => Promise<T>,
  options: WithTenantOptions = {},
): Promise<T> {
  if (!UUID.test(tenantId)) throw new TenantScopeError('Invalid shop id');
  return scope.run({ tenantId }, () =>
    client.$transaction(
      async (tx) => {
        await tx.$executeRaw`SELECT set_config('app.tenant_id', ${tenantId}, true)`;
        return fn(tx);
      },
      { maxWait: MAX_WAIT_MS, timeout: options.timeout ?? 10_000 },
    ),
  );
}

/** The shop of the current withTenant() call, if any. */
export function currentTenantId(): string | undefined {
  return scope.getStore()?.tenantId;
}
