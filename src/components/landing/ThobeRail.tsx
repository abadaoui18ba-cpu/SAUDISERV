'use client';

import { useMemo } from 'react';
import { ThobeFigure } from '@/components/thobe/ThobeFigure';
import { RAIL, tagLook } from './content';
import s from './landing.module.css';

/**
 * Finished thobes on a rail, each with its order tag: the product's own figure, drawn from the
 * designs of the hero's show. They sway a little; with less motion asked for they hang still.
 */
export function ThobeRail({ label }: { label: string }) {
  const looks = useMemo(() => RAIL.map(({ design }) => tagLook(design)), []);
  return (
    <div className={`${s.rail} k-dark`} role="img" aria-label={label}>
      <div className={s.rod} />
      <div className={s.hang}>
        {RAIL.map(({ order }, i) => (
          <figure key={order} style={{ '--a': `${0.7 + ((i * 37) % 10) / 10}deg`, '--t': `${5 + ((i * 53) % 30) / 10}s`, '--dl': `-${i * 0.9}s` } as React.CSSProperties}>
            <ThobeFigure look={looks[i]} measurements={null} lazy />
            <figcaption>
              <bdi>{order}</bdi>
            </figcaption>
          </figure>
        ))}
      </div>
    </div>
  );
}
