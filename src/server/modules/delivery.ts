import 'server-only';
import { isEventKind, isFor, isModule, MODULES, TAKES, takersOf, type EventKind, type ModuleName } from '@/domain/modules';
import type { Prisma } from '@/generated/prisma/client';
import { db } from '../db';
import { withTenant, type TenantDb } from '../tenant';
import { jobQueue, WORK_QUEUE, type WorkJob } from '../queue';
import { builtPort, moduleRunning } from './gate';
import { PORTS, type ModulePort, type Ports } from './registry';

/*
 * The worker's part of the events (decision 389): it hands each one to the modules that take it and
 * work in the shop, once each. An event nobody took stays, so nothing is lost while a module is off
 * or failing: it is handed over when the module is switched on, and looked for again every night.
 */

/** Events read at once when a module catches up. */
const BATCH = 200;
/** Events noted as taken by one statement. */
const NOTED_AT_ONCE = 5_000;
/** A module that fails on this many events stops its catching up until the next one. */
const FAILURES_MAX = 20;
/** Everything a shop did before a section was switched on may be taken by one piece of its work: it has the time for it. */
export const LONG_MS = 120_000;

/** Hands an event to one module, in one transaction with the module's own work. True when it took it now. */
async function handTo(tenantId: string, module: ModuleName, eventId: string, now: Date, ports: Ports): Promise<boolean> {
  const take = ports[module]?.take;
  if (!take) return false;
  return withTenant(tenantId, async (tx) => {
    if (!(await moduleRunning(tx, module, now, ports))) return false;
    const event = await tx.shopEvent.findUnique({ where: { id: eventId }, select: { id: true, at: true, kind: true, entityId: true } });
    if (!event || !isEventKind(event.kind)) return false;
    const { kind } = event;
    const periods = await tx.tenantModule.findMany({ where: { module }, select: { onAt: true, offAt: true } });
    if (!isFor(module, { kind, at: event.at }, periods)) return false;
    // Noted first: a second job of the same event waits here, then finds it taken (or, if this one
    // fails, takes it itself).
    const { count } = await tx.eventTake.createMany({ data: { eventId, module }, skipDuplicates: true });
    if (!count) return false;
    await take(tx, { ...event, kind });
    return true;
  });
}

/**
 * Hands an event to every module that takes it. One that fails doesn't stop the others; the queue
 * then runs the job again, and those that took it are left alone. Returns the modules that took it now.
 */
export async function deliverEvent(tenantId: string, eventId: string, now: Date = new Date(), ports: Ports = PORTS): Promise<ModuleName[]> {
  const kind = await withTenant(tenantId, async (tx) => (await tx.shopEvent.findUnique({ where: { id: eventId }, select: { kind: true } }))?.kind);
  if (!isEventKind(kind)) return [];
  const took: ModuleName[] = [];
  const failures: unknown[] = [];
  for (const name of takersOf(kind)) {
    if (!builtPort(name, ports)) continue;
    try {
      if (await handTo(tenantId, name, eventId, now, ports)) took.push(name);
    } catch (err) {
      failures.push(err);
    }
  }
  if (failures.length) throw new AggregateError(failures, `Event ${eventId}: ${failures.length} module(s) failed`);
  return took;
}

/** The events of these kinds that wait for the module: all of them, or those of the time it was on, by what it takes. */
async function waitingFor(tx: TenantDb, module: ModuleName, kinds: readonly EventKind[], but: readonly string[] = []): Promise<Prisma.ShopEventWhereInput> {
  const periods = TAKES[module].waits ? [] : await tx.tenantModule.findMany({ where: { module }, select: { onAt: true, offAt: true } });
  const during = periods.map((p) => ({ at: { gte: p.onAt, ...(p.offAt ? { lt: p.offAt } : {}) } }));
  return { kind: { in: [...kinds] }, takes: { none: { module } }, id: { notIn: [...but] }, ...(TAKES[module].waits ? {} : { OR: during }) };
}

/** Takes all the events of these kinds that wait with one piece of the module's work: they are noted, and it is told of the last. */
async function takeAtOnce(tenantId: string, module: ModuleName, kinds: readonly EventKind[], now: Date, ports: Ports): Promise<number> {
  const take = ports[module]?.take;
  if (!take || !kinds.length) return 0;
  return withTenant(tenantId, async (tx) => {
    if (!(await moduleRunning(tx, module, now, ports))) return 0;
    const events = await tx.shopEvent.findMany({ where: await waitingFor(tx, module, kinds), orderBy: [{ at: 'asc' }, { id: 'asc' }], select: { id: true, at: true, kind: true, entityId: true } });
    let taken = 0;
    for (let i = 0; i < events.length; i += NOTED_AT_ONCE) {
      taken += (await tx.eventTake.createMany({ data: events.slice(i, i + NOTED_AT_ONCE).map((e) => ({ eventId: e.id, module })), skipDuplicates: true })).count;
    }
    const last = events.at(-1);
    if (taken && last && isEventKind(last.kind)) await take(tx, { ...last, kind: last.kind });
    return taken;
  }, { timeout: LONG_MS });
}

/** Hands a module every event of the shop that waits for it, the oldest first. */
export async function catchUp(tenantId: string, name: string, now: Date = new Date(), ports: Ports = PORTS): Promise<{ taken: number; failed: number }> {
  const port = isModule(name) ? builtPort(name, ports) : null;
  if (!isModule(name) || !port?.take) return { taken: 0, failed: 0 };
  const atOnce = TAKES[name].kinds.filter((k) => port.atOnce?.includes(k)), kinds = TAKES[name].kinds.filter((k) => !atOnce.includes(k));
  const failed: string[] = [];
  let taken = 0, missed = 0;
  try {
    taken += await takeAtOnce(tenantId, name, atOnce, now, ports);
  } catch (err) {
    console.error('[modules]', name, 'failed on what waits for it', err);
    missed = 1;
  }
  while (kinds.length) {
    const ids = await withTenant(tenantId, async (tx) => {
      if (!(await moduleRunning(tx, name, now, ports))) return [];
      const events = await tx.shopEvent.findMany({ where: await waitingFor(tx, name, kinds, failed), orderBy: [{ at: 'asc' }, { id: 'asc' }], take: BATCH, select: { id: true } });
      return events.map((e) => e.id);
    });
    if (!ids.length) break;
    const before = taken + failed.length;
    for (const id of ids) {
      try {
        if (await handTo(tenantId, name, id, now, ports)) taken += 1;
      } catch (err) {
        console.error('[modules]', name, 'failed on event', id, err);
        failed.push(id);
        if (failed.length >= FAILURES_MAX) return { taken, failed: failed.length + missed };
      }
    }
    // Nothing moved: another job is taking them, or the module was switched off meanwhile.
    if (taken + failed.length === before) break;
  }
  return { taken, failed: failed.length + missed };
}

/** The app role sees one shop at a time: this function gives the shops' ids (migration "retention"). */
async function shopIds(): Promise<string[]> {
  return (await db().$queryRaw<{ id: string }[]>`SELECT app_shop_ids() AS id`).map((s) => s.id);
}

/** Every night, in every shop: what a job that was lost, or that failed too often, left behind (also after a restore, whose backup holds no jobs). */
export async function catchUpAll(now: Date = new Date(), ports: Ports = PORTS): Promise<{ taken: number; failed: number }> {
  const total = { taken: 0, failed: 0 };
  const built = MODULES.filter((m) => builtPort(m, ports));
  if (!built.length) return total;
  for (const id of await shopIds()) {
    for (const name of built) {
      try {
        const run = await catchUp(id, name, now, ports);
        total.taken += run.taken;
        total.failed += run.failed;
      } catch (err) {
        // One shop's trouble doesn't keep the others waiting.
        console.error('[modules]', name, 'could not catch up in shop', id, err);
        total.failed += 1;
      }
    }
  }
  return total;
}

/** Does a module's own work (ModulePort.work), and queues it again when it isn't over. */
export async function doWork(job: WorkJob, ports: Ports = PORTS): Promise<void> {
  const left = isModule(job.module) ? await builtPort(job.module, ports)?.work?.(job.tenantId, job.id) : null;
  if (left) await (await jobQueue()).send(WORK_QUEUE, job, { startAfter: left.again });
}

/** Every hour, in every shop: a module looks for what was left behind (ModulePort.sweep). */
export async function sweepAll(ports: Ports = PORTS): Promise<void> {
  const sweeps = MODULES.flatMap((m): { name: ModuleName; sweep: NonNullable<ModulePort['sweep']> }[] => {
    const sweep = builtPort(m, ports)?.sweep;
    return sweep ? [{ name: m, sweep }] : [];
  });
  if (!sweeps.length) return;
  for (const id of await shopIds()) {
    for (const { name, sweep } of sweeps) {
      await sweep(id).catch((err: unknown) => console.error('[modules]', name, 'could not sweep shop', id, err));
    }
  }
}
