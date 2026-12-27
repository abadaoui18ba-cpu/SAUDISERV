import 'server-only';
import type { EventKind, ModuleName } from '@/domain/modules';
import { builtPort } from '../gate';
import type { ModulePort } from '../registry';
import { attention } from './desk';
import { post, type Source } from './ledger';
import { syncBase } from './sync';

/** Whose paper an event is about, and what the ledger calls it. */
const PAPERS: Partial<Record<EventKind, { of: ModuleName; source: Source }>> = {
  'stock.adjusted': { of: 'stock', source: 'stock_loss' },
  'bill.recorded': { of: 'buy', source: 'bill' },
  'supplier.paid': { of: 'buy', source: 'supplier_paid' },
  'wages.recorded': { of: 'team', source: 'wages' },
  'wages.paid': { of: 'team', source: 'wage_paid' },
  'advance.recorded': { of: 'team', source: 'advance' },
};

/** What the accounts offer the rest of Khayt. */
export const port: ModulePort = {
  take: async (tx, event) => {
    const paper = PAPERS[event.kind];
    if (!paper) return syncBase(tx, new Date());
    // The section says what its paper means as it is now: an event that comes twice, or late, changes nothing.
    await post(tx, paper.source, event.entityId, (await builtPort(paper.of)?.entryOf?.(tx, event.kind, event.entityId)) ?? null, new Date());
  },
  // Whatever the payment, what the base wrote since is read: a shop with years of them has it all read once.
  atOnce: ['payment.recorded'],
  attention,
};
