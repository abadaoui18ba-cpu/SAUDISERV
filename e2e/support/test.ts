import { type BrowserContext, test as base, expect } from '@playwright/test';

/** What the Content-Security-Policy (src/server/csp.ts) refused in the pages it watches. */
class PolicyWatch {
  readonly refused: string[] = [];

  /** Watches every page of this context: the test's own, or one it opened for someone else (a customer's phone). */
  watch(context: BrowserContext): void {
    context.on('console', (message) => {
      if (message.type() === 'error' && /Content Security Policy/i.test(message.text())) this.refused.push(`${message.location().url}: ${message.text()}`);
    });
  }
}

/**
 * The browser tests' `test`: a test fails if the Content-Security-Policy refused anything in its
 * pages, which would mean a page that works in a test but breaks a feature in a real browser, or an
 * injected script. Pages in another browser context are watched once given to `csp.watch`.
 */
export const test = base.extend<{ csp: PolicyWatch }>({
  // Playwright's fixture callback, named `provide` so the lint rule for React's `use` leaves it alone.
  csp: async ({}, provide) => {
    const csp = new PolicyWatch();
    await provide(csp);
    expect(csp.refused, 'what the Content-Security-Policy refused').toEqual([]);
  },
  context: async ({ context, csp }, provide) => {
    csp.watch(context);
    await provide(context);
  },
});

export { expect };
