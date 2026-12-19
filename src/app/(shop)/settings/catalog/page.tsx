import type { Metadata } from 'next';
import { NextIntlClientProvider } from 'next-intl';
import { getMessages, getTranslations } from 'next-intl/server';
import type { ReactNode } from 'react';
import { ActionForm, FormMessage } from '@/components/forms/ActionForm';
import { SubmitButton, TextField } from '@/components/forms/fields';
import { Card } from '@/components/ui/Card';
import {
  BUTTONS,
  buttonHex,
  CLOTHS,
  COLOURS,
  extraOf,
  key,
  offered,
  OPTION_GROUPS,
  OPTIONS,
  PATTERNS,
  PRESETS,
  PRICED_KEYS,
  priceInput,
  TRIM_COLOURS,
  trimHex,
  type PresetRegion,
} from '@/domain/catalog';
import { getCatalogSettings, WORK_DAYS_MAX, type CatalogSection } from '@/server/catalog';
import { requireSection } from '@/server/viewer';
import { saveChoicesAction, saveGarmentsAction } from '../actions';
import { ChoiceList, ChoiceRow } from './CatalogFields';

export async function generateMetadata(): Promise<Metadata> {
  return { title: (await getTranslations('setup.tabs'))('catalog') };
}

const PRICED = new Set(PRICED_KEYS);

/**
 * The prototype's "Catalog and prices": the thobe's price and working days, then each part
 * of the catalog with what the shop offers and its extra charges. Each card saves on its own.
 */
export default async function CatalogPage() {
  const viewer = await requireSection('settings');
  const [{ garments, catalog }, t, tc, tf, messages] = await Promise.all([
    getCatalogSettings(viewer),
    getTranslations('catalogSetup'),
    getTranslations('catalog'),
    getTranslations('forms'),
    getMessages(),
  ]);
  const row = (k: string, label: string, swatch?: string) => (
    <ChoiceRow key={k} choice={k} label={label} swatch={swatch} priced={PRICED.has(k)} offered={offered(catalog, k)} extra={extraOf(catalog, k)} />
  );
  const choices = (section: CatalogSection, children: ReactNode, className = 'flex flex-col gap-5') => (
    <ActionForm action={saveChoicesAction.bind(null, section)} className="flex flex-col gap-4">
      <div className={className}>{children}</div>
      <FormMessage />
      <SubmitButton className="self-start">{tf('save')}</SubmitButton>
    </ActionForm>
  );
  const name = (k: string) => tc(k as Parameters<typeof tc>[0]);

  return (
    <NextIntlClientProvider messages={{ forms: messages.forms, catalogSetup: messages.catalogSetup }}>
      <p className="m-0 max-w-[70ch] text-muted">{t('lead')}</p>

      <Card title={t('garments.title')}>
        <p className="m-0 text-muted">{t('garments.lead')}</p>
        <ActionForm action={saveGarmentsAction} className="flex flex-col gap-4">
          <div className="grid gap-4 wide:grid-cols-2">
            {garments.map((g) => (
              <fieldset key={g.code} className="m-0 grid min-w-0 grid-cols-2 gap-3 border-0 p-0">
                <legend className="mb-2 p-0 font-bold">{tc(`garments.${g.code}`)}</legend>
                <TextField
                  name={`${g.code}.price`}
                  label={t('garments.price')}
                  inputMode="decimal"
                  dir="ltr"
                  autoComplete="off"
                  defaultValue={g.price === null ? '' : priceInput(g.price)}
                />
                <TextField
                  name={`${g.code}.workDays`}
                  label={t('garments.workDays')}
                  inputMode="numeric"
                  dir="ltr"
                  autoComplete="off"
                  maxLength={String(WORK_DAYS_MAX).length}
                  defaultValue={g.workDays === null ? '' : String(g.workDays)}
                />
                {g.code === 'kid_thobe' ? <p className="col-span-2 m-0 text-[12.5px] text-muted">{t('garments.kidHint')}</p> : null}
              </fieldset>
            ))}
          </div>
          <FormMessage />
          <SubmitButton className="self-start">{tf('save')}</SubmitButton>
        </ActionForm>
      </Card>

      <Card title={t('cloth.title')}>
        <p className="m-0 text-muted">{t('cloth.lead')}</p>
        {choices(
          'cloth',
          <>
            <ChoiceList legend={t('lists.cloth')} priced>
              {CLOTHS.map((c) => row(key.cloth(c), name(`cloths.${c}`)))}
            </ChoiceList>
            <ChoiceList legend={t('lists.pattern')} priced>
              {PATTERNS.map((p) => row(key.pattern(p), name(`patterns.${p}`)))}
            </ChoiceList>
          </>,
          'grid items-start gap-5 wide:grid-cols-2',
        )}
      </Card>

      <Card title={t('options.title')}>
        <p className="m-0 text-muted">{t('options.lead')}</p>
        {choices(
          'options',
          OPTION_GROUPS.map((g) => (
            <ChoiceList key={g} legend={tc(`groups.${g}`)} priced>
              {OPTIONS[g].map((o) => row(key.option(g, o), name(`options.${g}.${o}`)))}
            </ChoiceList>
          )),
          'grid items-start gap-5 wide:grid-cols-2',
        )}
      </Card>

      <Card title={t('monogram.title')}>
        <p className="m-0 text-muted">{t('monogram.lead')}</p>
        {choices(
          'monogram',
          <ChoiceList legend={t('monogram.title')} priced>
            {row(key.monogram, t('monogram.offer'))}
          </ChoiceList>,
          'max-w-md',
        )}
      </Card>

      <Card title={t('colours.title')}>
        <p className="m-0 text-muted">{t('colours.lead')}</p>
        {choices(
          'colours',
          <>
            <ChoiceList legend={t('lists.colour')} priced={false}>
              <div className="grid gap-x-5 min-[600px]:grid-cols-2 min-[1100px]:grid-cols-3">
                {COLOURS.map((c) => row(key.colour(c.code), `${c.code} · ${name(`colours.${c.code}`)}`, c.hex))}
              </div>
            </ChoiceList>
            <div className="grid items-start gap-5 wide:grid-cols-2">
              <ChoiceList legend={t('lists.button')} priced={false}>
                {BUTTONS.map((b) => row(key.button(b.code), `${b.code} · ${name(`buttons.${b.code}`)}`, buttonHex(b.code)))}
              </ChoiceList>
              <ChoiceList legend={t('lists.trimColour')} priced={false}>
                {TRIM_COLOURS.map((c) => row(key.trimColour(c.code), `${c.code} · ${name(`trimColours.${c.code}`)}`, trimHex(c.code)))}
              </ChoiceList>
            </div>
          </>,
        )}
      </Card>

      <Card title={t('presets.title')}>
        <p className="m-0 text-muted">{t('presets.lead')}</p>
        {choices(
          'presets',
          (['sa', 'gulf'] as const satisfies readonly PresetRegion[]).map((region) => (
            <ChoiceList key={region} legend={t(`regions.${region}`)} priced={false}>
              {PRESETS.filter((p) => p.region === region).map((p) => row(key.preset(p.code), name(`presets.${p.code}`)))}
            </ChoiceList>
          )),
          'grid items-start gap-5 wide:grid-cols-2',
        )}
      </Card>
    </NextIntlClientProvider>
  );
}
