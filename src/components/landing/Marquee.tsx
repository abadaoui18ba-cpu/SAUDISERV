'use client';

import { Fragment } from 'react';
import { useDesign } from './DesignContext';
import s from './landing.module.css';

/** The tag's words drifting past under the hero; it rests while the show is paused. Decoration only. */
export function Marquee({ words }: { words: readonly string[] }) {
  const { playing } = useDesign();
  return (
    <div className={s.marquee} aria-hidden="true" data-paused={playing ? undefined : ''}>
      <div className={s.marqueeIn}>
        {[0, 1].map((copy) => (
          <Fragment key={copy}>
            {words.map((word, i) => (
              <Fragment key={i}>
                {i % 4 === 0 ? <b>{word}</b> : <span>{word}</span>}
                <i>·</i>
              </Fragment>
            ))}
          </Fragment>
        ))}
      </div>
    </div>
  );
}
