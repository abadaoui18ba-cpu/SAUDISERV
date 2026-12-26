/**
 * What one of a product costs the shop (decision 497): the average of what was there, at what it cost, and of what
 * came, at its own. What came at a price nobody knows changes nothing.
 */

/** A moment from which one costs something else. */
export interface CostStep {
  /** What came then and stayed; null where somebody typed what one costs */
  came: number | null;
  /** What there was just before; it may say less than nothing */
  had: number;
  /** What one of those cost, or what was typed; null while nobody knows it */
  each: number | null;
}

/** What one costs after each step, in their order; null while nobody knows it. */
export function costsAfter(steps: readonly CostStep[]): (number | null)[] {
  let cost: number | null = null;
  return steps.map(({ came, had, each }) => {
    // All of it went back, or never came: it is in no average, but what one costs is known all the same.
    if (each !== null && came !== null && came <= 0) cost ??= each;
    else if (each !== null) {
      const before = cost === null || came === null ? 0 : Math.max(0, had);
      cost = came === null ? each : Math.round(((cost ?? 0) * before + each * came) / (before + came));
    }
    return cost;
  });
}

/** What it earns on one: its price before VAT less what it costs. */
export function earnedOn(price: number, cost: number | null, vatPercent: number): number | null {
  return cost === null ? null : Math.round((price * 100) / (100 + vatPercent)) - cost;
}
