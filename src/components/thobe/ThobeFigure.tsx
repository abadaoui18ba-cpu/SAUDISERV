'use client';

import { useEffect, useRef } from 'react';
import type { Measurements } from '@/domain/measurements';
import { drawFigure, loadLook, type FigureLabel } from './compose';
import { IMAGE, MEASUREMENT_LOOK, type ThobeLook } from './spec';

/** A close-up: [x0, y0, x1, y1] of the image, as fractions. */
export type Crop = readonly [number, number, number, number];

/** Close-ups of the studio (studio.js): the neck and the cuff. */
export const CLOSE_UPS = {
  neck: [0.3, 0, 0.7, 0.2],
  cuff: [0.6, 0.36, 1, 0.56],
} as const satisfies Record<string, Crop>;

/** Canvas size: the whole image, a list thumbnail, or a close-up 480 wide (thobePhoto in photo.js). */
function sizeOf(crop: Crop | undefined, thumb: boolean): { width: number; height: number } {
  if (crop) {
    const [x0, y0, x1, y1] = crop;
    return { width: 480, height: Math.round((480 * ((y1 - y0) * IMAGE.height)) / ((x1 - x0) * IMAGE.width)) };
  }
  return thumb ? { width: 176, height: 264 } : { width: IMAGE.width, height: IMAGE.height };
}

/**
 * The realistic thobe (prototype/photo.js), drawn on a canvas once its images are loaded and
 * again when its width changes, since the labels depend on it. Without JavaScript it stays
 * empty: the numbers and codes are always in the page beside it.
 */
export function ThobeFigure({
  look = MEASUREMENT_LOOK,
  measurements,
  labels,
  label,
  className,
  crop,
  thumb = false,
  lazy = false,
  contain = false,
}: {
  look?: ThobeLook;
  /** The person's measurements, or those typed so far: each shapes its part of the figure. */
  measurements: Partial<Measurements> | null;
  labels?: FigureLabel[];
  /** What the figure shows, for screen readers; none when the text beside it says it. */
  label?: string;
  className?: string;
  crop?: Crop;
  /** A small figure for lists. */
  thumb?: boolean;
  /** Draws only once it comes near the screen (long lists). */
  lazy?: boolean;
  /** Keeps its proportions inside a maximum width and height (set with className) instead of filling the width. */
  contain?: boolean;
}) {
  const ref = useRef<HTMLCanvasElement>(null);
  const size = sizeOf(crop, thumb);

  useEffect(() => {
    const canvas = ref.current;
    if (!canvas) return;
    let cancelled = false;
    let lastWidth = -1;

    const draw = async () => {
      const images = await loadLook(look);
      await document.fonts.ready;
      if (cancelled) return;
      lastWidth = canvas.clientWidth;
      drawFigure(canvas, look, images, { measurements, labels, crop, font: getComputedStyle(canvas).fontFamily });
    };
    const redraw = () => {
      draw().catch((error: unknown) => {
        // A missing image leaves the figure empty; the measurements are still on the page.
        console.error(error);
      });
    };
    const resized = new ResizeObserver(() => {
      if (canvas.clientWidth !== lastWidth) redraw();
    });
    const start = () => {
      redraw();
      resized.observe(canvas);
    };

    let seen: IntersectionObserver | null = null;
    if (lazy && 'IntersectionObserver' in window) {
      seen = new IntersectionObserver(
        (entries) => {
          if (!entries.some((e) => e.isIntersecting)) return;
          seen?.disconnect();
          start();
        },
        { rootMargin: '300px' },
      );
      seen.observe(canvas);
    } else {
      start();
    }
    return () => {
      cancelled = true;
      seen?.disconnect();
      resized.disconnect();
    };
  }, [look, measurements, labels, crop, lazy]);

  return (
    <canvas
      ref={ref}
      width={size.width}
      height={size.height}
      {...(label ? { role: 'img', 'aria-label': label } : { 'aria-hidden': true })}
      style={{ aspectRatio: `${size.width} / ${size.height}` }}
      className={[contain ? 'block h-auto w-auto max-w-full' : 'block h-auto w-full', className].filter(Boolean).join(' ')}
    />
  );
}
