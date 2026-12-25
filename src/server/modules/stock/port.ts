import 'server-only';
import type { ModulePort } from '../registry';
import { cutterDone, noteCut } from './cuts';
import { attention } from './desk';
import { clothOf, clothOffers, readCloth } from './order-cloth';

/** What the stock offers the rest of Khayt. */
export const port: ModulePort = {
  take: (tx, event) => noteCut(tx, event.entityId),
  attention,
  clothOffers,
  readCloth,
  clothOf,
  cutterDone,
};
