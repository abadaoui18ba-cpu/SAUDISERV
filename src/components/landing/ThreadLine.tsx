'use client';

import { useEffect, useRef, type ReactNode } from 'react';
import { useReducedMotion } from './DesignContext';
import s from './landing.module.css';

/**
 * The order's path: a gold thread sewn from knot to knot as the page scrolls, with the needle at
 * its end; each knot it reaches lights up. The stages are the children (list items holding an
 * element with `data-knot`). With less motion asked for, the thread is drawn whole.
 */
export function ThreadLine({ children, label }: { children: ReactNode; label?: string }) {
  const wrap = useRef<HTMLDivElement>(null);
  const svg = useRef<SVGSVGElement>(null);
  const base = useRef<SVGPathElement>(null);
  const gold = useRef<SVGPathElement>(null);
  const needle = useRef<SVGGElement>(null);
  const still = useReducedMotion();

  useEffect(() => {
    const box = wrap.current;
    const art = svg.current;
    const under = base.current;
    const thread = gold.current;
    const eye = needle.current;
    if (!box || !art || !under || !thread || !eye) return;
    let length = 0;
    let knots: [HTMLElement, number][] = [];

    const sew = () => {
      if (!length) return;
      const r = box.getBoundingClientRect();
      const done = still ? 1 : Math.max(0, Math.min(1, (window.innerHeight * 0.6 - r.y) / r.height));
      const at = length * done;
      thread.style.strokeDashoffset = `${length - at}`;
      const a = thread.getPointAtLength(at);
      const b = thread.getPointAtLength(Math.max(0, at - 6));
      const turn = at < 6 ? 0 : (Math.atan2(a.y - b.y, a.x - b.x) * 180) / Math.PI - 90;
      eye.setAttribute('transform', `translate(${a.x} ${a.y}) rotate(${turn})`);
      eye.style.display = done >= 1 ? 'none' : '';
      for (const [knot, reached] of knots) knot.toggleAttribute('data-on', at >= reached - 1);
    };

    const build = () => {
      const r = box.getBoundingClientRect();
      const els = [...box.querySelectorAll<HTMLElement>('[data-knot]')];
      if (!els.length || !r.width) return;
      const points = els.map((k) => {
        const b = k.getBoundingClientRect();
        return [b.x + b.width / 2 - r.x, b.y + b.height / 2 - r.y] as const;
      });
      const first = points[0] ?? ([0, 0] as const);
      const last = points.at(-1) ?? first;
      art.setAttribute('viewBox', `0 0 ${r.width} ${r.height}`);
      let d = `M ${first[0]} 0 L ${first[0]} ${first[1]}`;
      for (let i = 0; i < points.length - 1; i++) {
        const [ax, ay] = points[i] ?? first;
        const [bx, by] = points[i + 1] ?? first;
        const mid = (ay + by) / 2;
        d += ` C ${ax} ${mid} ${bx} ${mid} ${bx} ${by}`;
      }
      d += ` L ${last[0]} ${r.height - 4}`;
      under.setAttribute('d', d);
      thread.setAttribute('d', d);
      length = thread.getTotalLength();
      thread.style.strokeDasharray = `${length}`;
      // How far along the thread each knot is: the point on the path at its height.
      knots = els.map((el, i) => {
        const y = points[i]?.[1] ?? 0;
        let lo = 0;
        let hi = length;
        for (let n = 0; n < 22; n++) {
          const mid = (lo + hi) / 2;
          if (thread.getPointAtLength(mid).y < y) lo = mid;
          else hi = mid;
        }
        return [el, hi];
      });
      sew();
    };

    let frame = 0;
    const onScroll = () => {
      if (!frame)
        frame = requestAnimationFrame(() => {
          frame = 0;
          sew();
        });
    };
    window.addEventListener('scroll', onScroll, { passive: true });
    const resized = new ResizeObserver(build);
    resized.observe(box);
    void document.fonts.ready.then(build);
    build();
    return () => {
      cancelAnimationFrame(frame);
      window.removeEventListener('scroll', onScroll);
      resized.disconnect();
    };
  }, [still]);

  return (
    <div ref={wrap} className={s.stagesWrap}>
      <svg ref={svg} className={s.threadSvg} aria-hidden="true">
        <path ref={base} className={s.base} />
        <path ref={gold} className={s.gold} />
        <g ref={needle} className={s.needle}>
          <line x1="0" y1="-4" x2="0" y2="30" />
          <ellipse cx="0" cy="2" rx="1.6" ry="4" />
        </g>
      </svg>
      <ol className={s.stages} aria-label={label}>
        {children}
      </ol>
    </div>
  );
}
