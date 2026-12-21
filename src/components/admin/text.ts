import type { getTranslations } from 'next-intl/server';
import type { ChipTone } from '@/components/ui/Chip';
import type { AdminAction, PlanState, ShopState } from '@/domain/admin';
import { accountName } from '@/domain/accounts';
import { ltr } from '@/i18n/text';

/** The admin console's translator. */
export type AdminT = Awaited<ReturnType<typeof getTranslations<'admin'>>>;

type Person = { name: string | null; email: string | null; mobile: string | null };

/** How an account is reached: its email address, or its number as people write it, kept in one piece in Arabic text. */
export function contactOf(person: Pick<Person, 'email' | 'mobile'>): string {
  const contact = accountName(person);
  return contact ? ltr(contact) : '';
}

/** A person by their name, or else how they are reached. */
export function personLabel(person: Person): string {
  return person.name?.trim() || contactOf(person) || '—';
}

export const STATE_TONE: Record<ShopState, ChipTone> = { paused: 'bad', active: 'good', idle: 'idle', quiet: 'late' };
export const PLAN_TONE: Record<PlanState, ChipTone> = { trial: 'info', subscribed: 'good', locked: 'bad' };

/** The key of each action's sentence in admin.activity.actions. */
export const ACTION_KEY: Record<
  AdminAction,
  | 'pause'
  | 'resume'
  | 'note'
  | 'payment'
  | 'planChange'
  | 'addDays'
  | 'disable'
  | 'enable'
  | 'signOut'
  | 'confirm'
  | 'passwordEmail'
  | 'settings'
  | 'planCreate'
  | 'planUpdate'
  | 'planRetire'
  | 'planRestore'
> = {
  'shop.pause': 'pause',
  'shop.resume': 'resume',
  'shop.note': 'note',
  'shop.payment': 'payment',
  'shop.plan': 'planChange',
  'shop.add_days': 'addDays',
  'account.disable': 'disable',
  'account.enable': 'enable',
  'account.sign_out': 'signOut',
  'account.confirm': 'confirm',
  'account.password_email': 'passwordEmail',
  'settings.subscription': 'settings',
  'plan.create': 'planCreate',
  'plan.update': 'planUpdate',
  'plan.retire': 'planRetire',
  'plan.restore': 'planRestore',
};

/** What a page says after an action took (?done=…), when the address names one. */
export const DONE = ['paused', 'resumed', 'noted', 'paid', 'planChanged', 'daysAdded', 'disabled', 'enabled', 'signedOut', 'confirmed', 'emailed', 'saved', 'planSaved', 'retired', 'restored'] as const;
export type Done = (typeof DONE)[number];

export function doneOf(value: unknown): Done | null {
  return (DONE as readonly unknown[]).includes(value) ? (value as Done) : null;
}
