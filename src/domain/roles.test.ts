import { describe, expect, it } from 'vitest';
import { can, canOpen, homeSection, isRole, permissionsOf, ROLES, sectionsFor, WORKSHOP_ROLES } from './roles';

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
