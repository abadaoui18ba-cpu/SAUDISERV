'use client';

import { useLocale, useTranslations } from 'next-intl';
import { useEffect, useId, useRef, useState, type KeyboardEvent, type ReactNode } from 'react';
import type { ModuleName } from '@/domain/modules';
import { SECTION_PAGES, SECTION_POINTS, SHOT, sectionShotPath } from './content';
import { useReducedMotion } from './DesignContext';
import s from './landing.module.css';

/** How long each of a section's screens stays, in milliseconds (the gold line under its name fills meanwhile). */
const DWELL = 4600;

/** The languages a worker's attendance page speaks, each in its own script. */
const WORKER_LANGUAGES = ['العربية', 'English', 'اردو', 'বাংলা', 'हिन्दी'];

/** The squares of the invoice's drawn code: a pattern, not a code anyone can read. */
const CODE = '111010111100010001101110101000111010101100000111011101010001110100010111001101001';

/** How full each drawn roll is with cloth held for orders. */
const ROLLS = [62, 38, 80];

/** The drawn shelf: how many of each thing are left, of its places. */
const SHELF = [
  ['shemagh', 6],
  ['igal', 1],
  ['perfume', 4],
] as const;
const PLACES = [0, 1, 2, 3, 4, 5, 6, 7];

/** The month as bars: [share of sales, where it starts], in the order sales, cloth, wages, expenses, profit. */
const MONTH = [
  ['sales', 100, 0],
  ['cloth', 26, 74],
  ['wages', 30, 44],
  ['expenses', 18, 26],
  ['profit', 26, 0],
] as const;

const bold = (chunks: ReactNode) => <b>{chunks}</b>;

/**
 * Khayt's sections, one at a time: what each does in five points, a small drawing, and the
 * demo shop's own screens of it turning by themselves while they are on screen. Choosing a
 * screen, or Pause, stops them.
 */
export function SectionsShow({ sections }: { sections: readonly ModuleName[] }) {
  const t = useTranslations('landing.sections');
  const chrome = useTranslations('landing.screens')('chrome');
  const locale = useLocale();
  const still = useReducedMotion();
  const id = useId();
  const [section, setSection] = useState<ModuleName>(sections[0] ?? 'stock');
  const [view, setView] = useState(0);
  const [stopped, setStopped] = useState(false);
  const [seen, setSeen] = useState(false);
  const panel = useRef<HTMLDivElement>(null);
  const tabs = useRef<(HTMLButtonElement | null)[]>([]);
  const views = SECTION_PAGES[section].length;
  const playing = !stopped && !still && seen;

  useEffect(() => {
    const el = panel.current;
    if (!el || still) return;
    const watch = new IntersectionObserver(([entry]) => setSeen(entry?.isIntersecting ?? false), { threshold: 0.25 });
    watch.observe(el);
    return () => watch.disconnect();
  }, [still]);

  useEffect(() => {
    if (!playing) return;
    const timer = window.setTimeout(() => setView((v) => (v + 1) % views), DWELL);
    return () => window.clearTimeout(timer);
  }, [playing, view, views, section]);

  const open = (next: ModuleName) => {
    setSection(next);
    setView(0);
  };

  const keys = (e: KeyboardEvent<HTMLButtonElement>) => {
    const rtl = document.documentElement.dir === 'rtl';
    const at = sections.indexOf(section);
    const step = { ArrowRight: rtl ? -1 : 1, ArrowLeft: rtl ? 1 : -1, ArrowDown: 1, ArrowUp: -1 }[e.key];
    const to = e.key === 'Home' ? 0 : e.key === 'End' ? sections.length - 1 : step === undefined ? null : (at + step + sections.length) % sections.length;
    if (to === null) return;
    e.preventDefault();
    const next = sections[to];
    if (!next) return;
    open(next);
    tabs.current[to]?.focus();
    tabs.current[to]?.scrollIntoView({ block: 'nearest', inline: 'nearest' });
  };

  const art = (key: string) => t(`items.${section}.art.${key}` as Parameters<typeof t>[0]);

  return (
    <div className={s.mods}>
      <div className={s.modList} role="tablist" aria-label={t('tabs')}>
        {sections.map((name, i) => (
          <button
            key={name}
            ref={(el) => {
              tabs.current[i] = el;
            }}
            type="button"
            role="tab"
            id={`${id}-${name}`}
            aria-selected={name === section}
            aria-controls={`${id}-panel`}
            tabIndex={name === section ? 0 : -1}
            className={s.modBtn}
            onClick={() => open(name)}
            onKeyDown={keys}
          >
            <b>{t(`items.${name}.name`)}</b>
            <small>{t(`items.${name}.line`)}</small>
            <span className={s.tog} aria-hidden="true" />
          </button>
        ))}
      </div>

      <div ref={panel} className={s.modPanel} role="tabpanel" id={`${id}-panel`} aria-labelledby={`${id}-${section}`} tabIndex={0}>
        <div>
          <h3 className={s.modName}>{t(`items.${section}.name`)}</h3>
          <p className={s.modLede}>{t(`items.${section}.lede`)}</p>
          <ul className={s.modFeats}>
            {SECTION_POINTS.map((n) => (
              <li key={n}>{t.rich(`items.${section}.points.${n}`, { b: bold })}</li>
            ))}
          </ul>
        </div>

        <figure className={s.vizBox}>
          {/* Redrawn for each section, so its small animation plays again. */}
          <div key={section} className={s.viz} aria-hidden="true">
            {section === 'stock' ? (
              <>
                <span className={s.vizTitle}>{art('title')}</span>
                {ROLLS.map((held, i) => (
                  <div key={held} className={s.roll} style={{ '--d': i } as React.CSSProperties}>
                    <i />
                    <div className={s.bar}>
                      <u style={{ inlineSize: `${held}%` }} />
                    </div>
                  </div>
                ))}
                <div className={s.legend}>
                  <span data-held="">{art('held')}</span>
                  <span>{art('free')}</span>
                </div>
              </>
            ) : null}
            {section === 'buy' ? (
              <>
                <bdi className={`${s.vizTitle} ${s.figure}`}>PO-1</bdi>
                <ol className={s.vizSteps}>
                  {(['ordered', 'received', 'invoice', 'paid'] as const).map((step, i) => (
                    <li key={step} data-next={step === 'paid' ? '' : undefined} style={{ '--d': i } as React.CSSProperties}>
                      <div>
                        {art(step)}
                        <small>{art(`${step}Note`)}</small>
                      </div>
                    </li>
                  ))}
                </ol>
              </>
            ) : null}
            {section === 'retail' ? (
              <>
                <span className={s.vizTitle}>{art('title')}</span>
                <div className={s.shelf}>
                  {SHELF.map(([key, left], i) => (
                    <div key={key} className={s.shelfRow}>
                      <span>{art(key)}</span>
                      <div>
                        {PLACES.map((n) => (
                          <i key={n} data-on={n < left ? '' : undefined} style={{ '--d': i + n / 4 } as React.CSSProperties} />
                        ))}
                      </div>
                    </div>
                  ))}
                </div>
                <div className={s.legend}>
                  <span data-held="">{art('left')}</span>
                  <span>{art('sold')}</span>
                </div>
                <span className={s.pill}>{art('low')}</span>
              </>
            ) : null}
            {section === 'team' ? (
              <div className={s.checkin}>
                <div className={s.checkOk}>✓</div>
                <b>{art('done')}</b>
                <small>{art('note')}</small>
                <div className={s.langs}>
                  {WORKER_LANGUAGES.map((name, i) => (
                    <span key={name} style={{ '--d': i + 2 } as React.CSSProperties}>
                      {name}
                    </span>
                  ))}
                </div>
              </div>
            ) : null}
            {section === 'books' ? (
              <>
                <span className={s.vizTitle}>{art('title')}</span>
                <div className={s.wf}>
                  {MONTH.map(([key, share, from], i) => (
                    <div key={key} className={s.wfRow}>
                      <span>{art(key)}</span>
                      <u data-kind={key === 'sales' ? undefined : key === 'profit' ? 'profit' : 'cost'} style={{ '--w': `${share}%`, '--o': `${from}%`, '--d': i } as React.CSSProperties} />
                    </div>
                  ))}
                </div>
              </>
            ) : null}
            {section === 'reach' ? (
              <>
                <span className={s.pill}>{art('eid')}</span>
                <div className={s.card5}>
                  <span className={s.vizTitle}>{art('card')}</span>
                  <div className={s.stamps}>
                    {[1, 2, 3, 4].map((n, i) => (
                      <i key={n} data-on="" style={{ '--d': i } as React.CSSProperties}>
                        {n}
                      </i>
                    ))}
                    <i data-gift="">5</i>
                  </div>
                  <small>{art('fifth')}</small>
                </div>
              </>
            ) : null}
            {section === 'einv' ? (
              <>
                <div className={s.inv}>
                  <span className={s.vizTitle}>{art('title')}</span>
                  <div className={s.invLine} style={{ inlineSize: '80%' }} />
                  <div className={s.invLine} style={{ inlineSize: '55%' }} />
                  <hr />
                  <div className={s.invLine} style={{ inlineSize: '65%' }} />
                  <div className={s.qr}>
                    {Array.from(CODE).map((bit, i) => (
                      <i key={i} data-on={bit === '1' ? '' : undefined} style={{ animationDelay: `${i * 9}ms` }} />
                    ))}
                  </div>
                </div>
                <div className={s.chain}>
                  <span style={{ '--d': 5 } as React.CSSProperties}>{art('stamped')}</span>
                  <span style={{ '--d': 7 } as React.CSSProperties}>{art('reported')}</span>
                </div>
              </>
            ) : null}
          </div>
          <figcaption className={s.vizCap}>{t('drawing')}</figcaption>
        </figure>

        <div className={s.modScreen}>
          <div key={section} className={s.mframe}>
            <div className={s.chrome} aria-hidden="true">
              <i />
              <i />
              <i />
              <span>{chrome}</span>
            </div>
            <div className={s.mstack} data-run={playing ? '' : undefined}>
              {SECTION_PAGES[section].map((page, i) => (
                // eslint-disable-next-line @next/next/no-img-element -- captures already sized for this frame
                <img
                  key={page}
                  src={sectionShotPath(section, i + 1, locale)}
                  alt={i === view ? `${t(`items.${section}.name`)}: ${t(`items.${section}.views.${i + 1}` as Parameters<typeof t>[0])}` : ''}
                  aria-hidden={i === view ? undefined : true}
                  data-on={i === view ? '' : undefined}
                  width={SHOT.width}
                  height={SHOT.height}
                  loading="lazy"
                  decoding="async"
                />
              ))}
            </div>
          </div>
          <div className={s.mviews} role="group" aria-label={t('views')} data-run={playing ? '' : undefined}>
            {SECTION_PAGES[section].map((page, i) => (
              <button
                key={page}
                type="button"
                className={s.mview}
                aria-pressed={i === view}
                onClick={() => {
                  setStopped(true);
                  setView(i);
                }}
              >
                {t(`items.${section}.views.${i + 1}` as Parameters<typeof t>[0])}
                <i key={`${section}-${view}`} />
              </button>
            ))}
            {still ? null : (
              <button type="button" className={s.mpause} onClick={() => setStopped((v) => !v)}>
                {t(stopped ? 'play' : 'pause')}
              </button>
            )}
          </div>
          <p className={s.vizCap}>{t('real')}</p>
        </div>
      </div>
    </div>
  );
}
