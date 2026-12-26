import 'server-only';
import { cache } from 'react';
import { EVERY_PLAN, MODULES, moduleState, opensModule, planModules, type ModuleName, type ModuleState } from '@/domain/modules';
import { audit } from '../audit';
import { assertCanManageShop, type Viewer } from '../permissions';
import { withTenant, type TenantDb } from '../tenant';
import { queueCatchUp } from './events';
import { PORTS, type ModuleAlert, type ModulePort, type OccasionKept, type PieceKept, type Ports } from './registry';

/*
 * Which modules work in a shop (decision 386): those that are built, that its plan gives and that
 * its owner switched on. Pages ask through requireModule() (src/server/viewer.ts), services through
 * assertModule() in their own transaction. `ports` is for the tests, which give modules of their own.
 */

/** The module's port when it is built and this Khayt is set up for it, whatever the shop chose. */
export function builtPort(module: ModuleName, ports: Ports = PORTS): ModulePort | null {
  const port = ports[module];
  return port && (port.ready?.() ?? true) ? port : null;
}

/** Every module's state in the shop of this transaction. */
export async function moduleStates(tx: TenantDb, now: Date = new Date(), ports: Ports = PORTS): Promise<Record<ModuleName, ModuleState>> {
  const shop = await tx.tenant.findFirstOrThrow({ select: { isDemo: true, trialStartsAt: true, trialEndsAt: true, paidUntil: true, packModules: true } });
  const open = await tx.tenantModule.findMany({ where: { offAt: null }, select: { module: true } });
  const inPlan = planModules(shop, shop.packModules, now);
  const state = (m: ModuleName) => moduleState(builtPort(m, ports) !== null, inPlan.includes(m), open.some((o) => o.module === m));
  return Object.fromEntries(MODULES.map((m) => [m, state(m)])) as Record<ModuleName, ModuleState>;
}

/** Whether the module works in the shop of this transaction. One that isn't built asks the database nothing. */
export async function moduleRunning(tx: TenantDb, module: ModuleName, now: Date = new Date(), ports: Ports = PORTS): Promise<boolean> {
  return builtPort(module, ports) !== null && (await moduleStates(tx, now, ports))[module].running;
}

export class ModuleOffError extends Error {
  override name = 'ModuleOffError';
}

/** Services of a module start with this in their transaction, beside the permission check, whatever the page showed. */
export async function assertModule(tx: TenantDb, module: ModuleName, now: Date = new Date(), ports: Ports = PORTS): Promise<void> {
  if (!(await moduleRunning(tx, module, now, ports))) throw new ModuleOffError(`The shop does not have the module "${module}"`);
}

/**
 * The only way a module, or the base, asks another module something: its port while it works in this
 * shop, or null, and then the one who asks has its own answer (docs/modules-architecture.md).
 */
export async function portOf(tx: TenantDb, module: ModuleName, now: Date = new Date(), ports: Ports = PORTS): Promise<ModulePort | null> {
  return (await moduleRunning(tx, module, now, ports)) ? (ports[module] ?? null) : null;
}

/**
 * Asks a module for its part in the base's own work: null while it doesn't run in the shop, and null when
 * it fails. Only what the module itself did is then undone, so an order is taken and a stage is finished
 * whatever happens in a module.
 */
export async function askModule<T>(tx: TenantDb, module: ModuleName, part: (port: ModulePort) => Promise<T> | undefined, now: Date = new Date(), ports: Ports = PORTS): Promise<T | null> {
  const port = await portOf(tx, module, now, ports);
  if (!port) return null;
  await tx.$executeRaw`SAVEPOINT module_part`;
  try {
    const answer = await part(port);
    await tx.$executeRaw`RELEASE SAVEPOINT module_part`;
    return answer ?? null;
  } catch (err) {
    console.error('[modules]', module, 'could not do its part', err);
    await tx.$executeRaw`ROLLBACK TO SAVEPOINT module_part`;
    return null;
  }
}

/*
 * What a customer may ask of the shop about their own data (PDPL) doesn't wait for a module to be on
 * (decision 426): one that was switched off, or that the plan no longer gives, still holds what it wrote.
 */

/** What the modules wrote about these pieces of a customer's orders, by the piece. */
export async function keptAbout(tx: TenantDb, itemIds: readonly string[], ports: Ports = PORTS): Promise<Map<string, PieceKept>> {
  const all = new Map<string, PieceKept>();
  for (const m of MODULES) for (const [id, kept] of (await ports[m]?.keptAbout?.(tx, itemIds)) ?? []) all.set(id, { ...all.get(id), ...kept });
  return all;
}

/** The occasions the modules wrote about a customer (decision 478). */
export async function occasionsKept(tx: TenantDb, customerId: string, ports: Ports = PORTS): Promise<OccasionKept[]> {
  const all: OccasionKept[] = [];
  for (const m of MODULES) all.push(...((await ports[m]?.occasionsOf?.(tx, customerId)) ?? []));
  return all;
}

/** The customer of these pieces is deleted: every module takes out what it wrote about them. */
export async function forgetCustomer(tx: TenantDb, itemIds: readonly string[], ports: Ports = PORTS): Promise<void> {
  for (const m of MODULES) await ports[m]?.forget?.(tx, itemIds);
}

/** The names of the modules' rows that the activity log points at, by their ids. What was done stays in the log when a module is switched off, and so do its names. */
export async function namesOf(tx: TenantDb, ids: readonly string[], ports: Ports = PORTS): Promise<Map<string, { nameAr: string; nameEn: string | null }>> {
  const all = new Map<string, { nameAr: string; nameEn: string | null }>();
  if (ids.length) for (const m of MODULES) for (const [id, name] of (await ports[m]?.namesOf?.(tx, ids)) ?? []) all.set(id, name);
  return all;
}

/** The modules that work in the shop and whose pages this person opens: the menu's, asked once a page. */
export const openModules = cache(async (viewer: Viewer): Promise<ModuleName[]> => {
  const theirs = MODULES.filter((m) => opensModule(viewer.role, m) && builtPort(m));
  if (!theirs.length) return [];
  const states = await withTenant(viewer.tenantId, (tx) => moduleStates(tx));
  return theirs.filter((m) => states[m].running);
});

/** The modules built in this Khayt, with their state in the shop: Setup's "Sections". */
export async function shopModules(viewer: Viewer): Promise<{ module: ModuleName; state: ModuleState }[]> {
  assertCanManageShop(viewer);
  const states = await withTenant(viewer.tenantId, (tx) => moduleStates(tx));
  return MODULES.filter((m) => states[m].built).map((m) => ({ module: m, state: states[m] }));
}

/** The sections a plan of Khayt's may give or leave out (decision 420): built, and not in every plan. */
export function plannedModules(ports: Ports = PORTS): ModuleName[] {
  return MODULES.filter((m) => !EVERY_PLAN.includes(m) && builtPort(m, ports) !== null);
}

/** Of those, what the shop of this transaction paid for (its row says), and what its owner has switched on. */
export async function shopSections(tx: TenantDb, packModules: readonly string[], ports: Ports = PORTS): Promise<{ paid: ModuleName[]; using: ModuleName[] }> {
  const planned = plannedModules(ports);
  const on = planned.length ? await tx.tenantModule.findMany({ where: { offAt: null, module: { in: planned } }, select: { module: true } }) : [];
  return { paid: planned.filter((m) => packModules.includes(m)), using: planned.filter((m) => on.some((o) => o.module === m)) };
}

/** What the modules that work in the shop ask of its owner. */
export async function moduleAlerts(tx: TenantDb, now: Date = new Date(), ports: Ports = PORTS): Promise<ModuleAlert[]> {
  if (!MODULES.some((m) => builtPort(m, ports)?.attention)) return [];
  const states = await moduleStates(tx, now, ports);
  const alerts: ModuleAlert[] = [];
  for (const m of MODULES) if (states[m].running) alerts.push(...((await ports[m]?.attention?.(tx, now)) ?? []));
  return alerts;
}

export type SwitchResult = { ok: true } | { ok: false; reason: 'notBuilt' | 'notInPlan' | 'inUse' };

/**
 * The owner switches a module on or off (decision 387). Off, everything it holds is kept;
 * a module may refuse to be switched off (`inUse`). On, the
 * worker hands it the events that waited for it. Switched to what it already is, nothing changes.
 */
export async function switchModule(viewer: Viewer, module: ModuleName, on: boolean, now: Date = new Date(), ports: Ports = PORTS): Promise<SwitchResult> {
  assertCanManageShop(viewer);
  return withTenant(viewer.tenantId, async (tx): Promise<SwitchResult> => {
    // Two presses at once wait for each other.
    await tx.$queryRaw`SELECT id FROM tenants WHERE id = ${viewer.tenantId}::uuid FOR UPDATE`;
    const state = (await moduleStates(tx, now, ports))[module];
    if (!state.built) return { ok: false, reason: 'notBuilt' };
    // Off is always allowed: a plan that lost the module leaves it switched on.
    if (on && !state.inPlan) return { ok: false, reason: 'notInPlan' };
    if (state.on === on) return { ok: true };
    if (!on && !((await ports[module]?.mayStop?.(tx)) ?? true)) return { ok: false, reason: 'inUse' };
    if (on) await tx.tenantModule.create({ data: { module, onAt: now } });
    else await tx.tenantModule.updateMany({ where: { module, offAt: null }, data: { offAt: now } });
    await audit(tx, { actorId: viewer.staffId, action: on ? 'module.on' : 'module.off', entity: 'tenant', entityId: viewer.tenantId, after: { module } });
    if (on) await queueCatchUp(tx, viewer.tenantId, module);
    return { ok: true };
  });
}
