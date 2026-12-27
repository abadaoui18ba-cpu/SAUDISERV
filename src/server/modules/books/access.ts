import 'server-only';
import { runsBooks } from '@/domain/modules/books/access';
import { PermissionError, type Viewer } from '../../permissions';

/** Sees what the shop earns, spends and owes: the owner. */
export function assertRunsBooks(viewer: Viewer): void {
  if (!runsBooks(viewer.role)) throw new PermissionError("Only the owner opens the shop's accounts");
}
