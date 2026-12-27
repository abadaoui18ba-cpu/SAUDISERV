'use client';

import { usePathname } from 'next/navigation';
import { useEffect, useId, useRef, useState } from 'react';
import { Icon } from '@/components/ui/Icon';
import { WhatsAppMark } from '@/components/ui/WhatsAppMark';
import { chapterOf, type GuideKey } from '@/domain/guide';
import { GuidePlayer, type GuideView, PlayMark } from './GuidePlayer';

export interface HelpWords {
  help: string;
  page: string;
  whatsapp: string;
  close: string;
}

const CHOICE = 'flex min-h-14 w-full cursor-pointer items-center gap-3 border-0 bg-transparent px-4 py-2.5 text-start font-semibold text-ink no-underline hover:bg-surface-2';

/**
 * Help, in the bar above every page (decision 512): the film's chapter on this very page, playing over
 * it, and for the owner a question to Khayt's team on WhatsApp. The film comes first: it answers now.
 */
export function HelpMenu({ guide, words, whatsapp }: { guide: GuideView; words: HelpWords; whatsapp: string | null }) {
  const path = usePathname();
  // Open on the page where it was pressed: on another one it is closed again.
  const [openOn, setOpenOn] = useState<string | null>(null);
  const [film, setFilm] = useState<GuideKey | null>(null);
  const box = useRef<HTMLDivElement>(null);
  const button = useRef<HTMLButtonElement>(null);
  const panel = useId();
  const open = openOn === path;
  const chapter = guide.chapters.find((c) => c.key === chapterOf(path)) ?? guide.chapters[0]!;

  useEffect(() => {
    if (!open) return;
    const away = (e: PointerEvent) => {
      if (!box.current?.contains(e.target as Node)) setOpenOn(null);
    };
    const key = (e: KeyboardEvent) => {
      if (e.key !== 'Escape') return;
      setOpenOn(null);
      button.current?.focus();
    };
    document.addEventListener('pointerdown', away);
    document.addEventListener('keydown', key);
    return () => {
      document.removeEventListener('pointerdown', away);
      document.removeEventListener('keydown', key);
    };
  }, [open]);

  return (
    <div ref={box}>
      <button
        ref={button}
        type="button"
        aria-expanded={open}
        aria-controls={open ? panel : undefined}
        aria-label={words.help}
        onClick={() => setOpenOn(open ? null : path)}
        className="inline-flex min-h-10 cursor-pointer items-center justify-center gap-1.5 rounded-full border border-line bg-surface px-3.5 font-semibold text-ink hover:bg-surface-2 max-wide:min-h-11"
      >
        <PlayMark size={13} className="text-tape" />
        {/* The word gives its place on the narrowest phones, where the bar would take two lines. */}
        <span className="max-[359px]:hidden">{words.help}</span>
      </button>
      {open ? (
        <ul
          id={panel}
          aria-label={words.help}
          className="absolute end-3 top-[calc(100%-4px)] m-0 w-[min(340px,calc(100vw-24px))] list-none overflow-hidden rounded-card border border-line bg-surface p-0 shadow-lg"
        >
          <li>
            <button
              type="button"
              className={CHOICE}
              onClick={() => {
                setOpenOn(null);
                setFilm(chapter.key);
              }}
            >
              <span className="grid size-9 flex-none place-items-center rounded-full bg-ink text-bg">
                <PlayMark size={13} />
              </span>
              <span className="flex min-w-0 flex-col">
                {words.page}
                <span className="text-[13px] font-normal text-muted">{chapter.name}</span>
              </span>
            </button>
          </li>
          {whatsapp ? (
            <li className="border-t border-line">
              <a href={whatsapp} target="_blank" rel="noopener noreferrer" className={CHOICE} onClick={() => setOpenOn(null)}>
                <span className="grid size-9 flex-none place-items-center">
                  <WhatsAppMark size={26} />
                </span>
                {words.whatsapp}
              </a>
            </li>
          ) : null}
        </ul>
      ) : null}
      {film ? <Film guide={guide} from={film} close={words.close} onClose={() => setFilm(null)} /> : null}
    </div>
  );
}

/** The film over the page, playing, with its chapters below: closing it leaves the page as it was. */
function Film({ guide, from, close, onClose }: { guide: GuideView; from: GuideKey; close: string; onClose: () => void }) {
  const dialog = useRef<HTMLDialogElement>(null);
  const title = useId();
  useEffect(() => {
    const d = dialog.current;
    if (d && !d.open) d.showModal();
  }, []);
  return (
    <dialog
      ref={dialog}
      aria-labelledby={title}
      onClose={onClose}
      onClick={(e) => {
        if (e.target === e.currentTarget) dialog.current?.close();
      }}
      className="m-auto max-h-[calc(100dvh-24px)] w-[min(980px,calc(100vw-24px))] max-w-none overflow-auto overscroll-contain rounded-card border border-line bg-bg p-0 text-ink backdrop:bg-black/65"
    >
      <div className="flex flex-col gap-3 p-4">
        <div className="flex items-center gap-3">
          <h2 id={title} className="m-0 min-w-0 flex-1 text-[17px] font-bold">
            {guide.words.title}
          </h2>
          <button
            type="button"
            aria-label={close}
            onClick={() => dialog.current?.close()}
            className="grid size-11 flex-none cursor-pointer place-items-center rounded-full border border-line bg-surface text-ink hover:bg-surface-2"
          >
            <Icon name="x" />
          </button>
        </div>
        <GuidePlayer guide={guide} from={from} playing />
      </div>
    </dialog>
  );
}
