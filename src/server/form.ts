import 'server-only';
import { getTranslations } from 'next-intl/server';
import { REQUEST_KEY, type FormState } from '@/components/forms/state';
import { meantEmail, normalizeEmail, PASSWORD, passwordProblem } from '@/domain/accounts';
import { normalizeSaudiMobile, normalizeSaudiPhone } from '@/domain/phone';
import { hasWebAddress, NAME_MAX } from '@/domain/shop';
import { ltr } from '@/i18n/text';
import { keyedHash } from './auth/crypto';
import { isUuid } from './ids';
import type { Send } from './once';

type FormsT = Awaited<ReturnType<typeof getTranslations<'forms'>>>;

/**
 * This send of a form, for a service that saves it once (src/server/once.ts): its key, and a keyed
 * hash of what the form held (a file by its size and type). Null when the browser posted the form
 * by itself, before the page had taken over: it then carries no key.
 */
export function sendOf(data: FormData): Send | null {
  const key = data.get(REQUEST_KEY);
  if (!isUuid(key)) return null;
  const held = [...data.entries()]
    .filter(([name]) => name !== REQUEST_KEY && !name.startsWith('$ACTION'))
    .map(([name, value]) => JSON.stringify([name, typeof value === 'string' ? value : [value.size, value.type]]))
    .sort();
  return { key, print: keyedHash('send', held.join('\n')) };
}

/**
 * Reads a submitted form field by field and collects translated errors, so a server action
 * can answer with one FormState. Every value is checked here, whatever the page allowed.
 */
export class FormReader {
  readonly errors: Record<string, string> = {};

  private constructor(
    private readonly data: FormData,
    private readonly t: FormsT,
  ) {}

  static async from(data: FormData): Promise<FormReader> {
    return new FormReader(data, await getTranslations('forms'));
  }

  get ok(): boolean {
    return Object.keys(this.errors).length === 0;
  }

  raw(name: string): string {
    const value = this.data.get(name);
    return typeof value === 'string' ? value : '';
  }

  /**
   * Trimmed text with inner runs of spaces collapsed; null when empty and optional.
   * Multiline text keeps single line breaks and at most one empty line. `noLink`: a person's name,
   * which Khayt's emails greet them by, so it can't carry a web address.
   */
  text(name: string, opts: { required?: boolean; max?: number; multiline?: boolean; noLink?: boolean } = {}): string | null {
    const raw = this.raw(name);
    const value = opts.multiline
      ? raw
          .replace(/\r\n?/g, '\n')
          .replace(/[^\S\n]+/g, ' ')
          .replace(/ ?\n ?/g, '\n')
          .replace(/\n{3,}/g, '\n\n')
          .trim()
      : raw.replace(/\s+/g, ' ').trim();
    const max = opts.max ?? NAME_MAX;
    if (!value) {
      if (opts.required) this.errors[name] = this.t('required');
      return null;
    }
    if (value.length > max) this.errors[name] = this.t('tooLong', { max });
    else if (opts.noLink && hasWebAddress(value)) this.errors[name] = this.t('nameWebAddress');
    return value;
  }

  /** A Saudi mobile number, returned in E.164. */
  mobile(name: string, opts: { required?: boolean } = {}): string | null {
    const value = this.raw(name).trim();
    if (!value) {
      if (opts.required) this.errors[name] = this.t('required');
      return null;
    }
    const mobile = normalizeSaudiMobile(value);
    if (!mobile) this.errors[name] = this.t('mobileInvalid');
    return mobile;
  }

  /**
   * An email address, in the form kept (lowercase); null when empty and optional. `isNew`: one an
   * account doesn't have yet, so a big mail service's name mistyped (gmial.com) is asked about.
   */
  email(name: string, opts: { required?: boolean; isNew?: boolean } = {}): string | null {
    const value = this.raw(name).trim();
    if (!value) {
      if (opts.required) this.errors[name] = this.t('required');
      return null;
    }
    const email = normalizeEmail(value);
    if (!email) this.errors[name] = this.t('emailInvalid');
    const meant = email && opts.isNew ? meantEmail(email) : null;
    if (meant) this.errors[name] = this.t('emailMeant', { email: ltr(meant) });
    return email;
  }

  /** A password, as typed (spaces are part of it); required. */
  password(name: string): string | null {
    const value = this.raw(name);
    if (value) return value;
    this.errors[name] = this.t('required');
    return null;
  }

  /** A new password, which must meet Khayt's rules (src/domain/accounts.ts). `email`: the account's address. */
  newPassword(name: string, email: string | null): string | null {
    const value = this.password(name);
    const problem = value === null ? null : passwordProblem(value, email);
    if (problem) this.errors[name] = this.t(`password.${problem}`, { min: PASSWORD.min, max: PASSWORD.max });
    return value;
  }

  /** A Saudi phone number of any kind (mobile, landline, unified), in E.164. */
  phone(name: string): string | null {
    const value = this.raw(name).trim();
    if (!value) return null;
    const phone = normalizeSaudiPhone(value);
    if (!phone) this.errors[name] = this.t('phoneInvalid');
    return phone;
  }

  /** A whole number within bounds; null when empty and optional. */
  int(name: string, opts: { min: number; max: number; required?: boolean }): number | null {
    const value = this.raw(name).trim();
    if (!value) {
      if (opts.required) this.errors[name] = this.t('required');
      return null;
    }
    const n = Number(value);
    if (!Number.isInteger(n) || n < opts.min || n > opts.max) {
      this.errors[name] = this.t('wholeNumber', { min: opts.min, max: opts.max });
      return null;
    }
    return n;
  }

  /** One of a fixed set of values; anything else is a tampered form. */
  choice<T extends string>(name: string, allowed: readonly T[]): T | null {
    const value = this.raw(name);
    if ((allowed as readonly string[]).includes(value)) return value as T;
    this.errors[name] = this.t('required');
    return null;
  }

  checkbox(name: string): boolean {
    return this.raw(name) === 'on';
  }

  /** Adds an error found by a later check (a rule on the server, a taken number...). */
  fail(name: string, message: string): void {
    this.errors[name] = message;
  }

  /** This send of the form, for a service that saves it once (sendOf). */
  send(): Send | null {
    return sendOf(this.data);
  }

  /** The form was saved the first time it was sent, for want of an answer, and changed before it was sent again: `href` is where what was saved is. */
  savedBefore(href?: string): FormState {
    return { status: 'error', message: this.t('savedBefore'), values: this.values(), link: href ? { href, label: this.t('seeSaved') } : undefined };
  }

  /** The form sent back with its errors and what was typed. */
  refused(message?: string): FormState {
    return { status: 'error', errors: this.errors, values: this.values(), message: message ?? this.t('invalid') };
  }

  /** What was typed, to show again; never a password, which goes back to the browser only when typed again. */
  values(): Record<string, string> {
    const values: Record<string, string> = {};
    for (const [key, value] of this.data.entries()) {
      if (typeof value === 'string' && !key.startsWith('$ACTION') && key !== REQUEST_KEY && !/password/i.test(key)) values[key] = value;
    }
    return values;
  }
}

/**
 * A file drawn in the browser and sent with the form (a signature, a picture of the design),
 * as bytes; null when it is missing or too big. The service checks what it contains.
 */
export async function drawnFile(value: FormDataEntryValue | null, maxBytes: number): Promise<Uint8Array | null> {
  if (!(value instanceof File) || value.size === 0 || value.size > maxBytes) return null;
  return new Uint8Array(await value.arrayBuffer());
}
