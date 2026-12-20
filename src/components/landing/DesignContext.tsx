'use client';

import { useLocale, useTranslations } from 'next-intl';
import { createContext, use, useState, useSyncExternalStore, type ReactNode } from 'react';
import { FIRST_DESIGN, hasTassel, SHOW, type TagDesign } from './content';

interface DesignState {
  design: TagDesign;
  /** The design's version on the sample link: a change after approval starts the next one. */
  version: number;
  /** When the sample link was approved, as the card shows it; null until then. */
  approvedAt: string | null;
  /** Whether the hero's show is turning through its designs. */
  playing: boolean;
  /** The show's design last shown. */
  show: number;
}

interface DesignContextValue extends DesignState {
  /** The visitor picks a choice on the tag: the show stops. */
  choose: <K extends keyof TagDesign>(key: K, value: TagDesign[K]) => void;
  /** The show moves on to its next design. */
  showNext: () => void;
  approve: (at: string) => void;
  setPlaying: (playing: boolean) => void;
}

const Context = createContext<DesignContextValue | null>(null);

/** A new design: after approval it is a new version, waiting for a new signature (as in the studio). */
const changed = (state: DesignState, design: TagDesign): DesignState =>
  state.approvedAt === null ? { ...state, design } : { ...state, design, version: state.version + 1, approvedAt: null };

/**
 * The one thobe of the page: designed on the hero's tag, turned by the show, approved on the
 * sample link further down. Kept in this page only.
 */
export function DesignProvider({ children }: { children: ReactNode }) {
  const [state, setState] = useState<DesignState>({ design: FIRST_DESIGN, version: 1, approvedAt: null, playing: true, show: 0 });
  const value: DesignContextValue = {
    ...state,
    choose: (key, choice) =>
      setState((s) => (s.design[key] === choice ? { ...s, playing: false } : { ...changed(s, { ...s.design, [key]: choice }), playing: false })),
    showNext: () =>
      setState((s) => {
        const show = (s.show + 1) % SHOW.length;
        return { ...changed(s, SHOW[show] ?? FIRST_DESIGN), show };
      }),
    approve: (at) => setState((s) => ({ ...s, approvedAt: at, playing: false })),
    setPlaying: (playing) => setState((s) => ({ ...s, playing })),
  };
  return <Context value={value}>{children}</Context>;
}

export function useDesign(): DesignContextValue {
  const value = use(Context);
  if (!value) throw new Error('useDesign needs a DesignProvider');
  return value;
}

/** How the tailor says a design: the colour, the collar, the cuffs and, when it has one, the placket. */
export function useSaid(): (design: TagDesign) => string {
  const t = useTranslations('landing.tag.options');
  const colours = useTranslations('catalog.colours');
  const locale = useLocale();
  return (d) => {
    const words = [colours(d.colour), t(`collar.${d.collar}`), t(`cuff.${d.cuff}`)];
    if (!hasTassel(d)) words.push(t(`placket.${d.placket}`));
    return words.join(locale === 'ar' ? ' ' : ', ');
  };
}

const LESS_MOTION = '(prefers-reduced-motion: reduce)';

function watchMotion(onChange: () => void) {
  const query = window.matchMedia(LESS_MOTION);
  query.addEventListener('change', onChange);
  return () => query.removeEventListener('change', onChange);
}

/** Whether the person asked for less motion: then nothing plays by itself and the thread is drawn whole. */
export function useReducedMotion(): boolean {
  return useSyncExternalStore(
    watchMotion,
    () => window.matchMedia(LESS_MOTION).matches,
    () => false,
  );
}
