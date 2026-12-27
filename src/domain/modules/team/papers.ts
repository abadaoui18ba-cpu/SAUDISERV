/** The papers that end (decision 454): what Khayt reminds of, and when. The renewal itself is done on the government's platforms. */
import { daysBetween, type Day } from '../../calendar';

export const PAPERS = ['iqama', 'work_permit', 'insurance', 'passport', 'contract', 'health', 'licence'] as const;
export type PaperKind = (typeof PAPERS)[number];

export function isPaper(value: unknown): value is PaperKind {
  return typeof value === 'string' && (PAPERS as readonly string[]).includes(value);
}

export type PaperState = 'ended' | 'soon' | 'near' | 'fine';

/** Ends within 30 days, or within 60. */
export const PAPER_SOON = 30;
export const PAPER_NEAR = 60;

export function paperState(endsOn: Day, today: Day): PaperState {
  const left = daysBetween(today, endsOn);
  return left < 0 ? 'ended' : left <= PAPER_SOON ? 'soon' : left <= PAPER_NEAR ? 'near' : 'fine';
}
