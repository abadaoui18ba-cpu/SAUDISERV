import 'server-only';
import type { EventKind, ModuleName } from '@/domain/modules';
import type { TenantDb } from '../tenant';

/** Something the base said happened, as a module gets it: the kind says which row `entityId` names (EVENT_KINDS). */
export interface TakenEvent {
  id: string;
  at: Date;
  kind: EventKind;
  entityId: string;
}

/** What a module offers Khayt, from its one public file, src/server/modules/<its name>/port.ts. */
export interface ModulePort {
  /**
   * Does the module's part about an event, in the transaction that notes it as taken: both are
   * saved, or neither, so an event counts once. It loads what it needs by the id, and writes in the
   * module's own tables only. If it throws, the worker tries the event again later.
   */
  take?: (tx: TenantDb, event: TakenEvent) => Promise<void>;
}

export type Ports = Partial<Record<ModuleName, ModulePort>>;

/**
 * The modules built so far. One that isn't here doesn't exist for a shop: nothing shows it, nobody
 * can switch it on and its pages answer "not found". None is built yet.
 */
export const PORTS: Ports = {};
