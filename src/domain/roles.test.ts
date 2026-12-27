import { describe, expect, it } from 'vitest';
import {
  can,
  canManageShop,
  canOpen,
  canTakeOnPhone,
  hasDailyCapacity,
  homeSection,
  isRole,
  keepsAnOwner,
  permissionsOf,
  ROLES,
  sectionsFor,
  shownPermissions,
  WORKSHOP_ROLES,
} from './roles';

describe('permissions (PERMS in the prototype)', () => {
  it('gives the owner every permission', () => {
    expect(permissionsOf('owner')).toHaveLength(10);
  });

  it('lets the front desk take orders, measure, take payment and hand over, but not edit prices', () => {
    expect(permissionsOf('reception')).toEqual(['takeOrders', 'measure', 'takePayment', 'handOver']);
    expect(can('reception', 'editPrices')).toBe(false);
  });

  it('lets workshop roles do stages only, the cutter also stock, the inspector also assign and inspect', () => {
    for (const role of ['tailor', 'embroiderer', 'finisher'] as const) expect(permissionsOf(role)).toEqual(['doStages']);
    expect(permissionsOf('cutter')).toEqual(['doStages', 'stock']);
    expect(permissionsOf('qc')).toEqual(['assignWork', 'doStages', 'inspect']);
  });

  it('lets the driver take payment and hand over only', () => {
    expect(permissionsOf('driver')).toEqual(['takePayment', 'handOver']);
  });
});

describe('sections per role (ROLEV in the prototype)', () => {
  it('shows the owner every section', () => {
    expect(sectionsFor('owner')).toEqual(['dashboard', 'orders', 'studio', 'customers', 'fittings', 'board', 'station', 'finance', 'settings']);
  });

  it('shows the front desk the daily work only', () => {
    expect(sectionsFor('reception')).toEqual(['dashboard', 'orders', 'studio', 'customers', 'fittings']);
    expect(canOpen('reception', 'settings')).toBe(false);
    expect(canOpen('reception', 'finance')).toBe(false);
  });

  it('shows workshop roles the production board and their screen, and opens on their screen', () => {
    for (const role of WORKSHOP_ROLES) {
      expect(sectionsFor(role)).toEqual(['board', 'station']);
      expect(homeSection(role)).toBe('station');
      expect(canOpen(role, 'customers')).toBe(false);
    }
  });

  it('gives every role a home section it may open', () => {
    for (const role of ROLES) expect(canOpen(role, homeSection(role))).toBe(true);
  });

  it('recognises role names', () => {
    expect(isRole('qc')).toBe(true);
    expect(isRole('admin')).toBe(false);
  });
});

describe('shop management', () => {
  it('belongs to the owner only', () => {
    expect(ROLES.filter(canManageShop)).toEqual(['owner']);
  });

  it('shows the stock’s permission only with that section, and leaves reports out of release 1', () => {
    expect(shownPermissions(false)).toHaveLength(8);
    expect(shownPermissions(false)).not.toContain('stock');
    expect(shownPermissions(true).filter((p) => !shownPermissions(false).includes(p))).toEqual(['stock']);
    expect(shownPermissions(true)).not.toContain('reports');
  });

  it('lets the owner and the front desk take an order on the phone, nobody else', () => {
    expect(ROLES.filter(canTakeOnPhone)).toEqual(['owner', 'reception']);
  });

  it('gives a daily capacity to workshop roles only', () => {
    expect(ROLES.filter(hasDailyCapacity)).toEqual(['cutter', 'tailor', 'embroiderer', 'finisher', 'qc']);
  });

  describe('always keeps an owner who can sign in', () => {
    const owner = { id: 'o', role: 'owner', active: true, joined: true } as const;
    const desk = { id: 'd', role: 'reception', active: true, joined: true } as const;

    it('refuses to demote or deactivate the last owner', () => {
      expect(keepsAnOwner([owner, desk], { ...owner, role: 'reception' })).toBe(false);
      expect(keepsAnOwner([owner, desk], { ...owner, active: false })).toBe(false);
    });

    it('allows it once another owner has joined', () => {
      const second = { id: 'o2', role: 'owner', active: true, joined: true } as const;
      expect(keepsAnOwner([owner, second], { ...owner, role: 'reception' })).toBe(true);
    });

    it('does not count an owner who was invited but has not signed in yet', () => {
      const invited = { id: 'o2', role: 'owner', active: true, joined: false } as const;
      expect(keepsAnOwner([owner, invited], { ...owner, active: false })).toBe(false);
    });

    it('accepts changes to other people', () => {
      expect(keepsAnOwner([owner, desk], { ...desk, role: 'driver' })).toBe(true);
      expect(keepsAnOwner([owner], { id: 'new', role: 'tailor', active: true, joined: false })).toBe(true);
    });
  });
});
