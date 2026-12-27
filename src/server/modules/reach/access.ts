import 'server-only';
import { runsReach, sendsReach } from '@/domain/modules/reach/access';
import { PermissionError, type Viewer } from '../../permissions';

/** Plans the season, chooses who is written to and what is offered: the owner. */
export function assertRunsReach(viewer: Viewer): void {
  if (!runsReach(viewer.role)) throw new PermissionError('Only the owner runs the marketing');
}

/** Sends what the owner wrote, and writes down the occasions: the front desk too. */
export function assertSendsReach(viewer: Viewer): void {
  if (!sendsReach(viewer.role)) throw new PermissionError('This role does not open the marketing');
}
