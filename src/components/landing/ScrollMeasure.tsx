'use client';

import { useEffect, useRef } from 'react';
import s from './landing.module.css';

/** A tape measure along the top of the page that fills with gold as the page is read. */
export function ScrollMeasure() {
  const fill = useRef<HTMLElement>(null);
  useEffect(() => {
    const read = () => {
      const room = document.documentElement.scrollHeight - window.innerHeight;
      fill.current?.style.setProperty('--p', Math.min(1, window.scrollY / Math.max(1, room)).toFixed(4));
    };
    read();
    window.addEventListener('scroll', read, { passive: true });
    window.addEventListener('resize', read);
    return () => {
      window.removeEventListener('scroll', read);
      window.removeEventListener('resize', read);
    };
  }, []);
  return (
    <div className={s.measure} aria-hidden="true">
      <i ref={fill} />
    </div>
  );
}
