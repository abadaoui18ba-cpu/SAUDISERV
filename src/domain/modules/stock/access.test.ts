import { describe, expect, it } from 'vitest';
import { ROLES } from '../../roles';
import { choosesCloth, keepsStock, seesCosts, seesStock, stockTabs } from './access';

describe('who sees what of the stock', () => {
  it('is the owner’s and the cutter’s to keep, and the front desk chooses the cloth', () => {
    expect(ROLES.filter(keepsStock)).toEqual(['owner', 'cutter']);
    expect(ROLES.filter(choosesCloth)).toEqual(['owner', 'reception', 'cutter']);
    expect(ROLES.filter(seesCosts)).toEqual(['owner']);
  });

  it('gives each their pages, and nobody else any', () => {
    expect(stockTabs('owner')).toHaveLength(8);
    expect(stockTabs('cutter')).toEqual(['cut', 'cloth', 'supplies', 'count', 'offcuts']);
    expect(stockTabs('reception')).toEqual(['cloth', 'cut', 'own']);
    for (const role of ROLES) expect(stockTabs(role).length > 0, role).toBe(seesStock(role));
  });
});
