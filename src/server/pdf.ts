import 'server-only';
import { chromium, type Browser } from 'playwright-core';
import { env } from './env';

/**
 * PDFs from HTML with headless Chromium (brief section 4), which joins Arabic letters as the
 * browser does. One browser per server process, started by the first document and closed after
 * a quiet spell. Each document opens in its own context where every request is refused: a
 * document shows only what its HTML carries (fonts and pictures as data: addresses).
 *
 * The browser runs no script of the document and sees none of this process's secrets (its
 * environment holds only what it needs to run and find fonts). Chromium's own sandbox is off:
 * it needs user namespaces, which containers usually refuse. What it renders is our escaped
 * HTML, our fonts, the QR codes it draws and pictures this server wrote itself (src/server/png.ts).
 *
 * CHROMIUM_PATH names a system Chromium (the Docker image installs one); without it, the browser
 * Playwright installed is used (`pnpm exec playwright install chromium`).
 */

/** A4 pages, or a receipt-printer roll of this width with the height of the content. */
export type Paper = { kind: 'a4' } | { kind: 'roll'; widthMm: number };

const TIMEOUT_MS = 20_000;

/** What the browser may see of this process's environment: never the database address, AUTH_SECRET or storage keys. */
const BROWSER_ENV = ['PATH', 'HOME', 'TMPDIR', 'LANG', 'LC_ALL', 'TZ', 'FONTCONFIG_FILE', 'FONTCONFIG_PATH', 'XDG_CACHE_HOME', 'XDG_CONFIG_HOME', 'XDG_RUNTIME_DIR'] as const;

export function browserEnv(from: NodeJS.ProcessEnv = process.env): Record<string, string> {
  return Object.fromEntries(BROWSER_ENV.flatMap((name) => (from[name] ? [[name, from[name]]] : [])));
}
const CLOSE_AFTER_MS = 5 * 60_000;
const PX_PER_MM = 96 / 25.4;

/**
 * Documents printed at once, and how many more may wait. A customer's link prints one at a time
 * with a short wait of its own, so the shop always has a turn: someone asking for a receipt again
 * and again can't hold up the order tags. Past the wait, the printer is busy and says so.
 */
const AT_ONCE = 2;
const WAITING_MAX = 20;
const LINK_AT_ONCE = 1;
const LINK_WAITING_MAX = 3;

/** Who asks for the document: the shop's team, or a customer through their private link. */
export type PrintLane = 'shop' | 'link';

/** Too many documents waiting to be printed: try again in a moment. */
export class PrinterBusy extends Error {
  constructor() {
    super('The printer has too many documents waiting.');
    this.name = 'PrinterBusy';
  }
}

/** Turns at something that can do a few at once, with a limited wait. */
export interface Turns {
  running: number;
  queue: (() => void)[];
}

export function newTurns(): Turns {
  return { running: 0, queue: [] };
}

/** Runs `work` when a turn is free; throws PrinterBusy at once when too many already wait. */
export async function inTurn<T>(turns: Turns, atOnce: number, waitingMax: number, work: () => Promise<T>): Promise<T> {
  if (turns.running >= atOnce && turns.queue.length >= waitingMax) throw new PrinterBusy();
  while (turns.running >= atOnce) await new Promise<void>((resolve) => turns.queue.push(resolve));
  turns.running++;
  try {
    return await work();
  } finally {
    turns.running--;
    turns.queue.shift()?.();
  }
}

interface State {
  browser: Promise<Browser> | null;
  timer: ReturnType<typeof setTimeout> | null;
  all: Turns;
  link: Turns;
}

// Kept on globalThis so the development server's reloads share one browser.
const holder = globalThis as typeof globalThis & { khaytPrinter?: State };
const state: State = (holder.khaytPrinter ??= { browser: null, timer: null, all: newTurns(), link: newTurns() });

function browser(): Promise<Browser> {
  if (state.browser) return state.browser;
  const started = chromium.launch({
    executablePath: env().CHROMIUM_PATH,
    env: browserEnv(),
    // Docker gives containers a small /dev/shm.
    args: ['--disable-dev-shm-usage'],
    timeout: TIMEOUT_MS,
  });
  state.browser = started;
  started.then(
    (b) =>
      b.on('disconnected', () => {
        if (state.browser === started) state.browser = null;
      }),
    () => {
      if (state.browser === started) state.browser = null;
    },
  );
  return started;
}

function closeLater() {
  if (state.timer) clearTimeout(state.timer);
  state.timer = setTimeout(() => {
    state.timer = null;
    if (state.all.running > 0 || !state.browser) return;
    const closing = state.browser;
    state.browser = null;
    closing.then((b) => b.close()).catch(() => undefined);
  }, CLOSE_AFTER_MS);
  state.timer.unref?.();
}

/** Prints a complete HTML document (no scripts, nothing to fetch) to PDF. Throws PrinterBusy when too many wait. */
export function renderPdf(source: string, paper: Paper, lane: PrintLane = 'shop'): Promise<Uint8Array> {
  const print = () =>
    inTurn(state.all, AT_ONCE, WAITING_MAX, async () => {
      try {
        return await printed(source, paper);
      } finally {
        closeLater();
      }
    });
  return lane === 'link' ? inTurn(state.link, LINK_AT_ONCE, LINK_WAITING_MAX, print) : print();
}

async function printed(source: string, paper: Paper): Promise<Uint8Array> {
  const width = paper.kind === 'roll' ? Math.round(paper.widthMm * PX_PER_MM) : 794;
  const context = await (await browser()).newContext({ viewport: { width, height: 1123 }, javaScriptEnabled: false });
  try {
    await context.route('**/*', (route) => route.abort());
    const page = await context.newPage();
    page.setDefaultTimeout(TIMEOUT_MS);
    await page.emulateMedia({ media: 'print' });
    await page.setContent(source, { waitUntil: 'load' });
    await page.evaluate(() => document.fonts.ready.then(() => undefined));
    if (paper.kind === 'a4') return await page.pdf({ preferCSSPageSize: true, printBackground: true });
    // A roll is cut where the content ends: one page as tall as the document.
    const height = await page.evaluate(() => Math.ceil(document.documentElement.getBoundingClientRect().height));
    return await page.pdf({ width: `${paper.widthMm}mm`, height: `${height + 2}px`, printBackground: true });
  } finally {
    await context.close().catch(() => undefined);
  }
}
