import type { Metadata } from 'next';
import { getLocale, getTranslations } from 'next-intl/server';
import { ActionForm, FormMessage } from '@/components/forms/ActionForm';
import { SelectField, SubmitButton } from '@/components/forms/fields';
import { Bubble } from '@/components/messages/Bubble';
import { placeholderLabels } from '@/components/messages/MessageItem';
import { MessagesNav } from '@/components/messages/MessagesNav';
import { TemplateEditor, type TemplateExample } from '@/components/messages/TemplateEditor';
import { TemplateSwitch } from '@/components/messages/TemplateSwitch';
import { ButtonLink } from '@/components/ui/Button';
import { Card } from '@/components/ui/Card';
import { Note } from '@/components/ui/Note';
import { addDays, riyadhDay } from '@/domain/calendar';
import { isReminderTime, isServiceKey, MARKETING_HOURS, REMINDER_TIMES, SERVICE_HOURS, TEMPLATE_VALUES, type Placeholder, type TemplateKind } from '@/domain/messages';
import { orderNumber } from '@/domain/order';
import { LOCALES, type Locale } from '@/i18n/config';
import { formatDate, formatDay, formatMoney, formatTime } from '@/i18n/format';
import { localName } from '@/i18n/text';
import { smsTexts } from '@/server/i18n';
import { linkUrl } from '@/server/link-tokens';
import { getMessageSetup, type MarketingTemplateView, type MessageSetup, type ServiceTemplateView } from '@/server/messages';
import { requireSection, type Viewer } from '@/server/viewer';
import { deleteOfferAction, saveOfferAction, saveReminderTimeAction, saveServiceTemplateAction, sendOfferAction, toggleTemplateAction } from './actions';

export async function generateMetadata(): Promise<Metadata> {
  return { title: (await getTranslations('setup.tabs'))('messages') };
}

type Search = { edit?: string; offer?: string; send?: string; delete?: string; saved?: string; deleted?: string; stopped?: string; sent?: string; from?: string };
type T = Awaited<ReturnType<typeof getTranslations<'customerMessages'>>>;
type Labels = Record<Locale, Record<Placeholder, string>>;

/** A link that looks like a token, to count how long a message with the customer's link comes out. */
const SAMPLE_TOKEN = 'x'.repeat(43);

/**
 * Setup, customer messages (the prototype's "Customer messages" tab): each service message as the
 * customer reads it, its switch and its words in both languages; the fitting reminder's time; and
 * the shop's offers, which go only to customers who agreed to them. With no provider connected the
 * shop sends each message itself (decision 342): the texts say so, and there are no offers.
 */
export default async function MessagesPage({ searchParams }: { searchParams: Promise<Search> }) {
  const viewer = await requireSection('settings');
  const [t, locale, setup, search] = await Promise.all([getTranslations('customerMessages'), getLocale(), getMessageSetup(viewer), searchParams]);
  const labels = await placeholderLabels();
  const ctx: Ctx = { t, locale: locale as Locale, setup, viewer, labels, search };

  return (
    <>
      <MessagesNav current="templates" failed={setup.failed} byHand={setup.byHand} />

      <section aria-labelledby="service-title" className="flex flex-col gap-3">
        <div>
          <h2 id="service-title" className="m-0 text-lg font-semibold">
            {t('service.title')}
          </h2>
          <p className="m-0 mt-0.5 text-muted">{t(setup.byHand ? 'byHand.service.lead' : 'service.lead')}</p>
        </div>
        <div className="grid items-start gap-4 wide:grid-cols-2">
          {setup.service.map((tpl) => (
            <ServiceCard key={tpl.key} tpl={tpl} ctx={ctx} />
          ))}
        </div>
      </section>

      {setup.byHand ? null : <Offers ctx={ctx} />}
    </>
  );
}

/** The shop's offers: written here, and sent to the customers who agreed to them. */
function Offers({ ctx }: { ctx: Ctx }) {
  const { t, locale, setup, search } = ctx;
  const editingOffer = search.offer === 'new';
  return (
    <section id="offers" aria-labelledby="offers-title" className="flex scroll-mt-4 flex-col gap-3">
      <div className="flex flex-wrap items-end justify-between gap-3">
        <div className="min-w-0 flex-1">
          <h2 id="offers-title" className="m-0 text-lg font-semibold">
            {t('offers.title')}
          </h2>
          <p className="m-0 mt-0.5 text-muted">
            {t('offers.lead', { count: setup.audience, from: formatTime(MARKETING_HOURS.from, locale), until: formatTime(MARKETING_HOURS.until, locale) })}
          </p>
        </div>
        {editingOffer ? null : (
          <ButtonLink href="/settings/messages?offer=new#new-offer" variant="primary" size="sm">
            {t('offers.new')}
          </ButtonLink>
        )}
      </div>
      {search.deleted === 'offer' ? (
        <Note tone="good" icon="check">
          {Number(search.stopped) > 0 ? t('offers.deletedWaiting', { count: Number(search.stopped) }) : t('offers.deleted')}
        </Note>
      ) : null}
      {editingOffer ? (
        <Card id="new-offer" title={t('offers.new')} titleId="new-offer-title" className="scroll-mt-4">
          <TemplateEditor
            action={saveOfferAction.bind(null, null)}
            names={{ nameAr: '', nameEn: null }}
            bodies={{ ar: '', en: '' }}
            placeholders={[]}
            examples={examples(ctx, 'marketing')}
            cancelHref="/settings/messages#offers"
            canReset={false}
            countParts
          />
        </Card>
      ) : null}
      {setup.marketing.length ? (
        <div className="grid items-start gap-4 wide:grid-cols-2">
          {setup.marketing.map((offer) => (
            <OfferCard key={offer.id} offer={offer} ctx={ctx} />
          ))}
        </div>
      ) : editingOffer ? null : (
        <p className="m-0 rounded-card border border-line bg-surface p-4 text-muted">{t('offers.none')}</p>
      )}
    </section>
  );
}

interface Ctx {
  t: T;
  locale: Locale;
  setup: MessageSetup;
  viewer: Viewer;
  labels: Labels;
  search: Search;
}

/** The shop's name as a message in that language starts with it. */
const shopName = (viewer: Viewer, lang: Locale) => (lang === 'en' ? (viewer.shopNameEn ?? viewer.shopNameAr) : viewer.shopNameAr).trim();

/** Values like those a message will carry, so the editor can say how long it comes out. */
function examples({ viewer, setup }: Ctx, kind: TemplateKind): Record<Locale, TemplateExample> {
  const one = (lang: Locale): TemplateExample => ({
    prefix: `${shopName(viewer, lang)}: `,
    suffix: kind === 'marketing' ? `\n${smsTexts(lang)('optOut', { link: linkUrl('optOut', SAMPLE_TOKEN) })}` : '',
    values: {
      no: orderNumber(1234),
      date: formatDay(addDays(riyadhDay(new Date()), 7), lang),
      time: formatTime(setup.reminderTime, lang),
      branch: setup.exampleBranch ? localName(lang, setup.exampleBranch.nameAr, setup.exampleBranch.nameEn) : shopName(viewer, lang),
      code: '4821',
      balance: formatMoney(25_000, lang),
      link: linkUrl('order', SAMPLE_TOKEN),
    },
  });
  return { ar: one('ar'), en: one('en') };
}

/** Both languages' bubbles, the screen's language first. An offer ends with its line to stop offers. */
async function Bubbles({ ctx, bodies, offer }: { ctx: Ctx; bodies: Record<Locale, string>; offer?: boolean }) {
  const order: Locale[] = ctx.locale === 'en' ? ['en', 'ar'] : ['ar', 'en'];
  const stopLabels = Object.fromEntries(
    await Promise.all(LOCALES.map(async (lang) => [lang, (await getTranslations({ locale: lang, namespace: 'customerMessages' }))('stopLink')])),
  ) as Record<Locale, string>;
  return (
    <div className="flex flex-col gap-3">
      {order.map((lang) => (
        <div key={lang} className="flex flex-col gap-1">
          <span className="text-xs font-semibold text-muted">{ctx.t(`languages.${lang}`)}</span>
          <Bubble
            body={bodies[lang]}
            lang={lang}
            labels={ctx.labels[lang]}
            shop={shopName(ctx.viewer, lang)}
            footer={offer ? { text: smsTexts(lang)('optOut', { link: '{link}' }), link: stopLabels[lang] } : undefined}
          />
        </div>
      ))}
    </div>
  );
}

function ServiceCard({ tpl, ctx }: { tpl: ServiceTemplateView; ctx: Ctx }) {
  const { t, locale, search, setup } = ctx;
  const name = localName(locale, tpl.nameAr, tpl.nameEn);
  const editing = isServiceKey(search.edit) && search.edit === tpl.key;
  const values = TEMPLATE_VALUES[tpl.key];
  return (
    <Card id={`tpl-${tpl.key}`} title={name} titleId={`tpl-${tpl.key}-title`} className="scroll-mt-4">
      <p className="m-0 text-muted">
        {setup.byHand ? t(`byHand.when.${tpl.key}`) : t(`when.${tpl.key}`, { from: formatTime(SERVICE_HOURS.from, locale), until: formatTime(SERVICE_HOURS.until, locale) })}
      </p>
      {search.saved === tpl.key ? (
        <Note tone="good" icon="check">
          {t('saved')}
        </Note>
      ) : null}
      {editing ? (
        <TemplateEditor
          action={saveServiceTemplateAction.bind(null, tpl.key)}
          bodies={{ ar: tpl.bodyAr, en: tpl.bodyEn }}
          placeholders={values.allowed.map((p) => ({ name: p, label: ctx.labels[locale][p], required: values.required.includes(p) }))}
          examples={examples(ctx, tpl.key)}
          cancelHref={`/settings/messages#tpl-${tpl.key}`}
          canReset
          countParts={!setup.byHand}
        />
      ) : (
        <Bubbles ctx={ctx} bodies={{ ar: tpl.bodyAr, en: tpl.bodyEn }} />
      )}
      {tpl.key === 'fitting_reminder' && !editing ? (
        <ActionForm action={saveReminderTimeAction} className="flex flex-wrap items-end gap-2">
          <SelectField
            name="reminderTime"
            label={t('reminder.label')}
            options={REMINDER_TIMES.map((time) => ({ value: time, label: formatTime(time, locale) }))}
            defaultValue={isReminderTime(setup.reminderTime) ? setup.reminderTime : undefined}
          />
          <SubmitButton variant="secondary">{t('reminder.save')}</SubmitButton>
          <div className="basis-full">
            <FormMessage />
          </div>
        </ActionForm>
      ) : null}
      <div className="flex flex-wrap items-center justify-between gap-2 border-t border-line pt-3">
        {editing ? (
          <span />
        ) : (
          <ButtonLink href={`/settings/messages?edit=${tpl.key}#tpl-${tpl.key}`} size="sm" aria-describedby={`tpl-${tpl.key}-title`}>
            {t('edit')}
          </ButtonLink>
        )}
        <div className="flex items-center gap-2">
          <span className="text-[12.5px] text-muted">{t('hints.service')}</span>
          <TemplateSwitch
            action={toggleTemplateAction.bind(null, tpl.key, !tpl.enabled)}
            on={tpl.enabled}
            label={t(setup.byHand ? 'byHand.switchLabel' : 'switchLabel', { name })}
            stateText={tpl.enabled ? t('on') : t('off')}
          />
        </div>
      </div>
    </Card>
  );
}

function OfferCard({ offer, ctx }: { offer: MarketingTemplateView; ctx: Ctx }) {
  const { t, locale, search, setup } = ctx;
  const name = localName(locale, offer.nameAr, offer.nameEn);
  const editing = search.offer === offer.id;
  const confirmSend = search.send === offer.id;
  const confirmDelete = search.delete === offer.id;
  const anchor = `offer-${offer.id}`;
  const sent = Number(search.sent);
  const justSent = Number.isInteger(sent) && sent > 0 && !editing && !confirmSend && !confirmDelete && search.sent !== undefined;
  return (
    <Card id={anchor} title={name} titleId={`${anchor}-title`} className="scroll-mt-4">
      <p className="m-0 text-muted">
        {offer.lastSent ? t('offers.lastSent', { date: formatDate(offer.lastSent.at, locale), count: offer.lastSent.count }) : t('offers.notSent')}
      </p>
      {search.saved === 'offer' && !editing ? (
        <Note tone="good" icon="check">
          {t('saved')}
        </Note>
      ) : null}
      {justSent ? (
        <Note tone="good" icon="send">
          {search.from && /^\d{2}:\d{2}$/.test(search.from)
            ? t('offers.sentLater', { count: sent, time: formatTime(search.from, locale) })
            : t('offers.sentNow', { count: sent })}
        </Note>
      ) : null}
      {editing ? (
        <TemplateEditor
          action={saveOfferAction.bind(null, offer.id)}
          names={{ nameAr: offer.nameAr, nameEn: offer.nameEn }}
          bodies={{ ar: offer.bodyAr, en: offer.bodyEn }}
          placeholders={[]}
          examples={examples(ctx, 'marketing')}
          cancelHref={`/settings/messages#${anchor}`}
          canReset={false}
          countParts
        />
      ) : (
        <Bubbles ctx={ctx} bodies={{ ar: offer.bodyAr, en: offer.bodyEn }} offer />
      )}
      {confirmSend ? (
        <ActionForm action={sendOfferAction.bind(null, offer.id)} className="flex flex-col gap-3 rounded-[10px] bg-surface-2 p-3">
          <p className="m-0 font-semibold">{t('offers.confirmSend', { name, count: setup.audience })}</p>
          <p className="m-0 text-[12.5px] text-muted">
            {t('offers.confirmSendHint', { from: formatTime(MARKETING_HOURS.from, locale), until: formatTime(MARKETING_HOURS.until, locale) })}
          </p>
          <FormMessage />
          <div className="flex flex-wrap gap-2">
            <SubmitButton>{t('offers.sendNow')}</SubmitButton>
            <ButtonLink href={`/settings/messages#${anchor}`}>{t('editor.cancel')}</ButtonLink>
          </div>
        </ActionForm>
      ) : null}
      {confirmDelete ? (
        <ActionForm action={deleteOfferAction.bind(null, offer.id)} className="flex flex-col gap-3 rounded-[10px] bg-surface-2 p-3">
          <p className="m-0 font-semibold">{t('offers.confirmDelete', { name })}</p>
          {offer.waiting ? <p className="m-0">{t('offers.confirmDeleteWaiting', { count: offer.waiting })}</p> : null}
          <FormMessage />
          <div className="flex flex-wrap gap-2">
            <SubmitButton variant="danger">{t('offers.deleteNow')}</SubmitButton>
            <ButtonLink href={`/settings/messages#${anchor}`}>{t('editor.cancel')}</ButtonLink>
          </div>
        </ActionForm>
      ) : null}
      <div className="flex flex-wrap items-center justify-between gap-2 border-t border-line pt-3">
        {editing || confirmSend || confirmDelete ? (
          <span />
        ) : (
          <div className="flex flex-wrap gap-2">
            {setup.audience > 0 ? (
              <ButtonLink href={`/settings/messages?send=${offer.id}#${anchor}`} variant="primary" size="sm">
                {t('offers.send', { count: setup.audience })}
              </ButtonLink>
            ) : null}
            <ButtonLink href={`/settings/messages?offer=${offer.id}#${anchor}`} size="sm" aria-describedby={`${anchor}-title`}>
              {t('edit')}
            </ButtonLink>
            <ButtonLink href={`/settings/messages?delete=${offer.id}#${anchor}`} variant="danger" size="sm" aria-describedby={`${anchor}-title`}>
              {t('offers.delete')}
            </ButtonLink>
          </div>
        )}
        <span className="text-[12.5px] text-muted">{t('hints.marketing')}</span>
      </div>
    </Card>
  );
}
