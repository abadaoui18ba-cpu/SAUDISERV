import type { ReactNode } from 'react';
import { offerSwitchAction } from '@/app/(shop)/marketing/actions';
import { Stamps } from '@/components/customers/ReachCard';
import { ActionForm, FormMessage } from '@/components/forms/ActionForm';
import { SubmitButton } from '@/components/forms/fields';
import { ButtonLink } from '@/components/ui/Button';
import { Card, DefinitionList } from '@/components/ui/Card';
import { Chip } from '@/components/ui/Chip';
import { formatDay, formatMoney } from '@/i18n/format';
import type { OfferRow, OffersView } from '@/server/modules/reach/offers';
import { nameOf, ruleOf, type TabProps } from './text';

const STARTS = ['every', 'family', 'until', 'back'] as const;

/** The shop's offers, which an order takes by itself when it is due one, and its loyalty card (decisions 476 and 477). */
export function OffersTab({ view, locale, t }: TabProps & { view: OffersView }) {
  const { card } = view, at = { locale, t };
  return (
    <div className="grid items-start gap-4 wide:grid-cols-[minmax(0,3fr)_minmax(0,2fr)]">
      <Card title={t('offers.title')} titleId="offers" actions={view.offers.length ? <ButtonLink href="/marketing/offers/new" size="sm" variant="primary">{t('offers.add')}</ButtonLink> : null}>
        <p className="m-0 max-w-[70ch] text-muted">{t('offers.how')}</p>
        {view.offers.length ? (
          <ul className="m-0 flex list-none flex-col p-0" aria-labelledby="offers">
            {view.offers.map((o) => (
              <li key={o.id} className="flex flex-wrap items-start justify-between gap-3 border-b border-line py-3 last:border-b-0">
                <span className="flex min-w-0 flex-[1_1_260px] flex-col gap-1">
                  <span className="flex flex-wrap items-center gap-2"><b><bdi>{nameOf(o, locale)}</bdi></b><OfferChip offer={o} t={t} /></span>
                  <span className="text-muted">{ruleOf(o, at)}</span>
                  <small className="text-[12.5px] text-muted">{o.orders ? t('offers.used', { count: o.orders, amount: formatMoney(o.amount, locale) }) : t('offers.unused')}</small>
                </span>
                <Actions offer={o} {...at} />
              </li>
            ))}
          </ul>
        ) : (
          <ul className="m-0 grid list-none gap-2 p-0 wide:grid-cols-2">
            {STARTS.map((kind) => (
              <li key={kind} className="flex flex-col gap-2 rounded-[10px] border border-line p-3">
                <b>{t(`offers.kinds.${kind}.name`)}</b>
                <span className="flex-1 text-[13px] text-muted">{t(`offers.kinds.${kind}.what`)}</span>
                <ButtonLink href={`/marketing/offers/new?kind=${kind}`} size="sm" className="self-start" aria-label={t('offers.startOf', { name: t(`offers.kinds.${kind}.name`) })}>{t('offers.start')}</ButtonLink>
              </li>
            ))}
          </ul>
        )}
      </Card>
      <Card title={t('card.title')} titleId="card">
        {card ? (
          <>
            <span className="flex flex-wrap items-center gap-2"><b><bdi>{nameOf(card, locale)}</bdi></b><OfferChip offer={card} t={t} /></span>
            <Stamps filled={Math.ceil((card.every ?? 2) / 2)} every={card.every ?? 2} />
            <p className="m-0">{ruleOf(card, at)}</p>
            <DefinitionList
              items={[
                { key: 'since', term: t('card.since'), value: formatDay(card.since, locale, true) },
                { key: 'members', term: t('card.members'), value: String(view.members) },
                { key: 'waiting', term: t('card.waiting'), value: String(view.waiting) },
                { key: 'given', term: t('card.given'), value: card.orders ? t('offers.used', { count: card.orders, amount: formatMoney(card.amount, locale) }) : '0' },
              ]}
            />
            <Actions offer={card} {...at} />
            {card.over ? (
              <>
                <p className="m-0 text-[12.5px] text-muted">{t('card.ended')}</p>
                <ButtonLink href="/marketing/offers/new?kind=card" size="sm" className="self-start">{t('card.again')}</ButtonLink>
              </>
            ) : (
              <p className="m-0 text-[12.5px] text-muted">{t('card.where')}</p>
            )}
          </>
        ) : (
          <>
            <Stamps filled={3} every={6} />
            <p className="m-0 text-muted">{t('card.none')}</p>
            <ButtonLink href="/marketing/offers/new?kind=card" variant="primary" size="sm" className="self-start">{t('card.start')}</ButtonLink>
          </>
        )}
      </Card>
    </div>
  );
}

function OfferChip({ offer, t }: { offer: OfferRow; t: TabProps['t'] }): ReactNode {
  return offer.over ? <Chip tone="idle">{t('offers.over')}</Chip> : offer.active ? <Chip tone="good">{t('offers.on')}</Chip> : <Chip tone="idle">{t('offers.off')}</Chip>;
}

function Actions({ offer: o, locale, t }: TabProps & { offer: OfferRow }) {
  const name = nameOf(o, locale);
  return (
    <span className="flex flex-wrap items-center gap-2">
      <ButtonLink href={`/marketing/offers/${o.id}/edit`} size="sm" prefetch={false} aria-label={t('offers.changeOf', { name })}>{t('offers.change')}</ButtonLink>
      {o.over ? null : (
        <ActionForm action={offerSwitchAction.bind(null, o.id, !o.active)}>
          <SubmitButton variant="secondary" size="sm" label={t(o.active ? 'offers.switchOffOf' : 'offers.switchOnOf', { name })}>{t(o.active ? 'offers.switchOff' : 'offers.switchOn')}</SubmitButton>
          <FormMessage />
        </ActionForm>
      )}
    </span>
  );
}
