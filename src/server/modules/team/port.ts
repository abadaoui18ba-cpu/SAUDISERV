import 'server-only';
import type { ModulePort } from '../registry';
import { attention, clock, clockOf } from './desk';

/** What people and pay offers the rest of Khayt. */
export const port: ModulePort = { attention, clockOf, clock };
