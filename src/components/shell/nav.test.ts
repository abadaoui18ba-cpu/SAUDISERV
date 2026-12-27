import { describe, expect, it } from 'vitest';
import { homePath, menuFor, tabPath, tabsFor } from './nav';

describe('phone tabs', () => {
  it('give the owner and the front desk Home, Orders, New, Customers and More', () => {
    expect(tabsFor('owner')).toEqual(['dashboard', 'orders', 'new', 'customers', 'more']);
    expect(tabsFor('reception')).toEqual(['dashboard', 'orders', 'new', 'customers', 'more']);
  });

  it('give the workshop its screen and the production board, without New', () => {
    expect(tabsFor('tailor')).toEqual(['station', 'board', 'more']);
  });

  it('give the driver the orders', () => {
    expect(tabsFor('driver')).toEqual(['orders', 'more']);
  });

  it('point New at the four steps of an order on the phone', () => {
    expect(tabPath('new')).toBe('/take');
  });
});

describe('side menu', () => {
  it('drops groups a role cannot open', () => {
    expect(menuFor('reception').map((g) => g.key)).toEqual(['daily']);
    expect(menuFor('qc')).toEqual([{ key: 'workshop', sections: ['board', 'station'], modules: [] }]);
    expect(menuFor('owner').map((g) => g.key)).toEqual(['daily', 'workshop', 'business', 'system']);
  });

  it('has the modules that work in the shop with the business, also for who opens nothing else there', () => {
    expect(menuFor('owner', ['einv', 'stock']).find((g) => g.key === 'business')).toEqual({ key: 'business', sections: ['finance'], modules: ['einv', 'stock'] });
    expect(menuFor('cutter', ['stock']).map((g) => [g.key, g.modules])).toEqual([['workshop', []], ['business', ['stock']]]);
  });
});

describe('home', () => {
  it('opens the dashboard for the front of the shop, the workshop screen for the workshop and the ready orders for the driver', () => {
    expect(homePath('owner')).toBe('/dashboard');
    expect(homePath('reception')).toBe('/dashboard');
    expect(homePath('tailor')).toBe('/station');
    expect(homePath('qc')).toBe('/station');
    expect(homePath('driver')).toBe('/orders?f=ready');
  });
});
