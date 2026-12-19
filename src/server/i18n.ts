import 'server-only';
import { createTranslator, type AbstractIntlMessages } from 'next-intl';
import type { Locale } from '@/i18n/config';
import ar from '../../messages/ar.json';
import en from '../../messages/en.json';

const MESSAGES = { ar, en } as const;

/**
 * Texts for things sent outside a page, such as SMS, in a given language.
 * Pages and actions use next-intl's getTranslations() instead.
 */
export function smsTexts(locale: Locale) {
  return createTranslator({ locale, messages: MESSAGES[locale], namespace: 'sms' });
}

/**
 * The customer screen's texts in both languages: the customer can switch it to the other
 * language without changing the staff member's.
 */
export function screenMessages(): Record<Locale, AbstractIntlMessages> {
  const pick = (m: (typeof MESSAGES)[Locale]) => ({ studio: m.studio, catalog: m.catalog, shell: { otherLanguage: m.shell.otherLanguage } });
  return { ar: pick(MESSAGES.ar), en: pick(MESSAGES.en) };
}
