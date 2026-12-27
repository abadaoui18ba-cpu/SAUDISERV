import { getLocale, getTranslations } from 'next-intl/server';
import Link from 'next/link';
import type { ReactNode } from 'react';
import { buttonClass } from '@/components/ui/Button';
import { Chip } from '@/components/ui/Chip';
import { Icon } from '@/components/ui/Icon';
import { WhatsAppMark } from '@/components/ui/WhatsAppMark';
import type { ModuleName } from '@/domain/modules';
import { EXTRA_ITEMS, itemsOver, leftOut, shopPrice, startingPack, type Pack, type PackCounts } from '@/domain/packs';
import { ibanGroups } from '@/domain/iban';
import { whatsappUrl } from '@/domain/phone';
import { PERIODS, type SubscriptionSettings } from '@/domain/subscription';
import { formatMoney } from '@/i18n/format';
import { localName } from '@/i18n/text';
import { CopyText } from './CopyText';
import { coverLines, sectionNames } from './packText';

/** Where a shop sends its receipt and its questions (src/server/subscription.ts contactOf). */
export interface Contact {
  email: string | null;
  whatsapp: string | null;
}

/** A mail to Khayt's team with its subject (and words) written: spaces stay spaces in every mail app. */
export function mailTo(email: string, subject: string, body?: string): string {
  return `mailto:${email}?subject=${encodeURIComponent(subject)}${body ? `&body=${encodeURIComponent(body)}` : ''}`;
}

/** A WhatsApp chat with Khayt's team, its first message written. */
export function whatsappTo(mobile: string, text?: string): string | null {
  const url = whatsappUrl(mobile);
  return url && text ? `${url}?text=${encodeURIComponent(text)}` : url;
}

/** "Contact us": by email when the console or SUPPORT_EMAIL gives an address, else on WhatsApp; null with neither. */
export function contactLink(contact: Contact, subject: string): string | null {
  if (contact.email) return mailTo(contact.email, subject);
  return contact.whatsapp ? whatsappTo(contact.whatsapp) : null;
}

/**
 * How a shop subscribes (decisions 295, 296 and 318): the plan, chosen among those Khayt shows, with
 * its prices for this shop; the amount and Khayt's bank account; and where to send the receipt, as
 * Khayt's admins typed them in the console, in three steps along a stitched thread. What they
 * haven't typed isn't made up: the shop is asked to write instead, when there is an address or a
 * number to write to, and told that it isn't there yet when there is none (decision 364).
 */
export async function HowToSubscribe({
  shop,
  settings,
  contact,
  open,
  packs,
  counts,
  using,
  current,
  wanted,
}: {
  shop: string;
  settings: SubscriptionSettings;
  contact: Contact;
  open: boolean;
  /** The plans the shop may choose: those shown, and its own while it is given */
  packs: Pack[];
  counts: PackCounts;
  /** The sections it has switched on */
  using: ModuleName[];
  /** The shop's plan */
  current: string | null;
  /** The plan the owner chose on this page (?plan=) */
  wanted: string | null;
}) {
  const [t, tp, name, locale] = await Promise.all([getTranslations('subscription.how'), getTranslations('packs'), getTranslations('activity.modules'), getLocale()]);
  const chosen = startingPack(packs, counts, wanted, current, using);
  const priced = chosen ? shopPrice(chosen, counts) : null;
  const plan = chosen ? localName(locale, chosen.nameAr, chosen.nameEn) : null;
  const amounts = priced
    ? PERIODS.flatMap((period) => {
        const price = priced[period];
        return price === null ? [] : [{ period, price }];
      })
    : [];
  const message = plan ? t('messagePlan', { shop, plan }) : t('message', { shop });
  const whatsapp = contact.whatsapp ? whatsappTo(contact.whatsapp, message) : null;
  const ask = contactLink(contact, t('questionsSubject', { shop }));
  const list = (items: string[]) => new Intl.ListFormat(locale, { type: 'conjunction' }).format(items);
  const reachable = contact.email !== null || contact.whatsapp !== null;

  if (packs.length === 0 && !settings.iban && !reachable) {
    return (
      <section id="how" aria-labelledby="how-title" className="flex scroll-mt-4 flex-col gap-2">
        <h2 id="how-title" className="m-0 font-display text-[1.35rem] leading-tight font-extrabold">
          {t('title')}
        </h2>
        <p className="m-0">{t('notYet')}</p>
      </section>
    );
  }

  return (
    <section id="how" aria-labelledby="how-title" className="flex scroll-mt-4 flex-col gap-5">
      <div className="flex flex-col gap-1">
        <h2 id="how-title" className="m-0 font-display text-[1.35rem] leading-tight font-extrabold">
          {t('title')}
        </h2>
        <p className="m-0 text-muted">{t('lead')}</p>
      </div>
      <ol className="m-0 flex list-none flex-col gap-6 p-0">
        <Step n={1} title={t('plans')}>
          {packs.length > 0 ? (
            <>
              <p className="m-0 text-[13.5px] text-muted">{t('plansLead')}</p>
              <ul className="m-0 flex list-none flex-col gap-2 p-0">
                {packs.map((pack) => {
                  const price = shopPrice(pack, counts);
                  const over = itemsOver(price.limits, counts);
                  const extra = EXTRA_ITEMS.filter((item) => price.extras[item] > 0);
                  const lost = leftOut(pack, using);
                  const line = locale === 'en' ? (pack.lineEn ?? pack.lineAr) : (pack.lineAr ?? pack.lineEn);
                  const isChosen = pack.id === chosen?.id;
                  const body = (
                    <>
                      <span
                        aria-hidden="true"
                        className={`mt-1 grid size-[18px] flex-none place-items-center rounded-full border-2 ${isChosen ? 'border-ink' : 'border-line'} ${over.length ? 'opacity-40' : ''}`}
                      >
                        {isChosen ? <span className="size-2 rounded-full bg-ink" /> : null}
                      </span>
                      <span className="flex min-w-0 flex-1 flex-col gap-1">
                        <span className="flex flex-wrap items-baseline justify-between gap-x-3 gap-y-0.5">
                          <span className="flex flex-wrap items-center gap-1.5">
                            <bdi className="text-[16px] font-bold">{localName(locale, pack.nameAr, pack.nameEn)}</bdi>
                            {pack.id === current ? <Chip tone="good">{t('yours')}</Chip> : null}
                            {isChosen ? <span className="sr-only">{t('chosen')}</span> : null}
                          </span>
                          <span className="flex flex-col items-end text-end max-[359px]:items-start max-[359px]:text-start">
                            {price.month === null && price.year === null ? (
                              <span className="text-[14px] font-semibold text-muted">{tp('onRequest')}</span>
                            ) : (
                              PERIODS.map((period) =>
                                price[period] === null ? null : (
                                  <span key={period} className={period === 'month' || price.month === null ? 'text-[15px] font-bold whitespace-nowrap' : 'text-[13px] whitespace-nowrap text-muted'}>
                                    {tp(period, { price: formatMoney(price[period], locale) })}
                                  </span>
                                ),
                              )
                            )}
                          </span>
                        </span>
                        {line ? <span className="text-[13.5px] text-muted">{line}</span> : null}
                        <span className="text-[13px] text-muted">{coverLines(tp, pack, locale).join(' · ')}</span>
                        {pack.modules.length ? <span className="text-[13px] text-muted">{tp('withSections', { names: sectionNames(name, pack.modules, locale) })}</span> : null}
                        {extra.length && !over.length && (price.month !== null || price.year !== null) ? (
                          <span className="text-[13px] font-semibold">{t('forShop', { items: list(extra.map((item) => tp(`count.${item}`, { count: counts[item] }))) })}</span>
                        ) : null}
                        {lost.length && !over.length ? (
                          <span className="text-[13px] font-semibold">{t('leavesOut', { names: sectionNames(name, lost, locale) })}</span>
                        ) : null}
                        {over.length ? (
                          <span className="text-[13px] font-semibold text-bad">{t('fitsNot', { items: list(over.map((item) => tp(`count.${item}`, { count: counts[item] }))) })}</span>
                        ) : null}
                      </span>
                    </>
                  );
                  const box = `flex items-start gap-3 rounded-xl border px-4 py-3 max-wide:px-3 ${isChosen ? 'border-ink bg-surface shadow-[0_0_0_1px_var(--ink)]' : 'border-line bg-bg'}`;
                  return (
                    <li key={pack.id}>
                      {over.length ? (
                        <div className={`${box} text-muted`}>{body}</div>
                      ) : (
                        <Link
                          href={{ query: { plan: pack.id } }}
                          scroll={false}
                          replace
                          prefetch={false}
                          className={`${box} text-ink no-underline transition-colors hover:border-ink focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-ink`}
                        >
                          {body}
                        </Link>
                      )}
                    </li>
                  );
                })}
              </ul>
            </>
          ) : (
            <p className="m-0">{t(reachable ? 'noPrice' : 'noPriceYet')}</p>
          )}
        </Step>
        <Step n={2} title={t('amount')}>
          {amounts.length > 0 ? (
            <div className="grid grid-cols-2 gap-2.5 max-[340px]:grid-cols-1">
              {amounts.map(({ period, price }) => (
                <div key={period} className="flex flex-col gap-0.5 rounded-xl border border-line bg-bg px-4 py-3 max-wide:px-3">
                  <span className="text-[13.5px] font-semibold text-muted">{t(period)}</span>
                  <b className="font-display text-[26px] leading-tight font-extrabold whitespace-nowrap [font-variant-numeric:tabular-nums] max-wide:text-[23px]">{formatMoney(price, locale)}</b>
                  <span className="text-[12.5px] text-muted">{t('vat')}</span>
                  {period === 'year' && priced?.saving ? (
                    <span className="mt-1.5 self-start">
                      <Chip tone="good">{t('save', { amount: formatMoney(priced.saving, locale) })}</Chip>
                    </span>
                  ) : null}
                </div>
              ))}
            </div>
          ) : chosen && plan ? (
            <AskPrice shop={shop} plan={plan} contact={contact} />
          ) : packs.length > 0 ? (
            <p className="m-0">{t(reachable ? 'noPrice' : 'noPriceYet')}</p>
          ) : null}
          {settings.iban ? (
            <>
              <h4 className="m-0 mt-1 text-[14px] font-semibold text-muted">{t('account')}</h4>
              <dl className="m-0 grid grid-cols-[repeat(auto-fit,minmax(11rem,1fr))] gap-x-4 gap-y-3 text-[15px]">
                {settings.bankName ? <Fact label={t('bank')}>{settings.bankName}</Fact> : null}
                {settings.accountName ? <Fact label={t('holder')}>{settings.accountName}</Fact> : null}
                <Fact label={t('iban')} wide>
                  <span className="mt-1 flex flex-wrap items-center justify-between gap-2 rounded-xl border border-line bg-bg py-2 ps-4 pe-2 max-wide:ps-3">
                    <span id="iban" dir="ltr" className="text-[15.5px] font-bold tracking-[.02em] whitespace-nowrap [font-variant-numeric:tabular-nums] max-[359px]:text-[13.5px]">
                      {ibanGroups(settings.iban)}
                    </span>
                    <CopyText value={settings.iban} label={t('copy')} copied={t('copied')} describedBy="iban" />
                  </span>
                </Fact>
              </dl>
            </>
          ) : (
            <p className="m-0">{t(reachable ? 'noBank' : 'noBankYet')}</p>
          )}
        </Step>
        <Step n={3} title={t('receipt')} last>
          <p className="m-0 text-muted">{t('receiptLead')}</p>
          {contact.email || whatsapp ? (
            <div className="flex flex-wrap gap-2">
              {contact.email ? (
                <a href={mailTo(contact.email, t('subject', { shop }), message)} className={buttonClass('secondary')}>
                  <Icon name="mail" size={16} />
                  {t('email')}
                </a>
              ) : null}
              {whatsapp ? (
                <a href={whatsapp} target="_blank" rel="noopener noreferrer" className={buttonClass('secondary')}>
                  <WhatsAppMark size={18} />
                  {t('whatsapp')}
                </a>
              ) : null}
            </div>
          ) : (
            <p className="m-0">{t('noContact')}</p>
          )}
        </Step>
      </ol>
      <div className="flex flex-col gap-2.5 border-t border-line pt-4">
        <p className="m-0 flex items-start gap-2 rounded-[10px] bg-good-bg px-3 py-2.5 text-[14.5px] text-ink">
          <Icon name="check" size={18} className="mt-0.5 flex-none text-good" />
          {t('after')}
        </p>
        {open ? <p className="m-0 text-[13.5px] text-muted">{t('early')}</p> : null}
        {/* A locked shop's red box already has "Contact us". */}
        {open && ask ? (
          <a href={ask} className="self-start text-[14px] font-semibold text-ink underline underline-offset-4 hover:no-underline">
            {t('questions')}
          </a>
        ) : null}
      </div>
    </section>
  );
}

/** A plan whose price is on request: the shop asks Khayt's team for it, by email or on WhatsApp. */
async function AskPrice({ shop, plan, contact }: { shop: string; plan: string; contact: Contact }) {
  const t = await getTranslations('subscription.how');
  const words = t('askMessage', { shop, plan });
  const whatsapp = contact.whatsapp ? whatsappTo(contact.whatsapp, words) : null;
  return (
    <div className="flex flex-col gap-2 rounded-xl border border-line bg-bg px-4 py-3 max-wide:px-3">
      <p className="m-0 font-semibold">{t(contact.email || whatsapp ? 'askFirst' : 'askFirstOnly')}</p>
      {contact.email || whatsapp ? (
        <div className="flex flex-wrap gap-2">
          {contact.email ? (
            <a href={mailTo(contact.email, t('askSubject', { shop, plan }), words)} className={buttonClass('secondary')}>
              <Icon name="mail" size={16} />
              {t('askPrice')}
            </a>
          ) : null}
          {whatsapp ? (
            <a href={whatsapp} target="_blank" rel="noopener noreferrer" className={buttonClass('secondary')}>
              <WhatsAppMark size={18} />
              {t('whatsapp')}
            </a>
          ) : null}
        </div>
      ) : null}
    </div>
  );
}

/**
 * One step: its number beside its title. On a wide screen what it says sits under the title, and a
 * stitched thread runs from the number down to the next; on a phone it takes the whole width.
 */
function Step({ n, title, last = false, children }: { n: number; title: string; last?: boolean; children: ReactNode }) {
  return (
    <li
      className={`relative flex flex-col gap-2.5 ${last ? '' : 'wide:before:absolute wide:before:start-[13px] wide:before:top-9 wide:before:-bottom-5 wide:before:w-0.5 wide:before:bg-(image:--stitch-v)'}`}
    >
      <div className="flex items-center gap-3.5">
        <span aria-hidden="true" className="grid size-7 flex-none place-items-center rounded-full bg-ink text-[13px] font-bold text-bg">
          {n}
        </span>
        <h3 className="m-0 text-[16px] font-semibold">{title}</h3>
      </div>
      <div className="flex min-w-0 flex-col gap-2.5 wide:ps-[42px]">{children}</div>
    </li>
  );
}

function Fact({ label, wide = false, children }: { label: string; wide?: boolean; children: ReactNode }) {
  return (
    <div className={`flex min-w-0 flex-col ${wide ? 'col-span-full' : ''}`}>
      <dt className="text-[12.5px] text-muted">{label}</dt>
      <dd className="m-0 font-semibold">{children}</dd>
    </div>
  );
}
