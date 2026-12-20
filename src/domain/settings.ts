/**
 * A shop's settings, kept as JSON on the shop (tenants.settings). Every setting has a default,
 * so a new shop works before its owner opens Setup, and a stored value that is missing or no
 * longer valid falls back to its default on its own, without resetting the others.
 */
import { WEEK, type Weekday } from './calendar';
import { DEFAULT_REMINDER_TIME, isReminderTime } from './messages';
import { toLatinDigits } from './phone';

export interface OrderSettings {
  /** The deposit the counter suggests, in percent of the total (brief rule 5: 50%). */
  depositPercent: number;
  /** What rush adds to the price, in percent (rule 5: ×1.3). */
  rushPercent: number;
  /** The share of the working days a rush order takes, in percent (rule 5: about half). */
  rushDaysPercent: number;
  /**
   * How much the workshop's queue moves the suggested date (rule 6, `suggest` in app.js): the
   * pieces waiting for cutting and sewing, divided by the tailors' daily pieces, times this share.
   */
  queuePercent: number;
  /** The days the shop works (decision 6: Saturday to Thursday). */
  workDays: Weekday[];
}

export interface MessageSettings {
  /** When the fitting reminder goes, the day before the fitting (Riyadh time, HH:MM) */
  reminderTime: string;
}

export interface ShopSettings {
  orders: OrderSettings;
  messages: MessageSettings;
}

export const DEFAULT_SETTINGS: ShopSettings = {
  orders: { depositPercent: 50, rushPercent: 30, rushDaysPercent: 50, queuePercent: 50, workDays: [6, 0, 1, 2, 3, 4] },
  messages: { reminderTime: DEFAULT_REMINDER_TIME },
};

/** The range of each percentage setting. */
export const PERCENT_LIMITS = {
  depositPercent: { min: 0, max: 100 },
  rushPercent: { min: 0, max: 200 },
  rushDaysPercent: { min: 10, max: 100 },
  queuePercent: { min: 0, max: 200 },
} as const satisfies Record<string, { min: number; max: number }>;

export type PercentSetting = keyof typeof PERCENT_LIMITS;
export const PERCENT_SETTINGS = Object.keys(PERCENT_LIMITS) as PercentSetting[];

const isWeekday = (v: unknown): v is Weekday => typeof v === 'number' && Number.isInteger(v) && v >= 0 && v <= 6;

function percentOr(value: unknown, setting: PercentSetting): number {
  const { min, max } = PERCENT_LIMITS[setting];
  return typeof value === 'number' && Number.isInteger(value) && value >= min && value <= max ? value : DEFAULT_SETTINGS.orders[setting];
}

/** Working days in the order of the Saudi week, each once. */
export function weekOrder(days: readonly Weekday[]): Weekday[] {
  return WEEK.filter((d) => days.includes(d));
}

/** The shop's settings from what is stored, with the default for anything missing or invalid. */
export function readSettings(stored: unknown): ShopSettings {
  const orders = ((stored as { orders?: unknown } | null)?.orders ?? {}) as Record<string, unknown>;
  const messages = ((stored as { messages?: unknown } | null)?.messages ?? {}) as Record<string, unknown>;
  const days = Array.isArray(orders.workDays) ? orders.workDays.filter(isWeekday) : [];
  return {
    orders: {
      depositPercent: percentOr(orders.depositPercent, 'depositPercent'),
      rushPercent: percentOr(orders.rushPercent, 'rushPercent'),
      rushDaysPercent: percentOr(orders.rushDaysPercent, 'rushDaysPercent'),
      queuePercent: percentOr(orders.queuePercent, 'queuePercent'),
      workDays: days.length ? weekOrder(days) : DEFAULT_SETTINGS.orders.workDays,
    },
    messages: { reminderTime: isReminderTime(messages.reminderTime) ? messages.reminderTime : DEFAULT_SETTINGS.messages.reminderTime },
  };
}

export type OrderSettingsField = PercentSetting | 'workDays';

export type OrderSettingsCheck = { ok: true; orders: OrderSettings } | { ok: false; problems: Partial<Record<OrderSettingsField, 'percent' | 'workDays'>> };

/** A whole percentage as typed ("50", "٥٠", "50%"), within its range. */
function parsePercent(typed: string, setting: PercentSetting): number | null {
  const text = toLatinDigits(typed).trim().replace(/[%٪]$/, '').trim();
  if (!/^\d{1,3}$/.test(text)) return null;
  const n = Number(text);
  const { min, max } = PERCENT_LIMITS[setting];
  return n >= min && n <= max ? n : null;
}

/** The orders card of Setup, as typed: each percentage, and the days ticked. */
export function checkOrderSettings(input: Record<PercentSetting, string> & { workDays: readonly string[] }): OrderSettingsCheck {
  const problems: Partial<Record<OrderSettingsField, 'percent' | 'workDays'>> = {};
  const values: Partial<Record<PercentSetting, number>> = {};
  for (const setting of PERCENT_SETTINGS) {
    const n = parsePercent(input[setting], setting);
    if (n === null) problems[setting] = 'percent';
    else values[setting] = n;
  }
  const days = input.workDays.map(Number).filter(isWeekday);
  if (days.length === 0) problems.workDays = 'workDays';
  if (Object.keys(problems).length) return { ok: false, problems };
  return {
    ok: true,
    orders: {
      depositPercent: values.depositPercent ?? DEFAULT_SETTINGS.orders.depositPercent,
      rushPercent: values.rushPercent ?? DEFAULT_SETTINGS.orders.rushPercent,
      rushDaysPercent: values.rushDaysPercent ?? DEFAULT_SETTINGS.orders.rushDaysPercent,
      queuePercent: values.queuePercent ?? DEFAULT_SETTINGS.orders.queuePercent,
      workDays: weekOrder(days),
    },
  };
}
