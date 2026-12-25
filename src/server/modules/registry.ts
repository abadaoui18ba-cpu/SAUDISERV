import 'server-only';
import type { EventKind, ModuleName } from '@/domain/modules';
import type { TenantDb } from '../tenant';
import { port as einv } from './einv/port';

/** Something the base said happened, as a module gets it: the kind says which row `entityId` names (EVENT_KINDS). */
export interface TakenEvent {
  id: string;
  at: Date;
  kind: EventKind;
  entityId: string;
}

/** What a module says about the printed copy of an invoice or a credit note. */
export interface InvoicePaper {
  /** Where it stands with ZATCA */
  state: 'held' | 'waiting' | 'reported' | 'cleared' | 'refused';
  /** False: it isn't a legal invoice yet, and the customer doesn't get it */
  handOver: boolean;
  /** When the legal document was issued, where that isn't the invoice's own date: put right later, say; null leaves it */
  issuedAt: Date | null;
  /** In place of the base's QR code; null leaves it */
  qr: string | null;
  /** The seller's address and the company, where the legal document says them otherwise */
  sellerAddress: string | null;
  buyer: { name: string; vatNumber: string | null; address: string } | null;
}

/** Something of a module's that waits for the owner. */
export interface ModuleAlert {
  key: 'einvConnect' | 'einvRenew' | 'einvExpired' | 'einvNeeds';
  count: number;
  href: string;
}

/** What a module offers Khayt, from its one public file, src/server/modules/<its name>/port.ts. */
export interface ModulePort {
  /**
   * Does the module's part about an event, in the transaction that notes it as taken: both are
   * saved, or neither, so an event counts once. It loads what it needs by the id, and writes in the
   * module's own tables only. If it throws, the worker tries the event again later.
   */
  take?: (tx: TenantDb, event: TakenEvent) => Promise<void>;
  /** False while this Khayt isn't set up for it: it is then as if it weren't built. Without it, it always is. */
  ready?: () => boolean;
  /** False while the shop may not switch it off. Without it, it always may. */
  mayStop?: (tx: TenantDb) => Promise<boolean>;
  /**
   * Work of its own that the worker does outside a transaction, such as a call to another service:
   * queueWork() asks for it, by an id of the module's own. `again`: it isn't over, and the worker comes
   * back after that many seconds. It goes on when the module is switched off or the shop is locked.
   */
  work?: (tenantId: string, id: string) => Promise<{ again: number } | null>;
  /** Every hour, in every shop: takes what no event brought, and queues again the work whose job was lost. */
  sweep?: (tenantId: string) => Promise<void>;
  /** What the owner should look at, for the dashboard's suggestions (messages `dashboard.suggestions.modules`). */
  attention?: (tx: TenantDb, now: Date) => Promise<ModuleAlert[]>;
  /** What it says about the printed copies of these invoices, by their ids; one it doesn't know isn't there. */
  papers?: (tx: TenantDb, invoiceIds: readonly string[], now: Date) => Promise<Map<string, InvoicePaper>>;
}

export type Ports = Partial<Record<ModuleName, ModulePort>>;

/**
 * The modules built so far. One that isn't here doesn't exist for a shop: nothing shows it, nobody
 * can switch it on and its pages answer "not found".
 */
export const PORTS: Ports = { einv };
