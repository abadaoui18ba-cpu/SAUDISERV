import 'server-only';
import { choosesCloth, keepsStock } from '@/domain/modules/stock/access';
import { PermissionError, type Viewer } from '../../permissions';

/** Takes rolls in, records cuts, counts and writes off: the owner and the cutter. */
export function assertKeepsStock(viewer: Viewer): void {
  if (!keepsStock(viewer.role)) throw new PermissionError('Only the owner and the cutter keep the stock');
}

/** Says what an order is made from: the front desk too. */
export function assertChoosesCloth(viewer: Viewer): void {
  if (!choosesCloth(viewer.role)) throw new PermissionError('Only those who take orders or keep the stock choose an order’s cloth');
}
