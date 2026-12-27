import type { Metadata } from 'next';
import { getLocale, getTranslations } from 'next-intl/server';
import Link from 'next/link';
import { ActionForm, FormMessage } from '@/components/forms/ActionForm';
import { PlanRoom } from '@/components/subscription/PlanRoom';
import { CheckboxField, SubmitButton, TextField } from '@/components/forms/fields';
import { ButtonLink } from '@/components/ui/Button';
import { Card, DefinitionList } from '@/components/ui/Card';
import { Chip } from '@/components/ui/Chip';
import { Icon } from '@/components/ui/Icon';
import { addDays, WEEK } from '@/domain/calendar';
import { formatSaudiPhone } from '@/domain/phone';
import { PERCENT_SETTINGS, type PercentSetting } from '@/domain/settings';
import { vatStatus } from '@/domain/shop';
import { formatWeekday } from '@/i18n/format';
import { localName, ltr } from '@/i18n/text';
import { listBranches } from '@/server/branches';
import { planUse } from '@/server/limits';
import { getOrderSettings } from '@/server/settings';
import { getShopProfile } from '@/server/shops';
import { requireSection } from '@/server/viewer';
import { saveOrderRulesAction } from '../actions';

export async function generateMetadata(): Promise<Metadata> {
  return { title: (await getTranslations('setup.tabs'))('branches') };
}

const HINTS = { depositPercent: 'depositHint', rushPercent: 'rushPercentHint', rushDaysPercent: 'rushDaysHint', queuePercent: 'queueHint' } as const satisfies Record<
  PercentSetting,
  string
>;

/** What a plan counts of the branches: showrooms open are its points of sale, workshop branches its workshops (decision 322). */
const BRANCH_ITEMS = ['pointsOfSale', 'workshops'] as const;

/** A Sunday: day n of the week is n days after it (weekday names come from the browser's calendar data). */
const A_SUNDAY = '2026-12-20';

/** Branches and rules: a card per branch, then the shop's rules for tax, orders and the working week. */
export default async function BranchesPage({ searchParams }: { searchParams: Promise<{ added?: string }> }) {
  const viewer = await requireSection('settings');
  const [t, locale, branches, rules, use, shop] = await Promise.all([
    getTranslations(),
    getLocale(),
    listBranches(viewer),
    getOrderSettings(viewer),
    planUse(viewer),
    getShopProfile(viewer),
  ]);
  const added = (await searchParams).added === '1';

  return (
    <>
      <div className="flex flex-wrap items-center gap-3">
        {added ? (
          <p role="status" className="m-0 rounded-[10px] bg-good-bg px-3 py-2 font-semibold text-good">
            {t('branches.form.created')}
          </p>
        ) : null}
        <div className="ms-auto">
          <PlanRoom use={use} items={BRANCH_ITEMS}>
            <ButtonLink href="/settings/branches/new" variant="primary">
              <Icon name="plus" />
              {t('branches.add')}
            </ButtonLink>
          </PlanRoom>
        </div>
      </div>
      <div className="grid grid-cols-[repeat(auto-fit,minmax(min(100%,380px),1fr))] items-start gap-4">
        {branches.map((b) => {
          const name = localName(locale, b.nameAr, b.nameEn);
          return (
            <Card
              key={b.id}
              title={
                <span className="inline-flex flex-wrap items-center gap-2">
                  {name}
                  {!b.active ? <Chip>{t('branches.closed')}</Chip> : null}
                </span>
              }
              actions={
                <ButtonLink href={`/settings/branches/${b.id}`} size="sm">
                  <Icon name="edit" size={16} />
                  {t('branches.edit')}
                  <span className="sr-only"> {name}</span>
                </ButtonLink>
              }
            >
              <DefinitionList
                items={[
                  { term: t('branches.kind'), value: t(`branches.kinds.${b.kind}`) },
                  { term: t('branches.phone'), value: b.phone ? ltr(formatSaudiPhone(b.phone)) : '–' },
                  { term: t('branches.address'), value: b.address ?? '–' },
                  { term: t('branches.people'), value: t('branches.peopleCount', { count: b.people }) },
                ]}
              />
            </Card>
          );
        })}
      </div>
      <Card title={t('branches.rules')} titleId="rules">
        <DefinitionList
          items={[
            {
              term: t('branches.vat'),
              value: (
                <>
                  {t(`branches.vatStatus.${vatStatus(shop)}`)} ·{' '}
                  <Link href="/settings/shop" className="font-normal text-info underline underline-offset-[3px]">
                    {t('branches.vatChange')}
                  </Link>
                </>
              ),
            },
          ]}
        />
        <ActionForm action={saveOrderRulesAction} className="flex flex-col gap-4 border-t border-line pt-4">
          <div className="grid grid-cols-[repeat(auto-fit,minmax(min(100%,240px),1fr))] items-start gap-4">
            {PERCENT_SETTINGS.map((setting) => (
              <TextField
                key={setting}
                name={setting}
                label={t(`orderSetup.rules.${setting}`)}
                hint={t(`orderSetup.rules.${HINTS[setting]}`)}
                defaultValue={String(rules.orders[setting])}
                inputMode="numeric"
                dir="ltr"
                autoComplete="off"
              />
            ))}
          </div>
          <fieldset className="m-0 flex min-w-0 flex-col gap-1 border-0 p-0">
            <legend className="mb-1 font-semibold">{t('orderSetup.rules.workDays')}</legend>
            <div className="flex flex-wrap gap-x-5">
              {WEEK.map((d) => (
                <CheckboxField key={d} name={`day:${d}`} label={formatWeekday(addDays(A_SUNDAY, d), locale)} defaultChecked={rules.orders.workDays.includes(d)} />
              ))}
            </div>
            <p className="m-0 text-[12.5px] text-muted">{t('orderSetup.rules.workDaysHint')}</p>
          </fieldset>
          <FormMessage />
          <SubmitButton className="self-start">{t('forms.save')}</SubmitButton>
        </ActionForm>
      </Card>
    </>
  );
}
