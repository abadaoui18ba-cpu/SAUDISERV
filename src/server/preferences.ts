import 'server-only';
import { cookies } from 'next/headers';
import { isUnit, type Unit } from '@/domain/measurements';
import { isLocale, isTheme, LOCALE_COOKIE, THEME_COOKIE, type Locale, type Theme } from '@/i18n/config';
import { savePreferences } from './auth/session';
import { db } from './db';

const ONE_YEAR = 60 * 60 * 24 * 365;
const options = { path: '/', maxAge: ONE_YEAR, sameSite: 'lax' as const };

/** Language and theme live in cookies (read before anything else renders) and on the account. */
export async function setLocaleCookie(locale: Locale): Promise<void> {
  (await cookies()).set(LOCALE_COOKIE, locale, options);
}

/** null: follow the device. */
export async function setThemeCookie(theme: Theme | null): Promise<void> {
  const jar = await cookies();
  if (theme) jar.set(THEME_COOKIE, theme, options);
  else jar.delete(THEME_COOKIE);
}

/**
 * At sign-in: an account that has chosen a language and theme brings them to this device;
 * a new account keeps what this device already uses.
 */
export async function syncPreferencesAtSignIn(userId: string): Promise<void> {
  const jar = await cookies();
  const user = await db().user.findUniqueOrThrow({ where: { id: userId }, select: { locale: true, theme: true } });
  if (isLocale(user.locale)) {
    await setLocaleCookie(user.locale);
    await setThemeCookie(isTheme(user.theme) ? user.theme : null);
    return;
  }
  const locale = jar.get(LOCALE_COOKIE)?.value;
  const theme = jar.get(THEME_COOKIE)?.value;
  await savePreferences(userId, { locale: isLocale(locale) ? locale : 'ar', theme: isTheme(theme) ? theme : null });
}

/** Centimetres or inches for measurements, on this device (the counter's tailors may use either). */
const UNIT_COOKIE = 'khayt_unit';

export async function measurementUnit(): Promise<Unit> {
  const value = (await cookies()).get(UNIT_COOKIE)?.value;
  return isUnit(value) ? value : 'cm';
}

export async function setUnitCookie(unit: Unit): Promise<void> {
  (await cookies()).set(UNIT_COOKIE, unit, options);
}
