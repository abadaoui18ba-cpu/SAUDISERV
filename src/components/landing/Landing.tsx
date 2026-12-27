import '@fontsource/alexandria/800.css';
import { NextIntlClientProvider } from 'next-intl';
import { getLocale, getMessages, getTranslations } from 'next-intl/server';
import { headers } from 'next/headers';
import Link from 'next/link';
import { Fragment, type ReactNode } from 'react';
import { GoogleChoice } from '@/components/auth/GoogleChoice';
import { SignUpForm } from '@/components/auth/SignUpForm';
import { ContactLine } from '@/components/brand/ContactLine';
import { Wordmark } from '@/components/brand/Wordmark';
import { GuidePlayer, PlayMark } from '@/components/guide/GuidePlayer';
import { guideView } from '@/components/guide/view';
import { LanguageSwitch } from '@/components/shell/LanguageSwitch';
import { contactLink } from '@/components/subscription/HowToSubscribe';
import { addWorkDays, riyadhDay, type Day } from '@/domain/calendar';
import { APPROVAL_LINK_DAYS } from '@/domain/design';
import { VALID_DAYS } from '@/domain/measurements';
import { DEFAULT_TEMPLATES, messageText, templateParts, type Placeholder, type ServiceKey } from '@/domain/messages';
import { AT_RISK, promisedDay, STAGES, VAT_PERCENT } from '@/domain/order';
import { PIN_LENGTH } from '@/domain/production';
import { TRIAL_DAYS } from '@/domain/subscription';
import { DEFAULT_SETTINGS } from '@/domain/settings';
import { isLocale } from '@/i18n/config';
import { LOCALE_HEADER, localPath } from '@/i18n/urls';
import { formatDay, formatMoney, formatTime } from '@/i18n/format';
import { JsonLd } from '@/components/seo/JsonLd';
import { env } from '@/server/env';
import { googleHere } from '@/server/auth/google';
import { emailsOn } from '@/server/email';
import { builtPort } from '@/server/modules/gate';
import { sendsByHand } from '@/server/provider';
import { khaytContact } from '@/server/subscription';
import { ApprovalDemo } from './ApprovalDemo';
import { CORE_PARTS, LANDING_SECTIONS, SAMPLE_ORDER, STAGE_OWNER, TAG_COLOURS, TAG_GROUPS, TAG_OPTIONS } from './content';
import { DesignProvider } from './DesignContext';
import { Facts, type Fact } from './Facts';
import { GlowSection } from './GlowSection';
import { GoldDust } from './GoldDust';
import { HeroStage } from './HeroStage';
import s from './landing.module.css';
import { Marquee } from './Marquee';
import { SearchDemo, VatDemo } from './RuleDemos';
import { ScreensShow } from './ScreensShow';
import { ScrollMeasure } from './ScrollMeasure';
import { SectionsShow } from './SectionsShow';
import { ThobeRail } from './ThobeRail';
import { ThreadLine } from './ThreadLine';
import { WorkshopTag } from './WorkshopTag';

/** Today in Riyadh, for the sample messages' dates. */
const today = (): Day => riyadhDay(new Date());

/** The tag's words for the marquee, in the design's order: colours and choices mixed. */
const MARQUEE = [1, 9, 13, 15, 3, 10, 16, 6, 11, 14, 0, 12, 17, 8, 18, 5];

const WHY = ['notebook', 'calls', 'collar', 'eid', 'deposits'] as const;
const PROMISES = ['trial', 'arabic', 'noApp', 'devices', 'invoices'] as const;
const POINTS = ['locks', 'change', 'private'] as const;
const DEVICES = ['counter', 'phone', 'tablet'] as const;
const QUESTIONS = ['app', 'start', 'after', 'sections', 'fatoora', 'devices', 'workers', 'prices', 'privacy'] as const;
const ALSO = ['plans', 'roles', 'knowledge'] as const;
const TICKET = ['card', 'languages', 'yours'] as const;

/** The marked words of a heading. */
const mark = (chunks: ReactNode) => <em>{chunks}</em>;
/** The sample conversation: four of the shop's service messages, the ready one marked as in the design. */
const SAMPLES: readonly { key: ServiceKey; marked?: boolean }[] = [{ key: 'confirmed' }, { key: 'fitting_reminder' }, { key: 'ready', marked: true }, { key: 'delivered' }];

/**
 * The page that presents Khayt to a shop owner who isn't signed in (the approved landing design).
 * Everything on it is the product's: its rules, wording and numbers come from the code, its
 * screens are captures of the demo shop, and signing up is the product's own sign-up form (and
 * Google, when it is set up). Things the product doesn't do yet are not on it.
 */
export async function Landing() {
  const requested = await getLocale();
  const locale = isLocale(requested) ? requested : 'ar';
  const [t, ta, messages] = await Promise.all([getTranslations('landing'), getTranslations('auth'), getMessages()]);
  const tr = await getTranslations();
  const google = (await googleHere()) === 'ready';
  // The confirmation step only when Khayt sends emails: with them off, nobody is asked to confirm.
  const confirms = emailsOn();
  // With no provider connected the shop sends each message itself, and the page says so (decision 342).
  const byHand = sendsByHand({ isDemo: false });
  const [contact, guide] = await Promise.all([khaytContact(), guideView()]);
  const ask = contactLink(contact, tr('contact.start.subject'));

  const brand = t('nav.label');
  // At /en the address keeps the page English: switching leaves it for /. At / the page changes in place.
  const atEnglishAddress = (await headers()).get(LOCALE_HEADER) === 'en';
  const site = env().APP_URL.replace(/\/$/, '');
  const shop = t('messages.shop');
  const day = today();
  const week = DEFAULT_SETTINGS.orders.workDays;
  const rush = DEFAULT_SETTINGS.orders.rushPercent;

  // The sections this Khayt offers: e-invoicing only where the server is set up for it (decision 393).
  const sections = LANDING_SECTIONS.filter((name) => builtPort(name) !== null);
  const questions = QUESTIONS.filter((key) => key !== 'fatoora' || sections.includes('einv'));
  const facts: Fact[] = [
    { key: 'trial', value: TRIAL_DAYS, text: t('facts.trial'), gold: true },
    { key: 'stages', value: STAGES.length, text: t('facts.stages') },
    { key: 'sections', value: sections.length, text: t('facts.sections', { count: sections.length }), gold: true },
    { key: 'devices', value: DEVICES.length, text: t('facts.devices') },
    { key: 'vat', value: VAT_PERCENT, suffix: '%', text: t('facts.vat') },
    { key: 'apps', value: 0, text: t('facts.apps') },
  ];

  const option = (group: string, code: string) => tr(`landing.tag.options.${group}.${code}` as Parameters<typeof tr>[0]);
  const words = [...TAG_COLOURS.map((code) => tr(`catalog.colours.${code}`)), ...TAG_GROUPS.flatMap((g) => TAG_OPTIONS[g].map((code) => option(g, code)))];
  const marquee = MARQUEE.map((i) => words[i % words.length] ?? '');

  // The sample messages: the shop's default wording with the values put in, as a customer of the
  // demo shop would get them. The order is promised six working days from today; the fitting
  // reminder goes out the working day before the fitting.
  const values: Record<Placeholder, ReactNode> = {
    no: <bdi className={s.figure}>{SAMPLE_ORDER}</bdi>,
    date: <bdi>{formatDay(promisedDay(day, 6, week), locale)}</bdi>,
    time: <bdi className={s.value}>{formatTime('16:30', locale)}</bdi>,
    branch: t('messages.branch'),
    code: <bdi className={s.figure}>4821</bdi>,
    balance: <bdi className={s.value}>{formatMoney(29500, locale)}</bdi>,
    link: <u>{t('messages.link')}</u>,
  };
  const fitting = <bdi>{formatDay(addWorkDays(day, 1, week), locale)}</bdi>;
  const sample = (key: ServiceKey) => {
    const template = DEFAULT_TEMPLATES[key];
    const body = messageText(shop, locale === 'en' ? template.bodyEn : template.bodyAr);
    return templateParts(body).map((part, i) => (
      <Fragment key={i}>{'text' in part ? part.text : key === 'fitting_reminder' && part.placeholder === 'date' ? fitting : values[part.placeholder]}</Fragment>
    ));
  };

  const client = {
    errors: messages.errors,
    forms: messages.forms,
    landing: messages.landing,
    catalog: { groups: messages.catalog.groups, colours: messages.catalog.colours, buttons: messages.catalog.buttons, statuses: messages.catalog.statuses },
    studio: { screen: messages.studio.screen },
    nav: { sections: messages.nav.sections },
  };

  return (
    <NextIntlClientProvider messages={client}>
      <DesignProvider>
        <div className={s.page}>
          <JsonLd
            data={{
              '@context': 'https://schema.org',
              '@graph': [
                { '@type': 'Organization', '@id': `${site}/#khayt`, name: 'Khayt', alternateName: 'خيط', url: site, logo: `${site}/brand/khayt-icon-ink.svg` },
                {
                  '@type': 'SoftwareApplication',
                  name: brand,
                  url: `${site}${localPath('/', locale)}`,
                  description: t('meta.description'),
                  inLanguage: locale,
                  applicationCategory: 'BusinessApplication',
                  operatingSystem: 'Web',
                  areaServed: 'SA',
                  publisher: { '@id': `${site}/#khayt` },
                },
              ],
            }}
          />
          <a href="#main" className={s.skip}>
            {tr('shell.skipToContent')}
          </a>
          <ScrollMeasure />
          <header className={`${s.navbar} k-dark`}>
            <div className={s.wrap}>
              <nav className={s.nav} aria-label={t('nav.sections')}>
                <a href="#top" className={s.navLogo}>
                  <Wordmark label={tr('brand.home')} />
                </a>
                <div className={s.navLinks}>
                  <a href="#why">{t('nav.why')}</a>
                  <a href="#thread">{t('nav.thread')}</a>
                  <a href="#screens">{t('nav.screens')}</a>
                  <a href="#modules">{t('nav.modules')}</a>
                  <a href="#approval">{t('nav.approval')}</a>
                  <a href="#faq">{t('nav.faq')}</a>
                </div>
                <Link href="/sign-in" className={s.navSignIn}>
                  {ta('signIn.title')}
                </Link>
                <div className={s.navLang}>
                  <LanguageSwitch to={atEnglishAddress ? '/' : undefined} />
                </div>
                <a href="#start" className={s.btn}>
                  {t('nav.start')}
                </a>
              </nav>
            </div>
          </header>

          <main id="main">
            <GlowSection id="top" className={`${s.hero} ${s.glow} ${s.dark} k-dark`} aria-labelledby="landing-title">
              <GoldDust className={s.dust} />
              <div className={s.wrap}>
                <div className={s.heroGrid} data-hero="">
                  <div className={s.heroCopy}>
                    <p className={s.kicker}>{t('hero.kicker')}</p>
                    <h1 id="landing-title">{t.rich('hero.title', { em: (chunks) => <em>{chunks}</em> })}</h1>
                    <p className={s.lede}>{t('hero.lede')}</p>
                    <div className={s.cta}>
                      <a href="#start" className={s.btn}>
                        {t('cta')}
                      </a>
                      <Link href="/sign-in" className={`${s.btn} ${s.btnGhost}`}>
                        {ta('signIn.title')}
                      </Link>
                      {guide ? (
                        <a href="#guide" className={s.watch}>
                          <PlayMark size={15} />
                          {tr('guide.home.watch')}
                        </a>
                      ) : null}
                    </div>
                    <p className={s.hint}>{t('hero.hint')}</p>
                    <ul className={s.promises} aria-label={t('hero.promises.label')}>
                      {PROMISES.map((key) => (
                        <li key={key}>{t(`hero.promises.${key}`)}</li>
                      ))}
                    </ul>
                  </div>
                  <HeroStage />
                  <WorkshopTag />
                </div>
              </div>
              <Marquee words={marquee} />
            </GlowSection>
            <div className={s.tape} aria-hidden="true" />
            <Facts label={t('facts.label')} facts={facts} />

            <section id="why" className={s.section} aria-labelledby="why-title">
              <div className={s.wrap}>
                <div className={s.secHead}>
                  <span className={s.label}>{t('why.label')}</span>
                  <h2 id="why-title">{t.rich('why.title', { em: mark })}</h2>
                  <p className={s.lede}>{t('why.lede')}</p>
                </div>
                <div className={s.swapHead} aria-hidden="true">
                  <span>{t('why.today')}</span>
                  <span>{t('why.with')}</span>
                </div>
                <ul className={s.swap}>
                  {WHY.map((key) => (
                    <li key={key} className={s.swapRow}>
                      <s>
                        <span className="sr-only">{t('why.today')}: </span>
                        {t(`why.rows.${key}.before`)}
                      </s>
                      <i aria-hidden="true" />
                      <b>
                        <span className="sr-only">{t('why.with')}: </span>
                        {key === 'calls' && byHand ? t('byHand.calls') : t(`why.rows.${key}.after`)}
                      </b>
                    </li>
                  ))}
                </ul>
              </div>
            </section>

            <section id="thread" className={`${s.section} ${s.threadSec}`} aria-labelledby="thread-title">
              <div className={s.wrap}>
                <div className={s.secHead}>
                  <span className={s.label}>{t('thread.label')}</span>
                  <h2 id="thread-title">{t.rich('thread.title', { em: mark })}</h2>
                  <p className={s.lede}>{t('thread.lede')}</p>
                </div>
                <ThreadLine label={t('thread.label')}>
                  {STAGES.map((stage) => {
                    const owner = STAGE_OWNER[stage];
                    return (
                      <li key={stage}>
                        <i className={s.knot} data-knot="" />
                        <div className={s.st}>
                          <span className={s.role}>{owner === 'message' ? t(byHand ? 'byHand.auto' : 'thread.auto') : tr(`roles.${owner}`)}</span>
                          <h3>{tr(`orders.stages.${stage}`)}</h3>
                          <p>
                            {byHand && (stage === 'ready' || stage === 'done')
                              ? t(`byHand.${stage}`)
                              : t(`thread.stages.${stage}`, { days: AT_RISK.days, stages: AT_RISK.stagesLeft })}
                          </p>
                        </div>
                      </li>
                    );
                  })}
                </ThreadLine>
              </div>
            </section>

            <ThobeRail label={t('rail')} />

            <section id="screens" className={s.section} aria-labelledby="screens-title">
              <div className={s.wrap}>
                <div className={s.secHead}>
                  <span className={s.label}>{t('screens.label')}</span>
                  <h2 id="screens-title">{t.rich('screens.title', { em: mark })}</h2>
                </div>
                <ScreensShow />
                <div className={s.devices}>
                  {DEVICES.map((key) => (
                    <div key={key} className={s.dev}>
                      <h3>{t(`screens.devices.${key}.title`)}</h3>
                      <p>{t(`screens.devices.${key}.body`, { digits: PIN_LENGTH })}</p>
                    </div>
                  ))}
                </div>
                <p className={s.demoNote}>{t('screens.note')}</p>
                {guide ? (
                  <div id="guide" className={s.guide}>
                    <div className={s.guideHead}>
                      <h3>{tr('guide.home.title')}</h3>
                      <p>{tr('guide.home.body')}</p>
                      <a href={localPath('/guide', locale)}>{tr('guide.home.chapters')}</a>
                    </div>
                    <GuidePlayer guide={guide} list={false} />
                  </div>
                ) : null}
              </div>
            </section>

            <section id="modules" className={s.section} aria-labelledby="modules-title">
              <div className={s.wrap}>
                <div className={s.secHead}>
                  <span className={s.label}>{t('sections.label')}</span>
                  <h2 id="modules-title">{t.rich('sections.title', { em: mark })}</h2>
                  <p className={s.lede}>{t('sections.lede', { count: sections.length })}</p>
                </div>
                <ol className={s.core} aria-label={t('sections.coreLabel')}>
                  {CORE_PARTS.map((key, i) => (
                    <li key={key}>
                      <span className={`${s.coreNo} ${s.figure}`} aria-hidden="true">
                        {String(i + 1).padStart(2, '0')}
                      </span>
                      <h3>{t(`sections.core.${key}.title`)}</h3>
                      <p>{t(`sections.core.${key}.body`)}</p>
                    </li>
                  ))}
                </ol>
                <div className={s.modsSub}>
                  <h3>{t.rich('sections.subTitle', { count: sections.length, em: mark })}</h3>
                  <p>{t('sections.subLede')}</p>
                </div>
                <SectionsShow sections={sections} />
                <div className={s.also}>
                  {ALSO.map((key) => (
                    <div key={key}>
                      <h3>{t(`sections.also.${key}.title`)}</h3>
                      <p>{t(`sections.also.${key}.body`)}</p>
                    </div>
                  ))}
                </div>
              </div>
            </section>

            <div className={`${s.band} k-dark`}>
              <div className={s.wrap}>
                <p>{t('band.text')}</p>
                <a href="#start" className={`${s.btn} ${s.btnGold}`}>
                  {t('cta')}
                </a>
              </div>
            </div>

            <GlowSection id="approval" className={`${s.section} ${s.approve} ${s.glow} ${s.dark} k-dark`} aria-labelledby="approval-title">
              <div className={`${s.wrap} ${s.apGrid}`}>
                <div>
                  <div className={`${s.secHead} ${s.flush}`}>
                    <span className={s.label}>{t('approval.label')}</span>
                    <h2 id="approval-title">{t.rich('approval.title', { em: mark })}</h2>
                    <p className={s.lede}>{t('approval.lede')}</p>
                  </div>
                  <ul className={s.apPoints}>
                    {POINTS.map((key) => (
                      <li key={key}>
                        <b>{t(`approval.points.${key}.title`)}</b>
                        <span>{t(`approval.points.${key}.body`, { days: APPROVAL_LINK_DAYS })}</span>
                      </li>
                    ))}
                  </ul>
                </div>
                <ApprovalDemo brand={brand} />
              </div>
            </GlowSection>

            <section id="messages" className={`${s.section} ${s.msgs}`} aria-labelledby="messages-title">
              <div className={`${s.wrap} ${s.msgsGrid}`}>
                <div className={`${s.secHead} ${s.flush}`}>
                  <span className={s.label}>{t(byHand ? 'byHand.label' : 'messages.label')}</span>
                  <h2 id="messages-title">{t.rich('messages.title', { em: mark })}</h2>
                  <p className={s.lede}>{t(byHand ? 'byHand.lede' : 'messages.lede')}</p>
                </div>
                <figure className={s.chat} aria-labelledby="messages-chat">
                  <figcaption className={s.chatTop}>
                    <span className={s.avatar} aria-hidden="true">
                      {t('messages.initial')}
                    </span>
                    <span>
                      {shop}
                      <small id="messages-chat">{t('messages.chat')}</small>
                    </span>
                  </figcaption>
                  {SAMPLES.map(({ key, marked }) => (
                    <p key={key} className={marked ? `${s.bubble} ${s.bubbleKey}` : s.bubble}>
                      {sample(key)}
                    </p>
                  ))}
                </figure>
              </div>
            </section>

            <section id="rules" className={s.section} aria-labelledby="rules-title">
              <div className={s.wrap}>
                <div className={s.secHead}>
                  <span className={s.label}>{t('rules.label')}</span>
                  <h2 id="rules-title">{t.rich('rules.title', { em: mark })}</h2>
                </div>
                <div className={s.rules}>
                  <div className={`${s.rule} ${s.ruleWide}`}>
                    <h3>{t('rules.vat.title', { percent: VAT_PERCENT })}</h3>
                    <p>{t('rules.vat.body')}</p>
                    <VatDemo percent={VAT_PERCENT} />
                  </div>
                  <div className={`${s.rule} ${s.ruleWide}`}>
                    <h3>{t('rules.search.title')}</h3>
                    <p>{t('rules.search.body')}</p>
                    <SearchDemo />
                  </div>
                  <div className={s.rule}>
                    <span className={s.big} aria-hidden="true">
                      {VALID_DAYS.adult} / {VALID_DAYS.child}
                    </span>
                    <h3>{t('rules.measures.title')}</h3>
                    <p>{t('rules.measures.body', { adult: VALID_DAYS.adult, child: VALID_DAYS.child })}</p>
                  </div>
                  <div className={s.rule}>
                    <span className={s.big} aria-hidden="true">
                      ×{(100 + rush) / 100}
                    </span>
                    <h3>{t('rules.rush.title')}</h3>
                    <p>{t('rules.rush.body', { percent: rush })}</p>
                  </div>
                  <div className={s.rule}>
                    <span className={s.big} aria-hidden="true">
                      +966
                    </span>
                    <h3>{t('rules.saudi.title')}</h3>
                    <p>{t('rules.saudi.body')}</p>
                  </div>
                </div>
              </div>
            </section>

            <section id="faq" className={s.section} aria-labelledby="faq-title">
              <div className={s.wrap}>
                <div className={s.secHead}>
                  <span className={s.label}>{t('faq.label')}</span>
                  <h2 id="faq-title">{t('faq.title')}</h2>
                </div>
                <div className={s.faq}>
                  {questions.map((key, i) => (
                    <details key={key} open={i === 0}>
                      <summary>{t(`faq.items.${key}.q`)}</summary>
                      <p>{t(`faq.items.${key}.a`, { digits: PIN_LENGTH, days: TRIAL_DAYS, google: google ? 'yes' : 'no' })}</p>
                    </details>
                  ))}
                </div>
              </div>
            </section>

            <section className={`${s.statement} ${s.dark} k-dark`} aria-label={brand}>
              <div className={s.wrap}>
                <p>{t.rich('statement', { muted: (chunks) => <span className={s.quiet}>{chunks}</span> })}</p>
              </div>
              <svg className={s.seam} viewBox="0 0 1200 120" preserveAspectRatio="none" aria-hidden="true">
                <path d="M0 60 C 150 10, 250 110, 400 60 S 650 10, 800 60 S 1050 110, 1200 60" pathLength={1} />
                <path className={s.seamGold} d="M0 60 C 150 10, 250 110, 400 60 S 650 10, 800 60 S 1050 110, 1200 60" pathLength={1} />
              </svg>
            </section>

            <section id="start" className={`${s.section} ${s.dark} k-dark`} aria-labelledby="start-title">
              <div className={`${s.wrap} ${s.bookGrid}`}>
                <div className={s.bookMain}>
                  <div className={`${s.secHead} ${s.flush}`}>
                    <span className={s.label}>{t('start.label')}</span>
                    <h2 id="start-title">{t.rich('start.title', { em: mark })}</h2>
                    <p className={s.lede}>{t('start.lede', { google: google ? 'yes' : 'no' })}</p>
                  </div>
                  <div className={`${s.formCard} ${s.paper}`}>
                    <SignUpForm className={s.form} />
                    {google ? (
                      <div className={s.form}>
                        <GoogleChoice />
                      </div>
                    ) : null}
                    <div className={s.stepsBox}>
                      <p id="start-steps" className={s.stepsName}>
                        {t('start.steps.label')}
                      </p>
                      <ol className={s.steps} aria-labelledby="start-steps">
                        {confirms ? <li>{t('start.steps.confirm')}</li> : null}
                        <li>{t('start.steps.shop')}</li>
                        <li>{t('start.steps.setup')}</li>
                        <li>{t('start.steps.team')}</li>
                      </ol>
                    </div>
                  </div>
                  <ContactLine about="start" className={s.ask} />
                </div>
                <aside className={`${s.ticket} ${s.paper}`} aria-label={t('cta')}>
                  <svg className={s.ticketString} viewBox="0 0 120 90" aria-hidden="true">
                    <path d="M60 74 C 20 60, 10 20, 48 6 C 86 -6, 112 30, 60 74" />
                  </svg>
                  <div className={s.ticketTop}>
                    <b className={s.figure}>{TRIAL_DAYS}</b>
                    <span>{t.rich('ticket.days', { br: () => <br /> })}</span>
                  </div>
                  <ul className={s.ticketPoints}>
                    {TICKET.map((key) => (
                      <li key={key}>{t(`ticket.points.${key}`)}</li>
                    ))}
                  </ul>
                  <p className={s.ticketAfter}>{t.rich('ticket.after', { days: TRIAL_DAYS, b: (chunks) => <b>{chunks}</b> })}</p>
                </aside>
              </div>
            </section>
          </main>

          <footer className={s.footer}>
            <div className={s.wrap}>
              <Wordmark label={brand} />
              <span>{t('footer.tagline')}</span>
              <p className={s.footLinks}>
                {/* A plain link: the address says the language, which only a whole page load reads. */}
                <a href={localPath('/knowledge', locale)}>{tr('knowledge.name')}</a>
                <Link href="/privacy">{tr('privacy.link')}</Link>
                <Link href="/sign-in">{ta('signIn.title')}</Link>
                {ask ? <a href={ask}>{tr('contact.us')}</a> : null}
              </p>
            </div>
          </footer>
        </div>
      </DesignProvider>
    </NextIntlClientProvider>
  );
}
