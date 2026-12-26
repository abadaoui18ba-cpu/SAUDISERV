import 'server-only';
import { runsPeople } from '@/domain/modules/team/access';
import { PermissionError, type Viewer } from '../../permissions';

/** Wages, papers and attendance: the owner alone. */
export function assertRunsPeople(viewer: Viewer): void {
  if (!runsPeople(viewer.role)) throw new PermissionError('Only the owner runs the people and their pay');
}
