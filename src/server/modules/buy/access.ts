import 'server-only';
import { buys, receives } from '@/domain/modules/buy/access';
import { PermissionError, type Viewer } from '../../permissions';

/** Orders, pays and keeps the suppliers: the owner. */
export function assertBuys(viewer: Viewer): void {
  if (!buys(viewer.role)) throw new PermissionError('Only the owner buys for the shop');
}

/** Sees what is on its way and receives it: the cutter too, who never sees an amount. */
export function assertReceives(viewer: Viewer): void {
  if (!receives(viewer.role)) throw new PermissionError('Only the owner and the cutter receive what the shop bought');
}
