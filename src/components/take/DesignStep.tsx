'use client';

import { useLocale, useTranslations } from 'next-intl';
import Link from 'next/link';
import { useRouter } from 'next/navigation';
import { useEffect, useId, useMemo, useState, type ReactNode } from 'react';
import { Pill, PresetButton, Swatch } from '@/components/studio/Choices';
import { CustomerScreen, type ScreenMessages } from '@/components/studio/CustomerScreen';
import type { EditorPerson } from '@/components/studio/StudioEditor';
import type { CounterState } from '@/components/studio/state';
import { colourName, extraText, STATUS_TONE } from '@/components/studio/text';
import { lookOf } from '@/components/thobe/spec';
import { ThobeFigure } from '@/components/thobe/ThobeFigure';
import { Chip } from '@/components/ui/Chip';
import { Icon } from '@/components/ui/Icon';
import { Note } from '@/components/ui/Note';
import {
  applyPreset,
  CLOTHS,
  COLOURS,
  designPrice,
  extraOf,
  isCustomColour,
  key,
  matchingPreset,
  offered,
  OPTIONS,
  PRESETS,
  presetOffered,
  sameSpec,
  type DesignOptions,
  type DesignPrice,
  type DesignSpec,
  type ShopCatalog,
} from '@/domain/catalog';
import type { DesignStatus } from '@/domain/design';
import { formatMoney } from '@/i18n/format';
import { TakeFoot } from './TakeFoot';

export interface StepDesign {
  id: string;
  /** D-201 */
  number: string;
  status: DesignStatus;
  version: number;
  revision: number;
  /** As saved */
  spec: DesignSpec;
  /** The approved version's signature, to show again on the customer screen */
  signatureUrl: string | null;
}

/** The options of the prototype's phone app; the rest of the design stays as it is. */
const GROUPS = ['collar', 'placket', 'cuff', 'pocket', 'fit'] as const satisfies readonly (keyof DesignOptions)[];

type Group = (typeof GROUPS)[number];

/**
 * Step 3 (prototype/mobile.js): the thobe stays in view while the style, colour, cloth and main
 * options scroll by, with the price at the foot. Nothing is kept until the customer approves it
 * with their signature on the customer screen, which saves and approves it in one go.
 */
export function DesignStep({
  design,
  initialSpec,
  person,
  catalog,
  approvedPrice,
  approve,
  shop,
  screenMessages,
  orderHref,
  notes,
}: {
  /** The person's open design, continued; none starts a new one */
  design: StepDesign | null;
  /** The design as saved, or a new one's defaults */
  initialSpec: DesignSpec;
  person: EditorPerson;
  catalog: ShopCatalog;
  /** The price the design was approved at, while it is approved */
  approvedPrice: DesignPrice | null;
  approve: (state: CounterState, data: FormData) => Promise<CounterState>;
  shop: { nameAr: string; nameEn: string | null };
  screenMessages: ScreenMessages;
  /** Step 4, without the design */
  orderHref: string;
  /** What the page has to say first: the measurements saved, the customer's note */
  notes: ReactNode;
}) {
  const t = useTranslations();
  const tc = useTranslations('catalog');
  const locale = useLocale();
  const router = useRouter();
  const [spec, setSpec] = useState(initialSpec);
  const [view, setView] = useState<'front' | 'back'>('front');
  // The customer screen while it is open; each opening starts it afresh.
  const [screen, setScreen] = useState(0);
  const top = useHeaderHeight();
  const look = useMemo(() => lookOf(spec, view), [spec, view]);

  const dirty = !design || !sameSpec(spec, design.spec);
  const approvedAsIs = design?.status === 'approved' && !dirty;
  const livePrice = designPrice(spec, catalog, person.child);
  const price = approvedAsIs && approvedPrice ? approvedPrice : livePrice;
  const offeredPresets = PRESETS.filter((p) => presetOffered(catalog, p));
  const matching = matchingPreset(spec, offeredPresets)?.code ?? null;
  const shown = (k: string, chosen: boolean) => chosen || offered(catalog, k);
  const marked = (k: string) => (offered(catalog, k) ? undefined : t('studio.controls.notOffered'));
  const extra = (k: string) => {
    const amount = extraOf(catalog, k);
    return amount ? { extra: extraText(amount), extraLabel: t('studio.controls.extraLong', { amount: formatMoney(amount, locale) }) } : {};
  };
  const change = (next: Partial<DesignSpec>) => setSpec((s) => ({ ...s, ...next }));
  const option = <G extends keyof DesignOptions>(group: G, value: DesignOptions[G]) => setSpec((s) => ({ ...s, options: { ...s.options, [group]: value } }));
  const optionName = (g: Group, o: string) => tc(`options.${g}.${o}` as Parameters<typeof tc>[0]);

  return (
    <div className="flex flex-1 flex-col gap-3">
      {/* A band of the page's colour: the choices pass under it, not around the thobe. */}
      <div className="sticky z-10 -mx-4 bg-bg px-4 pb-1" style={{ top }}>
        <div className="k-stage relative rounded-card px-14 py-1">
          <ThobeFigure
            look={look}
            measurements={person.measurements}
            label={t(view === 'front' ? 'studio.stage.figureFront' : 'studio.stage.figureBack', { name: person.name })}
            contain
            className="mx-auto max-h-[min(250px,30vh)]"
          />
          <span className="absolute start-2 top-2">
            <Chip tone={design && !dirty ? STATUS_TONE[design.status] : 'idle'}>{design && !dirty ? tc(`statuses.${design.status}`) : t('studio.newDesign')}</Chip>
          </span>
          <div role="group" aria-label={t('studio.stage.views')} className="absolute end-2 bottom-2 inline-flex gap-0.5 rounded-[22px] bg-idle-bg p-[3px]">
            {(['front', 'back'] as const).map((v) => (
              <button
                key={v}
                type="button"
                aria-pressed={view === v}
                onClick={() => setView(v)}
                className="min-h-[30px] cursor-pointer rounded-full px-2.5 text-xs font-semibold text-muted hover:text-ink aria-pressed:bg-surface aria-pressed:text-ink max-wide:min-h-9"
              >
                {t(`studio.stage.${v}`)}
              </button>
            ))}
          </div>
        </div>
      </div>

      {notes}
      {approvedAsIs ? (
        <Note tone="good" icon="check">
          {t('phoneOrder.design.approved')}
        </Note>
      ) : (
        <p className="m-0 text-[12.5px] text-muted">{t('phoneOrder.design.unsaved')}</p>
      )}

      <Row title={t('phoneOrder.design.style')} role="group">
        {offeredPresets
          .filter((p) => p.region === 'sa')
          .map((p) => (
            <PresetButton key={p.code} pressed={matching === p.code} onClick={() => setSpec((s) => applyPreset(s, p))}>
              {tc(`presets.${p.code}` as Parameters<typeof tc>[0])}
            </PresetButton>
          ))}
      </Row>

      <Row
        title={
          <>
            {t('phoneOrder.design.colour')} · <bdi dir="ltr">{spec.colour}</bdi>
            {isCustomColour(spec.colour) ? null : ` ${colourName(tc, spec.colour)}`}
          </>
        }
      >
        {COLOURS.filter((c) => shown(key.colour(c.code), spec.colour === c.code)).map((c) => (
          <Swatch
            key={c.code}
            name="take-colour"
            value={c.code}
            hex={c.hex}
            label={`${colourName(tc, c.code)} ${c.code}`}
            checked={spec.colour === c.code}
            onChange={() => change({ colour: c.code })}
            marked={marked(key.colour(c.code))}
          />
        ))}
      </Row>

      <Row title={t('phoneOrder.design.cloth')}>
        {CLOTHS.filter((c) => shown(key.cloth(c), spec.cloth === c)).map((c) => (
          <Pill key={c} name="take-cloth" value={c} checked={spec.cloth === c} onChange={() => change({ cloth: c })} marked={marked(key.cloth(c))} {...extra(key.cloth(c))}>
            {tc(`cloths.${c}`)}
          </Pill>
        ))}
      </Row>

      {GROUPS.map((g) => (
        <Row key={g} title={tc(`groups.${g}`)}>
          {(OPTIONS[g] as readonly string[])
            .filter((o) => shown(key.option(g, o), spec.options[g] === o))
            .map((o) => (
              <Pill
                key={o}
                name={`take-${g}`}
                value={o}
                checked={spec.options[g] === o}
                onChange={() => option(g, o as DesignOptions[typeof g])}
                marked={marked(key.option(g, o))}
                {...extra(key.option(g, o))}
              >
                {optionName(g, o)}
              </Pill>
            ))}
        </Row>
      ))}

      {livePrice ? null : (
        <Note tone="late" icon="alert">
          {t('studio.price.none')}
        </Note>
      )}

      <TakeFoot>
        <div className="flex items-baseline justify-between gap-3">
          <span className="text-[12.5px] text-muted">{t(catalog.vat ? 'phoneOrder.design.vat' : 'phoneOrder.design.price')}</span>
          <b className="text-2xl [font-variant-numeric:tabular-nums]">{price ? formatMoney(price.total, locale) : '–'}</b>
        </div>
        {approvedAsIs && design ? (
          <Link href={`${orderHref}?design=${design.id}`} className="k-next">
            {t('phoneOrder.design.toOrder')}
          </Link>
        ) : (
          <button type="button" disabled={!livePrice} onClick={() => setScreen((n) => n + 1)} className="k-next">
            <Icon name="screen" />
            {t('phoneOrder.design.show')}
          </button>
        )}
      </TakeFoot>

      {screen ? (
        <CustomerScreen
          key={screen}
          step="design"
          next="order"
          onClose={(approved) => {
            setScreen(0);
            if (approved) router.push(`${orderHref}?design=${approved.id}`);
          }}
          spec={spec}
          onPreset={(p) => setSpec((s) => applyPreset(s, p))}
          onColour={(code) => change({ colour: code })}
          onOption={option}
          personName={person.name}
          child={person.child}
          measurements={person.measurements}
          catalog={catalog}
          price={livePrice}
          design={design ? { id: design.id, number: design.number, version: design.version, revision: design.revision, signatureUrl: design.signatureUrl } : null}
          shop={shop}
          messages={screenMessages}
          approve={approve}
        />
      ) : null}
    </div>
  );
}

/**
 * One row of choices (prototype .mb-r): its title, then the choices in a line that scrolls
 * sideways, edge to edge. Radio choices make a radio group; presets are buttons.
 */
function Row({ title, role = 'radiogroup', children }: { title: ReactNode; role?: 'radiogroup' | 'group'; children: ReactNode }) {
  const id = useId();
  return (
    <div className="min-w-0">
      <h2 id={id} className="m-0 mb-1.5 text-xs font-bold text-muted">
        {title}
      </h2>
      {/* One line to swipe on a phone; on a wide screen, where a mouse can't swipe, the choices wrap. */}
      <div role={role} aria-labelledby={id} className="-mx-4 flex gap-2 overflow-x-auto px-4 pt-[3px] pb-1.5 *:flex-none wide:flex-wrap">
        {children}
      </div>
    </div>
  );
}

/** The height of the step's header: the thobe stays just under it while the choices scroll. */
function useHeaderHeight(): number {
  const [height, setHeight] = useState(0);
  useEffect(() => {
    const header = document.querySelector<HTMLElement>('[data-take-header]');
    if (!header) return;
    const measure = () => setHeight(header.offsetHeight);
    measure();
    const observer = new ResizeObserver(measure);
    observer.observe(header);
    return () => observer.disconnect();
  }, []);
  return height;
}
