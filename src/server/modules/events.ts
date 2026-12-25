import 'server-only';
import { fromPrisma } from 'pg-boss';
import { takersOf, type EventKind, type ModuleName } from '@/domain/modules';
import { CATCH_UP_QUEUE, EVENT_QUEUE, jobQueue, WORK_QUEUE, type CatchUpJob, type EventJob, type WorkJob } from '../queue';
import { currentTenantId, type TenantDb } from '../tenant';

/*
 * What the base says happened (decision 388). It knows of no module: it writes the event, and the
 * worker (delivery.ts) hands it to those that take it.
 */

/**
 * Says that something happened, in the transaction that did it: both are saved, or neither. Its id
 * is all it carries. A job goes with it only when the shop has a module on that takes it.
 */
export async function emit(tx: TenantDb, kind: EventKind, entityId: string, at: Date): Promise<void> {
  const event = await tx.shopEvent.create({ data: { kind, entityId, at }, select: { id: true } });
  const takers = takersOf(kind);
  if (!takers.length || !(await tx.tenantModule.findFirst({ where: { module: { in: takers }, offAt: null }, select: { id: true } }))) return;
  const tenantId = currentTenantId();
  if (!tenantId) throw new Error('emit() called outside withTenant()');
  const boss = await jobQueue();
  await boss.send(EVENT_QUEUE, { tenantId, eventId: event.id } satisfies EventJob, { db: fromPrisma(tx) });
}

/** Queues the hand-over of everything that waits for a module, in the transaction that switches it on. */
export async function queueCatchUp(tx: TenantDb, tenantId: string, module: ModuleName): Promise<void> {
  const boss = await jobQueue();
  await boss.send(CATCH_UP_QUEUE, { tenantId, module } satisfies CatchUpJob, { db: fromPrisma(tx) });
}

/** Queues work that a module's port does in the worker (ModulePort.work), in the transaction that makes it. */
export async function queueWork(tx: TenantDb, module: ModuleName, id: string): Promise<void> {
  const tenantId = currentTenantId();
  if (!tenantId) throw new Error('queueWork() called outside withTenant()');
  const boss = await jobQueue();
  await boss.send(WORK_QUEUE, { tenantId, module, id } satisfies WorkJob, { db: fromPrisma(tx) });
}
