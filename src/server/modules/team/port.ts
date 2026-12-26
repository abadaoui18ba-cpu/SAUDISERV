import 'server-only';
import type { ModulePort } from '../registry';
import { attention, clock, clockOf } from './desk';
import { entryOf, payAhead, piecePay, wagesSoFar, workOf } from './ledger';

/** What people and pay offers the rest of Khayt. */
export const port: ModulePort = { attention, clockOf, clock, entryOf, wagesSoFar, workOf, piecePay, payAhead };
