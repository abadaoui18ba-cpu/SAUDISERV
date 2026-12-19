'use client';

import { useEffect, useRef } from 'react';
import type { Measurements } from '@/domain/measurements';
import { drawFigure, loadLook, type FigureLabel } from './compose';
import { IMAGE, MEASUREMENT_LOOK, type ThobeLook } from './spec';

/**
 * The realistic thobe (prototype/photo.js), drawn on a canvas once its images are loaded and
 * again when its width changes, since the labels depend on it. Without JavaScript it stays
 * empty: the numbers are always in the page beside it.
 */
export function ThobeFigure({
  look = MEASUREMENT_LOOK,
  measurements,
  labels,
  label,
  className,
}: {
  look?: ThobeLook;
  measurements: Measurements | null;
  labels?: FigureLabel[];
  /** What the figure shows, for screen readers. */
  label: string;
  className?: string;
}) {
  const ref = useRef<HTMLCanvasElement>(null);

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
      drawFigure(canvas, look, images, { measurements, labels, font: getComputedStyle(canvas).fontFamily });
    };
    const redraw = () => {
      draw().catch((error: unknown) => {
        // A missing image leaves the figure empty; the measurements are still on the page.
        console.error(error);
      });
    };
    redraw();
    const resized = new ResizeObserver(() => {
      if (canvas.clientWidth !== lastWidth) redraw();
    });
    resized.observe(canvas);
    return () => {
      cancelled = true;
      resized.disconnect();
    };
  }, [look, measurements, labels]);

  return (
    <canvas
      ref={ref}
      width={IMAGE.width}
      height={IMAGE.height}
      role="img"
      aria-label={label}
      className={['block aspect-[2/3] h-auto w-full', className].filter(Boolean).join(' ')}
    />
  );
}
