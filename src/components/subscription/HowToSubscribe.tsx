import { getLocale, getTranslations } from 'next-intl/server';
import type { ReactNode } from 'react';
import { buttonClass } from '@/components/ui/Button';
import { Chip } from '@/components/ui/Chip';
import { Icon } from '@/components/ui/Icon';
import { ibanGroups, PERIODS, periodPrice, whatsappUrl, yearSaving, type SubscriptionSettings } from '@/domain/subscription';
import { formatMoney } from '@/i18n/format';
import { CopyText } from './CopyText';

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
 * How a shop subscribes (decisions 295 and 296): the price, Khayt's bank account, and where to send
 * the receipt, as Khayt's admins typed them in the console, in three steps along a stitched thread.
 * What they haven't typed isn't made up: the shop is asked to write instead.
 */
export async function HowToSubscribe({ shop, settings, contact, open }: { shop: string; settings: SubscriptionSettings; contact: Contact; open: boolean }) {
  const [t, locale] = await Promise.all([getTranslations('subscription.how'), getLocale()]);
  const prices = PERIODS.flatMap((period) => {
    const price = periodPrice(settings, period);
    return price === null ? [] : [{ period, price }];
  });
  const saving = yearSaving(settings);
  const message = t('message', { shop });
  const whatsapp = contact.whatsapp ? whatsappTo(contact.whatsapp, message) : null;
  const ask = contactLink(contact, t('questionsSubject', { shop }));

  return (
    <section id="how" aria-labelledby="how-title" className="flex scroll-mt-4 flex-col gap-5">
      <div className="flex flex-col gap-1">
        <h2 id="how-title" className="m-0 font-display text-[1.35rem] leading-tight font-extrabold">
          {t('title')}
        </h2>
        <p className="m-0 text-muted">{t('lead')}</p>
      </div>
      <ol className="m-0 flex list-none flex-col gap-6 p-0">
        <Step n={1} title={t('prices')}>
          {prices.length > 0 ? (
            <div className="grid grid-cols-2 gap-2.5 max-[340px]:grid-cols-1">
              {prices.map(({ period, price }) => (
                <div key={period} className="flex flex-col gap-0.5 rounded-xl border border-line bg-bg px-4 py-3 max-wide:px-3">
                  <span className="text-[13.5px] font-semibold text-muted">{t(period)}</span>
                  <b className="font-display text-[26px] leading-tight font-extrabold whitespace-nowrap [font-variant-numeric:tabular-nums] max-wide:text-[23px]">{formatMoney(price, locale)}</b>
                  <span className="text-[12.5px] text-muted">{t('vat')}</span>
                  {period === 'year' && saving ? (
                    <span className="mt-1.5 self-start">
                      <Chip tone="good">{t('save', { amount: formatMoney(saving, locale) })}</Chip>
                    </span>
                  ) : null}
                </div>
              ))}
            </div>
          ) : (
            <p className="m-0">{t('noPrice')}</p>
          )}
        </Step>
        <Step n={2} title={t('account')}>
          {settings.iban ? (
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
          ) : (
            <p className="m-0">{t('noBank')}</p>
          )}
        </Step>
        <Step n={3} title={t('receipt')} last>
          <p className="m-0 text-muted">{t('receiptLead')}</p>
          {contact.email || whatsapp ? (
            <div className="flex flex-wrap gap-2">
              {contact.email ? (
                <a href={mailTo(contact.email, t('subject', { shop }), message)} className={buttonClass('secondary')}>
                  <Icon name="send" size={16} />
                  {t('email')}
                </a>
              ) : null}
              {whatsapp ? (
                <a href={whatsapp} target="_blank" rel="noopener noreferrer" className={buttonClass('secondary')}>
                  <Icon name="mobile" size={16} />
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
