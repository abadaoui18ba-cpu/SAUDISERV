'use server';

import { redirect } from 'next/navigation';
import { currentSession, savePreferences } from '@/server/auth/session';
import { isLocale, isTheme } from '@/i18n/config';
import { setLocaleCookie, setThemeCookie } from '@/server/preferences';

/** Switches the interface language; signed in, the account remembers it. Works without JavaScript. */
export async function setLocaleAction(formData: FormData): Promise<void> {
  const locale = formData.get('locale');
  if (!isLocale(locale)) return;
  await setLocaleCookie(locale);
  const session = await currentSession();
  if (session) await savePreferences(session.userId, { locale });
  // A page with an address per language: only to another address of this site.
  const to = formData.get('to');
  if (typeof to === 'string' && /^\/(?![\/\\])[a-z\-\/]*$/.test(to)) redirect(to);
}

/** The theme switch sets its cookie in the browser; this keeps the choice on the account. */
export async function saveThemeAction(theme: string): Promise<void> {
  if (!isTheme(theme)) return;
  const session = await currentSession();
  if (session) await savePreferences(session.userId, { theme });
}

/** From the account page: language and theme together ("system" follows the device). */
export async function savePreferencesAction(formData: FormData): Promise<void> {
  const locale = formData.get('locale');
  const theme = formData.get('theme');
  if (!isLocale(locale) || !(theme === 'system' || isTheme(theme))) return;
  const chosen = theme === 'system' ? null : theme;
  await setLocaleCookie(locale);
  await setThemeCookie(chosen);
  const session = await currentSession();
  if (session) await savePreferences(session.userId, { locale, theme: chosen });
}
