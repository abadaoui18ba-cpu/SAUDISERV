'use client';

import { useEffect, useRef } from 'react';
import { useReducedMotion } from './DesignContext';

interface Mote {
  x: number;
  y: number;
  r: number;
  speed: number;
  phase: number;
  sway: number;
}

/** Gold dust drifting up through the hero's light, while the hero is on screen. None with less motion. */
export function GoldDust({ className }: { className?: string }) {
  const ref = useRef<HTMLCanvasElement>(null);
  const still = useReducedMotion();

  useEffect(() => {
    const canvas = ref.current;
    const g = canvas?.getContext('2d');
    if (!canvas || !g || still) return;
    const motes: Mote[] = Array.from({ length: 54 }, () => ({
      x: Math.random(),
      y: Math.random(),
      r: 0.5 + Math.random() * 1.5,
      speed: 0.006 + Math.random() * 0.016,
      phase: Math.random() * 6.3,
      sway: 0.4 + Math.random(),
    }));
    let width = 0;
    let height = 0;
    let visible = true;
    let frame = 0;
    const size = () => {
      const r = canvas.getBoundingClientRect();
      width = r.width;
      height = r.height;
      canvas.width = Math.round(width);
      canvas.height = Math.round(height);
    };
    const tick = (now: number) => {
      frame = 0;
      if (!visible) return;
      const t = now / 1000;
      g.clearRect(0, 0, width, height);
      g.fillStyle = '#E0B04A';
      for (const m of motes) {
        const y = (((m.y - t * m.speed) % 1) + 1) % 1;
        const x = m.x + Math.sin(t * 0.3 * m.sway + m.phase) * 0.02;
        g.globalAlpha = (0.18 + 0.4 * (0.5 + 0.5 * Math.sin(t * m.sway + m.phase))) * Math.sin(Math.PI * y);
        g.beginPath();
        g.arc(x * width, y * height, m.r, 0, 7);
        g.fill();
      }
      frame = requestAnimationFrame(tick);
    };
    const resized = new ResizeObserver(size);
    resized.observe(canvas);
    const seen = new IntersectionObserver(([entry]) => {
      visible = entry?.isIntersecting ?? true;
      if (visible && !frame) frame = requestAnimationFrame(tick);
    });
    seen.observe(canvas);
    size();
    frame = requestAnimationFrame(tick);
    return () => {
      cancelAnimationFrame(frame);
      resized.disconnect();
      seen.disconnect();
      g.clearRect(0, 0, width, height);
    };
  }, [still]);

  return <canvas ref={ref} className={className} aria-hidden="true" />;
}
