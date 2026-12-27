'use client';

import { useState } from 'react';
import { guideFrame, guideLink, type GuideKey } from '@/domain/guide';

/** The guide as its parts need it, in the reader's language (view.ts). */
export interface GuideView {
  video: string;
  locale: 'ar' | 'en';
  words: { title: string; chapters: string; youtube: string };
  chapters: { key: GuideKey; at: number; name: string; time: string; play: string }[];
}

/**
 * Khayt's film, from one of its chapters, and the chapters to go to (decision 510). Until somebody
 * presses play it is a picture of ours: nothing is asked of YouTube before (decision 511).
 */
export function GuidePlayer({ guide, from = 'intro', playing = false, list = true }: { guide: GuideView; from?: GuideKey; playing?: boolean; list?: boolean }) {
  // The turn changes at each press: a chapter pressed again starts again.
  const [at, setAt] = useState({ key: from, turn: playing ? 1 : 0 });
  const now = guide.chapters.find((c) => c.key === at.key) ?? guide.chapters[0]!;
  const play = (key: GuideKey) => setAt((was) => ({ key, turn: was.turn + 1 }));

  return (
    <div className="flex min-w-0 flex-col gap-3">
      <div className="relative aspect-video overflow-hidden rounded-card bg-[#16130f]">
        {at.turn ? (
          <iframe
            key={at.turn}
            src={guideFrame(guide.video, now.at, guide.locale)}
            title={guide.words.title}
            allow="autoplay; encrypted-media; fullscreen; picture-in-picture"
            referrerPolicy="strict-origin-when-cross-origin"
            className="absolute inset-0 size-full border-0"
          />
        ) : (
          <button type="button" aria-label={now.play} onClick={() => play(now.key)} className="group absolute inset-0 size-full cursor-pointer border-0 bg-transparent p-0">
            {/* eslint-disable-next-line @next/next/no-img-element -- a picture already sized for the page */}
            <img src="/landing/guide.jpg" alt="" width={1280} height={720} loading="lazy" decoding="async" className="size-full object-cover" />
            <span className="absolute inset-0 grid place-items-center">
              <span className="grid size-[84px] place-items-center rounded-full bg-[#16130f]/85 text-[#e0b04a] shadow-lg outline-2 outline-offset-[-9px] outline-[#e0b04a] outline-dashed transition-transform group-hover:scale-105 max-wide:size-[68px] motion-reduce:transition-none">
                <PlayMark size={30} />
              </span>
            </span>
          </button>
        )}
      </div>
      <a
        href={guideLink(guide.video, now.at)}
        target="_blank"
        rel="noopener noreferrer"
        className="inline-flex min-h-11 items-center self-start text-[13.5px] font-semibold text-ink underline underline-offset-4"
      >
        {guide.words.youtube}
      </a>
      {list ? (
        <div className="flex flex-col gap-2">
          <h3 className="m-0 text-[15px] font-bold">{guide.words.chapters}</h3>
          <ol className="m-0 grid list-none grid-cols-[repeat(auto-fill,minmax(min(100%,230px),1fr))] gap-2 p-0">
            {guide.chapters.map((c) => (
              <li key={c.key}>
                <button
                  type="button"
                  aria-label={c.play}
                  aria-current={c.key === now.key ? 'true' : undefined}
                  onClick={() => play(c.key)}
                  className="flex min-h-12 w-full cursor-pointer items-center gap-3 rounded-xl border border-line bg-surface px-3.5 text-start font-semibold text-ink hover:bg-surface-2 aria-[current]:border-ink"
                >
                  <PlayMark size={12} />
                  <span className="min-w-0 flex-1">{c.name}</span>
                  <span dir="ltr" className="text-[12.5px] font-normal text-muted [font-variant-numeric:tabular-nums]">
                    {c.time}
                  </span>
                </button>
              </li>
            ))}
          </ol>
        </div>
      ) : null}
    </div>
  );
}

/** Play, as every player writes it: it points the same way in both languages. */
export function PlayMark({ size = 16, className }: { size?: number; className?: string }) {
  return (
    <svg viewBox="0 0 24 24" width={size} height={size} fill="currentColor" aria-hidden="true" focusable="false" className={`flex-none ${className ?? ''}`}>
      <path d="M6 3.6a1.2 1.2 0 0 1 1.8-1l12.7 8.4a1.2 1.2 0 0 1 0 2L7.8 21.4a1.2 1.2 0 0 1-1.8-1z" />
    </svg>
  );
}
