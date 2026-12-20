'use client';

import { useLocale, useTranslations } from 'next-intl';
import { useEffect, useId, useRef, useState, type KeyboardEvent, type PointerEvent } from 'react';
import { PHONE_SHOT, SCREENS, SHOT, shotPath } from './content';
import { useReducedMotion } from './DesignContext';
import s from './landing.module.css';

/** How long each screen stays before the next, in milliseconds (the tab's gold line fills meanwhile). */
const DWELL = 5000;

/**
 * The demo shop's screens, captured from the product, in a frame that leans in 3D, with the
 * owner's phone beside it. The tabs move on by themselves while the frame is on screen and
 * nobody points at it; choosing a tab stops that.
 */
export function ScreensShow() {
  const t = useTranslations('landing.screens');
  const names = useTranslations('nav.sections');
  const locale = useLocale();
  const still = useReducedMotion();
  const id = useId();
  const [current, setCurrent] = useState(0);
  const [previous, setPrevious] = useState<number | null>(null);
  const [auto, setAuto] = useState(true);
  const [hold, setHold] = useState(false);
  const [seen, setSeen] = useState(false);
  const show = useRef<HTMLDivElement>(null);
  const incoming = useRef<HTMLImageElement>(null);
  const outgoing = useRef<HTMLImageElement>(null);
  const tabs = useRef<(HTMLButtonElement | null)[]>([]);
  const playing = auto && !still;

  const go = (next: number) => {
    if (next === current) return;
    setPrevious(current);
    setCurrent(next);
  };

  // The frame counts as seen when a third of it is on screen.
  useEffect(() => {
    const el = show.current;
    if (!el || still) return;
    const watch = new IntersectionObserver(([entry]) => setSeen(entry?.isIntersecting ?? false), { threshold: 0.35 });
    watch.observe(el);
    return () => watch.disconnect();
  }, [still]);

  // The next screen, after a while on this one.
  useEffect(() => {
    if (!playing || !seen || hold) return;
    const timer = window.setTimeout(() => {
      setPrevious(current);
      setCurrent((current + 1) % SCREENS.length);
    }, DWELL);
    return () => window.clearTimeout(timer);
  }, [playing, seen, hold, current]);

  // The new screen turns in, the old one turns away.
  useEffect(() => {
    const coming = incoming.current;
    const going = outgoing.current;
    if (previous === null || !coming || still) return;
    const forward = current > previous ? 1 : -1;
    const dir = forward * (document.documentElement.dir === 'rtl' ? -1 : 1);
    const turnIn = coming.animate(
      [
        { transform: `translateX(${dir * 18}%) rotateY(${dir * -38}deg) scale(.92)`, opacity: 0 },
        { transform: 'none', opacity: 1 },
      ],
      { duration: 700, easing: 'cubic-bezier(.2,.7,.2,1)' },
    );
    const turnOut = going?.animate(
      [
        { transform: 'none', opacity: 1 },
        { transform: `translateX(${dir * -14}%) rotateY(${dir * 30}deg) scale(.94)`, opacity: 0 },
      ],
      { duration: 600, easing: 'ease-in', fill: 'forwards' },
    );
    return () => {
      turnIn.cancel();
      turnOut?.cancel();
    };
  }, [current, previous, still]);

  const pick = (i: number) => {
    setAuto(false);
    go(i);
  };

  const keys = (e: KeyboardEvent<HTMLButtonElement>) => {
    const rtl = document.documentElement.dir === 'rtl';
    const step = { ArrowRight: rtl ? -1 : 1, ArrowLeft: rtl ? 1 : -1 }[e.key];
    const to = e.key === 'Home' ? 0 : e.key === 'End' ? SCREENS.length - 1 : step === undefined ? null : (current + step + SCREENS.length) % SCREENS.length;
    if (to === null) return;
    e.preventDefault();
    pick(to);
    tabs.current[to]?.focus();
  };

  const lean = (e: PointerEvent<HTMLDivElement>) => {
    if (e.pointerType === 'touch' || still) return;
    const el = e.currentTarget;
    const r = el.getBoundingClientRect();
    el.style.setProperty('--ty', `${((e.clientX - r.x) / r.width - 0.5) * 10}deg`);
    el.style.setProperty('--tx', `${((e.clientY - r.y) / r.height - 0.5) * -7}deg`);
  };
  const straighten = (e: PointerEvent<HTMLDivElement>) => {
    setHold(false);
    e.currentTarget.style.setProperty('--ty', '0deg');
    e.currentTarget.style.setProperty('--tx', '0deg');
  };

  const screen = SCREENS[current] ?? 'dashboard';
  const before = previous === null ? null : (SCREENS[previous] ?? null);

  return (
    <div onFocus={() => setHold(true)} onBlur={() => setHold(false)}>
      <div ref={show} className={s.show3d} onPointerMove={lean} onPointerEnter={() => setHold(true)} onPointerLeave={straighten}>
        <div className={s.frame}>
          <div className={s.chrome} aria-hidden="true">
            <i />
            <i />
            <i />
            <span>{t('chrome')}</span>
          </div>
          <div className={s.shots} role="tabpanel" id={`${id}-panel`} aria-labelledby={`${id}-${screen}`}>
            {before && before !== screen && !still ? (
              // eslint-disable-next-line @next/next/no-img-element -- captures already sized for this frame
              <img ref={outgoing} key={`out-${before}`} src={shotPath(before, locale)} alt="" aria-hidden="true" width={SHOT.width} height={SHOT.height} />
            ) : null}
            {/* eslint-disable-next-line @next/next/no-img-element -- captures already sized for this frame */}
            <img ref={incoming} key={screen} src={shotPath(screen, locale)} alt={names(screen)} width={SHOT.width} height={SHOT.height} />
          </div>
        </div>
        <div className={s.phone3d} aria-hidden="true">
          {/* eslint-disable-next-line @next/next/no-img-element -- a capture already sized for this frame */}
          <img src={shotPath('phone', locale)} alt="" width={PHONE_SHOT.width} height={PHONE_SHOT.height} loading="lazy" />
        </div>
      </div>
      <div className={s.tabs} role="tablist" aria-label={t('tabs')} data-auto={playing ? '' : undefined} data-hold={hold || !seen ? '' : undefined}>
        {SCREENS.map((key, i) => (
          <button
            key={key}
            ref={(el) => {
              tabs.current[i] = el;
            }}
            type="button"
            role="tab"
            id={`${id}-${key}`}
            aria-selected={i === current}
            aria-controls={`${id}-panel`}
            tabIndex={i === current ? 0 : -1}
            className={s.tab}
            onClick={() => pick(i)}
            onKeyDown={keys}
          >
            {names(key)}
          </button>
        ))}
      </div>
      <p className={s.shotCap} aria-live={playing ? 'off' : 'polite'}>
        {t(`captions.${screen}`)}
      </p>
    </div>
  );
}
