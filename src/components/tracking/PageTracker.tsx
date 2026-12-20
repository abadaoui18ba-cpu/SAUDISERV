'use client';

import { usePathname } from 'next/navigation';
import { useEffect, useRef } from 'react';
import { campaignFrom, MAX_VIEW_SECONDS, pageOf, TRACK_ENDPOINT } from '@/domain/tracking';

/**
 * Records the pages this browser shows, and how long each is in front of the person
 * (src/domain/tracking.ts): an event when a page opens, and its time and how far down it was
 * scrolled whenever it is hidden or left. Only the page's name is sent, never what is on it.
 * `enabled` is decided by the server: false when the browser asks not to be followed, said no on
 * the privacy notice or is a robot; customers' private links are never recorded either.
 */
export function PageTracker({ enabled }: { enabled: boolean }) {
  const pathname = usePathname();
  // The other site the person came from is the document's: sent with its first page only.
  const firstPage = useRef(true);

  useEffect(() => {
    if (!enabled || !pageOf(pathname)) return;
    let end: (() => void) | null = null;
    // Started on the next turn, so that a page that only mounts and unmounts (React's checks in
    // development) records nothing.
    const timer = window.setTimeout(() => {
      end = startView(pathname, firstPage.current ? document.referrer : '');
      firstPage.current = false;
    }, 0);
    return () => {
      window.clearTimeout(timer);
      end?.();
    };
  }, [enabled, pathname]);

  return null;
}

/** Sends an event; it still goes while the page closes. */
function send(event: Record<string, unknown>): void {
  const body = JSON.stringify(event);
  try {
    // A string goes as text/plain, which needs no permission check before it is sent.
    if (navigator.sendBeacon?.(TRACK_ENDPOINT, body)) return;
  } catch {
    // Not allowed here: sent the other way.
  }
  fetch(TRACK_ENDPOINT, { method: 'POST', body, keepalive: true, credentials: 'same-origin', headers: { 'Content-Type': 'text/plain' } }).catch(() => undefined);
}

/** A random id for the page, made here so that its later events can name it without waiting for an answer. */
function newId(): string {
  if (typeof crypto.randomUUID === 'function') return crypto.randomUUID();
  // Pages served over plain http (a test on the shop's network) have no randomUUID.
  const b = crypto.getRandomValues(new Uint8Array(16));
  b[6] = ((b[6] ?? 0) & 0x0f) | 0x40;
  b[8] = ((b[8] ?? 0) & 0x3f) | 0x80;
  const hex = Array.from(b, (x) => x.toString(16).padStart(2, '0')).join('');
  return `${hex.slice(0, 8)}-${hex.slice(8, 12)}-${hex.slice(12, 16)}-${hex.slice(16, 20)}-${hex.slice(20)}`;
}

/** How far down the page the person has seen, in percent: a page that fits the screen is all seen. */
function seenPercent(): number {
  const height = document.documentElement.scrollHeight;
  if (height <= 0) return 100;
  return Math.max(0, Math.min(100, Math.round(((window.scrollY + window.innerHeight) / height) * 100)));
}

/** Records a page opening and counts its time while it is in front of the person. Returns what to call when it is left. */
function startView(path: string, referrer: string): () => void {
  const id = newId();
  send({
    type: 'view',
    id,
    path,
    lang: document.documentElement.lang || null,
    referrer: referrer.slice(0, 1000) || null,
    campaign: campaignFrom(window.location.search),
    touch: navigator.maxTouchPoints > 1,
  });

  let shownMs = 0;
  let shownSince: number | null = document.visibilityState === 'visible' ? performance.now() : null;
  let scrolled = seenPercent();
  let sent = '';

  const pause = () => {
    if (shownSince === null) return;
    shownMs += performance.now() - shownSince;
    shownSince = null;
  };
  const flush = () => {
    const seconds = Math.min(MAX_VIEW_SECONDS, Math.round(shownMs / 1000));
    const key = `${seconds}/${scrolled}`;
    if (key === sent) return;
    sent = key;
    send({ type: 'time', id, seconds, scrolled });
  };
  const onVisibility = () => {
    if (document.visibilityState === 'hidden') {
      pause();
      flush();
    } else {
      shownSince ??= performance.now();
    }
  };
  const onHide = () => {
    pause();
    flush();
  };
  const onShow = (e: PageTransitionEvent) => {
    // Back from the browser's page cache: the page is in front of the person again.
    if (e.persisted && document.visibilityState === 'visible') shownSince ??= performance.now();
  };
  // Once the next page has replaced this one, its scrolling is not this page's.
  const address = window.location.pathname;
  let measuring = false;
  const onScroll = () => {
    if (measuring) return;
    measuring = true;
    window.requestAnimationFrame(() => {
      measuring = false;
      if (window.location.pathname === address) scrolled = Math.max(scrolled, seenPercent());
    });
  };

  document.addEventListener('visibilitychange', onVisibility);
  window.addEventListener('pagehide', onHide);
  window.addEventListener('pageshow', onShow);
  window.addEventListener('scroll', onScroll, { passive: true });

  return () => {
    document.removeEventListener('visibilitychange', onVisibility);
    window.removeEventListener('pagehide', onHide);
    window.removeEventListener('pageshow', onShow);
    window.removeEventListener('scroll', onScroll);
    pause();
    flush();
  };
}
