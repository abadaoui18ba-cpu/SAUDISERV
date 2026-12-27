import type { Metadata } from 'next';
import { NextIntlClientProvider } from 'next-intl';
import { getLocale, getMessages, getTranslations } from 'next-intl/server';
import type { ReactNode } from 'react';
import { ActionForm, FormMessage } from '@/components/forms/ActionForm';
import { CheckboxField, SelectField, SubmitButton, TextField } from '@/components/forms/fields';
import { buttonClass } from '@/components/ui/Button';
import { Card } from '@/components/ui/Card';
import { Chip } from '@/components/ui/Chip';
import { Icon } from '@/components/ui/Icon';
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
import { formatMoney } from '@/i18n/format';
import { localName } from '@/i18n/text';
import {
  DIRECT_KINDS,
  getCatalogSettings,
  getOrderCatalog,
  ITEM_NAME_MAX,
  WORK_DAYS_MAX,
  type AddOnRow,
  type CatalogSection,
  type DirectGarmentRow,
} from '@/server/catalog';
import { requireSection } from '@/server/viewer';
import { saveAddOnAction, saveChoicesAction, saveDirectGarmentAction, saveGarmentsAction } from '../actions';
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
  const [{ garments, catalog }, order, t, tc, tf, to, locale, messages] = await Promise.all([
    getCatalogSettings(viewer),
    getOrderCatalog(viewer),
    getTranslations('catalogSetup'),
    getTranslations('catalog'),
    getTranslations('forms'),
    getTranslations('orderSetup'),
    getLocale(),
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
      <p className="m-0 max-w-[70ch] text-muted">
        {catalog.vat ? `${t('vat')} ` : null}
        {t('lead')}
      </p>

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

      <Card title={to('garments.title')} titleId="direct-garments">
        <p className="m-0 text-muted">{to('garments.lead')}</p>
        {order.garments.length ? (
          <ul className="m-0 flex list-none flex-col p-0">
            {order.garments.map((g) => {
              const label = localName(locale, g.nameAr, g.nameEn);
              return (
                <Editable
                  key={g.id}
                  label={to('garments.edit', { name: label })}
                  summary={
                    <>
                      <b className="min-w-0">{label}</b>
                      {g.kind === 'alteration' ? <Chip tone="info">{to('garments.kinds.alteration')}</Chip> : null}
                      {!g.active ? <Chip>{to('garments.off')}</Chip> : null}
                      <small className="text-[12.5px] text-muted [font-variant-numeric:tabular-nums]">
                        {formatMoney(g.price, locale)} · {to('garments.daysCount', { count: g.workDays })}
                      </small>
                    </>
                  }
                >
                  <GarmentForm garment={g} to={to} tf={tf} />
                </Editable>
              );
            })}
          </ul>
        ) : (
          <p className="m-0 text-muted">{to('garments.none')}</p>
        )}
        <Adding label={to('garments.add')}>
          <GarmentForm garment={null} to={to} tf={tf} />
        </Adding>
      </Card>

      <Card title={to('addOns.title')} titleId="add-ons">
        <p className="m-0 text-muted">{to('addOns.lead')}</p>
        {order.addOns.length ? (
          <ul className="m-0 flex list-none flex-col p-0">
            {order.addOns.map((a) => {
              const label = localName(locale, a.nameAr, a.nameEn);
              return (
                <Editable
                  key={a.id}
                  label={to('addOns.edit', { name: label })}
                  summary={
                    <>
                      <b className="min-w-0">{label}</b>
                      {a.needsEmbroidery ? <Chip tone="info">{to('addOns.embroidery')}</Chip> : null}
                      {!a.active ? <Chip>{to('addOns.off')}</Chip> : null}
                      <small className="text-[12.5px] text-muted [font-variant-numeric:tabular-nums]">{formatMoney(a.price, locale)}</small>
                    </>
                  }
                >
                  <AddOnForm addOn={a} to={to} tf={tf} />
                </Editable>
              );
            })}
          </ul>
        ) : (
          <p className="m-0 text-muted">{to('addOns.none')}</p>
        )}
        <Adding label={to('addOns.add')}>
          <AddOnForm addOn={null} to={to} tf={tf} />
        </Adding>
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

type OrderSetupT = Awaited<ReturnType<typeof getTranslations<'orderSetup'>>>;
type FormsT = Awaited<ReturnType<typeof getTranslations<'forms'>>>;

/** A row that opens on its edit form. */
function Editable({ label, summary, children }: { label: string; summary: ReactNode; children: ReactNode }) {
  return (
    <li className="border-b border-line last:border-b-0">
      <details className="group">
        <summary className="flex min-h-11 cursor-pointer list-none flex-wrap items-center gap-x-2.5 gap-y-1 py-2 [&::-webkit-details-marker]:hidden">
          {summary}
          <span className="ms-auto inline-flex items-center gap-1 text-[12.5px] font-semibold text-muted">
            <Icon name="edit" size={14} />
            <span className="sr-only">{label}</span>
          </span>
        </summary>
        <div className="pb-4">{children}</div>
      </details>
    </li>
  );
}

/** The add form, closed until asked for. */
function Adding({ label, children }: { label: string; children: ReactNode }) {
  return (
    <details className="group">
      <summary className={buttonClass('secondary', 'md', 'list-none [&::-webkit-details-marker]:hidden')}>
        <Icon name="plus" />
        {label}
      </summary>
      <div className="pt-3">{children}</div>
    </details>
  );
}

function GarmentForm({ garment: g, to, tf }: { garment: DirectGarmentRow | null; to: OrderSetupT; tf: FormsT }) {
  return (
    <ActionForm action={saveDirectGarmentAction.bind(null, g?.id ?? null)} className="flex flex-col gap-3">
      <div className="grid grid-cols-[repeat(auto-fit,minmax(min(100%,200px),1fr))] gap-3">
        <SelectField
          name="kind"
          label={to('garments.kind')}
          options={DIRECT_KINDS.map((k) => ({ value: k, label: to(`garments.kinds.${k}`) }))}
          defaultValue={g?.kind ?? 'other'}
        />
        <TextField name="nameAr" label={to('garments.nameAr')} defaultValue={g?.nameAr ?? ''} maxLength={ITEM_NAME_MAX} dir="rtl" lang="ar" autoComplete="off" />
        <TextField name="nameEn" label={to('garments.nameEn')} optional defaultValue={g?.nameEn ?? ''} maxLength={ITEM_NAME_MAX} dir="ltr" lang="en" autoComplete="off" />
        <TextField name="price" label={to('garments.price')} defaultValue={g ? priceInput(g.price) : ''} inputMode="decimal" dir="ltr" autoComplete="off" />
        <TextField
          name="workDays"
          label={to('garments.workDays')}
          defaultValue={g ? String(g.workDays) : ''}
          inputMode="numeric"
          dir="ltr"
          autoComplete="off"
          maxLength={String(WORK_DAYS_MAX).length}
        />
      </div>
      {g ? <CheckboxField name="active" label={to('garments.active')} defaultChecked={g.active} /> : null}
      <FormMessage />
      <SubmitButton variant={g ? 'secondary' : 'primary'} className="self-start">
        {g ? tf('save') : to('garments.add')}
      </SubmitButton>
    </ActionForm>
  );
}

function AddOnForm({ addOn: a, to, tf }: { addOn: AddOnRow | null; to: OrderSetupT; tf: FormsT }) {
  return (
    <ActionForm action={saveAddOnAction.bind(null, a?.id ?? null)} className="flex flex-col gap-3">
      <div className="grid grid-cols-[repeat(auto-fit,minmax(min(100%,200px),1fr))] gap-3">
        <TextField name="nameAr" label={to('addOns.nameAr')} defaultValue={a?.nameAr ?? ''} maxLength={ITEM_NAME_MAX} dir="rtl" lang="ar" autoComplete="off" />
        <TextField name="nameEn" label={to('addOns.nameEn')} optional defaultValue={a?.nameEn ?? ''} maxLength={ITEM_NAME_MAX} dir="ltr" lang="en" autoComplete="off" />
        <TextField name="price" label={to('addOns.price')} defaultValue={a ? priceInput(a.price) : ''} inputMode="decimal" dir="ltr" autoComplete="off" />
      </div>
      <CheckboxField name="needsEmbroidery" label={to('addOns.needsEmbroidery')} defaultChecked={a?.needsEmbroidery ?? false} />
      {a ? <CheckboxField name="active" label={to('addOns.active')} defaultChecked={a.active} /> : null}
      <FormMessage />
      <SubmitButton variant={a ? 'secondary' : 'primary'} className="self-start">
        {a ? tf('save') : to('addOns.add')}
      </SubmitButton>
    </ActionForm>
  );
}
