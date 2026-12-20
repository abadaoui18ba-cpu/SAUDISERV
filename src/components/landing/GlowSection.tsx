'use client';

import type { ComponentProps, PointerEvent } from 'react';

/** Moves a section's soft gold light to the pointer (its `--mx` and `--my`, read by the section's style). */
function follow(e: PointerEvent<HTMLElement>) {
  const el = e.currentTarget;
  const r = el.getBoundingClientRect();
  el.style.setProperty('--mx', `${e.clientX - r.x}px`);
  el.style.setProperty('--my', `${e.clientY - r.y}px`);
}

/** A dark section whose light follows the pointer, as the bisht catches it. */
export function GlowSection(props: ComponentProps<'section'>) {
  return <section {...props} onPointerMove={follow} />;
}
