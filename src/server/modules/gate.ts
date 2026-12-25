import 'server-only';
import { MODULES, moduleState, planModules, type ModuleName, type ModuleState } from '@/domain/modules';
import { audit } from '../audit';
import { assertCanManageShop, type Viewer } from '../permissions';
import { withTenant, type TenantDb } from '../tenant';
import { queueCatchUp } from './events';
import { PORTS, type ModulePort, type Ports } from './registry';

/*
 * Which modules work in a shop (decision 386): those that are built, that its plan gives and that
 * its owner switched on. Pages ask through requireModule() (src/server/viewer.ts), services through
 * assertModule() in their own transaction. `ports` is for the tests, which give modules of their own.
 */

/** Every module's state in the shop of this transaction. */
export async function moduleStates(tx: TenantDb, now: Date = new Date(), ports: Ports = PORTS): Promise<Record<ModuleName, ModuleState>> {
  const shop = await tx.tenant.findFirstOrThrow({ select: { isDemo: true, trialStartsAt: true, trialEndsAt: true, paidUntil: true, packModules: true } });
  const open = await tx.tenantModule.findMany({ where: { offAt: null }, select: { module: true } });
  const inPlan = planModules(shop, shop.packModules, now);
  const state = (m: ModuleName) => moduleState(ports[m] !== undefined, inPlan.includes(m), open.some((o) => o.module === m));
  return Object.fromEntries(MODULES.map((m) => [m, state(m)])) as Record<ModuleName, ModuleState>;
}

/** Whether the module works in the shop of this transaction. One that isn't built asks the database nothing. */
export async function moduleRunning(tx: TenantDb, module: ModuleName, now: Date = new Date(), ports: Ports = PORTS): Promise<boolean> {
  return ports[module] !== undefined && (await moduleStates(tx, now, ports))[module].running;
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

export type SwitchResult = { ok: true } | { ok: false; reason: 'notBuilt' | 'notInPlan' };

/**
 * The owner switches a module on or off (decision 387). Off, everything it holds is kept. On, the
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
    if (on) await tx.tenantModule.create({ data: { module, onAt: now } });
    else await tx.tenantModule.updateMany({ where: { module, offAt: null }, data: { offAt: now } });
    await audit(tx, { actorId: viewer.staffId, action: on ? 'module.on' : 'module.off', entity: 'tenant', entityId: viewer.tenantId, after: { module } });
    if (on) await queueCatchUp(tx, viewer.tenantId, module);
    return { ok: true };
  });
}
