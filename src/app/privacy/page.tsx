import type { Metadata } from 'next';
import { getLocale, getTranslations } from 'next-intl/server';
import { cookies, headers } from 'next/headers';
import { Wordmark } from '@/components/brand/Wordmark';
import { LanguageSwitch } from '@/components/shell/LanguageSwitch';
import { ThemeToggle } from '@/components/shell/ThemeToggle';
import { buttonClass } from '@/components/ui/Button';
import { RETENTION } from '@/domain/retention';
import { asksNotToBeFollowed, NO_VISITS_COOKIE, saidNo } from '@/domain/tracking';
import { formatDate } from '@/i18n/format';
import { emailProviderName } from '@/server/email';
import { guideVideo } from '@/server/subscription';
import { resumeVisitsAction, stopVisitsAction } from './actions';

/** When the notice last changed: move it with every change to its text. */
const CHANGED = new Date('2026-12-27T12:00:00Z');

/** The notice's sections in order, and the points of those that are lists. */
const LISTS = {
  kept: ['contact', 'company', 'people', 'measurements', 'designs', 'orders', 'messages', 'offers', 'occasions', 'notes'],
  why: ['work', 'messages', 'invoices', 'offers'],
  seen: ['staff', 'logged', 'delivery', 'nobody'],
  keep: ['customer', 'invoices', 'messages', 'accessLog', 'backups', 'visits'],
  rights: ['know', 'copy', 'correct', 'delete', 'offers'],
  safe: ['signIn', 'apart', 'links', 'breach'],
  visits: ['what', 'account', 'cookie', 'never', 'film', 'refuse'],
} as const;

export async function generateMetadata(): Promise<Metadata> {
  const t = await getTranslations('privacy');
  return { title: t('title') };
}

/**
 * The privacy notice (PDPL, brief section 7), for the customers of every shop that uses Khayt and
 * for their staff. Public: the customer's links and the sign-in page lead here. The periods are the
 * retention rule's own (src/domain/retention.ts), so the page always says what the system does.
 * Its last section is Khayt's own record of visits (src/domain/tracking.ts), with this browser's
 * choice: stopping it deletes what was recorded on the browser. The staff section says what Khayt's
 * team does with an owner's mobile number (decision 377), and names the company that sends Khayt's
 * emails, when one does (decision 271). The guide's film is said while there is one (decision 511).
 */
export default async function PrivacyPage() {
  const [locale, t, shell, root, jar, requestHeaders, film] = await Promise.all([
    getLocale(),
    getTranslations('privacy'),
    getTranslations('shell'),
    getTranslations(),
    cookies(),
    headers(),
    guideVideo(),
  ]);
  const keepValues = {
    customer: { years: RETENTION.customerYears },
    invoices: {},
    messages: { months: RETENTION.messageMonths },
    accessLog: { years: RETENTION.accessLogYears },
    backups: { days: RETENTION.backupDays },
    visits: { months: RETENTION.visitMonths },
  };
  const visits = asksNotToBeFollowed(requestHeaders) ? 'browser' : saidNo(jar.get(NO_VISITS_COOKIE)?.value) ? 'stopped' : 'recorded';
  const heading = 'm-0 font-display text-xl leading-snug font-semibold';
  const list = 'm-0 flex list-disc flex-col gap-2 ps-5 leading-relaxed marker:text-muted';
  const section = 'flex flex-col gap-3 border-t border-line pt-5';

  return (
    <div className="flex min-h-dvh flex-col">
      <a
        href="#main"
        className="absolute start-3 top-3 z-50 -translate-y-24 rounded-full bg-ink px-4 py-2 font-semibold text-bg focus:translate-y-0"
      >
        {shell('skipToContent')}
      </a>
      <header className="border-b border-line">
        <div className="mx-auto flex w-full max-w-[860px] items-center gap-2 px-5 py-3 max-wide:px-4">
          <Wordmark className="me-auto block w-[52px] text-ink" label={root('meta.title')} />
          <LanguageSwitch />
          <ThemeToggle label={shell('switchTheme')} />
        </div>
      </header>
      <main id="main" tabIndex={-1} className="mx-auto w-full max-w-[860px] flex-1 px-5 py-8 outline-none max-wide:px-4 max-wide:py-5">
        <article className="flex flex-col gap-6">
          <header className="flex flex-col gap-3">
            <h1 className="k-title m-0 font-display text-[32px] leading-[1.2] font-semibold max-wide:text-[26px]">{t('title')}</h1>
            <p className="m-0 max-w-[68ch] text-lg leading-relaxed text-muted max-wide:text-base">{t('lead')}</p>
            <p className="m-0 text-sm text-muted">{t('updated', { date: formatDate(CHANGED, locale) })}</p>
          </header>

          <section aria-labelledby="privacy-who" className={section}>
            <h2 id="privacy-who" className={heading}>
              {t('who.title')}
            </h2>
            <p className="m-0 max-w-[68ch] leading-relaxed">{t('who.body')}</p>
            <p className="m-0 max-w-[68ch] leading-relaxed">{t('who.khayt')}</p>
          </section>

          {(['kept', 'why', 'seen'] as const).map((key) => (
            <section key={key} aria-labelledby={`privacy-${key}`} className={section}>
              <h2 id={`privacy-${key}`} className={heading}>
                {t(`${key}.title`)}
              </h2>
              <ul className={list}>
                {LISTS[key].map((item) => (
                  <li key={item} className="max-w-[68ch]">
                    {t(`${key}.items.${item}` as `kept.items.contact`)}
                  </li>
                ))}
              </ul>
            </section>
          ))}

          <section aria-labelledby="privacy-keep" className={section}>
            <h2 id="privacy-keep" className={heading}>
              {t('keep.title')}
            </h2>
            <ul className={list}>
              {LISTS.keep.map((item) => (
                <li key={item} className="max-w-[68ch]">
                  {t(`keep.items.${item}`, keepValues[item] as { years: number; months: number; days: number })}
                </li>
              ))}
            </ul>
          </section>

          <section aria-labelledby="privacy-rights" className={section}>
            <h2 id="privacy-rights" className={heading}>
              {t('rights.title')}
            </h2>
            <ul className={list}>
              {LISTS.rights.map((item) => (
                <li key={item} className="max-w-[68ch]">
                  {t(`rights.items.${item}`)}
                </li>
              ))}
            </ul>
            <p className="m-0 max-w-[68ch] font-semibold leading-relaxed">{t('rights.how')}</p>
          </section>

          <section aria-labelledby="privacy-safe" className={section}>
            <h2 id="privacy-safe" className={heading}>
              {t('safe.title')}
            </h2>
            <ul className={list}>
              {LISTS.safe.map((item) => (
                <li key={item} className="max-w-[68ch]">
                  {t(`safe.items.${item}`)}
                </li>
              ))}
            </ul>
          </section>

          {(['complain', 'staff'] as const).map((key) => (
            <section key={key} aria-labelledby={`privacy-${key}`} className={section}>
              <h2 id={`privacy-${key}`} className={heading}>
                {t(`${key}.title`)}
              </h2>
              <p className="m-0 max-w-[68ch] leading-relaxed">{t(`${key}.body`)}</p>
              {key === 'staff' ? <p className="m-0 max-w-[68ch] leading-relaxed">{t('staff.people')}</p> : null}
              {key === 'staff' ? <p className="m-0 max-w-[68ch] leading-relaxed">{t('staff.owner')}</p> : null}
              {key === 'staff' && emailProviderName() === 'Resend' ? <p className="m-0 max-w-[68ch] leading-relaxed">{t('staff.emailsResend')}</p> : null}
            </section>
          ))}

          <section id="visits" aria-labelledby="privacy-visits" className={section}>
            <h2 id="privacy-visits" className={heading}>
              {t('visits.title')}
            </h2>
            <p className="m-0 max-w-[68ch] leading-relaxed">{t('visits.body')}</p>
            <ul className={list}>
              {LISTS.visits.filter((item) => item !== 'film' || film).map((item) => (
                <li key={item} className="max-w-[68ch]">
                  {item === 'cookie' ? t('visits.items.cookie', { months: RETENTION.visitMonths }) : t(`visits.items.${item}`)}
                </li>
              ))}
            </ul>
            <div className="flex max-w-[68ch] flex-col gap-3 rounded-card border border-line bg-surface p-4">
              <p role="status" className="m-0 font-semibold">
                {t(`visits.${visits}`)}
              </p>
              {visits === 'recorded' ? (
                <form action={stopVisitsAction} className="flex flex-col items-start gap-2">
                  <button type="submit" className={buttonClass('secondary')}>
                    {t('visits.stop')}
                  </button>
                  <p className="m-0 text-sm text-muted">{t('visits.stopHint')}</p>
                </form>
              ) : null}
              {visits === 'stopped' ? (
                <form action={resumeVisitsAction}>
                  <button type="submit" className={buttonClass('secondary')}>
                    {t('visits.resume')}
                  </button>
                </form>
              ) : null}
            </div>
          </section>
        </article>
      </main>
    </div>
  );
}
