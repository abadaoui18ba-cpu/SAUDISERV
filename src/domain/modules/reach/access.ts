import type { Role } from '../../roles';

/** The seasons, the groups, the campaigns' words and what they brought, and the offers are the owner's. */
export const runsReach = (role: Role) => role === 'owner';

/** The front desk sends what the owner wrote, and writes down the families' occasions. */
export const sendsReach = (role: Role) => role === 'owner' || role === 'reception';
