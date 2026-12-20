import type { getTranslations } from 'next-intl/server';
import { DEVICES, pageName, type Device } from '@/domain/tracking';
import { isLocale } from '@/i18n/config';

/** The leads screens' translator. */
export type LeadsT = Awaited<ReturnType<typeof getTranslations<'leads'>>>;

/** A count with Latin digits and thousands separators, in both languages: 1,204. */
export function countText(n: number): string {
  return new Intl.NumberFormat('en-US').format(n);
}

/** A part of a whole in whole percent; 0 of nothing is 0. */
export function percentOf(part: number, whole: number): number {
  return whole > 0 ? Math.round((part / whole) * 100) : 0;
}

/** A recorded page by its name when the screens know it ("Customer"), or as recorded ("/customers/[id]/export"). */
export function pageLabel(page: string | null, t: LeadsT): string {
  if (!page) return '—';
  const name = pageName(page);
  return name ? t(`pageNames.${name}`) : page;
}

export function deviceLabel(device: string | null, t: LeadsT): string {
  return (DEVICES as readonly string[]).includes(device ?? '') ? t(`devices.${device as Device}`) : '—';
}

export function languageLabel(language: string | null, t: LeadsT): string {
  return isLocale(language) ? t(`languages.${language}`) : '—';
}

/** Where a browser came from: its campaign's source, or the other site; "Direct" when neither. */
export function sourceLabel(source: string | null, t: LeadsT): string {
  return source ?? t('sources.direct');
}
