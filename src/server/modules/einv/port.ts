import 'server-only';
import type { ModulePort } from '../registry';
import { attention, noteInvoice, papersOf, sendWaiting, sweepUnits } from './documents';
import { hasUnits } from './units';
import { zatcaSettings } from './zatca';

/** What e-invoicing offers the rest of Khayt. */
export const port: ModulePort = {
  ready: () => zatcaSettings() !== null,
  take: async (tx, event) => {
    await noteInvoice(tx, event.entityId, new Date());
  },
  // A connected showroom's invoices have to reach ZATCA: the shop can't stop that by a switch (decision 395).
  mayStop: async (tx) => !(await hasUnits(tx)),
  work: (tenantId, unitId) => sendWaiting(tenantId, unitId),
  sweep: (tenantId) => sweepUnits(tenantId),
  attention: (tx, now) => attention(tx, now),
  papers: (tx, ids, now) => papersOf(tx, ids, now),
};
