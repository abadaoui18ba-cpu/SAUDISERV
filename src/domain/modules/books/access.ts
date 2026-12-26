import type { Role } from '../../roles';

/** Sees what the shop earns and owes, and records what it spends: the owner. */
export function runsBooks(role: Role): boolean {
  return role === 'owner';
}
