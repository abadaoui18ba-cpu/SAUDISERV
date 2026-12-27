import 'server-only';
// The core of next-intl's own translator, without React, so the worker can load it too.
import { createTranslator, type AbstractIntlMessages } from 'use-intl/core';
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

/** What Khayt's own emails say (src/server/email-templates.ts), in a given language. */
export function emailTexts(locale: Locale) {
  return createTranslator({ locale, messages: MESSAGES[locale], namespace: 'emails' });
}

/**
 * The customer screen's texts in both languages: the customer can switch it to the other
 * language without changing the staff member's.
 */
export function screenMessages(): Record<Locale, AbstractIntlMessages> {
  const pick = (m: (typeof MESSAGES)[Locale]) => ({ studio: m.studio, catalog: m.catalog, shell: { otherLanguage: m.shell.otherLanguage } });
  return { ar: pick(MESSAGES.ar), en: pick(MESSAGES.en) };
}

/**
 * The tax documents' texts (invoices, credit notes, the receipt). These are printed in Arabic and
 * English together: every invoice must be in Arabic (VAT Implementing Regulations, article 53;
 * E-Invoicing Detailed Guidelines 5.7), with English beside it for those who read it.
 */
export function documentTexts(locale: Locale) {
  return createTranslator({ locale, messages: MESSAGES[locale], namespace: 'invoiceDocument' });
}
