/*
 * Khayt's guide (decisions 509 to 513): one film on YouTube, in Arabic, that shows the whole platform
 * chapter by chapter. Khayt's admin types its address in the console; until then nothing of it shows.
 * The chapters, and the second each one starts at, are this film's: a new film needs its own here.
 */

/** The film's chapters, in order; their names are in messages/ ("guide.chapters"). */
export const GUIDE_CHAPTERS = [
  { key: 'intro', at: 0 },
  { key: 'account', at: 30 },
  { key: 'shop', at: 95 },
  { key: 'staff', at: 159 },
  { key: 'customers', at: 232 },
  { key: 'design', at: 292 },
  { key: 'orders', at: 354 },
  { key: 'workshop', at: 426 },
  { key: 'pickup', at: 480 },
  { key: 'dashboard', at: 528 },
  { key: 'retail', at: 589 },
  { key: 'stock', at: 643 },
  { key: 'buy', at: 700 },
  { key: 'team', at: 747 },
  { key: 'books', at: 804 },
  { key: 'reach', at: 859 },
  { key: 'phone', at: 904 },
  { key: 'plan', at: 937 },
] as const;

export type GuideKey = (typeof GUIDE_CHAPTERS)[number]['key'];

/** The chapter that explains the page at an address of the shop: the first that fits, or the film's start. */
const EXPLAINS: readonly [RegExp, GuideKey][] = [
  [/^\/settings\/team(\/|$)/, 'staff'],
  // The sections are turned on at the start of the products' chapter, the first of them.
  [/^\/settings\/sections(\/|$)/, 'retail'],
  [/^\/settings(\/|$)/, 'shop'],
  [/^\/customers(\/|$)/, 'customers'],
  [/^\/studio(\/|$)/, 'design'],
  [/^\/(orders|take)(\/|$)/, 'orders'],
  [/^\/(board|station)(\/|$)/, 'workshop'],
  [/^\/fittings(\/|$)/, 'pickup'],
  [/^\/(dashboard|finance|e-invoicing)(\/|$)/, 'dashboard'],
  [/^\/products(\/|$)/, 'retail'],
  [/^\/stock(\/|$)/, 'stock'],
  [/^\/purchasing(\/|$)/, 'buy'],
  [/^\/people(\/|$)/, 'team'],
  [/^\/accounts(\/|$)/, 'books'],
  [/^\/marketing(\/|$)/, 'reach'],
  [/^\/more(\/|$)/, 'phone'],
];

export const chapterOf = (pathname: string): GuideKey => EXPLAINS.find(([page]) => page.test(pathname))?.[1] ?? 'intro';

/** A chapter by its name in an address (?c=stock); the film's start for anything else. */
export const chapterNamed = (name: unknown): GuideKey => GUIDE_CHAPTERS.find((c) => c.key === name)?.key ?? 'intro';

/** A moment of the film as YouTube writes it: 0:00, 10:43. */
export const clock = (seconds: number): string => `${Math.floor(seconds / 60)}:${String(seconds % 60).padStart(2, '0')}`;

const VIDEO_ID = /^[\w-]{11}$/;

/**
 * The id of a YouTube video, from what was pasted: the link its Share button gives, the address of its
 * page (or of its page in YouTube Studio), with or without https, or the id alone. Null for anything else.
 */
export function youtubeId(typed: string): string | null {
  const text = typed.trim();
  if (VIDEO_ID.test(text)) return text;
  let url: URL;
  try {
    url = new URL(/^https?:\/\//i.test(text) ? text : `https://${text}`);
  } catch {
    return null;
  }
  const host = url.hostname.replace(/^(?:www|m)\./, '');
  const [first = '', second = ''] = url.pathname.split('/').filter(Boolean);
  const id =
    host === 'youtu.be'
      ? first
      : host === 'studio.youtube.com'
        ? first === 'video' && second
        : host === 'youtube.com' || host === 'youtube-nocookie.com'
          ? first === 'watch'
            ? url.searchParams.get('v')
            : ['embed', 'live', 'shorts'].includes(first) && second
          : null;
  return id && VIDEO_ID.test(id) ? id : null;
}

/** The film on YouTube, from a moment of it. */
export const guideLink = (video: string, at = 0): string => `https://youtu.be/${video}${at ? `?t=${at}` : ''}`;

/** Where the film is framed from: YouTube's address that sets no cookie before it plays (src/server/csp.ts lets no other in). */
export const GUIDE_FRAMES = 'https://www.youtube-nocookie.com';

/** The film in a page, playing from a moment of it; for a reader of English, with subtitles when it has some. */
export function guideFrame(video: string, at: number, locale: 'ar' | 'en'): string {
  const how = new URLSearchParams({ start: String(at), autoplay: '1', rel: '0', playsinline: '1', hl: locale, cc_lang_pref: locale });
  if (locale === 'en') how.set('cc_load_policy', '1');
  return `${GUIDE_FRAMES}/embed/${video}?${how}`;
}
