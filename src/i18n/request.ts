import { cookies, headers } from 'next/headers';
import { getRequestConfig } from 'next-intl/server';
import { DEFAULT_LOCALE, isLocale, LOCALE_COOKIE, type Locale } from './config';
import { LOCALE_HEADER } from './urls';

export default getRequestConfig(async ({ locale: requested }) => {
  const fromCookie = (await cookies()).get(LOCALE_COOKIE)?.value;
  const fromAddress = (await headers()).get(LOCALE_HEADER);
  const locale: Locale = isLocale(requested) ? requested : isLocale(fromAddress) ? fromAddress : isLocale(fromCookie) ? fromCookie : DEFAULT_LOCALE;
  return {
    locale,
    messages: (await import(`../../messages/${locale}.json`)).default,
    timeZone: 'Asia/Riyadh',
  };
});
