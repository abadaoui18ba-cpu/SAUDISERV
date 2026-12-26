import 'server-only';
import type { ModulePort } from '../registry';
import { attention, namesOf } from './desk';
import { goodsByMonth, soldBefore } from './earned';
import { goods, priceShelf, shelfBack, shelfIn, shelfOut, shelfUndo, stillAt } from './goods';

/** What the products offer the rest of Khayt. */
export const port: ModulePort = { attention, namesOf, goods, shelfIn, shelfOut, shelfBack, shelfUndo, priceShelf, stillAt, soldBefore, goodsByMonth };
