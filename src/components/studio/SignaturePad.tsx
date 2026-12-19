'use client';

import { useImperativeHandle, useRef, type PointerEvent, type Ref } from 'react';
import { SIGNATURE, SIGNATURE_MIN_INK } from '@/domain/image';

export interface SignaturePadHandle {
  clear: () => void;
  /** Whether there is enough ink to count as a signature (the server checks it again). */
  signed: () => boolean;
  /** The signature as a PNG of 640 × 200 on a clear background. */
  toPng: () => Promise<Blob | null>;
}

const INK = '#16130f';

/**
 * The signature box of the customer screen (prototype/pro.js): a 640 × 200 canvas drawn on
 * with a finger, a pen or a mouse, at any size on screen.
 */
export function SignaturePad({
  ref,
  label,
  describedBy,
  onStroke,
}: {
  ref: Ref<SignaturePadHandle>;
  label: string;
  describedBy?: string;
  /** A stroke has started */
  onStroke?: () => void;
}) {
  const canvas = useRef<HTMLCanvasElement>(null);
  const drawing = useRef(false);

  const context = () => {
    const g = canvas.current?.getContext('2d') ?? null;
    if (g) {
      g.lineWidth = 3;
      g.lineCap = 'round';
      g.lineJoin = 'round';
      g.strokeStyle = INK;
      g.fillStyle = INK;
    }
    return g;
  };

  /** The pointer's place in the canvas's own pixels. */
  const point = (e: { clientX: number; clientY: number }) => {
    const c = canvas.current!;
    const r = c.getBoundingClientRect();
    return [((e.clientX - r.left) * c.width) / r.width, ((e.clientY - r.top) * c.height) / r.height] as const;
  };

  useImperativeHandle(ref, () => ({
    clear: () => context()?.clearRect(0, 0, SIGNATURE.width, SIGNATURE.height),
    signed: () => {
      const g = context();
      if (!g) return false;
      const { data } = g.getImageData(0, 0, SIGNATURE.width, SIGNATURE.height);
      let ink = 0;
      for (let i = 3; i < data.length; i += 4) if (data[i] !== 0 && ++ink >= SIGNATURE_MIN_INK) return true;
      return false;
    },
    toPng: () => new Promise((resolve) => (canvas.current ? canvas.current.toBlob(resolve, 'image/png') : resolve(null))),
  }));

  const down = (e: PointerEvent<HTMLCanvasElement>) => {
    const g = context();
    if (!g) return;
    e.preventDefault();
    drawing.current = true;
    e.currentTarget.setPointerCapture(e.pointerId);
    const [x, y] = point(e);
    g.beginPath();
    g.moveTo(x, y);
    onStroke?.();
  };

  const move = (e: PointerEvent<HTMLCanvasElement>) => {
    if (!drawing.current) return;
    const g = context();
    if (!g) return;
    // Every point the device reported since the last frame, for a smooth line.
    const events = e.nativeEvent.getCoalescedEvents?.() ?? [e.nativeEvent];
    for (const ev of events.length ? events : [e.nativeEvent]) {
      const [x, y] = point(ev);
      g.lineTo(x, y);
    }
    g.stroke();
  };

  const up = () => {
    drawing.current = false;
  };

  return (
    <canvas
      ref={canvas}
      width={SIGNATURE.width}
      height={SIGNATURE.height}
      role="img"
      aria-label={label}
      aria-describedby={describedBy}
      onPointerDown={down}
      onPointerMove={move}
      onPointerUp={up}
      onPointerCancel={up}
      className="block aspect-[16/5] w-full cursor-crosshair touch-none"
    />
  );
}
