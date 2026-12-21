import { getLocale, getTranslations } from 'next-intl/server';
import { ActionForm, FormMessage } from '@/components/forms/ActionForm';
import { RadioCards, SubmitButton, TextField } from '@/components/forms/fields';
import { Card, DefinitionList } from '@/components/ui/Card';
import { Chip } from '@/components/ui/Chip';
import { planState } from '@/domain/admin';
import { canAddDays, EXTRA_DAYS, paidTime, PERIODS, periodPrice, REFERENCE_MAX, type ShopPlan, type SubscriptionSettings } from '@/domain/subscription';
import { formatDate, formatDateTimeYear, formatMoney } from '@/i18n/format';
import { addFreeDaysAction, confirmPaymentAction } from '@/app/admin/actions';
import { PLAN_TONE } from './text';

/**
 * A shop's subscription in the console (decisions 297, 298 and 303): where it stands and until
 * when; confirming the payment its transfer brought, each period saying its price and until when it
 * opens the shop; and free days while no paid time runs. Khayt's demo shop has none of it.
 */
export async function ShopPlanCard({ shopId, plan, settings, now }: { shopId: string; plan: ShopPlan; settings: SubscriptionSettings; now: Date }) {
  const [t, locale] = await Promise.all([getTranslations('admin'), getLocale()]);
  const state = planState(plan, now);
  if (!state) {
    return (
      <Card id="plan" title={t('shop.plan.title')} titleId="admin-shop-plan">
        <p className="m-0 text-muted">{t('shop.plan.demo')}</p>
      </Card>
    );
  }
  return (
    <Card id="plan" title={t('shop.plan.title')} titleId="admin-shop-plan" actions={<Chip tone={PLAN_TONE[state]}>{t(`plans.${state}`)}</Chip>}>
      <DefinitionList
        items={[
          // With the year: paid time can end a year from now.
          { key: 'started', term: t('shop.plan.trialStarted'), value: formatDateTimeYear(plan.trialStartsAt, locale) },
          { key: 'ends', term: t('shop.plan.trialEnds'), value: formatDateTimeYear(plan.trialEndsAt, locale) },
          { key: 'paid', term: t('shop.plan.paidUntil'), value: plan.paidUntil ? formatDateTimeYear(plan.paidUntil, locale) : t('shop.plan.notPaid') },
        ]}
      />
      <div className="grid grid-cols-[repeat(auto-fit,minmax(min(100%,340px),1fr))] items-start gap-4 border-t border-line pt-3">
        <section aria-labelledby="admin-plan-pay" className="flex flex-col gap-2">
          <h3 id="admin-plan-pay" className="m-0 text-[14.5px] font-bold">
            {t('shop.plan.pay.title')}
          </h3>
          <p className="m-0 text-[13px] text-muted">{t('shop.plan.pay.lead')}</p>
          <ActionForm action={confirmPaymentAction} className="flex flex-col gap-3">
            <input type="hidden" name="shopId" value={shopId} />
            <RadioCards
              name="period"
              legend={t('shop.plan.pay.period')}
              options={PERIODS.map((period) => {
                const price = periodPrice(settings, period);
                return {
                  value: period,
                  label: t(`shop.plan.pay.${period}`),
                  hint: (
                    <>
                      <span className="block">{price === null ? t('shop.plan.pay.noPrice') : formatMoney(price, locale)}</span>
                      <span className="block">{t('shop.plan.pay.until', { date: formatDate(paidTime(plan, period, now).until, locale) })}</span>
                    </>
                  ),
                };
              })}
            />
            <TextField name="reference" label={t('shop.plan.pay.reference')} hint={t('shop.plan.pay.referenceHint')} maxLength={REFERENCE_MAX} dir="auto" autoComplete="off" />
            <FormMessage />
            <div>
              <SubmitButton>{t('shop.plan.pay.submit')}</SubmitButton>
            </div>
          </ActionForm>
        </section>
        <section aria-labelledby="admin-plan-days" className="flex flex-col gap-2">
          <h3 id="admin-plan-days" className="m-0 text-[14.5px] font-bold">
            {t('shop.plan.days.title')}
          </h3>
          <p className="m-0 text-[13px] text-muted">{t('shop.plan.days.lead')}</p>
          {canAddDays(plan, now) ? (
            <ActionForm action={addFreeDaysAction} className="flex flex-col gap-3">
              <input type="hidden" name="shopId" value={shopId} />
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
    </Card>
  );
}
