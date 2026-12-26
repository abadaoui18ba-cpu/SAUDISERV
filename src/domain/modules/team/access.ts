import type { Role } from '../../roles';

/**
 * Who opens people and pay (decision 447): the owner alone. It holds wages, residence numbers, papers and
 * attendance. Each worker sees their own, and only it, on their own phone.
 */
export function runsPeople(role: Role): boolean {
  return role === 'owner';
}
