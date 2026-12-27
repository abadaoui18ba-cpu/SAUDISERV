import { NextIntlClientProvider } from 'next-intl';
import { getLocale, getMessages, getTranslations } from 'next-intl/server';
import Link from 'next/link';
import { eitherPrice, periodPriceLines, sectionNames, usedText } from '@/components/subscription/packText';
import { ActionForm, FormMessage } from '@/components/forms/ActionForm';
import { RadioCards, SubmitButton, TextField } from '@/components/forms/fields';
import { Card, DefinitionList } from '@/components/ui/Card';
import { Chip } from '@/components/ui/Chip';
import { planState } from '@/domain/admin';
import { EXTRA_ITEMS, leftOut, PACK_ITEMS, startingPack, type Pack } from '@/domain/packs';
import { canAddDays, EXTRA_DAYS, paidTime, PERIODS, shopAccess } from '@/domain/subscription';
import { formatDate, formatDateTimeYear } from '@/i18n/format';
import { localName } from '@/i18n/text';
import type { AdminShop, ShopDetail } from '@/server/admin/shops';
import { addFreeDaysAction, changePlanAction, confirmPaymentAction } from '@/app/admin/actions';
import { PlanPicker, type PickerPack } from './PlanPicker';
import { PLAN_TONE } from './text';
import { TransferReference } from './TransferReference';

/**
 * A shop's subscription in the console (decisions 297, 298, 303, 315, 316 and 319): where it stands
 * and until when, its plan and how much of it is open; confirming the payment its transfer
 * brought, on a plan and its numbers; changing its plan while paid time runs; and free days while
 * none runs; and the sections it paid for and those it uses (decision 420). Khayt's demo shop has none of it.
 */
export async function ShopPlanCard({ shop, sections, packs, now }: { shop: AdminShop; sections: ShopDetail['sections']; packs: Pack[]; now: Date }) {
  const [t, tp, name, locale, messages] = await Promise.all([getTranslations('admin'), getTranslations('packs'), getTranslations('activity.modules'), getLocale(), getMessages()]);
  const state = planState(shop, now);
  if (!state) {
    return (
      <Card id="plan" title={t('shop.plan.title')} titleId="admin-shop-plan">
        <p className="m-0 text-muted">{t('shop.plan.demo')}</p>
      </Card>
    );
  }
  const current = packs.find((p) => p.id === shop.packId) ?? null;
  const given = packs.filter((p) => !p.retired);
  const names = (list: Pack['modules']) => (list.length ? sectionNames(name, list, locale) : null);
  const picker: PickerPack[] = given.map((p) => ({
    id: p.id,
    prices: p.prices,
    limits: p.limits,
    extras: p.extras,
    name: localName(locale, p.nameAr, p.nameEn),
    priceLines: periodPriceLines(tp, p.prices, locale).length ? periodPriceLines(tp, p.prices, locale) : [tp('onRequest')],
    extraText: Object.fromEntries(EXTRA_ITEMS.map((item) => [item, eitherPrice(tp, p.extras[item], locale)])),
    sections: p.modules.length ? tp('withSections', { names: sectionNames(name, p.modules, locale) }) : null,
    leavesOut: names(leftOut(p, sections.using)),
  }));
  // The plan to start from: the shop's own while it is given; else the owner's page's (decision 421), or the first when none fits.
  const start = (startingPack(given, shop.counts, null, current?.id ?? null, sections.using) ?? given[0])?.id ?? null;
  const paid = shopAccess(shop, now).state === 'paid';
  const noPlans = (
    <p className="m-0 rounded-[10px] bg-surface-2 px-3 py-2 text-[13.5px]">
      <Link href="/admin/subscription#plans" className="font-semibold text-info underline underline-offset-[3px]">
        {t('shop.plan.pay.noPacks')}
      </Link>
    </p>
  );

  return (
    <Card id="plan" title={t('shop.plan.title')} titleId="admin-shop-plan" actions={<Chip tone={PLAN_TONE[state]}>{t(`plans.${state}`)}</Chip>}>
      <div className="grid grid-cols-[repeat(auto-fit,minmax(min(100%,340px),1fr))] items-start gap-x-6 gap-y-3">
        <DefinitionList
          items={[
            // With the year: paid time can end a year from now.
            { key: 'started', term: t('shop.plan.trialStarted'), value: formatDateTimeYear(shop.trialStartsAt, locale) },
            { key: 'ends', term: t('shop.plan.trialEnds'), value: formatDateTimeYear(shop.trialEndsAt, locale) },
            { key: 'paid', term: t('shop.plan.paidUntil'), value: shop.paidUntil ? formatDateTimeYear(shop.paidUntil, locale) : t('shop.plan.notPaid') },
            {
              key: 'pack',
              term: t('shop.plan.pack'),
              value: current ? (
                <span className="inline-flex flex-wrap items-center justify-end gap-1.5">
                  <Link href={`/admin/subscription/plans/${current.id}`} prefetch={false} className="text-info underline underline-offset-[3px]">
                    <bdi>{localName(locale, current.nameAr, current.nameEn)}</bdi>
                  </Link>
                  {current.retired ? <Chip>{t('packs.retired')}</Chip> : null}
                </span>
              ) : (
                t('shop.plan.noPack')
              ),
            },
          ]}
        />
        <DefinitionList
          items={[
            ...PACK_ITEMS.map((item) => ({ key: item, term: tp(`items.${item}`), value: usedText(tp, shop.paid, shop.counts, item) })),
            { key: 'sections', term: t('shop.plan.sections'), value: names(sections.paid) ?? t('shop.plan.noSections') },
            { key: 'using', term: t('shop.plan.using'), value: names(sections.using) ?? t('shop.plan.noSections') },
          ]}
        />
      </div>
      {/* The plan picker works out the price in the browser, with the plans' words. */}
      <NextIntlClientProvider
        messages={{ errors: messages.errors, forms: messages.forms, packs: messages.packs, admin: { shop: { plan: { pay: messages.admin.shop.plan.pay } } } }}
      >
      <div className="grid grid-cols-[repeat(auto-fit,minmax(min(100%,340px),1fr))] items-start gap-4 border-t border-line pt-3">
        <section aria-labelledby="admin-plan-pay" className="flex flex-col gap-2">
          <h3 id="admin-plan-pay" className="m-0 text-[14.5px] font-bold">
            {t('shop.plan.pay.title')}
          </h3>
          <p className="m-0 text-[13px] text-muted">{t('shop.plan.pay.lead')}</p>
          {current?.retired ? <p className="m-0 text-[13px] font-semibold">{t('shop.plan.pay.retiredNote', { plan: localName(locale, current.nameAr, current.nameEn) })}</p> : null}
          {picker.length ? (
            <ActionForm action={confirmPaymentAction} className="flex flex-col gap-3">
              <input type="hidden" name="shopId" value={shop.id} />
              <PlanPicker packs={picker} defaultPackId={start} counts={shop.counts} />
              <RadioCards
                name="period"
                legend={t('shop.plan.pay.period')}
                options={PERIODS.map((period) => ({
                  value: period,
                  label: t(`shop.plan.pay.${period}`),
                  hint: t('shop.plan.pay.until', { date: formatDate(paidTime(shop, period, now).until, locale) }),
                }))}
              />
              <TransferReference />
              <FormMessage />
              <div>
                <SubmitButton>{t('shop.plan.pay.submit')}</SubmitButton>
              </div>
            </ActionForm>
          ) : (
            noPlans
          )}
        </section>
        <section aria-labelledby="admin-plan-change" className="flex flex-col gap-2">
          <h3 id="admin-plan-change" className="m-0 text-[14.5px] font-bold">
            {t('shop.plan.change.title')}
          </h3>
          <p className="m-0 text-[13px] text-muted">{t('shop.plan.change.lead')}</p>
          {!paid ? (
            <p className="m-0 rounded-[10px] bg-surface-2 px-3 py-2 text-[13.5px]">{t('shop.plan.change.notPaid')}</p>
          ) : picker.length ? (
            <ActionForm action={changePlanAction} className="flex flex-col gap-3">
              <input type="hidden" name="shopId" value={shop.id} />
              <PlanPicker packs={picker} defaultPackId={start} counts={shop.counts} />
              <TransferReference />
              <FormMessage />
              <div>
                <SubmitButton variant="secondary">{t('shop.plan.change.submit')}</SubmitButton>
              </div>
            </ActionForm>
          ) : (
            noPlans
          )}
        </section>
        <section aria-labelledby="admin-plan-days" className="flex flex-col gap-2">
          <h3 id="admin-plan-days" className="m-0 text-[14.5px] font-bold">
            {t('shop.plan.days.title')}
          </h3>
          <p className="m-0 text-[13px] text-muted">{t('shop.plan.days.lead')}</p>
          {canAddDays(shop, now) ? (
            <ActionForm action={addFreeDaysAction} className="flex flex-col gap-3">
              <input type="hidden" name="shopId" value={shop.id} />
              <TextField
                name="days"
                label={t('shop.plan.days.count')}
                hint={t('shop.plan.days.countHint', { min: EXTRA_DAYS.min, max: EXTRA_DAYS.max })}
                inputMode="numeric"
                dir="ltr"
                maxLength={3}
                autoComplete="off"
                className="max-w-[160px]"
              />
              <FormMessage />
              <div>
                <SubmitButton variant="secondary">{t('shop.plan.days.submit')}</SubmitButton>
              </div>
            </ActionForm>
          ) : (
            <p className="m-0 rounded-[10px] bg-surface-2 px-3 py-2 text-[13.5px]">{t('shop.plan.days.paid')}</p>
          )}
        </section>
      </div>
      </NextIntlClientProvider>
    </Card>
  );
}
