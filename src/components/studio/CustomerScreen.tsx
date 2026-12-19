'use client';

import { NextIntlClientProvider, useLocale, useTranslations, type AbstractIntlMessages } from 'next-intl';
import { startTransition, useActionState, useEffect, useMemo, useRef, useState, type ReactNode, type Ref } from 'react';
import { Wordmark } from '@/components/brand/Wordmark';
import { IDLE } from '@/components/forms/state';
import { drawFigure, loadLook } from '@/components/thobe/compose';
import { lookOf } from '@/components/thobe/spec';
import { ThobeFigure } from '@/components/thobe/ThobeFigure';
import { Icon } from '@/components/ui/Icon';
import { Note } from '@/components/ui/Note';
import {
  COLOURS,
  isCustomColour,
  key,
  matchingPreset,
  offered,
  OPTIONS,
  PRESETS,
  presetOffered,
  specFields,
  type DesignOptions,
  type DesignPrice,
  type DesignSpec,
  type Preset,
  type ShopCatalog,
} from '@/domain/catalog';
import { DESIGN_IMAGE } from '@/domain/image';
import type { Measurements } from '@/domain/measurements';
import { directionOf, type Locale } from '@/i18n/config';
import { formatMoney } from '@/i18n/format';
import { isolate } from '@/i18n/text';
import { COVER, FOCUS } from './Choices';
import type { ScreenStep } from './context';
import { SignaturePad, type SignaturePadHandle } from './SignaturePad';
import { SpecRows } from './SpecRows';
import type { CounterState } from './state';
import { colourName, designName } from './text';

/** The texts of the customer screen in both languages: the customer may read the other one. */
export type ScreenMessages = Record<Locale, AbstractIntlMessages>;

export interface ScreenDesign {
  id: string;
  number: string;
  version: number;
  revision: number;
  /** The address of the saved signature, when the version is approved */
  signatureUrl: string | null;
}

export interface CustomerScreenProps {
  step: ScreenStep;
  /** With the design created or approved on the screen, if any. */
  onClose: (approved: CounterState['design'] | null) => void;
  spec: DesignSpec;
  onPreset: (preset: Preset) => void;
  onColour: (code: string) => void;
  onOption: <G extends keyof DesignOptions>(group: G, value: DesignOptions[G]) => void;
  personName: string;
  /** Priced and named as a boy's thobe */
  child: boolean;
  measurements: Measurements | null;
  catalog: ShopCatalog;
  price: DesignPrice | null;
  /** None for a design not saved yet */
  design: ScreenDesign | null;
  shop: { nameAr: string; nameEn: string | null };
  messages: ScreenMessages;
  approve: (state: CounterState, data: FormData) => Promise<CounterState>;
}

/**
 * The customer screen (prototype/pro.js "showroom"): the design full screen for the customer
 * at the counter, a few choices they can change themselves, then their signature. Approving
 * saves the choices as shown and approves them in one step. It has its own language switch,
 * which leaves the staff member's language alone.
 */
export function CustomerScreen(props: CustomerScreenProps) {
  const pageLocale = useLocale() as Locale;
  const [lang, setLang] = useState<Locale>(pageLocale);
  const dialog = useRef<HTMLDialogElement>(null);
  const [state, approve, pending] = useActionState(props.approve, IDLE as CounterState);
  const approved = state.status === 'success' ? (state.design ?? null) : null;
  const { onClose } = props;

  useEffect(() => {
    const d = dialog.current;
    if (!d) return;
    if (!d.open) d.showModal();
    d.querySelector<HTMLElement>('h2')?.focus();
    // The page behind stays where it is.
    const html = document.documentElement;
    const overflow = html.style.overflow;
    html.style.overflow = 'hidden';
    return () => {
      html.style.overflow = overflow;
    };
  }, []);

  return (
    <dialog
      ref={dialog}
      lang={lang}
      dir={directionOf(lang)}
      aria-labelledby="customer-screen-title"
      onCancel={(e) => {
        e.preventDefault();
        onClose(approved);
      }}
      className="k-screen fixed inset-0 m-0 size-full max-h-none max-w-none overflow-auto border-0 p-0"
    >
      <NextIntlClientProvider locale={lang} messages={props.messages[lang]} timeZone="Asia/Riyadh">
        <ScreenBody {...props} lang={lang} setLang={setLang} state={state} pending={pending} submit={approve} approved={approved} />
      </NextIntlClientProvider>
    </dialog>
  );
}

const SR_B =
  'relative inline-flex min-h-[46px] cursor-pointer items-center justify-center gap-1.5 rounded-xl border border-white/20 bg-white/5 px-4 font-semibold text-ink hover:border-tape';
const SR_ON = 'has-checked:border-ink has-checked:bg-ink has-checked:text-bg aria-pressed:border-ink aria-pressed:bg-ink aria-pressed:text-bg';
const CTA = 'min-h-[58px] cursor-pointer rounded-[14px] border-0 bg-ink px-[22px] text-lg font-bold text-bg hover:brightness-110 disabled:cursor-default disabled:opacity-50';

function ScreenBody({
  step: openedAt,
  onClose,
  spec,
  onPreset,
  onColour,
  onOption,
  personName,
  child,
  measurements,
  catalog,
  price,
  design,
  shop,
  lang,
  setLang,
  state,
  pending,
  submit,
  approved,
}: Omit<CustomerScreenProps, 'approve' | 'messages'> & {
  lang: Locale;
  setLang: (lang: Locale) => void;
  state: CounterState;
  pending: boolean;
  /** Sends the approval (the action's dispatch) */
  submit: (data: FormData) => void;
  approved: CounterState['design'] | null;
}) {
  const t = useTranslations('studio.screen');
  const ts = useTranslations('studio');
  const tc = useTranslations('catalog');
  const tshell = useTranslations('shell');
  const [chosenStep, setStep] = useState<ScreenStep>(openedAt);
  const [view, setView] = useState<'front' | 'back'>('front');
  const [signError, setSignError] = useState(false);
  const [signature, setSignature] = useState<string | null>(null);
  const [preparing, setPreparing] = useState(false);
  const pad = useRef<SignaturePadHandle>(null);
  const heading = useRef<HTMLHeadingElement>(null);
  const step: ScreenStep = approved ? 'done' : chosenStep;

  // A new step is read from its heading.
  const first = useRef(true);
  useEffect(() => {
    if (first.current) {
      first.current = false;
      return;
    }
    heading.current?.focus();
  }, [step]);

  const look = useMemo(() => lookOf(spec, view), [spec, view]);
  const shopName = lang === 'en' ? (shop.nameEn ?? shop.nameAr) : shop.nameAr;
  const total = price ? formatMoney(price.total, lang) : null;
  const preset = matchingPreset(spec, PRESETS.filter((p) => presetOffered(catalog, p)));
  const listed = <G extends keyof DesignOptions>(group: G, first?: number) => {
    const all = (OPTIONS[group] as unknown as readonly DesignOptions[G][]).filter((o) => offered(catalog, key.option(group, o)));
    const some = first ? all.slice(0, first) : all;
    return some.includes(spec.options[group]) ? some : [...some, spec.options[group]];
  };

  const confirm = async () => {
    if (!price) return;
    if (!pad.current?.signed()) {
      setSignError(true);
      return;
    }
    setSignError(false);
    setPreparing(true);
    try {
      const [signed, picture] = await Promise.all([pad.current.toPng(), designPicture(spec, measurements)]);
      if (!signed || !picture) throw new Error('not drawn');
      setSignature(URL.createObjectURL(signed));
      const data = new FormData();
      data.set('revision', String(design?.revision ?? 0));
      for (const [field, value] of Object.entries(specFields(spec))) data.set(field, value);
      data.set('shownTotal', String(price.total));
      data.set('signature', signed, 'signature.png');
      data.set('image', picture, picture.type === 'image/webp' ? 'design.webp' : 'design.png');
      startTransition(() => submit(data));
    } catch {
      setSignError(true);
    } finally {
      setPreparing(false);
    }
  };

  let side: ReactNode;
  if (step === 'design') {
    side = (
      <>
        <p className="m-0 text-[13px] font-bold text-tape">{t('yourThobe', { name: personName })}</p>
        <Heading ref={heading}>{preset ? tc(`presets.${preset.code}` as Parameters<typeof tc>[0]) : designName(tc, spec)}</Heading>
        <ScreenGroup title={t('style')}>
          {PRESETS.filter((p) => p.region === 'sa' && presetOffered(catalog, p)).map((p) => (
            <button key={p.code} type="button" aria-pressed={preset?.code === p.code} onClick={() => onPreset(p)} className={`${SR_B} ${SR_ON}`}>
              {tc(`presets.${p.code}` as Parameters<typeof tc>[0])}
            </button>
          ))}
        </ScreenGroup>
        <ScreenGroup
          title={
            <>
              {t('colour')} · <bdi dir="ltr">{spec.colour}</bdi> {isCustomColour(spec.colour) ? null : colourName(tc, spec.colour)}
            </>
          }
        >
          {COLOURS.filter((c) => c.code === spec.colour || offered(catalog, key.colour(c.code))).map((c) => (
            <label
              key={c.code}
              title={`${colourName(tc, c.code)} · ${c.code}`}
              className="relative block size-[42px] cursor-pointer rounded-full border border-white/35 has-checked:shadow-[0_0_0_3px_#16130f,0_0_0_6px_var(--tape)] has-[:focus-visible]:outline-2 has-[:focus-visible]:outline-offset-[9px] has-[:focus-visible]:outline-tape has-[:focus-visible]:outline-dashed"
              style={{ background: c.hex }}
            >
              <input
                type="radio"
                name="screen-colour"
                checked={spec.colour === c.code}
                onChange={() => onColour(c.code)}
                aria-label={`${colourName(tc, c.code)} ${c.code}`}
                className={COVER}
              />
            </label>
          ))}
        </ScreenGroup>
        {(
          [
            ['collar', 2],
            ['placket', undefined],
            ['cuff', 3],
          ] as const
        ).map(([group, first]) => (
          <ScreenGroup key={group} title={tc(`groups.${group}`)}>
            {listed(group, first).map((o) => (
              <label key={o} className={`${SR_B} ${SR_ON} ${FOCUS}`}>
                <input type="radio" name={`screen-${group}`} checked={spec.options[group] === o} onChange={() => onOption(group, o)} className={COVER} />
                {tc(`options.${group}.${o}` as Parameters<typeof tc>[0])}
              </label>
            ))}
          </ScreenGroup>
        ))}
        <PriceRow label={t('price')} total={total} />
        {price ? null : <ScreenNote>{t('errors.noPrice')}</ScreenNote>}
        <button type="button" disabled={!price} onClick={() => setStep('sign')} className={CTA}>
          {t('like')}
        </button>
      </>
    );
  } else if (step === 'sign') {
    side = (
      <>
        <p className="m-0 text-[13px] font-bold text-tape">{t('approval')}</p>
        <Heading ref={heading}>{t('check')}</Heading>
        <SpecRows spec={spec} child={child} catalog={catalog} compact />
        <PriceRow label={t('price')} total={total} />
        <p id="customer-screen-sign-hint" className="m-0 text-muted">
          {t('signHint')}
        </p>
        <div className="k-sign">
          <SignaturePad ref={pad} label={t('signatureBox')} describedBy="customer-screen-sign-hint" onStroke={() => setSignError(false)} />
        </div>
        {signError ? <ScreenNote alert>{t('signFirst')}</ScreenNote> : null}
        {state.status === 'error' && state.message ? <ScreenNote alert>{state.message}</ScreenNote> : null}
        {price ? null : <ScreenNote>{t('errors.noPrice')}</ScreenNote>}
        <div className="flex flex-wrap gap-2">
          <button type="button" onClick={() => setStep('design')} className={SR_B}>
            {t('back')}
          </button>
          <button
            type="button"
            onClick={() => {
              pad.current?.clear();
              setSignError(false);
            }}
            className={SR_B}
          >
            {t('clear')}
          </button>
          <button type="button" disabled={!price || pending || preparing} aria-busy={pending || preparing || undefined} onClick={() => void confirm()} className={`${CTA} flex-1`}>
            {pending || preparing ? t('approving') : t('confirm')}
          </button>
        </div>
      </>
    );
  } else {
    const shown = approved ?? design;
    const signatureSrc = signature ?? design?.signatureUrl ?? null;
    side = (
      <>
        {shown ? (
          <p className="m-0 text-[13px] font-bold text-tape">
            {ts('numberVersion', { number: isolate(shown.number), version: shown.version })}
          </p>
        ) : null}
        <Heading ref={heading}>{t('approved')}</Heading>
        <p className="m-0 text-muted">{t('approvedHint')}</p>
        {signatureSrc ? (
          // eslint-disable-next-line @next/next/no-img-element -- a drawn signature, from this screen or the shop's storage
          <img src={signatureSrc} alt={t('signature')} className="h-[110px] w-auto self-start rounded-xl bg-white p-1.5" />
        ) : null}
        <button type="button" onClick={() => onClose(approved)} className={`${CTA} mt-auto`}>
          {t('staffBack')}
        </button>
      </>
    );
  }

  const other: Locale = lang === 'ar' ? 'en' : 'ar';
  return (
    <div className="flex min-h-full flex-col">
      <div className="flex items-center gap-2.5 px-[22px] py-3.5 max-[720px]:px-3 max-[720px]:py-2.5">
        <span aria-hidden="true" className="w-[58px] flex-none text-ink">
          <Wordmark label="Khayt" className="block h-auto w-full" />
        </span>
        <b dir="auto" className="font-display text-xl font-semibold max-[720px]:hidden">
          {shopName}
        </b>
        <span className="flex-1" />
        <div role="group" aria-label={ts('stage.views')} className="inline-flex flex-none gap-0.5 rounded-[22px] bg-white/10 p-[3px]">
          {(['front', 'back'] as const).map((v) => (
            <button
              key={v}
              type="button"
              aria-pressed={view === v}
              onClick={() => setView(v)}
              className="min-h-[34px] cursor-pointer rounded-full px-3 font-semibold text-muted hover:text-ink aria-pressed:bg-ink aria-pressed:text-bg max-wide:min-h-11"
            >
              {ts(`stage.${v}`)}
            </button>
          ))}
        </div>
        <button type="button" lang={other} onClick={() => setLang(other)} className={SR_B}>
          {tshell('otherLanguage')}
        </button>
        <button type="button" aria-label={t('close')} onClick={() => onClose(approved)} className={`${SR_B} px-3`}>
          <Icon name="x" />
        </button>
      </div>
      <h1 id="customer-screen-title" className="sr-only">
        {t('title')}
      </h1>
      <div className="grid flex-1 grid-cols-[minmax(0,1.1fr)_minmax(320px,0.9fr)] gap-6 px-[22px] pb-[22px] max-[820px]:grid-cols-1 max-[720px]:px-3 max-[720px]:pb-4">
        <div className="k-screen-stage grid min-h-[420px] place-items-center rounded-[20px] p-2.5 max-[720px]:min-h-[300px]">
          <ThobeFigure
            look={look}
            measurements={measurements}
            label={ts(view === 'front' ? 'stage.figureFront' : 'stage.figureBack', { name: personName })}
            contain
            className="max-h-[80vh] min-[821px]:max-w-[520px] max-[720px]:max-h-[46vh]"
          />
        </div>
        <div className="flex min-w-0 flex-col gap-3.5 px-1 py-1.5">{side}</div>
      </div>
    </div>
  );
}

function Heading({ ref, children }: { ref: Ref<HTMLHeadingElement>; children: ReactNode }) {
  return (
    <h2 ref={ref} tabIndex={-1} className="m-0 font-display text-[34px] leading-[1.15] font-semibold text-balance outline-none max-[720px]:text-[26px]">
      {children}
    </h2>
  );
}

function ScreenGroup({ title, children }: { title: ReactNode; children: ReactNode }) {
  return (
    <fieldset className="m-0 flex min-w-0 flex-col border-0 p-0">
      <legend className="mb-2 p-0 text-[12.5px] font-semibold text-muted">{title}</legend>
      <div className="flex flex-wrap gap-2">{children}</div>
    </fieldset>
  );
}

function PriceRow({ label, total }: { label: string; total: string | null }) {
  return (
    <div className="mt-auto flex items-baseline justify-between gap-3 border-t border-white/20 pt-3.5">
      <span className="text-muted">{label}</span>
      <b className="text-[34px] [font-variant-numeric:tabular-nums]">{total ?? '–'}</b>
    </div>
  );
}

function ScreenNote({ alert = false, children }: { alert?: boolean; children: ReactNode }) {
  return (
    <div role={alert ? 'alert' : undefined}>
      <Note tone={alert ? 'bad' : 'late'} icon="alert">
        {children}
      </Note>
    </div>
  );
}

/** The front view as the customer saw it, half size, kept with the approval. */
async function designPicture(spec: DesignSpec, measurements: Measurements | null): Promise<Blob | null> {
  const look = lookOf(spec, 'front');
  const canvas = document.createElement('canvas');
  canvas.width = DESIGN_IMAGE.width;
  canvas.height = DESIGN_IMAGE.height;
  const images = await loadLook(look);
  drawFigure(canvas, look, images, { measurements, font: getComputedStyle(document.body).fontFamily });
  const webp = await new Promise<Blob | null>((resolve) => canvas.toBlob(resolve, 'image/webp', 0.9));
  // A browser that can't write WebP gives PNG instead; the server takes either.
  return webp ?? new Promise((resolve) => canvas.toBlob(resolve, 'image/png'));
}
