import 'server-only';
import { createTranslator } from 'next-intl';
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
