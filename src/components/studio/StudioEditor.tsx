'use client';

import { useLocale, useTranslations } from 'next-intl';
import Link from 'next/link';
import { createContext, use, useActionState, useEffect, useId, useMemo, useState, type ReactNode } from 'react';
import { IDLE, type FormAction } from '@/components/forms/state';
import type { FigureLabel } from '@/components/thobe/compose';
import { lookOf } from '@/components/thobe/spec';
import { CLOSE_UPS, ThobeFigure } from '@/components/thobe/ThobeFigure';
import { buttonClass } from '@/components/ui/Button';
import { Chip } from '@/components/ui/Chip';
import { Icon } from '@/components/ui/Icon';
import { Note } from '@/components/ui/Note';
import {
  applyPreset,
  BUTTONS,
  buttonHex,
  CLOTHS,
  colourHex,
  COLOURS,
  designPrice,
  extraOf,
  isCustomColour,
  key,
  matchingPreset,
  MONOGRAM_MAX,
  normalizeHex,
  normalizeMonogram,
  offered,
  OPTION_GROUPS,
  OPTIONS,
  PATTERNS,
  PRESETS,
  presetOffered,
  sameSpec,
  threadCode,
  TRIM_COLOURS,
  trimHex,
  usesTrimColour,
  type DesignPrice,
  type DesignSpec,
  type PresetRegion,
  type ShopCatalog,
} from '@/domain/catalog';
import type { DesignStatus } from '@/domain/design';
import { fromMm, MEASURES, type Measurements, type Unit } from '@/domain/measurements';
import { formatMoney } from '@/i18n/format';
import { ChoiceGroup, Pill, PresetButton, Swatch } from './Choices';
import { colourName, designName, extraText, priceLineName, STATUS_TONE } from './text';

export interface EditorDesign {
  id: string;
  /** D-201 */
  number: string;
  status: DesignStatus;
  version: number;
  revision: number;
  /** As saved */
  spec: DesignSpec;
}

export interface EditorPerson {
  /** The person the thobe is for */
  name: string;
  customerName: string;
  child: boolean;
  /** Millimetres; none until they are measured */
  measurements: Measurements | null;
}

interface Props {
  /** None for a new design: nothing is kept until it is saved. */
  design: EditorDesign | null;
  /** The saved design, or a new one's defaults. */
  initialSpec: DesignSpec;
  person: EditorPerson;
  catalog: ShopCatalog;
  /** The price the current version was approved at, if it is approved. */
  approvedPrice: DesignPrice | null;
  unit: Unit;
  save: FormAction;
  /** The owner can set the prices; others are told who does. */
  canSetPrices: boolean;
  /** Under the figure: the measurement passport. */
  passport: ReactNode;
  /** On the workshop sheet: the measurements. */
  sheetMeasurements: ReactNode;
  /** Above the panel's tabs: what the customer asked for, the approval. */
  panelTop?: ReactNode;
  /** Under the price: sending, the link, copying, the history. */
  actions?: ReactNode;
}

const EditorContext = createContext<{ dirty: boolean }>({ dirty: false });

/** Whether the studio has changes that aren't saved: the customer only ever sees a saved version. */
export function useStudioEditor(): { dirty: boolean } {
  return use(EditorContext);
}

const SEG = 'inline-flex gap-0.5 rounded-[22px] bg-idle-bg p-[3px]';
const SEG_BUTTON =
  'min-h-[34px] cursor-pointer rounded-full px-3 font-semibold text-muted hover:text-ink aria-pressed:bg-surface aria-pressed:text-ink aria-pressed:shadow-[0_1px_2px_rgba(0,0,0,.12)] max-wide:min-h-11';

/**
 * The design studio (prototype/studio.js): the choices on one side, the thobe from the front
 * or the back in the middle, the codes and the price on the other. The figure and the price
 * follow every choice; Save keeps them. Once the customer has seen a version, saving starts
 * the next one, which needs approval again (brief rule 4).
 */
export function StudioEditor(props: Props) {
  const { design, initialSpec, person, catalog, approvedPrice, unit, save, canSetPrices, passport, sheetMeasurements, panelTop, actions } = props;
  const t = useTranslations('studio');
  const tc = useTranslations('catalog');
  const tm = useTranslations('customers');
  const locale = useLocale();
  const ids = useId();
  const formId = `${ids}-design`;

  const [state, formAction, pending] = useActionState(save, IDLE);
  const [spec, setSpec] = useState(initialSpec);
  const [hexText, setHexText] = useState(isCustomColour(initialSpec.colour) ? initialSpec.colour : '');
  const [cardColour, setCardColour] = useState(isCustomColour(initialSpec.colour) ? null : initialSpec.colour);
  const [monogramText, setMonogramText] = useState(initialSpec.monogram);
  const [view, setView] = useState<'front' | 'back'>('front');
  const [dims, setDims] = useState(true);
  const [panel, setPanel] = useState<'spec' | 'sheet'>('spec');

  const hexPending = hexText.trim() !== '' && normalizeHex(hexText) === null;
  const monogramPending = normalizeMonogram(monogramText) === null;
  const dirty = !design || !sameSpec(spec, design.spec) || hexPending || monogramPending;

  // A confirmation goes away by itself; an error stays until the next try.
  const [dismissed, setDismissed] = useState<typeof state | null>(null);
  useEffect(() => {
    if (state.status !== 'success') return;
    const timer = setTimeout(() => setDismissed(state), 4000);
    return () => clearTimeout(timer);
  }, [state]);

  // Leaving the page loses what isn't saved.
  useEffect(() => {
    if (!dirty || !design) return;
    const warn = (e: BeforeUnloadEvent) => e.preventDefault();
    window.addEventListener('beforeunload', warn);
    return () => window.removeEventListener('beforeunload', warn);
  }, [dirty, design]);

  const change = (next: Partial<DesignSpec>) => setSpec((s) => ({ ...s, ...next }));
  const chooseCard = (code: string) => {
    setHexText('');
    setCardColour(code);
    change({ colour: code });
  };
  const undo = () => {
    if (!design) return;
    setSpec(design.spec);
    setHexText(isCustomColour(design.spec.colour) ? design.spec.colour : '');
    setCardColour(isCustomColour(design.spec.colour) ? null : design.spec.colour);
    setMonogramText(design.spec.monogram);
  };

  const look = useMemo(() => lookOf(spec, view), [spec, view]);
  const frontLook = useMemo(() => lookOf(spec, 'front'), [spec]);
  const backLook = useMemo(() => lookOf(spec, 'back'), [spec]);
  const labels = useMemo<FigureLabel[] | undefined>(() => {
    const mm = person.measurements;
    if (!mm) return undefined;
    return MEASURES.map((m, i) => ({ measure: m, number: i + 1, name: tm(`measures.${m}`), value: String(fromMm(mm[m], unit)) }));
  }, [person.measurements, unit, tm]);

  const livePrice = designPrice(spec, catalog, person.child);
  const price = design?.status === 'approved' && !dirty && approvedPrice ? approvedPrice : livePrice;
  const errors = state.errors ?? {};
  const err = (field: string) => ({ error: errors[field], errorId: `${ids}-${field}-error` });
  const shown = (k: string, current: boolean) => current || offered(catalog, k);
  const extra = (k: string) => {
    const amount = extraOf(catalog, k);
    return amount ? { extra: extraText(amount), extraLabel: t('controls.extraLong', { amount: formatMoney(amount, locale) }) } : {};
  };
  const notOffered = (k: string) => (offered(catalog, k) ? undefined : t('controls.notOffered'));
  const presets = (region: PresetRegion) => PRESETS.filter((p) => p.region === region && presetOffered(catalog, p));
  const matching = matchingPreset(spec, PRESETS.filter((p) => presetOffered(catalog, p)))?.code ?? null;
  const name = designName(tc, spec);
  const saveLabel = !design ? t('save.create') : design.status === 'draft' ? t('save.save') : t('save.saveVersion', { version: design.version + 1 });
  const showBar = dirty || (!!state.message && state !== dismissed);

  return (
    <EditorContext value={{ dirty }}>
      <div className="grid grid-cols-1 items-start gap-4 min-[721px]:grid-cols-[minmax(260px,320px)_minmax(0,1fr)] min-[1200px]:grid-cols-[minmax(270px,330px)_minmax(0,1fr)_minmax(300px,390px)]">
        {/* The choices */}
        <form
          id={formId}
          action={formAction}
          noValidate
          aria-label={t('controls.label')}
          className="flex min-w-0 flex-col gap-4 rounded-card border border-line bg-surface p-4"
        >
          <input type="hidden" name="revision" value={design?.revision ?? 0} />
          {(['sa', 'gulf'] as const).map((region) =>
            presets(region).length ? (
              <section key={region} aria-labelledby={`${ids}-${region}`} className="flex flex-col">
                <h3 id={`${ids}-${region}`} className="m-0 mb-2 text-xs font-bold text-muted">
                  {t(`controls.${region}`)}
                </h3>
                <div className="flex flex-wrap gap-2">
                  {presets(region).map((p) => (
                    <PresetButton
                      key={p.code}
                      pressed={matching === p.code}
                      onClick={() => {
                        setSpec((s) => applyPreset(s, p));
                        if (p.colour) {
                          setHexText('');
                          setCardColour(p.colour);
                        }
                      }}
                    >
                      {tc(`presets.${p.code}` as Parameters<typeof tc>[0])}
                    </PresetButton>
                  ))}
                </div>
              </section>
            ) : null,
          )}

          <ChoiceGroup title={t('controls.cloth')} {...err('cloth')}>
            <div className="flex flex-wrap gap-2">
              {CLOTHS.filter((c) => shown(key.cloth(c), spec.cloth === c)).map((c) => (
                <Pill key={c} name="cloth" value={c} checked={spec.cloth === c} onChange={() => change({ cloth: c })} marked={notOffered(key.cloth(c))} {...extra(key.cloth(c))}>
                  {tc(`cloths.${c}`)}
                </Pill>
              ))}
            </div>
          </ChoiceGroup>

          <ChoiceGroup title={t('controls.colour')} {...err('colour')}>
            <div className="flex flex-wrap gap-2">
              {COLOURS.filter((c) => shown(key.colour(c.code), spec.colour === c.code)).map((c) => (
                <Swatch
                  key={c.code}
                  name="colour"
                  value={c.code}
                  hex={c.hex}
                  label={`${tc(`colours.${c.code}`)} ${c.code}`}
                  checked={spec.colour === c.code}
                  onChange={() => chooseCard(c.code)}
                  marked={notOffered(key.colour(c.code))}
                />
              ))}
            </div>
            <p className="m-0 flex flex-wrap items-center gap-1.5 [font-variant-numeric:tabular-nums]">
              <span aria-hidden="true" className="inline-block size-3.5 rounded-full border border-line" style={{ background: colourHex(spec.colour) }} />
              <b dir="ltr">{isCustomColour(spec.colour) ? `${t('spec.custom')} ${spec.colour}` : spec.colour}</b>
              <span className="text-muted">
                · <bdi dir="ltr">{colourHex(spec.colour)}</bdi>
                {isCustomColour(spec.colour) ? null : ` · ${colourName(tc, spec.colour)}`}
              </span>
            </p>
            <label className="mt-1 flex flex-col gap-1">
              <span className="text-[12.5px] text-muted">{t('controls.customColour')}</span>
              <input
                name="customColour"
                value={hexText}
                dir="ltr"
                maxLength={7}
                autoComplete="off"
                spellCheck={false}
                placeholder="#3F5B4A"
                aria-invalid={errors.customColour || hexPending ? true : undefined}
                aria-describedby={errors.customColour ? `${ids}-customColour-error` : undefined}
                onChange={(e) => {
                  const typed = e.currentTarget.value;
                  setHexText(typed);
                  const hex = normalizeHex(typed);
                  if (hex) change({ colour: hex });
                  else if (!typed.trim() && isCustomColour(spec.colour)) change({ colour: cardColour ?? initialSpec.colour });
                }}
                className="min-h-10 w-full max-w-[200px] rounded-lg border border-line bg-surface px-2.5 text-ink placeholder:text-muted aria-invalid:border-bad max-wide:min-h-11 max-wide:text-base"
              />
              {errors.customColour ? (
                <span id={`${ids}-customColour-error`} className="text-[12.5px] font-semibold text-bad">
                  {errors.customColour}
                </span>
              ) : null}
            </label>
          </ChoiceGroup>

          <ChoiceGroup title={t('controls.pattern')} {...err('pattern')}>
            <div className="flex flex-wrap gap-2">
              {PATTERNS.filter((p) => shown(key.pattern(p), spec.pattern === p)).map((p) => (
                <Pill key={p} name="pattern" value={p} checked={spec.pattern === p} onChange={() => change({ pattern: p })} marked={notOffered(key.pattern(p))} {...extra(key.pattern(p))}>
                  {tc(`patterns.${p}`)}
                </Pill>
              ))}
            </div>
          </ChoiceGroup>

          {OPTION_GROUPS.map((g) => (
            <ChoiceGroup key={g} title={tc(`groups.${g}`)} {...err(g)}>
              <div className="flex flex-wrap gap-2">
                {(OPTIONS[g] as readonly string[])
                  .filter((o) => shown(key.option(g, o), spec.options[g] === o))
                  .map((o) => (
                    <Pill
                      key={o}
                      name={g}
                      value={o}
                      checked={spec.options[g] === o}
                      onChange={() => setSpec((s) => ({ ...s, options: { ...s.options, [g]: o } }))}
                      marked={notOffered(key.option(g, o))}
                      {...extra(key.option(g, o))}
                    >
                      {tc(`options.${g}.${o}` as Parameters<typeof tc>[0])}
                    </Pill>
                  ))}
              </div>
            </ChoiceGroup>
          ))}

          <ChoiceGroup title={t('controls.button')} {...err('button')}>
            <div className="flex flex-wrap gap-2">
              {BUTTONS.filter((b) => shown(key.button(b.code), spec.button === b.code)).map((b) => (
                <Swatch
                  key={b.code}
                  name="button"
                  value={b.code}
                  hex={b.hex}
                  label={`${tc(`buttons.${b.code}`)} ${b.code}`}
                  checked={spec.button === b.code}
                  onChange={() => change({ button: b.code })}
                  marked={notOffered(key.button(b.code))}
                />
              ))}
            </div>
          </ChoiceGroup>

          {usesTrimColour(spec) ? (
            <ChoiceGroup title={t('controls.trimColour')} {...err('trimColour')}>
              <div className="flex flex-wrap gap-2">
                {TRIM_COLOURS.filter((c) => shown(key.trimColour(c.code), spec.trimColour === c.code)).map((c) => (
                  <Swatch
                    key={c.code}
                    name="trimColour"
                    value={c.code}
                    hex={c.hex}
                    label={`${tc(`trimColours.${c.code}`)} ${c.code}`}
                    checked={spec.trimColour === c.code}
                    onChange={() => change({ trimColour: c.code })}
                    marked={notOffered(key.trimColour(c.code))}
                  />
                ))}
              </div>
            </ChoiceGroup>
          ) : (
            // Kept as it is while there is no contrast piping.
            <input type="hidden" name="trimColour" value={spec.trimColour} />
          )}

          {offered(catalog, key.monogram) || spec.monogram ? (
            <label className="flex flex-col gap-1">
              <span className="text-xs font-bold text-muted">
                {t('controls.monogram')}
                {extraOf(catalog, key.monogram) ? (
                  <i className="ms-1.5 font-medium not-italic">
                    <bdi dir="ltr">{extraText(extraOf(catalog, key.monogram))}</bdi>
                  </i>
                ) : null}
              </span>
              <input
                name="monogram"
                value={monogramText}
                maxLength={MONOGRAM_MAX}
                autoComplete="off"
                spellCheck={false}
                dir="auto"
                aria-invalid={errors.monogram || monogramPending ? true : undefined}
                aria-describedby={errors.monogram ? `${ids}-monogram-error` : undefined}
                onChange={(e) => {
                  const typed = e.currentTarget.value;
                  setMonogramText(typed);
                  const letters = normalizeMonogram(typed);
                  if (letters !== null) change({ monogram: letters });
                }}
                className="min-h-10 w-full max-w-[200px] rounded-lg border border-line bg-surface px-2.5 text-ink aria-invalid:border-bad max-wide:min-h-11 max-wide:text-base"
              />
              {errors.monogram ? (
                <span id={`${ids}-monogram-error`} className="text-[12.5px] font-semibold text-bad">
                  {errors.monogram}
                </span>
              ) : null}
            </label>
          ) : (
            <input type="hidden" name="monogram" value="" />
          )}
        </form>

        {/* The thobe: it stays in view while the choices beside it scroll. */}
        <section aria-label={t('stage.label')} className="flex min-w-0 flex-col gap-3 rounded-card border border-line bg-surface p-4 max-[720px]:-order-1 min-[721px]:self-stretch">
          <div className="max-[720px]:order-last">{passport}</div>
          <div className="flex flex-col gap-3 bg-surface min-[721px]:sticky min-[721px]:top-[77px]">
            <div className="flex flex-wrap items-center gap-2">
              <div role="group" aria-label={t('stage.views')} className={SEG}>
                {(['front', 'back'] as const).map((v) => (
                  <button key={v} type="button" aria-pressed={view === v} onClick={() => setView(v)} className={SEG_BUTTON}>
                    {t(`stage.${v}`)}
                  </button>
                ))}
              </div>
              {person.measurements ? (
                <button type="button" aria-pressed={dims} onClick={() => setDims((d) => !d)} className={buttonClass('secondary', 'sm')}>
                  {dims ? t('stage.hideMeasurements') : t('stage.showMeasurements')}
                </button>
              ) : null}
              <span className="text-[12.5px] text-muted">{t('stage.realView')}</span>
            </div>
            <div className="k-stage grid place-items-center rounded-[24px] p-2">
              <ThobeFigure
                look={look}
                measurements={person.measurements}
                labels={dims ? labels : undefined}
                label={t(view === 'front' ? 'stage.figureFront' : 'stage.figureBack', { name: person.name })}
                contain
                className="max-h-[min(58vh,660px)] min-[721px]:max-w-[440px]"
              />
            </div>
            {view === 'front' ? (
              <div className="grid grid-cols-2 gap-2.5">
                {(['neck', 'cuff'] as const).map((part) => (
                  <figure key={part} className="relative m-0 overflow-hidden rounded-lg bg-stage">
                    <ThobeFigure look={frontLook} measurements={person.measurements} crop={CLOSE_UPS[part]} label={t('stage.closeUp', { part: t(`stage.${part}`) })} />
                    <figcaption className="absolute start-2 top-1.5 rounded-full bg-surface px-2 py-px text-[11.5px] font-bold">{t(`stage.${part}`)}</figcaption>
                  </figure>
                ))}
              </div>
            ) : null}
            <p className="m-0 text-[12.5px] text-muted">{person.measurements ? t('stage.sized') : t('stage.average')}</p>
          </div>
        </section>

        {/* The codes and the price */}
        <section
          aria-labelledby={`${ids}-title`}
          className="flex min-w-0 flex-col gap-3 rounded-card border border-line bg-surface p-4 min-[721px]:col-span-full min-[1200px]:col-span-1"
        >
          <div className="flex items-start justify-between gap-2">
            <h2 id={`${ids}-title`} className="m-0 flex min-w-0 flex-col text-[15px] font-bold">
              <span dir="ltr" className="self-start">
                {design ? design.number : t('newDesign')}
              </span>
              <small className="text-[12.5px] font-medium text-muted">{name}</small>
            </h2>
            {design ? <Chip tone={STATUS_TONE[design.status]}>{tc(`statuses.${design.status}`)}</Chip> : null}
          </div>
          {panelTop}
          {design && design.status !== 'draft' ? <p className="m-0 text-[12.5px] text-muted">{t(`lock.${design.status}`)}</p> : null}
          <div role="group" aria-label={t('panel.label')} className={`${SEG} self-start`}>
            {(['spec', 'sheet'] as const).map((p) => (
              <button key={p} type="button" aria-pressed={panel === p} onClick={() => setPanel(p)} className={SEG_BUTTON}>
                {t(`panel.${p}`)}
              </button>
            ))}
          </div>

          <div hidden={panel !== 'spec'} className="flex flex-col gap-3">
            <SpecRows spec={spec} child={person.child} catalog={catalog} />
            <PriceList price={price} approved={design?.status === 'approved' && !dirty} canSetPrices={canSetPrices} />
            {actions}
          </div>

          <div hidden={panel !== 'sheet'} className="flex flex-col gap-3">
            <p className="m-0 text-[12.5px] text-muted">{t('sheet.hint')}</p>
            <div className="flex flex-col gap-2.5 rounded-lg border border-dashed border-muted p-3">
              <div className="flex items-start justify-between gap-2">
                <div className="flex min-w-0 flex-col">
                  <b className="[font-variant-numeric:tabular-nums]">
                    {design ? <bdi dir="ltr">{`${design.number} · v${design.version}`}</bdi> : t('newDesign')}
                  </b>
                  <small className="text-muted">
                    <bdi>{person.name}</bdi> · <bdi>{person.customerName}</bdi>
                  </small>
                </div>
                {design ? <Chip tone={STATUS_TONE[design.status]}>{tc(`statuses.${design.status}`)}</Chip> : null}
              </div>
              {panel === 'sheet' ? (
                <div className="grid grid-cols-2 gap-2 rounded-lg bg-stage px-3 py-1.5">
                  <ThobeFigure look={frontLook} measurements={person.measurements} label={t('stage.figureFront', { name: person.name })} />
                  <ThobeFigure look={backLook} measurements={person.measurements} label={t('stage.figureBack', { name: person.name })} />
                </div>
              ) : null}
              <SpecRows spec={spec} child={person.child} catalog={catalog} />
              {sheetMeasurements}
            </div>
            {dirty ? (
              <Note tone="late" icon="alert">
                {t('sheet.unsaved')}
              </Note>
            ) : design?.status !== 'approved' ? (
              <Note tone="late" icon="alert">
                {t('sheet.notApproved')}
              </Note>
            ) : null}
          </div>
        </section>
      </div>

      {showBar ? (
        <div className="sticky bottom-[calc(76px+env(safe-area-inset-bottom))] z-10 flex flex-wrap items-center gap-3 rounded-card border border-line bg-surface p-3 shadow-card wide:bottom-4">
          <div className="min-w-0 flex-[1_1_220px]">
            {state.status === 'error' && state.message ? (
              <p role="alert" className="m-0 font-semibold text-bad">
                {state.message}
                {state.link ? (
                  <>
                    {' '}
                    <Link href={state.link.href} className="text-inherit underline underline-offset-4">
                      {state.link.label}
                    </Link>
                  </>
                ) : null}
              </p>
            ) : dirty ? (
              <p role="status" className="m-0 font-semibold">
                {design ? t('save.unsaved') : t('save.notSaved')}
              </p>
            ) : (
              <p role="status" className="m-0 font-semibold text-good">
                {state.message}
              </p>
            )}
          </div>
          {dirty && design ? (
            <button type="button" onClick={undo} className={buttonClass('quiet', 'sm')}>
              {t('save.undo')}
            </button>
          ) : null}
          {dirty ? (
            <button type="submit" form={formId} disabled={pending} aria-disabled={pending} className={buttonClass('primary', 'md')}>
              <Icon name="check" size={18} />
              {saveLabel}
            </button>
          ) : null}
        </div>
      ) : null}
    </EditorContext>
  );
}

/** The design as codes (dzSpecRows): what the customer approves and the workshop reads. */
function SpecRows({ spec, child, catalog }: { spec: DesignSpec; child: boolean; catalog: ShopCatalog }) {
  const t = useTranslations('studio');
  const tc = useTranslations('catalog');
  const swatch = (hex: string) => <span aria-hidden="true" className="inline-block size-3 flex-none rounded-full border border-line align-[-1px]" style={{ background: hex }} />;
  const rows: { term: string; value: ReactNode }[] = [
    { term: t('spec.garment'), value: tc(child && catalog.kidThobe !== null ? 'garments.kid_thobe' : 'garments.thobe') },
    { term: t('spec.cloth'), value: tc(`cloths.${spec.cloth}`) },
    {
      term: t('spec.colourCode'),
      value: (
        <>
          {swatch(colourHex(spec.colour))} <bdi dir="ltr">{isCustomColour(spec.colour) ? `${t('spec.custom')} ${spec.colour}` : spec.colour}</bdi>
          {isCustomColour(spec.colour) ? null : (
            <>
              {' · '}
              <bdi dir="ltr">{colourHex(spec.colour)}</bdi> · {colourName(tc, spec.colour)}
            </>
          )}
        </>
      ),
    },
    { term: t('spec.weave'), value: tc(`patterns.${spec.pattern}`) },
    ...OPTION_GROUPS.map((g) => ({ term: tc(`groups.${g}`), value: tc(`options.${g}.${spec.options[g]}` as Parameters<typeof tc>[0]) })),
    {
      term: t('spec.buttons'),
      value: (
        <>
          {swatch(buttonHex(spec.button))} <bdi dir="ltr">{spec.button}</bdi> · {tc(`buttons.${spec.button}`)}
        </>
      ),
    },
  ];
  if (usesTrimColour(spec)) {
    rows.push({
      term: t('spec.trimColour'),
      value: (
        <>
          {swatch(trimHex(spec.trimColour))} <bdi dir="ltr">{spec.trimColour}</bdi> · {tc(`trimColours.${spec.trimColour}`)}
        </>
      ),
    });
  }
  rows.push({
    term: t('spec.thread'),
    value: (
      <>
        <bdi dir="ltr">{threadCode(spec.colour)}</bdi> · {t('spec.threadMatched')}
      </>
    ),
  });
  if (spec.monogram) rows.push({ term: t('spec.monogram'), value: <bdi>{spec.monogram}</bdi> });

  return (
    <dl className="m-0 flex flex-col">
      {rows.map((r) => (
        <div key={r.term} className="flex justify-between gap-4 border-b border-line py-2 last:border-b-0">
          <dt className="text-muted">{r.term}</dt>
          <dd className="m-0 text-end font-semibold">{r.value}</dd>
        </div>
      ))}
    </dl>
  );
}

/** The price lines and the total, VAT included (dzLines). */
function PriceList({ price, approved, canSetPrices }: { price: DesignPrice | null; approved: boolean; canSetPrices: boolean }) {
  const t = useTranslations('studio');
  const tc = useTranslations('catalog');
  const locale = useLocale();
  if (!price) {
    return (
      <Note tone="late" icon="alert">
        {t('price.none')}
        {canSetPrices ? (
          <>
            {' '}
            <Link href="/settings/catalog" className="text-inherit underline underline-offset-4">
              {t('price.setPrices')}
            </Link>
          </>
        ) : null}
      </Note>
    );
  }
  return (
    <div className="flex flex-col gap-1">
      <dl className="m-0 flex flex-col">
        {price.lines.map((line, i) => (
          <div key={i} className="flex justify-between gap-4 border-b border-line py-2">
            <dt className="text-muted">{priceLineName(tc, line, (text) => t('price.monogram', { text }))}</dt>
            <dd className="m-0 text-end font-semibold [font-variant-numeric:tabular-nums]">{formatMoney(line.amount, locale)}</dd>
          </div>
        ))}
        <div className="flex justify-between gap-4 py-2 text-base font-bold">
          <dt>{t('price.total')}</dt>
          <dd className="m-0 text-end [font-variant-numeric:tabular-nums]">{formatMoney(price.total, locale)}</dd>
        </div>
      </dl>
      {approved ? <p className="m-0 text-[12.5px] text-muted">{t('price.approvedAt')}</p> : null}
    </div>
  );
}
