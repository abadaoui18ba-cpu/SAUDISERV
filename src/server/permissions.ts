import 'server-only';
import { canManageShop, type Role } from '@/domain/roles';

/*
 * The viewer and the permission checks the services make. Kept apart from viewer.ts, which reads
 * the request (cookies, redirects), so that the worker can load the services too.
 */

/** The signed-in person, in the shop they are working in. */
export interface Viewer {
  userId: string;
  sessionId: string;
  /** The account's number (E.164) and email address: either may be missing */
  mobile: string | null;
  email: string | null;
  tenantId: string;
  staffId: string;
  role: Role;
  branchId: string;
  nameAr: string;
  nameEn: string | null;
  shopNameAr: string;
  shopNameEn: string | null;
  isDemo: boolean;
}

export class PermissionError extends Error {
  override name = 'PermissionError';
}

/** Server actions that change the shop's setup check this, whatever the page showed. */
export function assertCanManageShop(viewer: Viewer): void {
  if (!canManageShop(viewer.role)) throw new PermissionError('Only the owner can change the shop setup');
}
