'use client';

import { useEffect, useRef } from 'react';
import { useReducedMotion } from './DesignContext';
import s from './landing.module.css';

export interface Fact {
  key: string;
  value: number;
  /** After the number, as in 15% */
  suffix?: string;
  text: string;
  /** In gold: the two an owner looks for first */
  gold?: boolean;
}

/** Khayt in six figures. Each counts up once when it comes on screen; the page already holds the final number. */
export function Facts({ label, facts }: { label: string; facts: readonly Fact[] }) {
  const still = useReducedMotion();
  const list = useRef<HTMLUListElement>(null);

  useEffect(() => {
    const el = list.current;
    if (!el || still || !('IntersectionObserver' in window)) return;
    let frame = 0;
    const watch = new IntersectionObserver(
      (entries) => {
        for (const entry of entries) {
          if (!entry.isIntersecting) continue;
          watch.unobserve(entry.target);
          const figure = entry.target as HTMLElement;
          const to = Number(figure.dataset.value);
          const suffix = figure.dataset.suffix ?? '';
          if (!to) continue;
          const from = performance.now();
          const step = (now: number) => {
            const k = Math.min(1, (now - from) / 900);
            figure.textContent = `${Math.round(to * (1 - Math.pow(1 - k, 3)))}${suffix}`;
            if (k < 1) frame = requestAnimationFrame(step);
          };
          frame = requestAnimationFrame(step);
        }
      },
      { threshold: 0.6 },
    );
    el.querySelectorAll('[data-value]').forEach((figure) => watch.observe(figure));
    return () => {
      watch.disconnect();
      cancelAnimationFrame(frame);
    };
  }, [still]);

  return (
    <section className={s.facts} aria-label={label}>
      <div className={s.wrap}>
        <ul ref={list}>
          {facts.map((fact) => (
            <li key={fact.key} data-gold={fact.gold ? '' : undefined}>
              <b className={s.figure} data-value={fact.value} data-suffix={fact.suffix}>
                {fact.value}
                {fact.suffix}
              </b>
              <span>{fact.text}</span>
            </li>
          ))}
        </ul>
      </div>
    </section>
  );
}
