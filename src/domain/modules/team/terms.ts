/**
 * How somebody is paid, over time (decision 484). A wage that changes, changes from a month on: the months before it
 * keep the wage they were worked for, whenever their pay is agreed to.
 */
import { type Month, monthAfter } from '../../calendar';
import type { Insurance } from './insurance';
import type { PayKind } from './pay';

export interface PayTerms {
  pay: PayKind;
  /** Halalas a month */
  basic: number;
  housing: number;
  other: number;
  insurance: Insurance;
  /** Halalas for a piece */
  rate: number | null;
}

/** What it was up to a month, before it was changed. */
export interface OldTerms extends PayTerms {
  until: Month;
}

/** How a month is paid: as before what was changed after it, or as it was typed last. `old` is in the order of its months. */
export function termsIn(last: PayTerms, old: readonly OldTerms[], month: Month): PayTerms {
  const was = old.find((o) => o.until >= month);
  if (!was) return last;
  const { until: _, ...terms } = was;
  return terms;
}

/** The month from which what was typed last holds; null when it always did. */
export const heldFrom = (old: readonly OldTerms[]): Month | null => { const last = old.at(-1); return last ? monthAfter(last.until) : null; };

/** The rate counts only for whoever is paid by the piece. */
export const sameTerms = (a: PayTerms, b: PayTerms): boolean =>
  a.pay === b.pay && a.basic === b.basic && a.housing === b.housing && a.other === b.other && a.insurance === b.insurance && (a.pay !== 'piece' || a.rate === b.rate);

/**
 * The months a change may count from: this one, the next, and the one before; never one whose pay is agreed to, whose
 * figures are kept. The first is proposed: this month, or the next when this one is agreed to or a change waits for it.
 */
export function startMonths(month: Month, agreed: readonly Month[], old: readonly OldTerms[]): Month[] {
  const next = monthAfter(month), open = [month, next, monthAfter(month, -1)].filter((m) => m === next || !agreed.includes(m));
  const first = (heldFrom(old) ?? '') > month ? next : open[0];
  return [...open.filter((m) => m === first), ...open.filter((m) => m !== first)];
}
