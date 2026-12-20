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
    expect(menuFor('qc')).toEqual([{ key: 'workshop', sections: ['board', 'station'] }]);
    expect(menuFor('owner').map((g) => g.key)).toEqual(['daily', 'workshop', 'business', 'system']);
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
